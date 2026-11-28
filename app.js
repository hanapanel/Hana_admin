const API_URL = "https://script.google.com/macros/s/AKfycbwUrL-5C1qRK90pleKR1PbS4yIFQzDCTJ1OkDePiabyOdvg51T0bplFAQjLtWcIgEpm/exec";

let DB = { users: [], modules: [], logs: [], settings: {} };
let currentUserFilter = "all";
let currentGenericCat = "CoinSeller";

/* =========================================================
   API HELPER
   ========================================================= */
async function api(action, params = {}) {
  const qs = new URLSearchParams({ action, ...params }).toString();
  const res = await fetch(`${API_URL}?${qs}`);
  return await res.json();
}

/* =========================================================
   LOGIN / LOGOUT & SIDEBAR
   ========================================================= */
window.addEventListener("DOMContentLoaded", () => {
  if (localStorage.getItem("hana_admin_logged") === "1") {
    document.getElementById("loginOverlay").style.display = "none";
    loadAllData();
  }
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
   LOAD FULL DASHBOARD DATA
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
    if (setRes.status === "success") {
      DB.settings = setRes.settings || {};
    }
    renderUsers();
    renderGifts();
    renderThemes();
    renderBanners();
    renderStore();
    renderEngagement();
    renderPlans();
    renderGeneric();
    renderSettings();
  } catch (e) {
    console.error("Failed to load dashboard:", e);
  }
}

/* =========================================================
   1. USERS MANAGEMENT (LIVE 1000120+ IDs)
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
      <td><img src="${u.image || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(u.name)}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;"></td>
      <td><b>${u.name}</b><br><small style="color:#94a3b8;">${u.userType || 'Real'}</small></td>
      <td><b>${u.uid}</b></td>
      <td>${u.gender || 'Male'}</td>
      <td>🪙 ${Number(u.coins || 0).toLocaleString()}</td>
      <td>Lv.${u.level || 1}</td>
      <td><span style="color:${u.status === 'Active' ? '#10b981' : '#ef4444'};font-weight:bold;">${u.status}</span></td>
      <td>
        <button class="btn btn-primary" onclick="adjustUserCoins('${u.uid}')">±Coins</button>
        <button class="btn" style="background:#f59e0b;color:#fff;" onclick="toggleUserStatus('${u.uid}', '${u.status}')">${u.status === 'Active' ? 'Ban' : 'Unban'}</button>
        <button class="btn" style="background:#ef4444;color:#fff;" onclick="removeUser('${u.uid}')">Del</button>
      </td>
    </tr>
  `).join("") || `<tr><td colspan="8" style="text-align:center;color:#94a3b8;">No users found</td></tr>`;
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

async function adjustUserCoins(uid) {
  const amt = prompt("Add/Deduct Coins (e.g. 5000 or -1000):");
  if (!amt || isNaN(Number(amt))) return;
  const res = await api("updateCoins", { uid, amount: amt });
  if (res.status === "success") loadAllData();
  else alert(res.message || "Error updating coins");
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
   2. GIFTS, THEMES, BANNERS, STORE, ENGAGEMENT, PLANS, GENERIC
   ========================================================= */
function renderGifts() {
  const list = DB.modules.filter(m => m.category === "Gift");
  document.getElementById("giftTableBody").innerHTML = list.map(m => `
    <tr>
      <td><img src="${m.mediaUrl}" style="width:34px;height:34px;object-fit:contain;"></td>
      <td>${m.subCategory}</td><td><b>${m.title}</b></td><td>🪙 ${m.price}</td>
      <td><button class="btn" style="background:#ef4444;color:#fff;" onclick="delModule('${m.id}')">Delete</button></td>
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

function renderThemes() {
  const list = DB.modules.filter(m => m.category === "Theme");
  document.getElementById("themeTableBody").innerHTML = list.map(m => `
    <tr>
      <td><img src="${m.mediaUrl}" style="width:48px;height:32px;object-fit:cover;border-radius:4px;"></td>
      <td><b>${m.title}</b></td><td>🪙 ${m.price}</td>
      <td><button class="btn" style="background:#ef4444;color:#fff;" onclick="delModule('${m.id}')">Delete</button></td>
    </tr>`).join("");
}

async function saveTheme() {
  await api("addModule", {
    category: "Theme",
    title: document.getElementById("tName").value,
    mediaUrl: document.getElementById("tImg").value,
    price: document.getElementById("tPrice").value
  });
  loadAllData();
}

function renderBanners() {
  const list = DB.modules.filter(m => m.category === "Banner");
  document.getElementById("bannerTableBody").innerHTML = list.map(m => `
    <tr>
      <td><img src="${m.mediaUrl}" style="width:64px;height:32px;object-fit:cover;border-radius:4px;"></td>
      <td><b>${m.title}</b></td><td>${m.details}</td>
      <td><button class="btn" style="background:#ef4444;color:#fff;" onclick="delModule('${m.id}')">Delete</button></td>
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

function renderStore() {
  const list = DB.modules.filter(m => m.category === "Store");
  document.getElementById("storeTableBody").innerHTML = list.map(m => `
    <tr>
      <td><img src="${m.mediaUrl}" style="width:36px;height:36px;object-fit:contain;"></td>
      <td>${m.subCategory}</td><td><b>${m.title}</b></td><td>🪙 ${m.price}</td>
      <td><button class="btn" style="background:#ef4444;color:#fff;" onclick="delModule('${m.id}')">Delete</button></td>
    </tr>`).join("");
}

async function saveStore() {
  await api("addModule", {
    category: "Store",
    subCategory: document.getElementById("sType").value,
    title: document.getElementById("sName").value,
    mediaUrl: document.getElementById("sImg").value,
    details: document.getElementById("sSvga").value,
    price: document.getElementById("sPrice").value
  });
  loadAllData();
}

function renderEngagement() {
  const list = DB.modules.filter(m => m.category === "Engagement");
  document.getElementById("engTableBody").innerHTML = list.map(m => `
    <tr>
      <td>${m.subCategory}</td><td>${m.title}</td>
      <td><button class="btn" style="background:#ef4444;color:#fff;" onclick="delModule('${m.id}')">Delete</button></td>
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

function renderPlans() {
  const list = DB.modules.filter(m => m.category === "CoinPlan");
  document.getElementById("planTableBody").innerHTML = list.map(m => `
    <tr>
      <td>🪙 ${m.title}</td><td>₹ ${m.price}</td><td>+${m.bonus}</td>
      <td><button class="btn" style="background:#ef4444;color:#fff;" onclick="delModule('${m.id}')">Delete</button></td>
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

function renderGeneric() {
  const list = DB.modules.filter(m => m.category === currentGenericCat);
  document.getElementById("genTableBody").innerHTML = list.map(m => `
    <tr>
      <td>${m.id}</td><td>${m.category}</td><td><b>${m.title}</b></td><td>${m.details}</td>
      <td><button class="btn" style="background:#ef4444;color:#fff;" onclick="delModule('${m.id}')">Delete</button></td>
    </tr>`).join("") || `<tr><td colspan="5" style="text-align:center;color:#94a3b8;">No records yet</td></tr>`;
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
   3. SETTINGS (AdminUser, AdminPass, last_uid)
   ========================================================= */
function renderSettings() {
  const entries = Object.entries(DB.settings || {});
  document.getElementById("setTableBody").innerHTML = entries.map(([k, v]) => `
    <tr>
      <td><b>${k}</b></td><td>${v}</td>
      <td><button class="btn btn-primary" onclick="document.getElementById('setKey').value='${k}';document.getElementById('setVal').value='${v}';">Edit</button></td>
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
