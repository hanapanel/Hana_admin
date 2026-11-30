/* =========================================================
   SUPABASE v2 REALTIME CLOUD CLIENT
   ========================================================= */
const SUPABASE_URL = "https://sdulmeqdjipjxlawkgnl.supabase.co";
const SUPABASE_KEY = "sb_publishable_Ps7VsQRaaAEUJ7JM033KDQ_fwTXICbX";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let DB = { users: [], rooms: [], modules: [], logs: [], settings: {} };
let currentUserFilter = "all";
let currentGenericCat = "CoinSeller";
let inspectedUser = null;
let realtimeBound = false;

const DEFAULT_SVIP_RATES = {
  SVIP1: 5000,
  SVIP2: 15000,
  SVIP3: 40000,
  SVIP4: 100000,
  SVIP5: 250000,
  SVIP6: 600000,
  SVIP7: 1500000,
  SVIP8: 4000000,
  SVIP9: 10000000
};

/* =========================================================
   HELPERS: SAFE JSON PARSE & ROW MAPPERS
   ========================================================= */
function parseMeta(str) {
  if (!str) return {};
  try {
    const o = JSON.parse(str);
    return (o && typeof o === "object") ? o : { details: str };
  } catch (e) {
    return { details: str };
  }
}

function detectAuthProvider(r) {
  const raw = String(
    r.auth_provider || r.login_type || r.register_type || r.provider || r.email || r.phone || ""
  ).trim();
  const low = raw.toLowerCase();
  if (low.includes("gmail") || low.includes("google") || raw.includes("@")) {
    return r.email ? `Gmail (${r.email})` : "Gmail";
  }
  if (low.includes("phone") || low.includes("mobile") || low.includes("sms") || /^\+?\d{7,15}$/.test(raw)) {
    return r.phone ? `Phone (${r.phone})` : "Phone Number";
  }
  return raw || "Phone Number";
}

function mapUserRow(r) {
  const extra = parseMeta(r.metadata || r.device_info || "");
  const phoneModel = r.device_model || r.phone_model || r.model || extra.device_model || extra.phone_model || "Unknown Device";
  const ipAddress = r.ip_address || r.last_ip || r.ip || extra.ip_address || extra.ip || "0.0.0.0";
  const country = r.country || r.region || extra.country || "India";
  const authMethod = detectAuthProvider(r);

  return {
    uid: Number(r.user_id),
    user_id: Number(r.user_id),
    name: r.name || "User",
    image: r.avatar || "",
    gender: r.gender || "Male",
    coins: Number(r.coins || 0),
    diamonds: Number(r.diamonds || 0),
    silverBeans: Number(r.silver_beans || 0),
    svip: Number(r.svip_level || 0),
    svipPoints: Number(r.svip_points || 0),
    wealthLevel: Number(r.wealth_level || 1),
    charmLevel: Number(r.charm_level || 1),
    level: Number(r.wealth_level || 1),
    familyId: r.family_id || null,
    wornBadges: Array.isArray(r.worn_badges) ? r.worn_badges : [],
    deviceModel: phoneModel,
    ipAddress: ipAddress,
    authMethod: authMethod,
    country: country,
    is_banned: Boolean(r.is_banned),
    status: r.is_banned ? "Banned" : "Active",
    userType: "Real",
    created_at: r.created_at || ""
  };
}

function mapContentRow(row) {
  const t = row.type || "";
  const meta = parseMeta(row.action_link);

  if (t === "banner") {
    return {
      id: row.id,
      category: "Banner",
      subCategory: "Banner",
      title: row.title || "",
      mediaUrl: row.image_url || "",
      details: meta.details !== undefined ? meta.details : (row.action_link || "home"),
      is_active: row.is_active !== false
    };
  }
  if (t === "broadcast") {
    return {
      id: row.id,
      category: "Engagement",
      subCategory: "Broadcast",
      title: row.title || "",
      mediaUrl: row.image_url || "",
      details: row.action_link || "",
      is_active: row.is_active !== false
    };
  }
  if (t.startsWith("module:")) {
    const cat = t.slice(7);
    return {
      id: row.id,
      category: cat,
      subCategory: meta.subCategory || "",
      tier: meta.tier || "",
      nameColor: meta.nameColor || "",
      duration: meta.duration || "",
      title: row.title || "",
      mediaUrl: row.image_url || "",
      price: meta.price || "0",
      bonus: meta.bonus || "0",
      details: meta.details || "",
      is_active: row.is_active !== false
    };
  }
  return {
    id: row.id,
    category: t || "Other",
    subCategory: meta.subCategory || "",
    tier: meta.tier || "",
    nameColor: meta.nameColor || "",
    duration: meta.duration || "",
    title: row.title || "",
    mediaUrl: row.image_url || "",
    price: meta.price || "0",
    details: meta.details || row.action_link || "",
    is_active: row.is_active !== false
  };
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
    bindRealtime();
  }
  attachImagePicker("bFile", "bImg", "bPreview", 850);
  attachImagePicker("tFile", "tImg", "tPreview", 480);
  attachImagePicker("gFile", "gIcon", "gPreview", 220);
  attachImagePicker("sFile", "sImg", "sPreview", 220);
  attachImagePicker("svipFile", "svipPerkImg", "svipPreview", 220);
  attachImagePicker("csFile", "csImg", "csPreview", 220);
});

async function checkLogin() {
  const u = document.getElementById("adminUser").value.trim();
  const p = document.getElementById("adminPass").value.trim();
  const errEl = document.getElementById("loginErr");
  errEl.style.display = "none";

  try {
    const { data, error } = await sb
      .from("admin_content")
      .select("title, action_link")
      .eq("type", "setting")
      .in("title", ["AdminUser", "AdminPass"]);

    if (error) throw error;

    let validUser = "admin";
    let validPass = "hana123";
    (data || []).forEach(row => {
      if (row.title === "AdminUser" && row.action_link) validUser = row.action_link;
      if (row.title === "AdminPass" && row.action_link) validPass = row.action_link;
    });

    if (u === validUser && p === validPass) {
      localStorage.setItem("hana_admin_logged", "1");
      document.getElementById("loginOverlay").style.display = "none";
      await loadAllData();
      bindRealtime();
    } else {
      errEl.style.display = "block";
    }
  } catch (e) {
    alert("Supabase Connection Error: " + e.message);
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
  } else if (secId === "svip") {
    renderSvipManager();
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
   SUPABASE REALTIME SUBSCRIPTIONS
   ========================================================= */
function bindRealtime() {
  if (realtimeBound) return;
  realtimeBound = true;

  sb.channel("hana-admin-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "users" }, () => loadAllData())
    .on("postgres_changes", { event: "*", schema: "public", table: "admin_content" }, () => loadAllData())
    .on("postgres_changes", { event: "*", schema: "public", table: "rooms" }, () => loadAllData())
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "gift_logs" }, () => loadAllData())
    .subscribe();
}

/* =========================================================
   LOAD DATA FROM SUPABASE TABLES
   ========================================================= */
async function loadAllData() {
  try {
    const [uRes, cRes, rRes, gRes] = await Promise.all([
      sb.from("users").select("*").order("created_at", { ascending: false }),
      sb.from("admin_content").select("*").order("created_at", { ascending: false }),
      sb.from("rooms").select("*").order("online_count", { ascending: false }),
      sb.from("gift_logs").select("*").order("created_at", { ascending: false }).limit(100)
    ]);

    if (uRes.error) throw uRes.error;
    if (cRes.error) throw cRes.error;

    DB.users = (uRes.data || []).map(mapUserRow);
    DB.rooms = rRes.data || [];
    DB.logs = gRes.data || [];

    const allContent = cRes.data || [];
    DB.settings = {};
    DB.modules = [];

    allContent.forEach(row => {
      if (row.type === "setting") {
        DB.settings[row.title] = row.action_link || "";
      } else {
        DB.modules.push(mapContentRow(row));
      }
    });

    const totalUsers = DB.users.length;
    const maleCount = DB.users.filter(u => (u.gender || "").toLowerCase() === "male").length;
    const femaleCount = DB.users.filter(u => (u.gender || "").toLowerCase() === "female").length;
    const activeCount = DB.users.filter(u => !u.is_banned).length;

    document.getElementById("statTotal").textContent = totalUsers;
    document.getElementById("statMale").textContent = maleCount;
    document.getElementById("statFemale").textContent = femaleCount;
    document.getElementById("statActive").textContent = activeCount;

    renderUsers();
    renderSvipManager();
    renderGifts();
    renderThemes();
    renderBanners();
    renderStore();
    renderEngagement();
    renderPlans();
    renderSellers();
    renderGeneric();
    renderSettings();

    if (inspectedUser) {
      const fresh = DB.users.find(x => String(x.uid) === String(inspectedUser.uid));
      if (fresh) renderInspectorCard(fresh);
    }
  } catch (e) {
    console.error("Failed to load Supabase dashboard:", e);
  }
}

async function refreshAll() {
  await loadAllData();
  alert("Data synced from Supabase Realtime Cloud ✅");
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
    if (currentUserFilter === "Banned" && !u.is_banned) return false;
    if (currentUserFilter === "Blacklist" && !u.is_banned) return false;
    if (g && u.gender !== g) return false;
    if (st && u.status !== st) return false;
    if (q) {
      const hay = `${u.name} ${u.uid} ${u.country} ${u.deviceModel} ${u.ipAddress} ${u.authMethod}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sort === "desc") list.sort((a, b) => Number(b.coins) - Number(a.coins));
  if (sort === "asc") list.sort((a, b) => Number(a.coins) - Number(b.coins));

  const tb = document.getElementById("userTableBody");
  tb.innerHTML = list.map(u => `
    <tr>
      <td><img src="${u.image || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(u.name)}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;border:2px solid rgba(0,245,155,0.5);"></td>
      <td><b>${u.name}</b><br><small style="color:#7a8f88;">SVIP ${u.svip} • ${u.gender || 'Male'}</small></td>
      <td><b>${u.uid}</b></td>
      <td>${u.country}<br><small style="color:#7a8f88;">${u.authMethod}</small></td>
      <td><small>${u.deviceModel}<br>IP: ${u.ipAddress}</small></td>
      <td>🪙 ${Number(u.coins || 0).toLocaleString()}<br><small style="color:#38BDF8;">💎 ${Number(u.diamonds || 0).toLocaleString()}</small></td>
      <td><span style="color:${!u.is_banned ? '#00F59B' : '#FF3B3B'};font-weight:bold;">${u.status}</span></td>
      <td>
        <button class="btn btn-emerald" onclick="inspectUser('${u.uid}')">🔍 Inspect</button>
        <button class="btn btn-warn" onclick="toggleUserStatus('${u.uid}', ${u.is_banned})">${!u.is_banned ? 'Ban' : 'Unban'}</button>
        <button class="btn btn-danger" onclick="removeUser('${u.uid}')">Del</button>
      </td>
    </tr>
  `).join("") || `<tr><td colspan="8" style="text-align:center;color:#7a8f88;">No users found</td></tr>`;
}

async function addNewUserPrompt() {
  const name = prompt("Enter User Name:");
  if (!name) return;
  const gender = prompt("Gender (Male / Female):", "Male") || "Male";
  const coins = Number(prompt("Starting Coins:", "5000") || "5000");
  const country = prompt("Country:", "India") || "India";
  const authMethod = prompt("Account Method (Phone Number / Gmail):", "Phone Number") || "Phone Number";
  const deviceModel = prompt("Phone Model:", "Android Device") || "Android Device";

  const maxUid = DB.users.reduce((mx, u) => Math.max(mx, Number(u.uid || 0)), 1000120);
  const nextUid = maxUid + 1;

  const { error } = await sb.from("users").insert([{
    user_id: nextUid,
    name: name.trim(),
    gender: gender.trim(),
    coins: isNaN(coins) ? 5000 : coins,
    diamonds: 0,
    silver_beans: 500,
    svip_level: 0,
    svip_points: 0,
    wealth_level: 1,
    charm_level: 1,
    worn_badges: [],
    is_banned: false,
    metadata: JSON.stringify({ country, auth_provider: authMethod, device_model: deviceModel })
  }]);

  if (error) return alert("Create user failed: " + error.message);
  alert("User Created in Supabase! Live ID: " + nextUid);
  loadAllData();
}

async function toggleUserStatus(uid, currentlyBanned) {
  const { error } = await sb
    .from("users")
    .update({ is_banned: !currentlyBanned })
    .eq("user_id", Number(uid));
  if (error) return alert("Update failed: " + error.message);
  loadAllData();
}

async function removeUser(uid) {
  if (!confirm("Delete User ID " + uid + "?")) return;
  const { error } = await sb.from("users").delete().eq("user_id", Number(uid));
  if (error) return alert("Delete failed: " + error.message);
  if (inspectedUser && String(inspectedUser.uid) === String(uid)) {
    inspectedUser = null;
    document.getElementById("inspectorCard").style.display = "none";
  }
  loadAllData();
}

/* =========================================================
   INSTANT USER ID INSPECTOR & BALANCE CONTROL
   ========================================================= */
async function searchInspector() {
  const q = document.getElementById("inspectSearch").value.trim();
  if (!q) return alert("Enter User ID, Name, Country, IP or Phone Model");

  if (/^\d+$/.test(q)) {
    const { data, error } = await sb
      .from("users")
      .select("*")
      .eq("user_id", Number(q))
      .single();
    if (!error && data) {
      renderInspectorCard(mapUserRow(data));
      return;
    }
  }

  const low = q.toLowerCase();
  let u = DB.users.find(x => String(x.name).toLowerCase() === low || String(x.uid) === q);
  if (!u) {
    u = DB.users.find(x =>
      `${x.name} ${x.uid} ${x.country} ${x.deviceModel} ${x.ipAddress} ${x.authMethod}`.toLowerCase().includes(low)
    );
  }
  if (!u) return alert("User not found");
  inspectUser(u.uid);
}

async function inspectUser(uid) {
  const { data, error } = await sb
    .from("users")
    .select("*")
    .eq("user_id", Number(uid))
    .single();
  if (error || !data) return alert("User not found");
  renderInspectorCard(mapUserRow(data));
}

function renderInspectorCard(u) {
  inspectedUser = u;
  const card = document.getElementById("inspectorCard");
  card.style.display = "block";

  const img = u.image || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(u.name);
  document.getElementById("insDp").src = img;
  document.getElementById("insName").textContent = u.name;
  document.getElementById("insId").textContent = "ID: " + u.uid;

  const statusEl = document.getElementById("insStatus");
  statusEl.textContent = u.status || "Active";
  statusEl.className = "pill " + (u.is_banned ? "pill-banned" : "pill-active");

  document.getElementById("insSvip").textContent = "SVIP " + (u.svip || 0);
  document.getElementById("insGender").textContent = u.gender || "Male";
  document.getElementById("insWealth").textContent = "Wealth Lv." + (u.wealthLevel || 1);
  document.getElementById("insCharm").textContent = "Charm Lv." + (u.charmLevel || 1);

  document.getElementById("insPhoneModel").textContent = "📱 Model: " + (u.deviceModel || "Unknown");
  document.getElementById("insIpAddr").textContent = "🌐 IP: " + (u.ipAddress || "0.0.0.0");
  document.getElementById("insAuthType").textContent = "🔐 Account: " + (u.authMethod || "Phone Number");
  document.getElementById("insCountry").textContent = "🌍 Country: " + (u.country || "India");

  document.getElementById("insGold").textContent = "🪙 " + Number(u.coins || 0).toLocaleString();
  document.getElementById("insDiamond").textContent = "💎 " + Number(u.diamonds || 0).toLocaleString();
  document.getElementById("insBeans").textContent = "🌱 " + Number(u.silverBeans || 0).toLocaleString();

  card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function updateInspectedFields(patch) {
  if (!inspectedUser) return;
  const { error } = await sb
    .from("users")
    .update(patch)
    .eq("user_id", Number(inspectedUser.uid));
  if (error) return alert("Supabase Update Error: " + error.message);
  await loadAllData();
  await inspectUser(inspectedUser.uid);
}

async function insAdjustCoins(mode = "add") {
  if (!inspectedUser) return;
  const label = mode === "deduct" ? "Enter Coins to DEDUCT (ghatane ke liye):" : "Enter Coins to ADD (badhane ke liye):";
  const raw = prompt(label, "1000");
  if (raw === null || raw.trim() === "" || isNaN(Number(raw))) return;
  const amt = Math.abs(Number(raw));
  const cur = Number(inspectedUser.coins || 0);
  const next = mode === "deduct" ? Math.max(0, cur - amt) : cur + amt;
  await updateInspectedFields({ coins: next });
}

async function insAdjustDiamonds(mode = "add") {
  if (!inspectedUser) return;
  const label = mode === "deduct" ? "Enter Diamonds to DEDUCT (ghatane ke liye):" : "Enter Diamonds to ADD (badhane ke liye):";
  const raw = prompt(label, "500");
  if (raw === null || raw.trim() === "" || isNaN(Number(raw))) return;
  const amt = Math.abs(Number(raw));
  const cur = Number(inspectedUser.diamonds || 0);
  const next = mode === "deduct" ? Math.max(0, cur - amt) : cur + amt;
  await updateInspectedFields({ diamonds: next });
}

async function insBeans() {
  if (!inspectedUser) return;
  const amt = prompt("Add/Deduct Silver Beans (e.g. 500 or -200):");
  if (amt === null || amt.trim() === "" || isNaN(Number(amt))) return;
  const next = Math.max(0, Number(inspectedUser.silverBeans || 0) + Number(amt));
  await updateInspectedFields({ silver_beans: next });
}

async function insResetDP() {
  if (!inspectedUser || !confirm("Reset DP to default avatar?")) return;
  await updateInspectedFields({ avatar: "" });
}

async function insEditName() {
  if (!inspectedUser) return;
  const newName = prompt("Enter new name:", inspectedUser.name);
  if (!newName) return;
  await updateInspectedFields({ name: newName.trim() });
}

async function insSetSvip() {
  if (!inspectedUser) return;
  const tier = prompt("Set SVIP Tier (0-9):", inspectedUser.svip || "1");
  if (tier === null || tier.trim() === "" || isNaN(Number(tier))) return;
  const lvl = Math.max(0, Math.min(9, parseInt(tier, 10)));
  await updateInspectedFields({ svip_level: lvl });
}

async function insToggleBan() {
  if (!inspectedUser) return;
  await updateInspectedFields({ is_banned: !inspectedUser.is_banned });
}

async function insToggleBlacklist() {
  if (!inspectedUser) return;
  await updateInspectedFields({ is_banned: !inspectedUser.is_banned });
}

/* =========================================================
   ADMIN CONTENT CRUD HELPERS (admin_content table)
   ========================================================= */
async function insertModuleRow(category, payload = {}) {
  const {
    title = "",
    mediaUrl = "",
    subCategory = "",
    tier = "",
    nameColor = "",
    duration = "",
    price = "0",
    bonus = "0",
    details = ""
  } = payload;

  const meta = JSON.stringify({ subCategory, tier, nameColor, duration, price, bonus, details });
  const { error } = await sb.from("admin_content").insert([{
    type: "module:" + category,
    title,
    image_url: mediaUrl,
    action_link: meta,
    is_active: true
  }]);
  if (error) return alert("Save failed: " + error.message);
  loadAllData();
}

async function updateModulePrice(id, currentPrice) {
  const nextPrice = prompt("Enter New Rate / Coin Price:", String(currentPrice || "0"));
  if (nextPrice === null || nextPrice.trim() === "" || isNaN(Number(nextPrice))) return;

  const item = DB.modules.find(m => String(m.id) === String(id));
  if (!item) return;

  const updatedMeta = JSON.stringify({
    subCategory: item.subCategory || "",
    tier: item.tier || "",
    nameColor: item.nameColor || "",
    duration: item.duration || "",
    price: String(Math.max(0, Number(nextPrice))),
    bonus: item.bonus || "0",
    details: item.details || ""
  });

  const { error } = await sb
    .from("admin_content")
    .update({ action_link: updatedMeta })
    .eq("id", id);

  if (error) return alert("Rate update failed: " + error.message);
  loadAllData();
}

async function toggleContentActive(id, currentActive) {
  const { error } = await sb
    .from("admin_content")
    .update({ is_active: !currentActive })
    .eq("id", id);
  if (error) return alert("Toggle failed: " + error.message);
  loadAllData();
}

async function delModule(id) {
  if (!confirm("Delete this item?")) return;
  const { error } = await sb.from("admin_content").delete().eq("id", id);
  if (error) return alert("Delete failed: " + error.message);
  loadAllData();
}

/* =========================================================
   SVIP 1-9 FULL CONTROL & STORE
   ========================================================= */
function getSvipRate(tierKey) {
  const settingVal = DB.settings["SVIP_RATE_" + tierKey];
  if (settingVal !== undefined && settingVal !== "" && !isNaN(Number(settingVal))) {
    return Number(settingVal);
  }
  return DEFAULT_SVIP_RATES[tierKey] || 0;
}

async function updateSvipTierRate(tierKey) {
  const cur = getSvipRate(tierKey);
  const next = prompt(`Enter new rate (Coins) for ${tierKey}:`, String(cur));
  if (next === null || next.trim() === "" || isNaN(Number(next))) return;
  const cleanVal = String(Math.max(0, Number(next)));
  const key = "SVIP_RATE_" + tierKey;

  await sb.from("admin_content").delete().eq("type", "setting").eq("title", key);
  const { error } = await sb.from("admin_content").insert([{
    type: "setting",
    title: key,
    image_url: "",
    action_link: cleanVal,
    is_active: true
  }]);
  if (error) return alert("SVIP rate update failed: " + error.message);
  loadAllData();
}

async function saveSvipItem() {
  const tier = document.getElementById("svipTierSelect").value;
  const perkType = document.getElementById("svipPerkType").value;
  const title = document.getElementById("svipPerkName").value.trim();
  const price = document.getElementById("svipPerkPrice").value.trim() || String(getSvipRate(tier));
  const duration = document.getElementById("svipPerkDays").value.trim() || "30";
  const nameColor = document.getElementById("svipNameColor").value.trim() || "#FF6B00";
  const mediaUrl = document.getElementById("svipPerkImg").value.trim();

  if (!title) return alert("Enter SVIP Perk / Item Name");

  await insertModuleRow("SvipPerk", {
    title,
    tier,
    subCategory: perkType,
    nameColor,
    duration,
    price,
    mediaUrl,
    details: `${tier} • ${perkType} • ${duration}d`
  });

  if (["AvatarFrame", "ChatBubble", "ColourfulName", "TagBadge", "ProfileCard", "EntryRide"].includes(perkType)) {
    await insertModuleRow("Store", {
      title: `[${tier}] ${title}`,
      subCategory: perkType,
      nameColor,
      duration,
      price,
      mediaUrl,
      details: duration
    });
  }
}

function renderSvipManager() {
  const rateTb = document.getElementById("svipRateTableBody");
  const itemsTb = document.getElementById("svipItemsTableBody");
  if (!rateTb || !itemsTb) return;

  const perks = DB.modules.filter(m => m.category === "SvipPerk");

  rateTb.innerHTML = Object.keys(DEFAULT_SVIP_RATES).map(tierKey => {
    const rate = getSvipRate(tierKey);
    const tierPerks = perks.filter(p => p.tier === tierKey).map(p => `${p.subCategory}: ${p.title}`);
    return `
      <tr>
        <td><b>${tierKey}</b></td>
        <td>🪙 ${rate.toLocaleString()}</td>
        <td>${tierPerks.length ? tierPerks.join(", ") : "Avatar Frame, Colourful Name, Tag, Profile Card, Text Bubble"}</td>
        <td><button class="btn btn-primary" onclick="updateSvipTierRate('${tierKey}')">✏️ Change Rate</button></td>
      </tr>
    `;
  }).join("");

  itemsTb.innerHTML = perks.map(m => {
    const colorBadge = m.subCategory === "ColourfulName" && m.nameColor
      ? `<span style="color:${m.nameColor};font-weight:bold;">${m.nameColor}</span>`
      : `${m.duration || 30} Days`;

    return `
      <tr>
        <td><img src="${m.mediaUrl || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(m.subCategory || 'SVIP')}" style="width:36px;height:36px;object-fit:contain;border-radius:6px;"></td>
        <td><b>${m.tier || 'SVIP1'}</b></td>
        <td>${m.subCategory || 'Perk'}</td>
        <td><b style="color:${m.subCategory === 'ColourfulName' ? (m.nameColor || '#00F59B') : '#fff'};">${m.title}</b></td>
        <td>${colorBadge}</td>
        <td>🪙 ${Number(m.price || 0).toLocaleString()}</td>
        <td><span style="color:${m.is_active ? '#00F59B' : '#FF3B3B'};">${m.is_active ? 'Active' : 'Paused'}</span></td>
        <td>
          <button class="btn btn-emerald" onclick="updateModulePrice(${m.id}, '${m.price || 0}')">💲 Rate</button>
          <button class="btn btn-warn" onclick="toggleContentActive(${m.id}, ${m.is_active})">${m.is_active ? 'Pause' : 'Enable'}</button>
          <button class="btn btn-danger" onclick="delModule(${m.id})">Del</button>
        </td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="8" style="text-align:center;color:#7a8f88;">No SVIP perks added yet</td></tr>`;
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
      <td>
        <button class="btn btn-emerald" onclick="updateModulePrice(${m.id}, '${m.price || 0}')">Rate</button>
        <button class="btn btn-danger" onclick="delModule(${m.id})">Delete</button>
      </td>
    </tr>`).join("");
}

async function saveGift() {
  await insertModuleRow("Gift", {
    subCategory: document.getElementById("gCat").value,
    title: document.getElementById("gName").value,
    price: document.getElementById("gPrice").value,
    mediaUrl: document.getElementById("gIcon").value,
    details: document.getElementById("gSvga").value
  });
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
      <td>
        <button class="btn btn-emerald" onclick="updateModulePrice(${m.id}, '${m.price || 0}')">Rate</button>
        <button class="btn btn-danger" onclick="delModule(${m.id})">Delete</button>
      </td>
    </tr>`).join("");
}

async function saveTheme() {
  await insertModuleRow("Theme", {
    subCategory: document.getElementById("tSub").value,
    title: document.getElementById("tName").value,
    mediaUrl: document.getElementById("tImg").value,
    price: document.getElementById("tPrice").value
  });
}

/* =========================================================
   BANNERS
   ========================================================= */
function renderBanners() {
  const list = DB.modules.filter(m => m.category === "Banner");
  document.getElementById("bannerTableBody").innerHTML = list.map(m => `
    <tr>
      <td><img src="${m.mediaUrl}" style="width:80px;height:32px;object-fit:cover;border-radius:6px;"></td>
      <td><b>${m.title}</b><br><small style="color:${m.is_active ? '#00F59B' : '#FF3B3B'};">${m.is_active ? 'Active' : 'Paused'}</small></td>
      <td>${m.details}</td>
      <td>
        <button class="btn btn-emerald" onclick="toggleContentActive(${m.id}, ${m.is_active})">${m.is_active ? 'Pause' : 'Enable'}</button>
        <button class="btn btn-danger" onclick="delModule(${m.id})">Delete</button>
      </td>
    </tr>`).join("");
}

async function saveBanner() {
  const title = document.getElementById("bTitle").value.trim();
  const image_url = document.getElementById("bImg").value.trim();
  const action_link = document.getElementById("bLink").value;
  if (!image_url) return alert("Please pick or enter a Banner Image URL");

  const { error } = await sb.from("admin_content").insert([{
    type: "banner",
    title: title || "Hana Banner",
    image_url,
    action_link,
    is_active: true
  }]);
  if (error) return alert("Banner save failed: " + error.message);
  loadAllData();
}

/* =========================================================
   STORE (Add / Remove / Change Rate)
   ========================================================= */
function renderStore() {
  const list = DB.modules.filter(m => m.category === "Store");
  document.getElementById("storeTableBody").innerHTML = list.map(m => `
    <tr>
      <td><img src="${m.mediaUrl || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(m.title || 'Item')}" style="width:36px;height:36px;object-fit:contain;border-radius:6px;"></td>
      <td>${m.subCategory}</td>
      <td><b>${m.title}</b></td>
      <td>🪙 ${Number(m.price || 0).toLocaleString()}</td>
      <td>${m.details || m.duration || '-'} Days</td>
      <td>
        <button class="btn btn-emerald" onclick="updateModulePrice(${m.id}, '${m.price || 0}')">💲 Rate</button>
        <button class="btn btn-danger" onclick="delModule(${m.id})">Delete</button>
      </td>
    </tr>`).join("");
}

async function saveStore() {
  await insertModuleRow("Store", {
    subCategory: document.getElementById("sType").value,
    title: document.getElementById("sName").value,
    mediaUrl: document.getElementById("sImg").value,
    duration: document.getElementById("sDuration").value,
    details: document.getElementById("sDuration").value,
    price: document.getElementById("sPrice").value
  });
}

/* =========================================================
   COIN SELLERS
   ========================================================= */
function renderSellers() {
  const list = DB.modules.filter(m => m.category === "CoinSeller");
  const tb = document.getElementById("sellerTableBody");
  if (!tb) return;

  tb.innerHTML = list.map(m => {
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
      <td><button class="btn btn-danger" onclick="delModule(${m.id})">Delete</button></td>
    </tr>`;
  }).join("") || `<tr><td colspan="7" style="text-align:center;color:#7a8f88;">No sellers found</td></tr>`;
}

async function saveSeller() {
  await insertModuleRow("CoinSeller", {
    title: document.getElementById("csName").value,
    subCategory: document.getElementById("csSid").value,
    mediaUrl: document.getElementById("csImg").value,
    details: document.getElementById("csCountry").value + " | " + document.getElementById("csWhatsapp").value,
    price: document.getElementById("csOrders").value
  });
}

/* =========================================================
   ENGAGEMENT & BROADCAST
   ========================================================= */
function renderEngagement() {
  const list = DB.modules.filter(m => m.category === "Engagement");
  document.getElementById("engTableBody").innerHTML = list.map(m => `
    <tr>
      <td>${m.subCategory}</td>
      <td>${m.title} <small style="color:${m.is_active ? '#00F59B' : '#FF3B3B'};">(${m.is_active ? 'Active' : 'Paused'})</small></td>
      <td>
        <button class="btn btn-emerald" onclick="toggleContentActive(${m.id}, ${m.is_active})">${m.is_active ? 'Pause' : 'Enable'}</button>
        <button class="btn btn-danger" onclick="delModule(${m.id})">Delete</button>
      </td>
    </tr>`).join("");
}

async function saveEngagement() {
  const eType = document.getElementById("eType").value;
  const content = document.getElementById("eContent").value.trim();
  if (!content) return alert("Enter Broadcast or Message text");

  if (eType === "Broadcast") {
    const { error } = await sb.from("admin_content").insert([{
      type: "broadcast",
      title: content,
      image_url: "",
      action_link: "Broadcast",
      is_active: true
    }]);
    if (error) return alert("Broadcast save failed: " + error.message);
    loadAllData();
  } else {
    await insertModuleRow("Engagement", {
      subCategory: eType,
      title: content
    });
  }
}

/* =========================================================
   PLANS
   ========================================================= */
function renderPlans() {
  const list = DB.modules.filter(m => m.category === "CoinPlan");
  document.getElementById("planTableBody").innerHTML = list.map(m => `
    <tr>
      <td>🪙 ${m.title}</td><td>₹ ${m.price}</td><td>+${m.bonus || 0}</td>
      <td>
        <button class="btn btn-emerald" onclick="updateModulePrice(${m.id}, '${m.price || 0}')">Rate</button>
        <button class="btn btn-danger" onclick="delModule(${m.id})">Delete</button>
      </td>
    </tr>`).join("");
}

async function savePlan() {
  await insertModuleRow("CoinPlan", {
    title: document.getElementById("pCoins").value,
    price: document.getElementById("pPrice").value,
    bonus: document.getElementById("pBonus").value
  });
}

/* =========================================================
   GENERIC
   ========================================================= */
function renderGeneric() {
  const list = DB.modules.filter(m => m.category === currentGenericCat);
  document.getElementById("genTableBody").innerHTML = list.map(m => `
    <tr>
      <td>${m.id}</td><td>${m.category}</td><td><b>${m.title}</b></td><td>${m.details}</td>
      <td><button class="btn btn-danger" onclick="delModule(${m.id})">Delete</button></td>
    </tr>`).join("") || `<tr><td colspan="5" style="text-align:center;color:#7a8f88;">No records yet</td></tr>`;
}

async function saveGeneric() {
  await insertModuleRow(currentGenericCat, {
    title: document.getElementById("genTitle").value,
    details: document.getElementById("genValue").value
  });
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

  await sb.from("admin_content").delete().eq("type", "setting").eq("title", key);
  const { error } = await sb.from("admin_content").insert([{
    type: "setting",
    title: key,
    image_url: "",
    action_link: value,
    is_active: true
  }]);
  if (error) return alert("Setting save failed: " + error.message);
  alert("Setting Saved in Supabase!");
  loadAllData();
}
