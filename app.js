const API_URL = "https://script.google.com/macros/s/AKfycbxuqa0JiCIHvyApYfjLawb2_XLL87URx8rQXNmfE3dFEybZJx7BkOdeJNjnXDRgPfy6Qw/exec";

let DB = { users: [], modules: [], logs: [], settings: {} };
let currentUserFilter = "all";
let currentGenericCat = "CoinSeller";
let inspectedUser = null;

/* =========================================================
   API HELPER — auto POST when payload > 1800 chars
   ========================================================= */
async function api(action, params = {}) {
  const payload = { action, ...params };
  const qs = new URLSearchParams(payload).toString();

  if (qs.length > 1800) {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: qs
    });
    return await res.json();
  }
  const res = await fetch(`${API_URL}?${qs}`);
  return await res.json();
}

/* =========================================================
   IMAGE COMPRESSOR (Canvas -> webp/jpeg under 44k chars)
   ========================================================= */
function compressImage(file, maxWidth, targetRatio, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let w = img.width, h = img.height;
        if (w > maxWidth) { h = Math.round(h * (maxWidth / w)); w = maxWidth; }
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);

        let q = quality;
        let data = canvas.toDataURL("image/webp", q);
        if (!data.startsWith("data:image/webp")) data = canvas.toDataURL("image/jpeg", q);

        while (data.length > 44000 && q > 0.3) {
          q -= 0.08;
          data = canvas.toDataURL("image/webp", q);
          if (!data.startsWith("data:image/webp")) data = canvas.toDataURL("image/jpeg", q);
        }
        resolve(data);
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function attachImagePicker(fileInputId, urlInputId, previewId, maxWidth) {
  const fi = document.getElementById(fileInputId);
  const ui = document.getElementById(urlInputId);
  const pv = document.getElementById(previewId);
  if (!fi) return;

  if (ui && pv) {
    ui.addEventListener("input", () => {
      const v = ui.value.trim();
      if (v) { pv.style.backgroundImage = `url('${v}')`; pv.textContent = ""; }
      else { pv.style.backgroundImage = ""; pv.textContent = "Preview"; }
    });
  }

  fi.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = await compressImage(file, maxWidth, null, 0.82);
      if (ui) ui.value = data;
      if (pv) { pv.style.backgroundImage = `url('${data}')`; pv.textContent = ""; }
    } catch (err) {
      alert("Image compress failed: " + err.message);
    }
  });
}

/* =========================================================
   LOGIN / SIDEBAR
   ========================================================= */
window.addEventListener("DOMContentLoaded", () => {
  if (localStorage.getItem("hana_admin_logged") === "1") {
    document.getElementById("loginOverlay").style.display = "none";
    loadAllData();
  }
  attachImagePicker("bFile", "bImg", "bPreview", 850);
  attachImagePicker("tFile", "tImg", "tPreview", 480);
  attachImagePicker("gFile", "gIcon", "gPreview", 220);
  attachImagePicker("sFile", "sImg", "sPreview", 220);
  attachImagePicker("csFile", "csImg", "csPreview", 220);
});

async function checkLogin() {
  const u = document.getElementById("adminUser").value.trim();
  const p = document.getElementById("adminPass").value.trim();
  const errEl = document.getElementById("loginErr");
  errEl.style.display = "none";
  try {
    const res = await api("adminLogin", { adminUser: u, adminPass: p });
    if (res.status === "success") {
      localStorage.setItem("hana_admin_logged", "1");
      document.getElementById("loginOverlay").style.display = "none";
      loadAllData();
    } else {
      errEl.style.display = "block";
    }
  } catch (e) {
    alert("API Connection Error: " + e.message);
  }
}

function logoutAdmin() {
  localStorage.removeItem("hana_admin_logged");
  location.reload();
}

function toggleSidebar() {
  document.getElementById("sidebar").classList.toggle("open");
  document.getElementById("sidebar").classList.toggle("closed");
  document.getElementById("topbar").classList.toggle("full");
  document.getElementById("main").classList.toggle("full");
}

function openSection(secId, filter, el) {
  document.querySelectorAll(".section").forEach(s => s.classList.remove("active"));
  document.getElementById(secId).classList.add("active");

  document.querySelectorAll(".menu-item").forEach(m => m.classList.remove("active"));
  if (el) {
    el.classList.add("active");
    document.getElementById("pageTitle").textContent = el.textContent.trim();
  }

  if (secId === "users") {
    currentUserFilter = filter || "all";
    renderUsers();
  } else if (secId === "gifts") {
    renderGifts();
  } else if (secId === "themes") {
    renderThemes();
  } else if (secId === "banners") {
    renderBanners();
  } else if (secId === "store") {
    if (filter) document.getElementById("sType").value = filter;
    renderStore();
  } else if (secId === "engagement") {
    if (filter) document.getElementById("eType").value = filter;
    renderEngagement();
  } else if (secId === "plans") {
    renderPlans();
  } else if (secId === "sellers") {
    renderSellers();
  } else if (secId === "generic") {
    currentGenericCat = filter || "CoinSeller";
    document.getElementById("genHeading").textContent = currentGenericCat + " Manager";
    renderGeneric();
  } else if (secId === "settings") {
    renderSettings();
  }

  if (window.innerWidth < 768) {
    document.getElementById("sidebar").classList.remove("open");
  }
}

/* =========================================================
   LOAD DATA
   ========================================================= */
async function loadAllData() {
  try {
    const [dash, setRes] = await Promise.all([api("getDashboard"), api("getSettings")]);
    if (dash.status === "success") {
      DB.users = dash.users || [];
      DB.modules = dash.modules || [];
      DB.logs = dash.logs || [];
      document.getElementById("statTotal").textContent = dash.counts.totalUsers || 0;
      document.getElementById("statMale").textContent = dash.counts.male || 0;
      document.getElementById("statFemale").textContent = dash.counts.female || 0;
      document.getElementById("statActive").textContent = dash.counts.active || 0;
    }
    if (setRes.status === "success") DB.settings = setRes.settings || {};
    renderUsers();
    renderGifts();
    renderThemes();
    renderBanners();
    renderStore();
    renderEngagement();
    renderPlans();
    renderSellers(); // <-- ADDED
    renderGeneric();
    renderSettings();
  } catch (e) {
    console.error("Failed to load dashboard:", e);
  }
}

function refreshAll() {
  loadAllData();
  alert("Data synced from server ✅");
}

/* =========================================================
   USERS TABLE
   ========================================================= */
function renderUsers() {
  const q = (document.getElementById("userSearch").value || "").toLowerCase();
  const g = document.getElementById("filterGender").value;
  const st = document.getElementById("filterStatus").value;
  const sort = document.getElementById("sortCoins").value;

  let list = DB.users.filter(u => {
    if (currentUserFilter === "Real" && u.userType !== "Real") return false;
    if (currentUserFilter === "Fake" && u.userType !== "Bot") return false;
    if (currentUserFilter === "Banned" && u.status !== "Banned") return false;
    if (currentUserFilter === "Blacklist" && u.status !== "Blacklist") return false;
    if (g && u.gender !== g) return false;
    if (st && u.status !== st) return false;
    if (q && !String(u.name).toLowerCase().includes(q) && !String(u.uid).includes(q)) return false;
    return true;
  });

  if (sort === "desc") list.sort((a, b) => Number(b.coins) - Number(a.coins));
  if (sort === "asc") list.sort((a, b) => Number(a.coins) - Number(b.coins));

  const tb = document.getElementById("userTableBody");
  tb.innerHTML = list.map(u => `
    <tr>
      <td><img src="${u.image || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(u.name)}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;border:2px solid rgba(0,245,155,0.5);"></td>
      <td><b>${u.name}</b><br><small style="color:#7a8f88;">${u.userType || 'Real'}</small></td>
      <td><b>${u.uid}</b></td>
      <td>${u.gender || 'Male'}</td>
      <td>🪙 ${Number(u.coins || 0).toLocaleString()}</td>
      <td>Lv.${u.level || 1}</td>
      <td><span style="color:${u.status === 'Active' ? '#00F59B' : '#FF3B3B'};font-weight:bold;">${u.status}</span></td>
      <td>
        <button class="btn btn-emerald" onclick="inspectUser('${u.uid}')">🔍 Inspect</button>
        <button class="btn btn-warn" onclick="toggleUserStatus('${u.uid}', '${u.status}')">${u.status === 'Active' ? 'Ban' : 'Unban'}</button>
        <button class="btn btn-danger" onclick="removeUser('${u.uid}')">Del</button>
      </td>
    </tr>
  `).join("") || `<tr><td colspan="8" style="text-align:center;color:#7a8f88;">No users found</td></tr>`;
}

async function addNewUserPrompt() {
  const name = prompt("Enter User Name:");
  if (!name) return;
  const gender = prompt("Gender (Male / Female):", "Male") || "Male";
  const coins = prompt("Starting Coins:", "5000") || "5000";
  const userType = prompt("Type (Real / Bot / Seller):", "Real") || "Real";
  const res = await api("addUser", { name, gender, coins, userType, status: "Active" });
  if (res.status === "success") {
    alert("User Created! Live ID: " + res.user.uid);
    loadAllData();
  }
}

async function toggleUserStatus(uid, currentStatus) {
  const next = currentStatus === "Active" ? "Banned" : "Active";
  await api("updateUserStatus", { uid, status: next });
  loadAllData();
}

async function removeUser(uid) {
  if (!confirm("Delete User ID " + uid + "?")) return;
  await api("deleteUser", { uid });
  loadAllData();
}

/* =========================================================
   INSTANT USER INSPECTOR
   ========================================================= */
function searchInspector() {
  const q = document.getElementById("inspectSearch").value.trim();
  if (!q) return alert("Enter User ID or Name");
  let u = DB.users.find(x => String(x.uid) === q);
  if (!u) u = DB.users.find(x => String(x.name).toLowerCase() === q.toLowerCase());
  if (!u) return alert("User not found");
  inspectUser(u.uid);
}

function inspectUser(uid) {
  const u = DB.users.find(x => String(x.uid) === String(uid));
  if (!u) return alert("User not found");
  inspectedUser = u;

  const card = document.getElementById("inspectorCard");
  card.style.display = "block";

  const img = u.image || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(u.name);
  document.getElementById("insDp").src = img;
  document.getElementById("insName").textContent = u.name;
  document.getElementById("insId").textContent = "ID: " + u.uid;

  const statusEl = document.getElementById("insStatus");
  statusEl.textContent = u.status || "Active";
  statusEl.className = "pill " + (u.status === "Banned" ? "pill-banned" : u.status === "Blacklist" ? "pill-black" : "pill-active");

  document.getElementById("insSvip").textContent = "SVIP " + (u.svip || 0);
  document.getElementById("insGender").textContent = u.gender || "Male";
  document.getElementById("insWealth").textContent = "Wealth Lv." + (u.wealthLevel || u.level || 1);
  document.getElementById("insCharm").textContent = "Charm Lv." + (u.charmLevel || 1);

  document.getElementById("insGold").textContent = "🪙 " + Number(u.coins || 0).toLocaleString();
  document.getElementById("insDiamond").textContent = "💎 " + Number(u.diamonds || 0).toLocaleString();
  document.getElementById("insBeans").textContent = "🌱 " + Number(u.beans || 0).toLocaleString();

  card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function insAddCoins() {
  if (!inspectedUser) return;
  const amt = prompt("Add/Deduct Gold Coins (e.g. 5000 or -1000):");
  if (!amt || isNaN(Number(amt))) return;
  await api("updateCoins", { uid: inspectedUser.uid, amount: amt });
  loadAllData(); setTimeout(() => inspectUser(inspectedUser.uid), 500);
}

async function insDiamonds() {
  if (!inspectedUser) return;
  const amt = prompt("Add/Deduct Diamonds (e.g. 100 or -50):");
  if (!amt || isNaN(Number(amt))) return;
  await api("saveSetting", { key: "diamonds_" + inspectedUser.uid, value: amt });
  alert("Diamond update sent (configure backend action 'updateDiamonds' if needed)");
}

async function insBeans() {
  if (!inspectedUser) return;
  const amt = prompt("Add/Deduct Silver Beans (S):");
  if (!amt || isNaN(Number(amt))) return;
  await api("saveSetting", { key: "beans_" + inspectedUser.uid, value: amt });
  alert("Beans update sent (configure backend action 'updateBeans' if needed)");
}

async function insResetDP() {
  if (!inspectedUser) return;
  if (!confirm("Reset DP to default avatar?")) return;
  await api("saveSetting", { key: "image_" + inspectedUser.uid, value: "" });
  alert("DP reset requested");
}

async function insEditName() {
  if (!inspectedUser) return;
  const newName = prompt("Enter new name:", "User_" + inspectedUser.uid);
  if (!newName) return;
  await api("saveSetting", { key: "name_" + inspectedUser.uid, value: newName });
  alert("Name update requested");
}

async function insSetSvip() {
  if (!inspectedUser) return;
  const tier = prompt("Set SVIP Tier (0-9):", "1");
  if (tier === null || isNaN(Number(tier))) return;
  await api("saveSetting", { key: "svip_" + inspectedUser.uid, value: tier });
  alert("SVIP tier set to " + tier);
}

async function insToggleBan() {
  if (!inspectedUser) return;
  const next = inspectedUser.status === "Active" ? "Banned" : "Active";
  await api("updateUserStatus", { uid: inspectedUser.uid, status: next });
  loadAllData(); setTimeout(() => inspectUser(inspectedUser.uid), 500);
}

async function insToggleBlacklist() {
  if (!inspectedUser) return;
  const next = inspectedUser.status === "Blacklist" ? "Active" : "Blacklist";
  await api("updateUserStatus", { uid: inspectedUser.uid, status: next });
  loadAllData(); setTimeout(() => inspectUser(inspectedUser.uid), 500);
}

/* =========================================================
   GIFTS
   ========================================================= */
function renderGifts() {
  const list = DB.modules.filter(m => m.category === "Gift");
  document.getElementById("giftTableBody").innerHTML = list.map(m => `
    <tr>
      <td><img src="${m.mediaUrl}" style="width:34px;height:34px;object-fit:contain;border-radius:6px;"></td>
      <td>${m.subCategory || '-'}</td><td><b>${m.title}</b></td>
      <td>🪙 ${m.price}</td><td>${m.details || '-'}</td>
      <td><button class="btn btn-danger" onclick="delModule('${m.id}')">Delete</button></td>
    </tr>`).join("");
}

async function saveGift() {
  await api("addModule", {
    category: "Gift",
    subCategory: document.getElementById("gCat").value,
    title: document.getElementById("gName").value,
    price: document.getElementById("gPrice").value,
    mediaUrl: document.getElementById("gIcon").value,
    details: document.getElementById("gSvga").value
  });
  loadAllData();
}

/* =========================================================
   THEMES
   ========================================================= */
function renderThemes() {
  const list = DB.modules.filter(m => m.category === "Theme");
  document.getElementById("themeTableBody").innerHTML = list.map(m => `
    <tr>
      <td><img src="${m.mediaUrl}" style="width:48px;height:64px;object-fit:cover;border-radius:6px;"></td>
      <td>${m.subCategory || '-'}</td>
      <td><b>${m.title}</b></td><td>🪙 ${m.price}</td>
      <td><button class="btn btn-danger" onclick="delModule('${m.id}')">Delete</button></td>
    </tr>`).join("");
}

async function saveTheme() {
  await api("addModule", {
    category: "Theme",
    subCategory: document.getElementById("tSub").value,
    title: document.getElementById("tName").value,
    mediaUrl: document.getElementById("tImg").value,
    price: document.getElementById("tPrice").value
  });
  loadAllData();
}

/* =========================================================
   BANNERS
   ========================================================= */
function renderBanners() {
  const list = DB.modules.filter(m => m.category === "Banner");
  document.getElementById("bannerTableBody").innerHTML = list.map(m => `
    <tr>
      <td><img src="${m.mediaUrl}" style="width:80px;height:32px;object-fit:cover;border-radius:6px;"></td>
      <td><b>${m.title}</b></td><td>${m.details}</td>
      <td><button class="btn btn-danger" onclick="delModule('${m.id}')">Delete</button></td>
    </tr>`).join("");
}

async function saveBanner() {
  await api("addModule", {
    category: "Banner",
    title: document.getElementById("bTitle").value,
    mediaUrl: document.getElementById("bImg").value,
    details: document.getElementById("bLink").value
  });
  loadAllData();
}

/* =========================================================
   STORE (SVIP & Wardrobe)
   ========================================================= */
function renderStore() {
  const list = DB.modules.filter(m => m.category === "Store");
  document.getElementById("storeTableBody").innerHTML = list.map(m => `
    <tr>
      <td><img src="${m.mediaUrl}" style="width:36px;height:36px;object-fit:contain;border-radius:6px;"></td>
      <td>${m.subCategory}</td><td><b>${m.title}</b></td><td>🪙 ${m.price}</td>
      <td>${m.details || '-'}</td>
      <td><button class="btn btn-danger" onclick="delModule('${m.id}')">Delete</button></td>
    </tr>`).join("");
}

async function saveStore() {
  await api("addModule", {
    category: "Store",
    subCategory: document.getElementById("sType").value,
    title: document.getElementById("sName").value,
    mediaUrl: document.getElementById("sImg").value,
    details: document.getElementById("sDuration").value,
    price: document.getElementById("sPrice").value
  });
  loadAllData();
}

/* =========================================================
   COIN SELLERS (FIXED & ADDED)
   ========================================================= */
function renderSellers() {
  const list = DB.modules.filter(m => m.category === "CoinSeller");
  const tb = document.getElementById("sellerTableBody");
  if (!tb) return;

  tb.innerHTML = list.map(m => {
    // Details split karke country aur whatsapp nikalna
    const detailsParts = (m.details || "").split("|");
    const country = detailsParts[0] ? detailsParts[0].trim() : "-";
    const whatsapp = detailsParts[1] ? detailsParts[1].trim() : "-";

    return `
    <tr>
      <td><img src="${m.mediaUrl || 'https://ui-avatars.com/api/?name=Seller'}" style="width:44px;height:44px;border-radius:50%;object-fit:cover;border:2px solid #FFD700;"></td>
      <td><b>${m.title || '-'}</b></td>
      <td>${m.subCategory || '-'}</td>
      <td>${country}</td>
      <td>${whatsapp}</td>
      <td>${m.price || '0'}</td>
      <td><button class="btn btn-danger" onclick="delModule('${m.id}')">Delete</button></td>
    </tr>`;
  }).join("") || `<tr><td colspan="7" style="text-align:center;color:#7a8f88;">No sellers found</td></tr>`;
}

async function saveSeller() {
  await api("addModule", {
    category: "CoinSeller",
    title: document.getElementById("csName").value,
    subCategory: document.getElementById("csSid").value,
    mediaUrl: document.getElementById("csImg").value,
    details: document.getElementById("csCountry").value + " | " + document.getElementById("csWhatsapp").value,
    price: document.getElementById("csOrders").value
  });
  loadAllData();
}

/* =========================================================
   ENGAGEMENT
   ========================================================= */
function renderEngagement() {
  const list = DB.modules.filter(m => m.category === "Engagement");
  document.getElementById("engTableBody").innerHTML = list.map(m => `
    <tr>
      <td>${m.subCategory}</td><td>${m.title}</td>
      <td><button class="btn btn-danger" onclick="delModule('${m.id}')">Delete</button></td>
    </tr>`).join("");
}

async function saveEngagement() {
  await api("addModule", {
    category: "Engagement",
    subCategory: document.getElementById("eType").value,
    title: document.getElementById("eContent").value
  });
  loadAllData();
}

/* =========================================================
   PLANS
   ========================================================= */
function renderPlans() {
  const list = DB.modules.filter(m => m.category === "CoinPlan");
  document.getElementById("planTableBody").innerHTML = list.map(m => `
    <tr>
      <td>🪙 ${m.title}</td><td>₹ ${m.price}</td><td>+${m.bonus || 0}</td>
      <td><button class="btn btn-danger" onclick="delModule('${m.id}')">Delete</button></td>
    </tr>`).join("");
}

async function savePlan() {
  await api("addModule", {
    category: "CoinPlan",
    title: document.getElementById("pCoins").value,
    price: document.getElementById("pPrice").value,
    bonus: document.getElementById("pBonus").value
  });
  loadAllData();
}

/* =========================================================
   GENERIC
   ========================================================= */
function renderGeneric() {
  const list = DB.modules.filter(m => m.category === currentGenericCat);
  document.getElementById("genTableBody").innerHTML = list.map(m => `
    <tr>
      <td>${m.id}</td><td>${m.category}</td><td><b>${m.title}</b></td><td>${m.details}</td>
      <td><button class="btn btn-danger" onclick="delModule('${m.id}')">Delete</button></td>
    </tr>`).join("") || `<tr><td colspan="5" style="text-align:center;color:#7a8f88;">No records yet</td></tr>`;
}

async function saveGeneric() {
  await api("addModule", {
    category: currentGenericCat,
    title: document.getElementById("genTitle").value,
    details: document.getElementById("genValue").value
  });
  loadAllData();
}

async function delModule(id) {
  if (!confirm("Delete this item?")) return;
  await api("deleteModule", { id });
  loadAllData();
}

/* =========================================================
   SETTINGS
   ========================================================= */
function renderSettings() {
  const entries = Object.entries(DB.settings || {});
  document.getElementById("setTableBody").innerHTML = entries.map(([k, v]) => `
    <tr>
      <td><b>${k}</b></td><td style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${v}</td>
      <td><button class="btn btn-emerald" onclick="document.getElementById('setKey').value='${k}';document.getElementById('setVal').value='${String(v).replace(/'/g,'')}';">Edit</button></td>
    </tr>`).join("");
}

async function saveSetting() {
  const key = document.getElementById("setKey").value.trim();
  const value = document.getElementById("setVal").value.trim();
  if (!key) return alert("Enter Key");
  await api("saveSetting", { key, value });
  alert("Setting Saved!");
  loadAllData();
}