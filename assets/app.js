/* Dashboard Transaction Banking Retail Region XI
 * Data dimuat dari data/data.enc.json (AES-256-GCM) dan hanya bisa dibuka dengan Kode Login.
 */
(() => {
"use strict";

const POLL_MS = 5 * 60 * 1000;           // cek data baru tiap 5 menit
const BLN = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
const C = { s1:"#2a78d6", s2:"#eb6834", s3:"#1baf7a", s4:"#eda100", prev:"#b9b8b2", text2:"#52514e", grid:"#ecebe7", seq:["#0d366b","#184f95","#256abf","#3987e5","#6da7ec","#9ec5f4","#cde2fb"] };
const AREA_COLOR = {"AREA DENPASAR":C.s1,"AREA KUTA":C.s2,"AREA MATARAM":C.s3,"AREA KUPANG":C.s4};

let D = null, USER = null, VERSION = null, AREA = "";
const charts = {};
const $ = id => document.getElementById(id);

/* ------------------------------------------------------------------ format */
const nf0 = new Intl.NumberFormat("id-ID",{maximumFractionDigits:0});
const fN = v => nf0.format(v || 0);
function fC(v){ // ringkas
  const a = Math.abs(v||0);
  const f = (x,s) => (x).toLocaleString("id-ID",{maximumFractionDigits:2,minimumFractionDigits:x<100?2:1}) + " " + s;
  if (a >= 1e12) return f(v/1e12,"T");
  if (a >= 1e9)  return f(v/1e9,"M");
  if (a >= 1e6)  return f(v/1e6,"Jt");
  return fN(v);
}
const fRp = v => "Rp " + fC(v);
function fShort(v){                 // label ringkas di atas batang: 7,1M · 28,9T · 4,5rb
  const a = Math.abs(v||0), f = (x,u) => x.toLocaleString("id-ID",{maximumFractionDigits:x<10?1:0}) + u;
  if (a >= 1e12) return f(v/1e12,"T"); if (a >= 1e9) return f(v/1e9,"M"); if (a >= 1e6) return f(v/1e6,"Jt"); if (a >= 1e3) return f(v/1e3,"rb");
  return fN(v);
}
const fP = v => (v==null || !isFinite(v)) ? "–" : (v*100).toLocaleString("id-ID",{maximumFractionDigits:1,minimumFractionDigits:1}) + "%";
const gr = (c,p) => p ? c/p - 1 : null;
function grHtml(c,p,label="YoY"){
  const g = gr(c,p); if (g==null) return `<span>${label} –</span>`;
  return `<span class="${g>=0?"up":"down"}">${g>=0?"▲":"▼"} ${fP(Math.abs(g))}</span> ${label}`;
}
const pctCls = p => p==null ? "" : p>=1 ? "pct-good" : p>=.8 ? "pct-mid" : "pct-bad";
const pctHtml = p => `<span class="${pctCls(p)}">${fP(p)}</span>`;
const sum = (arr, f=x=>x) => arr.reduce((s,x)=>s+(+f(x)||0),0);
const esc = s => String(s??"").replace(/[&<>"]/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const title = s => String(s||"").toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());

/* ------------------------------------------------------------------ data terenkripsi */
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function openBox(dk, box){
  const gz = await crypto.subtle.decrypt({name:"AES-GCM", iv:b64(box.iv)}, dk, b64(box.ct));
  return JSON.parse(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
}
let DK = null, DK2 = null, DK3 = null;     // DK: data TBR, DK2: data Pencarian merchant, DK3: data unit ATF (Akuisisi New CIF)
const LIMITED_ROLES = {yokke:"Marketing Yokke", outbranch:"Outbranch", bm:"Branch Manager"};
const ATF_ROLES = {atf:"Admin ATF", user_atf:"Pengguna ATF"};      // hanya data unit ATF
const ROLE_LBL = {user:"Pengguna TBR", user_atf:"Pengguna ATF", outbranch:"Outbranch", bm:"Branch Manager", admin:"Admin TBR", atf:"Admin ATF", ratu:"Admin Ratu", raja:"Super Admin", yokke:"Marketing Yokke"};
const isAdm = () => !!USER && ["admin","ratu","raja"].includes(USER.role);   // Admin Ratu = admin + Meja Kerja; Super Admin = semua fitur
const isRatu = () => !!USER && (USER.role === "ratu" || USER.role === "raja");
const isRaja = () => !!USER && USER.role === "raja";
const isAtf = () => !!USER && USER.role === "atf";
const ATF_JENIS = ["cif","kopra","giro"];                     // data unit ATF (kunci id 3)
const upJenisOk = j => isRatu() || (isAtf() ? ATF_JENIS.includes(j) : isAdm() && !ATF_JENIS.includes(j));   // Admin TBR: data TBR, Admin ATF: data CIF, Raja/Ratu: semua   // akses Meja Kerja   // peran khusus: hanya menu Pencarian merchant
const BOX = {}, BOX_P = {};
function loadBox(name){            // file data terenkripsi tambahan, dimuat saat dibutuhkan
  if (BOX[name]) return Promise.resolve(BOX[name]);
  if (!BOX_P[name]) BOX_P[name] = fetch(`data/${name}.enc.json?t=`+Date.now(),{cache:"no-store"})
    .then(r => { if (!r.ok) throw new Error(`file data/${name}.enc.json tidak ditemukan`); return r.json(); })
    .then(async box => {
      if (name === "cif" || name === "kopra_nsb" || name === "giro_nsb") return openBox(DK3, box);
      const first = ["merchant","lvm"].includes(name) ? DK2 : DK, other = first === DK2 ? DK : DK2;
      try { return await openBox(first, box); }
      catch(e){                                   // file dari update lama bisa memakai kunci yang lain
        if (other) try { return await openBox(other, box); } catch(_){}
        throw new Error(`file data/${name}.enc.json tidak cocok dengan kunci di server. Upload ulang file ini dari folder data.`);
      }
    })
    .then(m => { BOX[name] = m; return m; })
    .catch(e => { delete BOX_P[name]; throw e; });
  return BOX_P[name];
}
async function fetchVersion(){
  try { return await fetch("data/version.json?t="+Date.now(),{cache:"no-store"}).then(r=>r.json()); } catch(e){ return null; }
}

/* ------------------------------------------------------------------ server login (Supabase REST) */
// cadangan bila assets/config.js gagal dimuat (diblokir jaringan, cache lama, dsb.). Hanya alamat project dan anon key publik.
const CFG_DEF = {supabaseUrl:"https://buylnejtpqwwaqjxecxy.supabase.co", supabaseAnonKey:"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1eWxuZWp0cHF3d2FxanhlY3h5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxNzMzMzksImV4cCI6MjExMDc0OTMzOX0.payrxY6R0w-NtSP2tjjGQ39GTEen0dxDnVDvR273wKQ", emailDomain:"users.tbr11.example.com"};
const CFG = Object.assign({}, CFG_DEF, Object.fromEntries(Object.entries(window.TBR_CONFIG || {}).filter(([, v]) => v && !/^(ISI|GANTI|https:\/\/abcdefgh)/i.test(String(v)))));
// cukup alamat dasar project (https://xxxx.supabase.co); buang tambahan seperti /rest/v1/ bila ikut tersalin
const SBU = (() => { try { return new URL(String(CFG.supabaseUrl || "").trim()).origin; } catch(e){ return ""; } })();
const USER_RE = /^[a-z0-9._]{3,30}$/;
const toEmail = u => `${u}@${CFG.emailDomain || "users.tbr11.example.com"}`;
let SESSION = null;
class AuthErr extends Error {}
const JWT_BAD = /jwt|exp"? claim|token (is )?expired|invalid token/i;
const jwtExp = t => { try { return JSON.parse(atob(String(t).split(".")[1].replace(/-/g,"+").replace(/_/g,"/"))).exp * 1000; } catch(e){ return 0; } };
async function freshSession(force){        // perbarui token sebelum habis (laptop tidur / tab lama terbuka)
  if (!SESSION || !SESSION.refresh_token) return;
  if (!force && jwtExp(SESSION.access_token) - Date.now() > 120000) return;
  try { await refreshSession(SESSION.refresh_token); }
  catch(e){ if (e.status === 400 || e.status === 401) throw new AuthErr("Sesi login sudah habis. Muat ulang halaman lalu masuk lagi."); throw e; }
}
async function sb(path, {method="GET", body, auth=true, headers={}, retry=true} = {}){
  if (!SBU || !CFG.supabaseAnonKey) throw new AuthErr("Server login belum diatur. Isi assets/config.js sesuai panduan SETUP_LOGIN.md.");
  if (auth && SESSION && retry) await freshSession();
  const h = {apikey:CFG.supabaseAnonKey, "Content-Type":"application/json", ...headers,
             Authorization:"Bearer " + (auth && SESSION ? SESSION.access_token : CFG.supabaseAnonKey)};
  let r;
  try { r = await fetch(SBU + path, {method, headers:h, body: body ? JSON.stringify(body) : undefined}); }
  catch(e){ throw new AuthErr("Tidak bisa terhubung ke server login. Periksa koneksi internet."); }
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch(e){}
  if (auth && SESSION && retry && (r.status === 401 || (r.status === 400 || r.status === 403) && JWT_BAD.test(t))){
    await freshSession(true); return sb(path, {method, body, auth, headers, retry:false}); }
  if (!r.ok){
    const err = new AuthErr((j && (j.msg || j.message || j.error_description || j.error)) || ("HTTP " + r.status));
    err.status = r.status; err.code = j && (j.error_code || j.code); throw err;
  }
  return j;
}
function setSession(s){
  SESSION = s && s.access_token ? s : null;
  if (SESSION) sessionStorage.setItem("tbr_rt", SESSION.refresh_token); else sessionStorage.removeItem("tbr_rt");
}
let REFRESHING = null;                      // satu proses perbarui token sekaligus
function refreshSession(rt){
  if (!REFRESHING) REFRESHING = sb("/auth/v1/token?grant_type=refresh_token", {method:"POST", auth:false, body:{refresh_token:rt}})
    .then(setSession).finally(() => { REFRESHING = null; });
  return REFRESHING;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) freshSession().catch(() => {}); });
/* ---- tema tampilan: Normal / White / Dark, disimpan per browser */
const TEMA = (() => {
  const ok = t => t === "white" || t === "dark" ? t : "normal";
  function set(t, simpan){
    t = ok(t);
    if (t === "normal") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    if (simpan) try { localStorage.setItem("tbr-tema", t); } catch(e){}
    document.querySelectorAll("[data-tema]").forEach(b => { const on = b.dataset.tema === t; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  }
  document.querySelectorAll("[data-tema]").forEach(b => b.addEventListener("click", () => set(b.dataset.tema, true)));
  set(document.documentElement.dataset.theme);
  return {set};
})();
/* ---- tema Natal: otomatis 1 Desember s.d. 6 Januari; tiap pengguna bisa mematikannya */
const XMAS = (() => {
  const season = () => { const d = new Date(); return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6); };
  const pref = () => { try { return localStorage.getItem("tbr-xmas"); } catch(e){ return null; } };
  const snow = (host, n, cls) => {
    if (!host || host.querySelector(":scope > .snow")) return;
    const box = document.createElement("div"); box.className = "snow" + (cls ? " " + cls : ""); box.setAttribute("aria-hidden", "true");
    for (let i = 0; i < n; i++){
      const f = document.createElement("i"), sz = 2 + Math.random()*3.5, flake = Math.random() < .35;
      f.className = flake ? "flk" : "dot"; if (flake) f.textContent = "❄";
      f.style.cssText = `left:${(Math.random()*100).toFixed(1)}%;--s:${sz.toFixed(1)}px;--d:${(10 + Math.random()*12).toFixed(1)}s;--dl:-${(Math.random()*20).toFixed(1)}s;--x:${(Math.random()*60-30).toFixed(0)}px;opacity:${(.4 + Math.random()*.5).toFixed(2)}`;
      box.appendChild(f);
    }
    host.prepend(box);
  };
  function apply(){
    const on = season() && pref() !== "off";
    document.body.classList.toggle("xmas", on);
    $("xmasCard").hidden = !on; $("xmasGreet").hidden = !on;
    $("xmasBtn").hidden = !season(); $("xmasBtn").textContent = on ? "Matikan tema Natal" : "Nyalakan tema Natal";
    if (on){ snow(document.querySelector(".side"), 30); snow(document.querySelector(".login-brand"), 40); snow(document.body, 34, "snow-bg"); }
    else document.querySelectorAll(".snow").forEach(e => e.remove());
  }
  $("xmasBtn").addEventListener("click", () => {
    const on = document.body.classList.contains("xmas");
    try { localStorage.setItem("tbr-xmas", on ? "off" : "on"); } catch(e){}
    apply();
  });
  apply();
  return {apply};
})();

/* ---- catat aktivitas pengguna (dibaca admin di menu Log aktivitas); gagal dicatat tidak mengganggu dashboard */
const LOG = {last:"", t:0};
function logAct(aksi, detail=""){
  if (!SESSION || !USER) return Promise.resolve();
  const hal = (document.getElementById("pageTitle") || {}).textContent || "";
  const k = aksi + "|" + detail + "|" + hal, now = Date.now();
  if (k === LOG.last && now - LOG.t < 3000) return Promise.resolve();
  LOG.last = k; LOG.t = now;
  return sb("/rest/v1/activity_log", {method:"POST", headers:{Prefer:"return=minimal"},
    body:{aksi, halaman:hal.slice(0,80), detail:String(detail||"").slice(0,300), area:(AREA || "REGION").slice(0,40)}}).catch(() => {});
}
async function loadProfile(){
  const r = await sb(`/rest/v1/profiles?id=eq.${SESSION.user.id}&select=*`);
  if (!r || !r.length) throw new AuthErr("Profil akun tidak ditemukan. Hubungi admin.");
  return r[0];
}
async function enterDashboard(p){
  if (p.status === "menunggu") throw new AuthErr("Akun Anda masih menunggu persetujuan admin.");
  if (p.status !== "aktif") throw new AuthErr("Akun Anda sedang dinonaktifkan. Hubungi admin.");
  const lim = !!LIMITED_ROLES[p.role], atf = !!ATF_ROLES[p.role];
  const keys = await sb("/rest/v1/app_keys?select=id,k") || [];
  const k1 = keys.find(x => x.id === 1), k2 = keys.find(x => x.id === 2), k3 = keys.find(x => x.id === 3);
  if (atf ? !k3 : (!k2 || (!lim && !k1))) throw new AuthErr("Kunci data untuk peran Anda belum tersedia di server. Hubungi Super Admin.");
  const imp = async k => {
    try {
      const raw = b64(String(k).replace(/\s+/g, ""));
      if (raw.length !== 32) throw 0;
      return await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    } catch(e){ throw new AuthErr("Kunci data di server tidak valid. Admin perlu menjalankan ulang isi file _rahasia\\supabase_kunci.sql (salin langsung dari file, jangan diketik ulang)."); }
  };
  const dk2 = k2 ? await imp(k2.k) : null, dk = lim || atf || !k1 ? null : await imp(k1.k), dk3 = k3 ? await imp(k3.k) : null;
  const file = atf ? "cif" : lim ? "cari" : "data";
  const enc = await fetch(`data/${file}.enc.json?t=`+Date.now(), {cache:"no-store"}).then(r => { if (!r.ok) throw new AuthErr(atf ? "Data Akuisisi New CIF belum tersedia. Admin ATF perlu mengupload datanya dulu." : "File data dashboard tidak ditemukan."); return r.json(); });
  try { D = await openBox(atf ? dk3 : lim ? dk2 : dk, enc); }
  catch(e){ throw new AuthErr("Data dashboard tidak cocok dengan kunci di server. Hubungi Super Admin."); }
  USER = {nama:p.nama, akses:p.akses || "REGION", role:p.role, lim, atf, jabatan:p.jabatan, unit:p.unit_kerja, kc:p.kode_cabang || "", foto:p.foto, username:p.username};
  DK = dk; DK2 = dk2; DK3 = dk3; for (const k in BOX) delete BOX[k]; for (const k in BOX_P) delete BOX_P[k];
  if (!atf && !lim && dk3) { try { const c = await loadBox("cif"); D.cif = c.cif; D.kopra = c.kopra || null; D.giro = c.giro || null; D.sources = Object.assign({}, D.sources, c.sources); } catch(e){ D.cif = D.kopra = D.giro = null; } }
  else if (!atf) D.cif = D.kopra = D.giro = null;
  KP.nsb = null; GR.nsb = null;
  VERSION = await fetchVersion();
  start();
  if (p.wajib_ganti_pw) openPwForm({force:true, old:PW_LOGIN});
}
function busy(on){ $("loading").hidden = !on; $("loginBtn").disabled = on; $("signupBtn").disabled = on; }
async function doLogin(username, password){
  busy(true); $("loginMsg").textContent = "";
  try {
    const u = username.trim().toLowerCase();
    if (!USER_RE.test(u)) throw new AuthErr("Username atau password salah.");
    try { setSession(await sb("/auth/v1/token?grant_type=password", {method:"POST", auth:false, body:{email:toEmail(u), password}})); }
    catch(e){
      const t = (String(e.code||"") + " " + String(e.message||"")).toLowerCase();
      if (t.includes("not_confirmed") || t.includes("not confirmed")) throw new AuthErr("Akun belum terkonfirmasi. Admin perlu mematikan \"Confirm email\" di Supabase, lalu daftar ulang.");
      if (t.includes("invalid") || e.status === 400 || e.status === 401) throw new AuthErr("Username atau password salah. Pastikan akun sudah didaftarkan lewat \"Daftar di sini\" dan huruf besar/kecil password sama persis.");
      throw new AuthErr("Login gagal: " + e.message);
    }
    PW_LOGIN = password;
    await enterDashboard(await loadProfile());
    logAct("login"); if (window.PJ) window.PJ.onLogin();
  } catch(e){
    console.error(e); setSession(null);
    $("loginMsg").textContent = e instanceof AuthErr ? e.message : "Gagal membuka dashboard: " + e.message;
    showLogin();
  } finally { busy(false); PW_LOGIN = null; }
}
async function masukDariYokke(tiket){   // tombol "Dashboard TBR" di Dashboard Yokke (khusus Super Admin)
  busy(true); $("loginMsg").textContent = "";
  try {
    const r = await fetch(SBU + "/functions/v1/masuk-dari-yokke", {method:"POST", headers:{"Content-Type":"application/json", apikey: CFG.supabaseAnonKey}, body: JSON.stringify({tiket})});
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.token_hash) throw new AuthErr(j.error || "Gagal masuk dari Dashboard Yokke.");
    setSession(await sb("/auth/v1/verify", {method:"POST", auth:false, body:{type:"magiclink", token_hash:j.token_hash}}));
    await enterDashboard(await loadProfile());
    logAct("masuk dari Dashboard Yokke"); if (window.PJ) window.PJ.onLogin();
  } catch(e){
    console.error(e); setSession(null);
    $("loginMsg").textContent = e instanceof AuthErr ? e.message : "Gagal masuk dari Dashboard Yokke: " + e.message;
    showLogin();
  } finally { busy(false); }
}
async function resume(){            // lanjutkan sesi setelah halaman di-refresh
  const qs = new URLSearchParams(location.search), tiket = qs.get("yokke");
  if (tiket) { qs.delete("yokke"); history.replaceState(null, "", location.pathname + (qs.toString() ? "?" + qs : "") + location.hash); return masukDariYokke(tiket); }
  const rt = sessionStorage.getItem("tbr_rt"); if (!rt) return;
  busy(true);
  try { await refreshSession(rt); await enterDashboard(await loadProfile()); logAct("lanjut sesi"); }
  catch(e){ setSession(null); showLogin(); }
  finally { busy(false); }
}
function showLogin(){ $("login").hidden = false; $("app").hidden = true; }
function showForm(which){
  $("loginForm").hidden = which !== "login"; $("signupForm").hidden = which !== "signup"; $("signupDone").hidden = which !== "done";
  $("forgotForm").hidden = which !== "forgot";
  $("loginMsg").textContent = ""; $("signupMsg").textContent = "";
  if (which === "forgot") { $("fpMsg").textContent = ""; $("fpMsg").className = "login-msg"; if (!$("fpUser").value) $("fpUser").value = $("lgUser").value.trim(); }
  const f = which === "signup" ? $("suNama") : which === "login" ? $("lgUser") : which === "forgot" ? $("fpUser") : null; if (f) f.focus();
}
document.querySelectorAll("[data-go-form]").forEach(b => b.addEventListener("click", () => showForm(b.dataset.goForm)));

/* ---- pendaftaran ---- */
let SU_FOTO = null;
function resizePhoto(file){          // potong persegi & perkecil ke 200 px, JPEG
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const s = Math.min(img.width, img.height), c = document.createElement("canvas"); c.width = c.height = 200;
      c.getContext("2d").drawImage(img, (img.width-s)/2, (img.height-s)/2, s, s, 0, 0, 200, 200);
      URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", .82)); };
    img.onerror = () => no(new AuthErr("File foto tidak bisa dibaca. Gunakan JPG atau PNG."));
    img.src = url; });
}
$("suFoto").addEventListener("change", async e => {
  const f = e.target.files[0]; SU_FOTO = null; $("suAvatar").style.backgroundImage = ""; $("suAvatar").classList.remove("has");
  if (!f) return;
  try { SU_FOTO = await resizePhoto(f); $("suAvatar").style.backgroundImage = `url(${SU_FOTO})`; $("suAvatar").classList.add("has"); }
  catch(err){ $("signupMsg").textContent = err.message; }
});
/* Outbranch mendaftar dengan kode cabang (daftar dari tabel cabang, bisa dibaca tanpa login). Hanya cabang Area Denpasar. */
const OB_AREA = "AREA DENPASAR";
let SU_CAB = null;
async function suCabangList(){
  if (SU_CAB) return SU_CAB;
  SU_CAB = await sb(`/rest/v1/cabang?select=kode,nama,area&area=eq.${encodeURIComponent(OB_AREA)}&order=kode.asc`, {auth:false}).catch(e => { SU_CAB = null; throw e; });
  return SU_CAB;
}
function cabangOptions(list, cur){
  const by = {}; for (const c of list) (by[c.area || "Lainnya"] || (by[c.area || "Lainnya"] = [])).push(c);
  return `<option value="">Pilih kode cabang</option>` + Object.keys(by).sort().map(a => `<optgroup label="${esc(title(a))}">${by[a].map(c =>
    `<option value="${esc(c.kode)}"${c.kode === cur ? " selected" : ""}>${esc(c.kode)} ${esc(c.nama)}</option>`).join("")}</optgroup>`).join("");
}
async function suPeranChange(){
  const ob = ["outbranch","bm"].includes($("suPeran").value);
  $("suUnit").hidden = $("suUnitL").hidden = ob; $("suUnit").required = !ob;
  $("suCabang").hidden = $("suCabangL").hidden = !ob; $("suCabang").required = ob;
  if (!ob) return;
  try { const l = await suCabangList(); $("suCabang").innerHTML = cabangOptions(l, $("suCabang").value); }
  catch(e){ $("suCabang").innerHTML = `<option value="">Daftar cabang gagal dimuat, pilih ulang jenis pengguna</option>`; }
}
$("suPeran").addEventListener("change", suPeranChange);
$("signupForm").addEventListener("reset", () => setTimeout(suPeranChange));
$("signupForm").addEventListener("submit", async e => {
  e.preventDefault();
  const v = id => $(id).value.trim(), u = v("suUser").toLowerCase(), p = $("suPass").value;
  const msg = $("signupMsg"); msg.textContent = "";
  if (!USER_RE.test(u)) { msg.textContent = "Username 3–30 karakter: huruf kecil, angka, titik, atau garis bawah, tanpa spasi."; $("suUser").focus(); return; }
  if (p.length < 6) { msg.textContent = "Password minimal 6 karakter."; $("suPass").focus(); return; }
  if (p !== $("suPass2").value) { msg.textContent = "Ulangi password tidak sama."; $("suPass2").focus(); return; }
  const ob = ["outbranch","bm"].includes($("suPeran").value), kc = $("suCabang").value;
  if (ob && !kc) { msg.textContent = "Pilih kode cabang tempat Anda bertugas."; $("suCabang").focus(); return; }
  busy(true);
  try {
    const res = await sb("/auth/v1/signup", {method:"POST", auth:false,
      body:{email:toEmail(u), password:p, data:{username:u, nama:v("suNama"), jabatan:v("suJabatan"), unit_kerja:ob ? "" : v("suUnit"), kode_cabang:ob ? kc : "", peran:$("suPeran").value}}});
    if (SU_FOTO && res && res.access_token){
      setSession(res);
      try { await sb(`/rest/v1/profiles?id=eq.${res.user.id}`, {method:"PATCH", body:{foto:SU_FOTO}, headers:{Prefer:"return=minimal"}}); } catch(err){ console.warn(err); }
    }
    setSession(null);
    $("doneUser").textContent = u; $("signupForm").reset(); SU_FOTO = null; $("suAvatar").style.backgroundImage = ""; $("suAvatar").classList.remove("has");
    showForm("done");
  } catch(err){
    console.error(err); setSession(null);
    const t = String(err.message || "").toLowerCase();
    msg.textContent = t.includes("already") || t.includes("registered") || t.includes("duplicate") || t.includes("saving new user") ? "Username sudah dipakai. Pilih username lain."
      : t.includes("password") ? "Password terlalu lemah. Gunakan minimal 6 karakter."
      : t.includes("signups not allowed") ? "Pendaftaran sedang ditutup admin."
      : err instanceof AuthErr ? err.message : "Pendaftaran gagal: " + err.message;
  } finally { busy(false); }
});

/* ---- lupa password: kirim permintaan ke admin (tanpa login) ---- */
$("forgotForm").addEventListener("submit", async e => {
  e.preventDefault();
  const u = $("fpUser").value.trim().toLowerCase(), msg = $("fpMsg"), btn = $("fpBtn");
  msg.className = "login-msg"; msg.textContent = "";
  if (!USER_RE.test(u)) { msg.textContent = "Isi username akun Anda (huruf kecil, angka, titik, atau garis bawah)."; $("fpUser").focus(); return; }
  btn.disabled = true; btn.textContent = "Mengirim…";
  try {
    await sb("/rest/v1/rpc/minta_reset_pw", {method:"POST", auth:false, body:{p_username:u, p_catatan:$("fpNote").value.trim().slice(0, 200) || null}});
    msg.className = "login-msg ok";
    msg.textContent = "Permintaan terkirim. Bila username terdaftar, admin akan mengatur ulang password dan memberi Anda password sementara. Setelah masuk, Anda diminta membuat password baru.";
    $("fpNote").value = "";
    setTimeout(() => { btn.disabled = false; btn.textContent = "Kirim permintaan"; }, 30000);
    btn.textContent = "Terkirim";
  } catch(err){ msg.textContent = "Permintaan gagal dikirim: " + err.message; btn.disabled = false; btn.textContent = "Kirim permintaan"; }
});
$("loginForm").addEventListener("submit", e => { e.preventDefault(); doLogin($("lgUser").value, $("lgPass").value); });
$("logoutBtn").addEventListener("click", async () => {
  await logAct("logout");
  try { if (SESSION) await sb("/auth/v1/logout", {method:"POST", retry:false}); } catch(e){}
  setSession(null); location.reload();
});
$("reloadBtn").addEventListener("click", async () => {
  $("banner").hidden = true; busy(true);
  try { await enterDashboard(await loadProfile()); } catch(e){ alert(e.message); } finally { busy(false); }
});
setInterval(async () => {
  if (!D) return;
  const v = await fetchVersion();
  if (v && VERSION && v.hash !== VERSION.hash) $("banner").hidden = false;
}, POLL_MS);
if (!SBU || !CFG.supabaseAnonKey) $("loginMsg").textContent = "Server login belum diatur. Isi assets/config.js sesuai panduan SETUP_LOGIN.md.";
resume();

/* ------------------------------------------------------------------ helpers data */
let BAREA = {}, KELAS = {};
function prep(){
  BAREA = {}; KELAS = {};
  for (const [c,t] of Object.entries(D.targets)) { BAREA[c] = t.area; KELAS[c] = t.kelas; }
  for (const r of D.lvm.cube) if (!BAREA[r[1]]) BAREA[r[1]] = r[0];
  for (const r of D.edc.cube) if (!BAREA[r[1]]) BAREA[r[1]] = r[0];
  for (const m of D.atm.machines) if (!BAREA[m.c]) BAREA[m.c] = m.a;
}
const bn = c => D.branches[c] || c || "-";
const inArea = a => !AREA || a === AREA;
const areas = () => AREA ? [AREA] : D.areas;
function lvmDate(){ const [y,m,d] = D.lvm.asof.split("-").map(Number); return {y,m,d,dim:new Date(y,m,0).getDate()}; }
function tgtFor(codes){
  const {m,d,dim} = lvmDate(); const frac = (m-1) + d/dim;
  let t = {akMtd:0, akMtdP:0, akFy:0, akYtd:0, usak:0, edcFy:0};
  for (const c of codes){ const x = D.targets[c]; if (!x) continue;
    t.akMtd += x.tAkMtd; t.akMtdP += x.tAkMtd*d/dim; t.akFy += x.tAkFy; t.akYtd += x.tAkMtd*frac; t.usak += x.tUsak; t.edcFy += x.tEdcFy; }
  return t;
}
function opts(sel, values, allLabel="Semua"){
  const cur = sel.value;
  sel.innerHTML = `<option value="">${allLabel}</option>` + values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join("");
  if (values.includes(cur)) sel.value = cur;
}

/* ------------------------------------------------------------------ charts */
const chart = (id, cfg) => drawChart($(id), cfg);
const S_ = (label, data, color, extra={}) => Object.assign({label, data, color}, extra);

/* ------------------------------------------------------------------ table */
const VIEW_OPTS = [10, 25, 50, 100, 250, 500, 1000];
function table(el, {cols, rows, page=25, search=true, sort, dir=-1, foot, csv, freeze=0, full=false, rowKey=null, onRow=null, needQuery=null, view}){
  const st = el._st || (el._st = {q:"", sort, dir, p:0});
  st.cols = cols; st.rows = rows;
  // view: pilihan jumlah baris per halaman (0 = semua). Default berganti bila mode filter berubah.
  if (view !== undefined && st.viewDef !== view){ st.viewDef = view; st.ps = view; st.p = 0; }
  const draw = () => {
    let r = st.rows;
    if (st.q){ const q = st.q.toLowerCase(); r = r.filter(x => cols.some(c => String(c.v ? c.v(x) : x[c.k]).toLowerCase().includes(q))); }
    if (st.sort){ const c = cols.find(c=>c.k===st.sort); const g = c && c.v ? c.v : x=>x[st.sort];
      r = [...r].sort((a,b)=>{ const A=g(a), B=g(b); return (typeof A==="number"||typeof B==="number") ? ((A??-Infinity)-(B??-Infinity))*st.dir : String(A).localeCompare(String(B))*st.dir; }); }
    if (view !== undefined) page = st.ps || Math.max(1, r.length);
    const pages = Math.max(1, Math.ceil(r.length/page)); st.p = Math.min(st.p, pages-1);
    const vis = r.slice(st.p*page, st.p*page+page);
    const cell = (c,x,i) => { const v = c.v ? c.v(x) : x[c.k];
      if (c.num || c.h || c.f) return `<td class="${c.num?"num":""}">${c.h ? c.h(x,v,i) : c.f ? c.f(v,x) : esc(v)}</td>`;
      const t = String(v ?? ""); return `<td class="txt"${t.length > 34 ? ` title="${esc(t)}"` : ""}>${esc(t)}</td>`; };
    if (needQuery && !st.q){
      el.innerHTML = `<div class="tbl-tools"><input type="search" placeholder="Cari…" value=""><span></span></div><div class="empty-q">${needQuery}</div>`;
      const i0 = el.querySelector("input[type=search]"); i0.oninput = e => { st.q = e.target.value; st.p = 0; draw(); const n = el.querySelector("input[type=search]"); n.focus(); n.setSelectionRange(n.value.length,n.value.length); };
      return;
    }
    el.innerHTML = `
      <div class="tbl-tools">${search?`<input type="search" placeholder="Cari…" value="${esc(st.q)}">`:"<span></span>"}
        <span>${view!==undefined?`<label class="view-sel">Tampilkan <select data-view>${(st.viewDef===0||st.ps===0?[0]:[]).concat(VIEW_OPTS).map(n=>`<option value="${n}"${n===st.ps?" selected":""}>${n?n:"Semua"}</option>`).join("")}</select></label>`:""}<span class="note">${fN(r.length)} baris</span> ${csv?`<button class="btn" data-csv>Unduh CSV</button>`:""}</span></div>
      <div class="tbl-wrap${full?" full":""}${freeze?" frz":""}"><table><thead><tr>${cols.map(c=>`<th class="${c.num?"num":""}" data-k="${c.k}">${c.l}${st.sort===c.k?`<span class="arr">${st.dir>0?"▲":"▼"}</span>`:""}</th>`).join("")}</tr></thead>
      <tbody>${vis.map((x,i)=>`<tr${rowKey?` data-key="${esc(rowKey(x))}" class="clk" title="Klik untuk melihat performance lengkap"`:""}>${cols.map(c=>cell(c,x,st.p*page+i)).join("")}</tr>`).join("") || `<tr><td colspan="${cols.length}" class="note">Tidak ada data</td></tr>`}</tbody>
      ${foot?`<tfoot><tr>${foot(r).map((v,i)=>`<td class="${cols[i]&&cols[i].num?"num":""}">${v??""}</td>`).join("")}</tr></tfoot>`:""}</table></div>
      ${pages>1?`<div class="pager"><button data-p="-1">‹</button> Hal ${st.p+1} / ${pages} <button data-p="1">›</button></div>`:""}`;
    if (freeze) {   // kolom beku: hitung posisi kiri tiap kolom beku
      const ths = el.querySelectorAll("thead th"); let left = 0;
      for (let i=0;i<freeze && i<ths.length;i++){
        const w = ths[i].offsetWidth;
        el.querySelectorAll(`tr > :nth-child(${i+1})`).forEach(c => { c.classList.add("fz"); c.style.left = left+"px"; if (i===freeze-1) c.classList.add("fz-last"); });
        left += w;
      }
    }
    if (onRow) el.querySelectorAll("tr[data-key]").forEach(tr => tr.onclick = () => onRow(tr.dataset.key));
    const inp = el.querySelector("input[type=search]");
    if (inp) inp.oninput = e => { st.q = e.target.value; st.p = 0; draw(); const n = el.querySelector("input[type=search]"); n.focus(); n.setSelectionRange(n.value.length,n.value.length); };
    el.querySelectorAll("th").forEach(th => th.onclick = () => { const k = th.dataset.k; st.dir = st.sort===k ? -st.dir : -1; st.sort = k; draw(); });
    el.querySelectorAll("[data-p]").forEach(b => b.onclick = () => { st.p = Math.max(0, st.p + +b.dataset.p); draw(); });
    const vs = el.querySelector("[data-view]");
    if (vs) vs.onchange = () => { st.ps = +vs.value; st.p = 0; draw(); };
    const cb = el.querySelector("[data-csv]");
    if (cb) cb.onclick = () => {
      const lines = [cols.map(c=>`"${c.l.replace(/<[^>]+>/g,"")}"`).join(";")].concat(r.map(x => cols.map(c => { const v = c.v ? c.v(x) : x[c.k]; return typeof v==="number" ? String(v).replace(".",",") : `"${String(v??"").replace(/"/g,'""')}"`; }).join(";")));
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿"+lines.join("\n")],{type:"text/csv"})); a.download = csv + ".csv"; a.click(); logAct("unduh", "CSV " + csv);
    };
  };
  draw();
}

/* ------------------------------------------------------------------ KPI */
const kpi = (lbl, val, cmp="", tag="", barPct=null) =>
  `<div class="kpi"><div class="lbl">${lbl}</div><div class="val">${val}</div><div class="cmp">${cmp}</div>${barPct!=null?`<div class="bar"><i style="width:${Math.min(100,Math.max(0,barPct*100))}%"></i></div>`:""}</div>`;

/* ================================================================== ATM */
function atmData(){
  const j = $("atmJenis").value, g = $("atmGroup").value, A = D.atm;
  const ms = A.machines.filter(m => inArea(m.a) && (!j || m.j===j) && (!g || m.g===g));
  const pv = A.prev.filter(p => inArea(p.a) && (!j || p.j===j) && (!g || p.g===g));
  const n = A.last + 1;
  const mon = k => Array.from({length:n}, (_,i) => sum(ms, m => m[k][i]));
  const pmon = k => Array.from({length:12}, (_,i) => sum(pv, p => p[k][i]));
  return {ms, n, cur:{t:mon("t"), v:mon("v"), f:mon("f"), ts:mon("ts"), vs:mon("vs")}, prev:{t:pmon("t"), v:pmon("v"), f:pmon("f")}};
}
const ytd = (arr,n) => sum(arr.slice(0,n));
const mYtd = (m,k) => sum(m[k]);
function atmSummary(area){
  const A = D.atm, n = A.last+1;
  const ms = A.machines.filter(m => !area || m.a===area), pv = A.prev.filter(p => !area || p.a===area);
  return { n: ms.length, crm: ms.filter(m=>m.j==="CRM").length, f: sum(ms,m=>mYtd(m,"f")), t: sum(ms,m=>mYtd(m,"t")), v: sum(ms,m=>mYtd(m,"v")),
           vs: sum(ms,m=>mYtd(m,"vs")), ts: sum(ms,m=>mYtd(m,"ts")),
           fp: sum(pv,p=>ytd(p.f,n)), tp: sum(pv,p=>ytd(p.t,n)), vp: sum(pv,p=>ytd(p.v,n)) };
}
function renderATM(){
  const A = D.atm, x = atmData(), n = x.n, L = BLN[A.last];
  const metric = $("atmMetric").value, mName = {t:"Transaksi", v:"Volume", f:"Fee based income"}[metric];
  const mf = metric==="t" ? fC : fRp;
  const k = (lbl,key,fmt) => { const c=ytd(x.cur[key],n), p=ytd(x.prev[key]||[],n), lc=x.cur[key][n-1], lp=x.cur[key][n-2];
    return kpi(lbl+` YTD ${A.year}`, fmt(c), `${grHtml(c,p,"dibanding "+(A.year-1))}<br>${L}: ${fmt(lc)} ${n>1?grHtml(lc,lp,"MoM"):""}`); };
  const nCrm = x.ms.filter(m=>m.j==="CRM").length;
  $("atmKpis").innerHTML =
    kpi("Jumlah mesin", fN(x.ms.length), `CRM ${fN(nCrm)}, ATM ${fN(x.ms.length-nCrm)}`) +
    k("Transaksi","t",fC) + k("Volume","v",fRp) + k("Fee based income","f",fRp) +
    kpi(`Volume setor tunai YTD ${A.year}`, fRp(ytd(x.cur.vs,n)), `${fN(ytd(x.cur.ts,n))} transaksi setor`);

  $("atmTrendT").textContent = `${mName} per bulan, ${A.year} dibanding ${A.year-1}`;
  chart("cAtmTrend", {labels:BLN, fmt:mf, series:[S_(String(A.year-1), x.prev[metric]||[], C.prev), S_(String(A.year), x.cur[metric].concat(Array(12-n).fill(null)), C.s1)]});

  $("atmAreaT").textContent = `${mName} Jan–${L} per area`;
  const ar = areas();
  const pvAll = A.prev.filter(p => (!$("atmJenis").value || p.j===$("atmJenis").value) && (!$("atmGroup").value || p.g===$("atmGroup").value));
  chart("cAtmArea", {labels:ar.map(title), fmt:mf, horizontal:true, series:[
      S_(String(A.year-1), ar.map(a => sum(pvAll.filter(p=>p.a===a), p=>ytd(p[metric],n))), C.prev),
      S_(String(A.year), ar.map(a => sum(x.ms.filter(m=>m.a===a), m=>mYtd(m,metric))), C.s1)]});

  const qc = (cats, j) => cats.map(q => x.ms.filter(m => m.j===j && m.q===q).length);
  const crmQ = ["A","B","C","D","E","F"], atmQ = ["Tier 1","Tier 2","Tier 3","Tier 4","F"];
  chart("cAtmQ1", {labels:crmQ.map(q=>"Kuadran "+q), fmt:fN, series:[S_("Jumlah CRM", qc(crmQ,"CRM"), C.s1)]});
  chart("cAtmQ2", {labels:atmQ, fmt:fN, series:[S_("Jumlah ATM", qc(atmQ,"ATM"), C.s1)]});
  renderQSeries(x.ms, n);

  if (MAP.sel && !x.ms.some(m => m.id === MAP.sel)) { MAP.sel = null; $("atmMapDetail").innerHTML = ""; }
  renderAtmMap(x.ms);
  table($("tAtm"), {csv:"mesin_atm", sort:"fy", cols:[
    {k:"id",l:"ID Mesin"}, {k:"nm",l:"Nama Lokasi"}, {k:"j",l:"Jenis", h:(m,v)=>`<span class="pill">${v}</span>`}, {k:"g",l:"Lokasi"},
    {k:"a",l:"Area",f:title}, {k:"cb",l:"Cabang",v:m=>bn(m.c)}, {k:"q",l:`Kuadran ${L}`, h:(m,v)=>qChip(v)}, {k:"qs",l:"Series kuadran", v:m=>(m.qs||[]).join(" "), h:m=>qStrip(m.qs)},
    {k:"ty",l:"Trx YTD",num:1,v:m=>mYtd(m,"t"),f:fN}, {k:"vy",l:"Volume YTD",num:1,v:m=>mYtd(m,"v"),f:fC},
    {k:"fy",l:"FBI YTD",num:1,v:m=>mYtd(m,"f"),f:fC}, {k:"fl",l:`FBI ${L}`,num:1,v:m=>m.f[n-1],f:fC},
    {k:"fm",l:"FBI MoM",num:1,v:m=>gr(m.f[n-1],m.f[n-2]),h:(m,v)=>v==null?"–":`<span class="${v>=0?"up":"down"}">${fP(v)}</span>`}],
    rows:x.ms,
    foot: r => ["Total","","","","","","","", fN(sum(r,m=>mYtd(m,"t"))), fC(sum(r,m=>mYtd(m,"v"))), fC(sum(r,m=>mYtd(m,"f"))), fC(sum(r,m=>m.f[n-1])), ""]});
}

/* ================================================================== EDC */
function edcRows(withFilters=true){
  const E = D.edc, I = Object.fromEntries(E.cols.map((c,i)=>[c,i]));
  const s = $("edcSeg").value, l = $("edcLob").value, tp = $("edcTipe").value;
  const rows = E.cube.filter(r => inArea(r[0]) && (!withFilters || ((!s||r[2]===s) && (!l||r[3]===l) && (!tp||r[4]===tp))));
  const tot = k => sum(rows, r=>r[I[k]]);
  return {rows, I, tot};
}
function edcSummary(area){
  const E = D.edc, I = Object.fromEntries(E.cols.map((c,i)=>[c,i]));
  const rows = E.cube.filter(r => !area || r[0]===area);
  const t = k => sum(rows, r=>r[I[k]]);
  return {sv:t("sv"), svp:t("svp"), md:t("md"), mdp:t("mdp"), tx:t("tx"), txp:t("txp"), fd:t("fd"), fdp:t("fdp"), merch:t("merch"), edc:t("edc"), nw:t("new")};
}
function renderEDC(){
  const E = D.edc, x = edcRows(), I = x.I, t = x.tot, W = `W${E.week}`;
  $("edcKpis").innerHTML =
    kpi("Jumlah merchant", fN(t("merch")), `${fN(t("edc"))} mesin EDC terpasang`) +
    kpi(`Sales volume YTD ${W}`, fRp(t("sv")), grHtml(t("sv"),t("svp"))) +
    kpi(`MDFG / Fee YTD ${W}`, fRp(t("md")), grHtml(t("md"),t("mdp"))) +
    kpi(`Transaksi YTD ${W}`, fC(t("tx")), grHtml(t("tx"),t("txp"))) +
    kpi(`Avg funding ${W}`, fRp(t("fd")), grHtml(t("fd"),t("fdp"))) +
    kpi(`Sales volume minggu ${W}`, fRp(t("sw")), grHtml(t("sw"),t("swp"),`vs W${E.week-1}`));

  const ar = areas();
  const byA = (a,k) => sum(x.rows.filter(r=>r[0]===a), r=>r[I[k]]);
  // tren sales volume per tahun: satu garis per area (warna tetap per area, tidak ikut urutan filter)
  const yrs = Object.keys(E.hist), AC = [C.s1, C.s2, C.s3, C.s4];
  chart("cEdcTrend", {labels:yrs, fmt:fC, endLabels:ar.length > 1, legend:true,
    series: ar.map((a, i) => S_(title(a), yrs.map(y => E.hist[y][a] || 0), AREA_COLOR[a] || AC[i % 4], {type:"line", dots:true, pointLabels:ar.length === 1}))});

  const segs = [...new Set(x.rows.map(r=>r[2]))].map(s => ({s, sv:sum(x.rows.filter(r=>r[2]===s),r=>r[I.sv]), svp:sum(x.rows.filter(r=>r[2]===s),r=>r[I.svp])})).sort((a,b)=>b.sv-a.sv);
  chart("cEdcSeg", {labels:segs.map(s=>s.s), fmt:fC, horizontal:true, series:[S_(String(E.year-1), segs.map(s=>s.svp), C.prev), S_(String(E.year), segs.map(s=>s.sv), C.s1)]});

  const kq = ["On Track","SV Driven","Funding Driven","Review"];
  chart("cEdcKuad", {labels:kq, fmt:fN, series:[S_("Merchant", kq.map(q => sum(E.kuad.filter(k=>inArea(k[0])&&k[1]===q), k=>k[2])), C.s1)]});

  const s = $("edcSeg").value;
  const ghx = (m,v) => v==null?"–":`<span class="${v>=0?"up":"down"}">${fP(v)}</span>`;
  table($("tEdcTop"), {csv:"top_merchant_edc", sort:"sv", page:20, freeze:2, full:true, rows:E.top.filter(m=>inArea(m.a) && (!s||m.s===s)), cols:[
    {k:"nm",l:"Merchant"}, {k:"a",l:"Area",f:title}, {k:"cb",l:"Cabang",v:m=>bn(m.c)},
    {k:"e",l:"EDC",num:1,f:fN}, {k:"svp",l:`SV ${E.year-1}`,num:1,f:fC}, {k:"sv",l:`SV ${E.year}`,num:1,f:fC},
    {k:"g",l:"Growth",num:1,v:m=>gr(m.sv,m.svp),h:ghx},
    {k:"md",l:"MDFG",num:1,f:fC}, {k:"tx",l:"Trx",num:1,f:fN}, {k:"fd",l:"Avg Fund",num:1,f:fC},
    {k:"s",l:"Segmen"}, {k:"l",l:"LOB"}]});
  renderEdcLob();
  renderEdcRank();
}
function lobFilterOpts(){
  const ar = $("lobArea"), cb = $("lobCab");
  const areasOk = D.areas.filter(a => inArea(a));
  const curA = ar.value;
  ar.innerHTML = (AREA ? "" : `<option value="">Region XI</option>`) + areasOk.map(a=>`<option value="${a}">${title(a)}</option>`).join("");
  ar.value = AREA || (areasOk.includes(curA) ? curA : "");
  const a = ar.value, curC = cb.value;
  const codes = [...new Set(D.edc.lob.filter(r => inArea(r[0]) && (!a || r[0]===a)).map(r=>r[1]))].filter(Boolean)
    .sort((x,y) => bn(x).localeCompare(bn(y)));
  cb.innerHTML = `<option value="">Semua cabang</option>` + codes.map(c=>`<option value="${c}">${esc(c+" - "+bn(c))}</option>`).join("");
  cb.value = codes.includes(curC) ? curC : "";
}
function renderEdcLob(){
  const E = D.edc; lobFilterOpts();
  const a = $("lobArea").value, c = $("lobCab").value;
  const lobs = {};
  for (const r of E.lob) if (inArea(r[0]) && (!a || r[0]===a) && (!c || r[1]===c)) {
    const o = lobs[r[2]] || (lobs[r[2]] = {l:r[2], m:0, sv:0, svp:0, md:0}); o.m+=r[3]; o.sv+=r[4]; o.svp+=r[5]; o.md+=r[6]; }
  const totSv = sum(Object.values(lobs), o=>o.sv), mcc = E.lobsrc && E.lobsrc !== "LOB";
  const urb = E.lobg && /urban/i.test(E.lobg);
  $("lobSrcP").textContent = urb ? "Dikelompokkan menurut LOB 5 Focus Urban Lifestyle (kolom LOB (5 FOCUS URBAN LIFESTYLE) di sheet MASTER)."
    : mcc ? `Dikelompokkan menurut LOB MCC (kolom ${E.lobsrc === "LOB3" ? "Z, LOB3" : E.lobsrc} di sheet MASTER). Daftar LOB 5 Focus Urban Lifestyle tampil setelah data diolah ulang.` : "Dikelompokkan menurut kolom LOB.";
  table($("tEdcLob"), {csv:"lob_edc", sort:"sv", page:20, full:true, rows:Object.values(lobs).filter(o=>o.sv||o.m), cols:[
    {k:"l",l:urb ? "LOB (5 Focus Urban Lifestyle)" : mcc ? "LOB MCC" : "LOB"}, {k:"m",l:"Merchant",num:1,f:fN}, {k:"svp",l:`SV ${E.year-1}`,num:1,f:fC}, {k:"sv",l:`SV ${E.year}`,num:1,f:fC},
    {k:"g",l:"Growth",num:1,v:o=>gr(o.sv,o.svp),h:(o,v)=>v==null?"–":`<span class="${v>=0?"up":"down"}">${fP(v)}</span>`},
    {k:"sh",l:"Share",num:1,v:o=>totSv?o.sv/totSv:0,f:fP}, {k:"md",l:"MDFG",num:1,f:fC}],
    foot: r => ["Total", fN(sum(r,o=>o.m)), fC(sum(r,o=>o.svp)), fC(sum(r,o=>o.sv)), (g=>g==null?"–":`<span class="${g>=0?"up":"down"}">${fP(g)}</span>`)(gr(sum(r,o=>o.sv),sum(r,o=>o.svp))), "", fC(sum(r,o=>o.md))]});
}


/* ================================================================== RANKING MERCHANT PER CABANG */
const RANK = {edc:"sv"};
const RANK_M = {sv:["Sales volume", fC, "SV"], md:["MDFG", fC, "MDFG"], tx:["Frekuensi transaksi", fN, "Frek"]};
function cabOptions(sel, codes){
  const cur = sel.value;
  const list = [...new Set(codes)].filter(Boolean).sort((x,y) => bn(x).localeCompare(bn(y)));
  sel.innerHTML = `<option value="">Semua cabang${AREA?` ${title(AREA)}`:" Region XI"}</option>` + list.map(c => `<option value="${c}">${esc(c+" - "+bn(c))}</option>`).join("");
  sel.value = list.includes(cur) ? cur : "";
  return sel.value;
}
function openInSearch(mode, field, q){        // klik baris ranking -> buka performance lengkap di Cari merchant
  MS.mode = mode; MS.sel = null; MS.page = 0;
  goTab("merchant");
  setTimeout(() => { $("msField").value = field; $("msQ").value = q; renderMerchant(); }, 0);
}
const growthTag = v => v==null ? "–" : `<span class="${v>=0?"up":"down"}">${v>=0?"▲":"▼"} ${fP(Math.abs(v))}</span>`;
// filter Segmen / LOB fokus / Tipe di halaman EDC, diterapkan per MID (data merchant)
function edcMidFilter(m){
  const s = $("edcSeg").value, l = $("edcLob").value, tp = $("edcTipe").value;
  const noTp = !!tp && !m.tp;                           // data merchant lama belum punya kolom Tipe
  const ok = i => (!s || m.s[i] === s) && (!l || (m.l5 && m.l5[i]) === l) && (!tp || noTp || m.tp[i] === tp);
  const lbl = [s && `Segmen ${s}`, l && `LOB ${l}`, tp && !noTp && `Tipe ${tp}`].filter(Boolean).join(", ");
  return {ok, lbl, noTp, on: !!(s || l || (tp && !noTp))};
}
async function renderEdcRank(){
  const host = $("edcRankBody");
  if (!BOX.merchant){
    host.hidden = true; $("edcRankInfo").textContent = "Menyiapkan data merchant…";
    try { await loadBox("merchant"); } catch(e){ $("edcRankInfo").textContent = "Gagal memuat data merchant: " + e.message; return; }
    if (TAB !== "edc") return;
  }
  const m = BOX.merchant, L = m.labels.length, iY = L-3, iP = L-4, y = m.year, w = m.week;
  const F = edcMidFilter(m);
  const idxArea = []; for (let i=0;i<m.n;i++) if (inArea(m.a[i]) && F.ok(i)) idxArea.push(i);
  const cab = cabOptions($("edcRankCab"), idxArea.map(i => m.c[i]));
  const st = $("edcRankStat").value;
  const idx = (cab ? idxArea.filter(i => m.c[i] === cab) : idxArea).filter(i => st === "" || (edcN(i) > 0 ? "1" : "0") === st);
  const nAct = idx.filter(i => edcN(i) > 0).length;
  if (!RSN.rows && !RSN.p) loadReasons().then(() => { if (TAB === "edc") renderEdcRank(); }).catch(() => {});
  const nmCol = {k:"nm", l:"Merchant", h:(x,v)=>`<span class="nm-cut" title="${esc(v)}${cab?"":" · "+esc(x.cb)}">${esc(v)}</span>${hasReason(x.mid, v)?`<span class="rs-dot" title="Sudah ada reason">R</span>`:""}<br>${edcTag(x.edc)}`};
  for (const [k, fmt] of [["sv",fC],["tx",fN],["md",fC]]){
    const cur = i => mv(m,k,iY,i)||0, prev = i => mv(m,k,iP,i)||0;
    const rowOf = (i,n) => ({rk:n+1, nm:m.nm[i]||"–", mid:m.mid[i]||"", cb:m.c[i]+" - "+bn(m.c[i]), cur:cur(i), prev:prev(i), d:cur(i)-prev(i), g:gr(cur(i),prev(i)), edc:edcN(i)});
    const top = idx.filter(i => cur(i) > 0).sort((a,b) => cur(b) - cur(a)).slice(0,20).map(rowOf);
    const drop = idx.filter(i => prev(i) > 0 && cur(i) < prev(i)).sort((a,b) => (cur(a)-prev(a)) - (cur(b)-prev(b))).slice(0,20).map(rowOf);
    const mk = (el, rows, cols, csv) => { el._st = null; table(el, {rows, cols, page:20, search:false, full:true, csv, rowKey:x=>x.mid || "nm:"+x.nm, onRow:k => k.startsWith("nm:") ? openMerchantMenu("", k.slice(3)) : openMerchantMenu(k, (rows.find(r => r.mid === k)||{}).nm)}); };
    mk($(`tTop_${k}`), top, [{k:"rk",l:"#",num:1}, nmCol, {k:"cur",l:`${y}`,num:1,f:fmt}, {k:"g",l:"YoY",num:1,h:(x,v)=>growthTag(v)}], `top20_${k}_${cab||"semua"}`);
    mk($(`tDrop_${k}`), drop, [{k:"rk",l:"#",num:1}, nmCol, {k:"d",l:"Turun",num:1,h:(x,v)=>`<span class="down">${fmt(v)}</span>`}, {k:"g",l:"%",num:1,h:(x,v)=>growthTag(v)}], `drop20_${k}_${cab||"semua"}`);
  }
  host.hidden = false;
  $("edcRankInfo").textContent = (F.on ? `Filter: ${F.lbl}. ` : "") + (F.noTp ? "Filter Tipe belum berlaku di sini sampai file Merchant diupload ulang. " : "") + `${fN(idx.length)} MID${cab?` di ${bn(cab)}`:""} (${fN(nAct)} EDC Active, ${fN(idx.length-nAct)} EDC Inactive). YTD minggu ke-${w} ${y} dibanding minggu yang sama ${y-1}. Drop = penurunan terbesar. Klik baris untuk performance lengkap.`;
}
async function renderLvmUsak(){
  const host = $("lvmUsakInfo");
  if (!BOX.lvm){
    host.textContent = "Menyiapkan data Livin' Merchant (sekitar 12 MB)…";
    try { await loadBox("lvm"); } catch(e){ host.textContent = "Gagal memuat data: " + e.message; return; }
    if (TAB !== "lvm") return;
  }
  const m = BOX.lvm, kelas = $("lvmKelas").value;
  // USAK menurut syarat MTD: sales volume >= Rp100.000 dan frekuensi >= 20 transaksi
  const base = []; for (let i=0;i<m.n;i++) if (m.svm[i] >= 100000 && m.fqm[i] >= 20 && inArea(cv(m.a,i)) && (!kelas || (KELAS[m.c[i]]||"Lainnya")===kelas)) base.push(i);
  const aSel = $("lvmUsakArea"), aList = [...new Set(base.map(i => cv(m.a,i)))].filter(Boolean).sort(), aCur = aSel.value;
  aSel.innerHTML = `<option value="">${AREA ? esc(title(AREA)) : "Semua area"}</option>` + (AREA ? "" : aList.map(a => `<option value="${esc(a)}">${esc(title(a))}</option>`).join(""));
  aSel.value = aList.includes(aCur) && !AREA ? aCur : "";
  const ar = aSel.value, inA = ar ? base.filter(i => cv(m.a,i) === ar) : base;
  const cab = cabOptions($("lvmUsakCab"), inA.map(i => m.c[i]));
  const idx = (cab ? inA.filter(i => m.c[i] === cab) : inA).sort((p,q) => m.svm[q]-m.svm[p] || m.fqm[q]-m.fqm[p]);
  const MED = ["lv-m1","lv-m2","lv-m3"];
  const rows = idx.map((i,n) => ({i, rk:n+1, nm:m.nm[i]||"–", mid:m.mid[i]||m.mid2[i]||"", cb:m.c[i]+" - "+bn(m.c[i]), ar:title(cv(m.a,i)), svm:m.svm[i], fqm:m.fqm[i], svy:m.svy[i]}));
  const top = (x, h) => x.rk <= 3 ? `<b>${h}</b>` : h;
  const el = $("tLvmUsak"); el._st = null;
  table(el, {rows, page:20, search:true, full:true, sort:"svm", csv:`top_usak_mtd_${cab||ar||"semua"}`, rowKey:x=>x.mid, onRow:mid => mid && openInSearch("lvm","mid",mid), cols:[
    {k:"rk",l:"#",num:1,h:(x,v) => x.rk <= 3 ? `<span class="lv-med ${MED[x.rk-1]}">${v}</span>` : `<span class="lv-rk">${v}</span>`},
    {k:"nm",l:"Merchant",h:(x,v) => `<span class="lv-nm${x.rk<=3?" top":""}">${esc(v)}</span><small class="lv-mid">${esc(x.mid || "–")}</small>`},
    ...(cab ? [] : [{k:"cb",l:"Cabang",h:(x,v) => top(x, esc(v))}]), ...(ar || cab || AREA ? [] : [{k:"ar",l:"Area"}]),
    {k:"svm",l:"SV MTD",num:1,h:(x,v) => top(x, fC(v))}, {k:"fqm",l:"Frek MTD",num:1,h:(x,v) => top(x, fN(v))}, {k:"svy",l:"SV YTD",num:1,h:(x,v) => top(x, fC(v))}]});
  const scope = cab ? bn(cab) : ar ? title(ar) : AREA ? title(AREA) : "Region XI";
  host.textContent = `${fN(idx.length)} merchant USAK di ${scope}, posisi MTD ${m.asof.split("-").reverse().join("-")}. Diurutkan dari sales volume MTD. Klik baris untuk performance lengkap.`;
}

/* ================================================================== LVM */
function lvmFilter(kelas){
  const L = D.lvm;
  const ok = c => inArea(BAREA[c]) && (!kelas || (KELAS[c]||"Lainnya")===kelas);
  const rows = L.cube.filter(r => inArea(r[0]) && (!kelas || (KELAS[r[1]]||"Lainnya")===kelas));
  const codes = Object.keys(D.targets).filter(ok);
  return {rows, codes, ok};
}
function lvmAgg(rows){
  const NEW = ["New Akuisisi YTD","New Akuisisi MTD"];
  return { n:sum(rows,r=>r[4]), act:sum(rows,r=>r[5]), usak:sum(rows,r=>r[6]), cls:sum(rows,r=>r[7]),
    svm:sum(rows,r=>r[9]), fbm:sum(rows,r=>r[10]), svy:sum(rows,r=>r[12]), fby:sum(rows,r=>r[13]), bal:sum(rows,r=>r[14]),
    akY:sum(rows.filter(r=>NEW.includes(r[3])),r=>r[4]), akM:sum(rows.filter(r=>r[3]==="New Akuisisi MTD"),r=>r[4]) };
}
function lvmSummary(area){
  const rows = D.lvm.cube.filter(r => !area || r[0]===area);
  const codes = Object.keys(D.targets).filter(c => !area || D.targets[c].area===area);
  return {...lvmAgg(rows), tgt:tgtFor(codes)};
}
function renderLVM(){
  const L = D.lvm, kelas = $("lvmKelas").value, f = lvmFilter(kelas), a = lvmAgg(f.rows), t = tgtFor(f.codes);
  const {y,m,d} = lvmDate(), asof = `${d} ${BLN[m-1]} ${y}`;
  const pY = t.akYtd ? a.akY/t.akYtd : null, pFy = t.akFy ? a.akY/t.akFy : null, pM = t.akMtdP ? a.akM/t.akMtdP : null;
  $("lvmHero").innerHTML = `<div class="lv-hl">Total ${AREA ? esc(title(AREA)) : "Region XI"}${kelas ? ` · ${esc(kelas)}` : ""} · Akuisisi YTD ${y}</div>
    <div class="lv-hv">${fN(a.akY)}<span> / ${fN(Math.round(t.akYtd))}</span></div>
    <div class="lv-hc"><span class="lv-chip ${pY>=1?"c-ok":pY>=.9?"c-mid":"c-bad"}">${pY==null?"–":fP(pY)} dari target s.d. ${asof}</span><span class="lv-chip">MTD ${BLN[m-1]} ${fN(a.akM)}</span></div>
    <div class="lv-hb"><i style="width:${Math.min(100, (pFy||0)*100).toFixed(1)}%"></i></div>
    <div class="lv-hf"><span>Target setahun ${fN(t.akFy)}</span><b>${pFy==null?"–":fP(pFy)}</b></div>`;
  $("lvmKpis").innerHTML =
    kpi("Merchant terdaftar", fN(a.n), `${fN(a.act)} aktif bertransaksi (${fP(a.n?a.act/a.n:0)})`) +
    kpi(`Akuisisi MTD ${BLN[m-1]}`, fN(a.akM), `${pctHtml(t.akMtdP?a.akM/t.akMtdP:null)} dari target s.d. ${asof} (${fN(t.akMtdP)}) <br>Target sebulan ${fN(t.akMtd)}`, "", t.akMtd?a.akM/t.akMtd:null) +
    kpi("Merchant USAK", fN(a.usak), `${pctHtml(t.usak?a.usak/t.usak:null)} dari target ${fN(t.usak)}`, "", t.usak?a.usak/t.usak:null) +
    kpi(`Sales volume YTD`, fRp(a.svy), `MTD ${BLN[m-1]}: ${fRp(a.svm)}`) +
    kpi(`Fee based income YTD`, fRp(a.fby), `MTD ${BLN[m-1]}: ${fRp(a.fbm)}`) +
    kpi("Avg balance tabungan", fRp(a.bal), `${fN(a.cls)} rekening merchant closed`);

  const acq = L.acq.filter(r => f.ok(r[0]) || (!D.targets[r[0]] && inArea(BAREA[r[0]]) && !kelas));
  const byM = yr => Array.from({length:12},(_,i)=> sum(acq.filter(r=>r[1]===yr && r[2]===i+1), r=>r[3]));
  const cur = byM(y).map((v,i)=> i<m ? v : null);
  chart("cLvmAcq", {labels:BLN, fmt:fN, series:[S_(String(y-1), byM(y-1), C.prev), S_(String(y), cur, C.s1),
      S_("Target bulanan", Array(12).fill(t.akMtd), C.s2, {type:"line", dash:1, flat:1})]});

  const grades = ["USAK OPTIMAL","USAK IDEAL","USAK","UREG > 0","UREG = 0"];
  chart("cLvmGrade", {labels:grades, fmt:fC, horizontal:true, series:[S_("Merchant", grades.map(g=>sum(f.rows.filter(r=>r[2]===g),r=>r[4])), [C.seq[0],C.seq[2],C.seq[3],C.seq[4],C.seq[5]])]});

  // ranking cabang
  const byC = {};
  for (const r of f.rows) (byC[r[1]] || (byC[r[1]] = [])).push(r);
  const codes = [...new Set([...f.codes, ...Object.keys(byC)])];
  const rows = codes.map(c => { const g = lvmAgg(byC[c]||[]), tt = tgtFor([c]);
    return {c, nm:bn(c), a:BAREA[c]||"", k:KELAS[c]||"-", akM:g.akM, tM:tt.akMtdP, tMf:tt.akMtd, akY:g.akY, tY:tt.akYtd, usak:g.usak, tU:tt.usak, n:g.n, act:g.act, svy:g.svy,
            pM:tt.akMtdP?g.akM/tt.akMtdP:null, pY:tt.akYtd?g.akY/tt.akYtd:null, pU:tt.usak?g.usak/tt.usak:null}; });
  table($("tLvmRank"), {csv:"ranking_cabang_lvm", sort:"pY", view:AREA?0:10, rows, cols:[
    {k:"rk",l:"#",num:1,v:()=>0,h:(x,v,i)=>i+1}, {k:"c",l:"Kode"}, {k:"nm",l:"Cabang"}, {k:"a",l:"Area",f:title}, {k:"k",l:"Kelas"},
    {k:"akM",l:"Akuisisi MTD",num:1,f:fN}, {k:"tM",l:`Target s.d. ${d} ${BLN[m-1]}`,num:1,f:fN}, {k:"pM",l:"% MTD",num:1,f:pctHtml},
    {k:"akY",l:"Akuisisi YTD",num:1,f:fN}, {k:"tY",l:"Target YTD",num:1,f:fN}, {k:"pY",l:"% YTD",num:1,f:pctHtml},
    {k:"usak",l:"USAK",num:1,f:fN}, {k:"tU",l:"Target USAK",num:1,f:fN}, {k:"pU",l:"% USAK",num:1,f:pctHtml},
    {k:"n",l:"Merchant",num:1,f:fN}, {k:"svy",l:"SV YTD",num:1,f:fC}],
    foot: r => { const s = k => sum(r,x=>x[k]); return ["","Total","","","", fN(s("akM")), fN(s("tM")), pctHtml(s("tM")?s("akM")/s("tM"):null), fN(s("akY")), fN(s("tY")), pctHtml(s("tY")?s("akY")/s("tY"):null), fN(s("usak")), fN(s("tU")), pctHtml(s("tU")?s("usak")/s("tU"):null), fN(s("n")), fC(s("svy"))]; }});

  const lobs = {};
  for (const r of L.lob) if (inArea(r[0])) { const o = lobs[r[1]] || (lobs[r[1]] = {l:r[1], n:0, act:0, usak:0, sv:0}); o.n+=r[2]; o.act+=r[3]; o.usak+=r[4]; o.sv+=r[5]; }
  lvTrend(f, kelas);
  renderLvmUsak();
  table($("tLvmLob"), {csv:"lob_lvm", sort:"sv", view:AREA?0:10, rows:Object.values(lobs), cols:[
    {k:"l",l:"Kategori"}, {k:"n",l:"Merchant",num:1,f:fN}, {k:"act",l:"Aktif",num:1,f:fN}, {k:"usak",l:"USAK",num:1,f:fN}, {k:"sv",l:"SV YTD",num:1,f:fC}]});

  table($("tLvmTop"), {csv:"top_merchant_lvm", sort:"sv", view:AREA?0:10, rows:L.top.filter(x=>inArea(x.a) && (!kelas || (KELAS[x.c]||"Lainnya")===kelas)), cols:[
    {k:"nm",l:"Merchant"}, {k:"cb",l:"Cabang",v:x=>bn(x.c)}, {k:"g",l:"Grading"}, {k:"sv",l:"SV YTD",num:1,f:fC}, {k:"fb",l:"FBI YTD",num:1,f:fC}]});
}

/* ---- Tren akuisisi Livin' Merchant: bulanan / harian, ringkasan, grafik garis, tabel tren */
const LV = {f:"bln", bln:0, cab:"", scale:"fokus"};
const lvRe = () => { const k = $("lvmKelas").value; lvTrend(lvmFilter(k), k); };
function lvTrend(f, kelas){
  const L = D.lvm, {y, m, d, dim} = lvmDate();
  const acqCodes = L.acq.filter(r => f.ok(r[0]) || (!D.targets[r[0]] && inArea(BAREA[r[0]]) && !kelas)).map(r => r[0]);
  const cab = LV.cab = cabOptions($("lvCab"), [...f.codes, ...acqCodes]);
  const okC = c => cab ? c === cab : (f.ok(c) || (!D.targets[c] && inArea(BAREA[c]) && !kelas));
  const t = tgtFor(cab ? [cab] : f.codes);
  $("lvBlnW").hidden = LV.f !== "hari";
  if (!LV.bln || LV.bln > m) LV.bln = m;
  $("lvBln").innerHTML = Array.from({length:m}, (_, i) => `<option value="${i+1}">${BLN[i]} ${y}</option>`).reverse().join(""); $("lvBln").value = LV.bln;
  const scope = cab ? `${cab} - ${bn(cab)}` : AREA ? title(AREA) : "Region XI";
  let P;                                     // titik: {l, ls (label pendek), v, t (target)}
  if (LV.f === "bln"){
    const byM = (yy, mm) => sum(L.acq.filter(r => r[1] === yy && r[2] === mm && okC(r[0])), r => r[3]);
    P = Array.from({length:m}, (_, i) => ({l:`${BLN[i]} ${y}`, ls:`${BLN[i]} ${y}`, v:byM(y, i+1), t:i+1 === m ? t.akMtdP : t.akMtd, part:i+1 === m}));
    P.prev0 = byM(y-1, 12);
    $("lvTrInfo").innerHTML = `<span class="lv-tag">${esc(scope)}</span> Bulanan: akuisisi merchant baru per bulan ${y} (tanggal registrasi). Bulan berjalan dihitung s.d. ${d} ${BLN[m-1]}.`;
  } else {
    const B = BOX.lvm;
    if (!B){ $("lvStats").innerHTML = ""; $("lvChart").innerHTML = `<p class="note">Menyiapkan data harian (sekitar 12 MB)…</p>`; $("lvTbl").innerHTML = "";
      loadBox("lvm").then(() => TAB === "lvm" && LV.f === "hari" && lvTrend(f, kelas)).catch(e => $("lvChart").innerHTML = `<p class="note bad">Gagal memuat data: ${esc(e.message)}</p>`); return; }
    const mm = LV.bln, ym = `${y}-${String(mm).padStart(2, "0")}`, dm = new Date(y, mm, 0).getDate(), last = mm === m ? d : dm;
    const cnt = new Array(dm + 1).fill(0);
    for (let i = 0; i < B.n; i++){ const dt = B.d[i]; if (dt && dt.startsWith(ym) && okC(B.c[i])) cnt[+dt.slice(8, 10)]++; }
    const tD = t.akMtd / dm;
    P = Array.from({length:last}, (_, i) => ({l:`${i+1} ${BLN[mm-1]} ${y}`, ls:String(i+1), v:cnt[i+1], t:tD}));
    P.prev0 = null;
    $("lvTrInfo").innerHTML = `<span class="lv-tag">${esc(scope)}</span> Harian: akuisisi per tanggal registrasi di ${BLN[mm-1]} ${y}${mm === m ? `, s.d. ${d} ${BLN[m-1]}` : ""}. Target harian = target bulan ÷ ${dm} hari.`;
  }
  const unit = LV.f === "bln" ? "bln" : "hari", V = P.map(p => p.v), n = P.length;
  const hi = V.indexOf(Math.max(...V)), lo = V.indexOf(Math.min(...V)), lastP = P[n-1], prevV = n > 1 ? P[n-2].v : P.prev0;
  const dl = prevV == null ? null : lastP.v - prevV;
  const dTxt = dl == null ? "" : `<em class="${dl >= 0 ? "up" : "down"}">${dl >= 0 ? "+" : ""}${fN(dl)} vs ${unit === "bln" ? "bln" : "hari"} lalu</em>`;
  $("lvStats").innerHTML = `
    <div class="lv-st"><span>Akuisisi ${esc(lastP.l)}</span><b>${fN(lastP.v)}</b>${dTxt}</div>
    <div class="lv-st"><span>Tertinggi</span><b>${fN(V[hi])}</b><small>${esc(P[hi].l)}</small></div>
    <div class="lv-st"><span>Terendah</span><b>${fN(V[lo])}</b><small>${esc(P[lo].l)}</small></div>
    <div class="lv-st"><span>Total ${unit === "bln" ? `${n} bulan` : `${n} hari`}</span><b>${fN(sum(V, v => v))}</b><small>${esc(P[0].ls === P[0].l ? P[0].l : P[0].l)} – ${esc(lastP.l)}</small></div>`;
  $("lvScale").textContent = `Skala: ${LV.scale === "fokus" ? "Fokus" : "Dari nol"}`;
  $("lvScaleT").innerHTML = `${LV.scale === "fokus" ? "Fokus = sumbu mengikuti rentang data supaya naik-turun terlihat" : "Dari nol = sumbu dimulai dari 0"} · <i class="lv-d hi"></i> tertinggi · <i class="lv-d lo"></i> terendah`;
  lvLine($("lvChart"), P, hi, lo);
  $("lvTblT").textContent = `Tabel tren ${unit === "bln" ? "bulanan" : "harian"}`;
  const mn = V[lo], mx = V[hi], rng = mx - mn || 1, vMax = mx || 1;
  const ach = p => p.t ? p.v / p.t : null, achC = a => a == null ? "" : a >= 1 ? "ok" : a >= .9 ? "mid" : "bad";
  $("lvTbl").innerHTML = `<div class="tbl-wrap"><table class="lv-t"><thead><tr><th>${unit === "bln" ? "Bulan" : "Tanggal"}</th><th class="num">Akuisisi</th><th>Achieve</th><th class="num">Δ ${unit === "bln" ? "MoM" : "DoD"}</th><th>Posisi dlm rentang</th></tr></thead><tbody>
    ${P.map((p, i) => ({p, i})).reverse().map(({p, i}) => { const a = ach(p), dv = i ? p.v - P[i-1].v : P.prev0 == null ? null : p.v - P.prev0;
      return `<tr class="${i === n-1 ? "lv-now" : ""}"><td class="txt"><b>${esc(p.l)}</b>${i === n-1 ? ` <span class="lv-new">Terbaru</span>` : ""}${p.part ? ` <small class="lv-s">s.d. ${d} ${BLN[m-1]}</small>` : ""}</td>
        <td class="num lv-av" style="--w:${(p.v / vMax * 100).toFixed(1)}%"><b>${fN(p.v)}</b><small> / ${fN(Math.round(p.t))}</small></td>
        <td class="lv-ach">${a == null ? "–" : `<span class="lv-bar b-${achC(a)}"><i style="width:${Math.min(100, a * 100).toFixed(1)}%"></i><em>${fP(a)}</em></span>`}</td>
        <td class="num">${dv == null ? "–" : `<span class="lv-dp ${dv > 0 ? "up" : dv < 0 ? "down" : ""}">${dv > 0 ? "▲ +" : dv < 0 ? "▼ " : ""}${fN(dv)}</span>`}</td>
        <td class="lv-rg"><span class="lv-trk"><i style="left:${((p.v - mn) / rng * 100).toFixed(1)}%"></i></span></td></tr>`; }).join("")}
  </tbody></table></div>`;
}
function lvLine(el, P, hi, lo, resized){        // grafik garis: label nilai di tiap titik, tertinggi hijau, terendah merah
  el._lv = [P, hi, lo];                          // ukuran SVG = lebar layar asli, jadi huruf tidak ikut membesar/terpotong
  if (!el._lvRO && window.ResizeObserver){ let w0 = el.clientWidth, tm; el._lvRO = new ResizeObserver(() => { clearTimeout(tm); tm = setTimeout(() => { const w = el.clientWidth; if (w && Math.abs(w - w0) > 24 && el._lv){ w0 = w; lvLine(el, ...el._lv, true); } }, 180); }); el._lvRO.observe(el); }
  const W = Math.max(340, Math.round(el.clientWidth || 960)), H = W < 640 ? 250 : 290, L = 46, R = 22, T = 34, B = 30, n = P.length, V = P.map(p => p.v);
  const mx = Math.max(...V, 1), mn = Math.min(...V);
  let lo0 = 0, hi0 = mx;
  if (LV.scale === "fokus"){ const pad = Math.max(1, (mx - mn) * .25); lo0 = Math.max(0, Math.floor(mn - pad)); hi0 = mx + pad; }
  const nice = v => { const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, v)))); return Math.ceil(v / p * 2) / 2 * p; };
  const step = nice((hi0 - lo0) / 4) || 1; lo0 = Math.floor(lo0 / step) * step; hi0 = Math.max(lo0 + step, Math.ceil(hi0 / step) * step);
  const PX = 20, x = i => L + PX + (n === 1 ? (W - L - R - 2 * PX) / 2 : i * (W - L - R - 2 * PX) / (n - 1)), yv = v => T + (1 - (v - lo0) / (hi0 - lo0)) * (H - T - B);
  const ticks = []; for (let v = lo0; v <= hi0 + 1e-9; v += step) ticks.push(v);
  const pts = V.map((v, i) => [x(i), yv(v)]);
  const path = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join("");
  const every = n <= 14 ? 1 : n <= 20 ? 2 : 3, showV = i => n <= 16 || i === hi || i === lo || i === n - 1 || i % every === 0;
  const xl = i => n <= 14 || i % (n > 24 ? 3 : 2) === 0 || i === n - 1;
  const lw = t => Math.max(26, String(t).length * 7 + 12);   // lebar kotak label mengikuti panjang angka
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="${resized ? "" : "lv-anim"}" role="img" aria-label="Tren akuisisi: ${P.map(p => `${p.l} ${p.v}`).join(", ")}">
    <defs><linearGradient id="lvGr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="lv-g1"/><stop offset="1" class="lv-g2"/></linearGradient></defs>
    ${ticks.map(v => `<line x1="${L}" x2="${W-R}" y1="${yv(v).toFixed(1)}" y2="${yv(v).toFixed(1)}" class="lv-gl"/><text x="${L-6}" y="${(yv(v)+3.5).toFixed(1)}" text-anchor="end" class="lv-yt">${fN(Math.round(v))}</text>`).join("")}
    <path d="${path} L${pts[n-1][0].toFixed(1)},${H-B} L${pts[0][0].toFixed(1)},${H-B} Z" fill="url(#lvGr)" class="lv-area"/>
    <path d="${path}" class="lv-ln" pathLength="1"/>
    ${pts.map(([px, py], i) => `<g class="lv-pt${i === hi ? " hi" : i === lo ? " lo" : ""}" style="animation-delay:${Math.round(300 + i * 1100 / Math.max(1, n - 1))}ms"><title>${esc(P[i].l)}: ${fN(V[i])} merchant${P[i].t ? ` (target ${fN(Math.round(P[i].t))})` : ""}</title><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${i === hi || i === lo ? 4.5 : 3}"/>
      ${showV(i) ? `<rect x="${(Math.min(W - 2 - lw(fN(V[i])), Math.max(2, px - lw(fN(V[i])) / 2))).toFixed(1)}" y="${(py - 25).toFixed(1)}" width="${lw(fN(V[i]))}" height="18" rx="4"/><text x="${(Math.min(W - 2 - lw(fN(V[i])), Math.max(2, px - lw(fN(V[i])) / 2)) + lw(fN(V[i])) / 2).toFixed(1)}" y="${(py - 12).toFixed(1)}" text-anchor="middle">${fN(V[i])}</text>` : ""}</g>`).join("")}
    ${pts.map(([px], i) => xl(i) ? `<text x="${px.toFixed(1)}" y="${H - 9}" text-anchor="${n > 1 && i === 0 ? "start" : n > 1 && i === n-1 ? "end" : "middle"}" class="lv-xt${i === n-1 ? " on" : ""}">${esc(P[i].ls)}</text>` : "").join("")}
  </svg>`;
}

/* ================================================================== SCORECARD */
/* ---- Scorecard cabang per produk: podium 3 besar + peringkat 4 dan seterusnya ---- */
const SC = {p:"edc", met:{}, kelas:""};
const SC_EDCM = [["sv","Sales volume YTD"],["gSv","Growth sales volume"],["md","MDFG / fee YTD"],["tx","Transaksi YTD"],["merch","Jumlah merchant"]];
const SC_PROD = {
  edc: {l:"EDC", mets:SC_EDCM, src:"EDC menurut cabang rekening, tanpa segmen E-Commerce"},
  lvm: {l:"Livin' Merchant", mets:[["ak","Akuisisi YTD"],["pAk","% target akuisisi"],["usak","USAK"],["pU","% target USAK"]], src:"Livin' Merchant menurut cabang final"},
  ecom:{l:"E-Commerce", mets:SC_EDCM, src:"Merchant segmen E-Commerce menurut cabang rekening"},
  atm: {l:"ATM & CRM", mets:[["at","Transaksi YTD"],["af","FBI YTD"],["avg","Transaksi per mesin"],["atm","Jumlah mesin"]], src:"ATM & CRM menurut cabang mapping mesin"}};
function scRows(p){
  const R = {}, g = c => R[c] || (R[c] = {c, nm:bn(c), a:BAREA[c]||"", k:KELAS[c]||"Lainnya"});
  if (p === "edc" || p === "ecom"){
    const E = D.edc, I = Object.fromEntries(E.cols.map((c,i)=>[c,i]));
    for (const r of E.cube) if (inArea(r[0]) && ((r[2] === "E-COMMERCE") === (p === "ecom"))){
      const o = g(r[1]); for (const k of ["sv","svp","md","mdp","tx","txp","merch"]) o[k] = (o[k]||0) + (r[I[k]]||0); }
    for (const o of Object.values(R)) o.gSv = gr(o.sv, o.svp);
  } else if (p === "lvm"){
    for (const r of D.lvm.cube) if (inArea(r[0])){ const o = g(r[1]); o.ak = (o.ak||0) + (r[3].startsWith("New Akuisisi") ? r[4] : 0); o.usak = (o.usak||0) + r[6]; }
    for (const o of Object.values(R)){ const t = tgtFor([o.c]); o.pAk = t.akYtd ? o.ak/t.akYtd : null; o.pU = t.usak ? o.usak/t.usak : null; }
  } else {
    for (const m of D.atm.machines) if (inArea(m.a)){ const o = g(m.c); o.atm = (o.atm||0) + 1; o.af = (o.af||0) + mYtd(m,"f"); o.at = (o.at||0) + mYtd(m,"t"); }
    for (const o of Object.values(R)) o.avg = o.atm ? o.at/o.atm : null;
  }
  return Object.values(R).filter(o => o.c && inArea(o.a) && (!SC.kelas || o.k === SC.kelas));
}
function scFmt(p, k, v){
  if (v == null) return "–";
  if (k === "gSv") return `<span class="${v>=0?"up":"down"}">${v>=0?"▲":"▼"} ${fP(Math.abs(v))}</span>`;
  if (k === "pAk" || k === "pU") return pctHtml(v);
  if (k === "merch" || k === "atm" || k === "ak" || k === "usak") return fN(v);
  if (k === "avg") return fN(Math.round(v));
  if (k === "sv" || k === "md" || k === "af") return fRp(v);
  return fC(v);
}
const scCalm = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
function scConfetti(){                    // kertas emas jatuh pelan di belakang podium
  const C = ["#f5b800","#ffe08a","#ffffff","#c9d1da","#d8935b"];
  return Array.from({length:26}, (_,i) => `<b class="sc-cf" style="left:${(i*37+11)%100}%;--d:${(i*0.61)%7}s;--t:${7+(i*1.3)%5}s;--x:${(i%2?1:-1)*(10+(i*7)%30)}px;background:${C[i%5]}"></b>`).join("");
}
function scAnimate(met){                  // angka berjalan, sinkron dengan podium yang naik
  const host = $("scPodium"), tok = SC.tok = (SC.tok||0) + 1, p = SC.p;
  host.classList.remove("sc-go"); void host.offsetWidth; host.classList.add("sc-go");
  const sec = $("tab-cabang"); sec && (sec.classList.remove("sc-in"), void sec.offsetWidth, sec.classList.add("sc-in"));
  if (scCalm()) return;
  const delay = {"sc-p3":900, "sc-p2":1300, "sc-p1":1800};
  host.querySelectorAll(".sc-val[data-n]").forEach(el => {
    const end = +el.dataset.n, cls = el.closest(".sc-place").classList[1], wait = delay[cls] || 900, dur = 2600;
    el.innerHTML = scFmt(p, met, 0); let t0 = null;
    const step = t => { if (SC.tok !== tok) return; t0 ??= t; const k = Math.min(1, Math.max(0, (t - t0 - wait) / dur));
      const e = 1 - Math.pow(1 - k, 4); el.innerHTML = scFmt(p, met, k < 1 ? (Number.isInteger(end) ? Math.round(end * e) : end * e) : end); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
function scSub(p, o){                     // keterangan kedua di podium
  if (p === "edc" || p === "ecom") return `${fN(o.merch)} merchant${o.gSv!=null?`, SV ${o.gSv>=0?"naik":"turun"} ${fP(Math.abs(o.gSv))}`:""}`;
  if (p === "lvm") return `${fN(o.ak)} akuisisi${o.pAk!=null?`, ${fP(o.pAk)} target`:""}`;
  return `${fN(o.atm)} mesin, ${fC(o.at)} transaksi`;
}
function renderCabang(){
  const host = $("tab-cabang"); if (!host) return;
  const P = SC_PROD[SC.p], mets = P.mets, met = SC.met[SC.p] || mets[0][0], mLbl = mets.find(x=>x[0]===met)[1];
  const all = scRows(SC.p);
  const ranked = all.filter(o => o[met] != null && isFinite(o[met])).sort((x,y) => y[met] - x[met]).map((o,i) => ({...o, rk:i+1}));
  const tanpa = all.length - ranked.length;
  const kelasList = [...new Set(Object.values(KELAS).filter(Boolean))].sort();
  $("scProd").innerHTML = Object.entries(SC_PROD).map(([k,x]) => `<button type="button" data-p="${k}" class="${k===SC.p?"on":""}" aria-pressed="${k===SC.p}">${x.l}</button>`).join("");
  $("scMet").innerHTML = mets.map(([k,l]) => `<option value="${k}"${k===met?" selected":""}>${l}</option>`).join("");
  $("scKelas").innerHTML = `<option value="">Semua kelas</option>` + kelasList.map(k => `<option${k===SC.kelas?" selected":""}>${esc(k)}</option>`).join("");
  $("scProd").querySelectorAll("button").forEach(b => b.onclick = () => { if (SC.p === b.dataset.p) return; SC.p = b.dataset.p; $("tCabang")._st = null; renderCabang(); });
  $("scMet").onchange = e => { SC.met[SC.p] = e.target.value; $("tCabang")._st = null; renderCabang(); };
  $("scKelas").onchange = e => { SC.kelas = e.target.value; renderCabang(); };
  const wil = AREA ? title(AREA) : "Region XI";
  const top = ranked.slice(0, 3), place = ["sc-p2","sc-p1","sc-p3"], order = [top[1], top[0], top[2]];
  $("scPodium").innerHTML = !top.length ? `<p class="note">Belum ada data ${esc(P.l)} untuk filter ini.</p>` : `
    <div class="sc-stage" aria-hidden="true"><i class="sc-rays"></i><i class="sc-spot"></i><i class="sc-floor"></i>${scConfetti()}</div>
    <div class="sc-pod-h"><b><svg class="sc-cup" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v3a5 5 0 0 1-10 0V4Zm10 1h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3m5 2v4m-4 4h8m-6 0 .5-4h3l.5 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Juara ${esc(P.l)}</b><span>${esc(mLbl)}, ${esc(wil)}${SC.kelas?`, kelas ${esc(SC.kelas)}`:""}</span></div>
    <div class="sc-pod">${order.map((o,i) => o ? `<div class="sc-place ${place[i]}">
      <div class="sc-card"><span class="sc-medal" aria-label="Peringkat ${o.rk}">${o.rk}</span>
        <b class="sc-nm">${esc(o.nm || o.c)}</b><small>${esc(o.c)}, ${esc(title(o.a))}</small>
        <span class="sc-val" data-n="${o[met]}">${scFmt(SC.p, met, o[met])}</span><small class="sc-sub">${scSub(SC.p, o)}</small></div>
      <div class="sc-step"><span>${o.rk}</span></div></div>` : `<div class="sc-place ${place[i]} kosong"></div>`).join("")}</div>`;
  scAnimate(met);
  $("scTitle").textContent = `Peringkat ${P.l}, posisi 4 dan seterusnya`;
  $("scSub").textContent = `${P.src}. Diurutkan menurut ${mLbl}.${tanpa ? ` ${tanpa} cabang belum punya nilai ini sehingga tidak diberi peringkat.` : ""}`;
  const base = [{k:"rk",l:"#",num:1,f:fN}, {k:"c",l:"Kode"}, {k:"nm",l:"Cabang"}, {k:"a",l:"Area",f:title}, {k:"k",l:"Kelas"}];
  const cols = base.concat(mets.map(([k,l]) => ({k, l:k===met?`<b>${l}</b>`:l, num:1, h:(x,v)=>scFmt(SC.p,k,v)})));
  if (SC.p === "edc" || SC.p === "ecom") cols.splice(6, 0, {k:"svp",l:`SV YTD ${D.edc.year-1}`,num:1,f:fRp});
  table($("tCabang"), {csv:`peringkat_cabang_${SC.p}_${met}`, sort:"rk", dir:1, page:30, rows:ranked.slice(3), cols});
}

/* ================================================================== CARI MERCHANT */
const MS_MODES = {
  edc:{label:"e-Channel", box:"merchant",
       fields:[["nm","Nama merchant"],["on","Official name"],["mid","MID"],["rek","No. rekening"]]},
  lvm:{label:"Livin' Merchant", box:"lvm", fields:[["nm","Nama merchant"],["mid","MID"],["rek","No. rekening"]]},
  atm:{label:"ATM", box:null, fields:[["id","ID mesin"],["nm","Nama lokasi"]]},
};
const MS = {mode:"edc", sel:null, page:0};
const MS_PER = 10;
const digits = v => String(v||"").replace(/\D/g,"");
const cv = (o,i) => o.k[o.v[i]];                        // nilai kategori (data LVM)
const gtag = v => v==null ? "–" : `<span class="${v>=0?"up":"down"}">${v>=0?"▲":"▼"} ${fP(Math.abs(v))}</span>`;
const fieldHtml = (k,v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
function msModes(){
  if (USER.lim && MS.mode === "atm") MS.mode = "edc";
  $("msModes").innerHTML = Object.entries(MS_MODES).filter(([k]) => !(USER.lim && k === "atm")).map(([k,c]) => `<button data-m="${k}" class="${k===MS.mode?"on":""}">${c.label}</button>`).join("");
  $("msModes").querySelectorAll("button").forEach(b => b.onclick = () => {
    if (MS.mode === b.dataset.m) return;
    MS.mode = b.dataset.m; MS.sel = null; MS.page = 0; $("msQ").value = "";
    msModes(); renderMerchant(); $("msQ").focus(); });
  const f = $("msField"), cur = f.value;
  f.innerHTML = MS_MODES[MS.mode].fields.map(([k,l]) => `<option value="${k}">${l}</option>`).join("");
  if (MS_MODES[MS.mode].fields.some(x=>x[0]===cur)) f.value = cur;
}
async function renderMerchant(){
  msModes();
  const cfg = MS_MODES[MS.mode];
  if (cfg.box && !BOX[cfg.box]){
    $("msResults").innerHTML = ""; $("msDetail").innerHTML = "";
    $("msInfo").textContent = `Menyiapkan data ${cfg.label}…`;
    try { await loadBox(cfg.box); }
    catch(e){ $("msInfo").textContent = "Gagal memuat data: " + e.message; return; }
  }
  $("msInfo").textContent = "";
  msSearch();
}
function msSource(){
  const mode = MS.mode, f = $("msField").value;
  if (mode === "atm") {
    const ms = D.atm.machines;
    return {n:ms.length, area:i=>ms[i].a, text:i => f==="id" ? ms[i].id.toLowerCase() : ms[i].nm.toLowerCase(), num:false,
            score:i => sum(ms[i].f), total:D.atm.machines.length};
  }
  const m = BOX[MS_MODES[mode].box]; m._lc = m._lc || {};
  const isNum = f==="mid" || f==="rek";
  if (!isNum && !m._lc[f]) m._lc[f] = m[f].map(x => (x||"").toLowerCase());
  if (mode === "edc"){
    const iY = m.labels.length-3;
    const tx = f==="mid" && m.mids ? i => (m.mid[i]||"") + (m.mids[i] ? " "+m.mids[i] : "") : isNum ? i=>m[f][i] : i=>m._lc[f][i];
    return {n:m.n, area:i=>m.a[i], text: tx, num:isNum, score:i => mv(m,"sv",iY,i)||0};
  }
  return {n:m.n, area:i=>cv(m.a,i), text: f==="mid" ? i=>m.mid[i]+" "+m.mid2[i] : isNum ? i=>m[f][i] : i=>m._lc[f][i], num:isNum, score:i=>m.svy[i]};
}
function msSearch(){
  const mode = MS.mode, f = $("msField").value, src = msSource();
  const raw = $("msQ").value.trim(), q = src.num ? digits(raw) : raw.toLowerCase();
  const what = {edc:"MID merchant EDC & e-commerce", lvm:"merchant Livin'", atm:"mesin ATM & CRM"}[mode];
  if (q.length < (mode==="atm" ? 2 : 3)){
    $("msResults").innerHTML = `<p class="note">Ketik minimal ${mode==="atm"?2:3} karakter untuk mencari di antara ${fN(src.n)} ${what}${AREA?` di ${title(AREA)}`:""}.</p>`;
    if (!MS.sel) $("msDetail").innerHTML = "";
    return;
  }
  let hits = [];
  for (let i=0;i<src.n;i++){ if (!inArea(src.area(i))) continue; const t = src.text(i); if (t && t.includes(q)) hits.push(i); }
  hits.sort((x,y) => src.score(y) - src.score(x));
  let items, cols;
  const m = mode==="atm" ? null : BOX[MS_MODES[mode].box];
  if (mode==="edc" && f==="on"){            // grup per official name
    const g = new Map();
    for (const i of hits){ const k = (m.on[i]||"").toUpperCase(); if (!g.has(k)) g.set(k, []); g.get(k).push(i); }
    items = [...g.entries()].map(([k,idx]) => ({kind:"grp", key:k, idx, sv:sum(idx, i=>src.score(i))})).sort((a,b)=>b.sv-a.sv);
    cols = [["Official name", x=>esc(m.on[x.idx[0]])], ["Jumlah MID", x=>fN(x.idx.length), 1],
            ["Cabang pengelola", x=>{ const cs=[...new Set(x.idx.map(i=>m.c[i]))]; return cs.length>1 ? `${cs.length} cabang` : esc(cs[0]+" - "+bn(cs[0])); }],
            ["Alamat", x=>{ const a = [...new Set(x.idx.map(i=>m.al?m.al[i]:"").filter(Boolean))]; return `<span class="addr" title="${esc(a.join(" | "))}">${esc(a[0]||"–")}${a.length>1?` <small>+${a.length-1}</small>`:""}</span>`; }],
            ["SV YTD W"+m.week, x=>fC(x.sv), 1],
            ["Blended YTD", x=>{ const iY = m.labels.length-3, md = sum(x.idx, i=>mv(m,"md",iY,i)||0); return pBl(x.sv ? md/x.sv : null); }, 1]];
  } else if (mode==="edc"){
    items = hits.map(i => ({kind:"edc", i}));
    cols = [["Nama merchant", x=>esc(m.nm[x.i]||"–")], ["MID", x=>midHtml(m,x.i)], ["Official name", x=>esc(m.on[x.i]||"–")],
            ["Cabang pengelola", x=>esc(m.c[x.i]+" - "+bn(m.c[x.i]))], ["Alamat", x=>`<span class="addr" title="${esc(m.al?m.al[x.i]:"")}">${esc(m.al?m.al[x.i]:""||"–")}</span>`], ["SV YTD W"+m.week, x=>fC(src.score(x.i)), 1],
            ["Blended YTD", x=>{ const iY = m.labels.length-3, sv = src.score(x.i); return pBl(sv ? (mv(m,"md",iY,x.i)||0)/sv : null); }, 1]];
  } else if (mode==="lvm"){
    items = hits.map(i => ({kind:"lvm", i}));
    const PJ = window.PJ, qm = PJ && PJ.qrReady ? PJ.qrReady(() => { if (TAB === "merchant" && MS.mode === "lvm") msSearch(); }) : null;
    const qrN = i => !qm ? 0 : [m.mid[i], m.mid2[i]].reduce((s, v) => s + (v ? qm.get(PJ.qrKey(v)) || 0 : 0), 0);
    cols = [["Nama merchant", x=>esc(m.nm[x.i]||"–") + (qrN(x.i) ? ` <span class="qr-st qr-ok ms-qr" title="QRIS sudah diupload Admin, unduh di detail merchant">QR ada</span>` : "")], ["MID", x=>m.mid[x.i]||"–"], ["Cabang pengelola", x=>esc(m.c[x.i]+" - "+bn(m.c[x.i]))],
            ["Grading", x=>esc(cv(m.g,x.i))], ["Alamat", x=>`<span class="addr" title="${esc(m.al?m.al[x.i]:"")}">${esc(m.al?m.al[x.i]:""||"–")}</span>`], ["SV YTD", x=>fC(m.svy[x.i]), 1],
            ["Blended YTD", x=>pBl(m.svy[x.i] ? m.fby[x.i]/m.svy[x.i] : null), 1]];
  } else {
    const ms = D.atm.machines;
    items = hits.map(i => ({kind:"atm", i}));
    cols = [["ID mesin", x=>esc(ms[x.i].id)], ["Nama lokasi", x=>esc(ms[x.i].nm)], ["Jenis", x=>`<span class="pill">${ms[x.i].j}</span>`],
            ["Cabang pengelola", x=>esc(ms[x.i].c+" - "+bn(ms[x.i].c))], ["Alamat", x=>`<span class="addr" title="${esc(ms[x.i].al)}">${esc(ms[x.i].al||"–")}</span>`], ["FBI YTD", x=>fC(sum(ms[x.i].f)), 1]];
  }
  const key = x => x.kind==="grp" ? "g:"+x.key : x.kind+":"+x.i;
  const pages = Math.max(1, Math.ceil(items.length/MS_PER)); MS.page = Math.min(MS.page, pages-1);
  const shown = items.slice(MS.page*MS_PER, MS.page*MS_PER+MS_PER);
  const unit = mode==="edc" && f==="on" ? "official name" : "hasil";
  $("msResults").innerHTML = !items.length ? `<p class="note">Tidak ada yang cocok. Periksa ejaan, atau ganti jenis pencarian di sebelah kiri kolom.</p>` :
    `<p class="note">${fN(items.length)} ${unit}${mode==="edc"&&f==="on"?` (${fN(hits.length)} MID)`:""}, diurutkan dari ${mode==="atm"?"FBI":"sales volume"} terbesar. Klik baris untuk melihat performance lengkap.</p>
    <div class="tbl-wrap full"><table class="ms-list"><thead><tr>${cols.map(c=>`<th class="${c[2]?"num":""}">${c[0]}</th>`).join("")}</tr></thead>
    <tbody>${shown.map((x,n)=>`<tr data-n="${MS.page*MS_PER+n}" class="${MS.sel && key(MS.sel)===key(x)?"on":""}">${cols.map(c=>`<td class="${c[2]?"num":""}">${c[1](x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    ${pages>1?`<div class="pager"><button data-mp="-1" ${MS.page?"":"disabled"}>‹</button> Hal ${MS.page+1} / ${fN(pages)} <button data-mp="1" ${MS.page<pages-1?"":"disabled"}>›</button></div>`:""}`;
  $("msResults").querySelectorAll("[data-mp]").forEach(b => b.onclick = () => { MS.page += +b.dataset.mp; msSearch(); });
  $("msResults").querySelectorAll("tr[data-n]").forEach(tr => tr.onclick = () => {
    MS.sel = items[+tr.dataset.n]; msSearch(); $("msDetail").scrollIntoView({behavior:"smooth", block:"start"}); });
  if (items.length === 1 && (!MS.sel || key(MS.sel)!==key(items[0]))) MS.sel = items[0];
  if (MS.sel && MS.sel.kind !== {edc:(f==="on"?"grp":"edc"), lvm:"lvm", atm:"atm"}[mode] && !(mode==="edc" && MS.sel.kind==="edc")) MS.sel = null;
  msShow();
}
function msShow(){
  const x = MS.sel; if (!x) { $("msDetail").innerHTML = ""; return; }
  if (x.kind === "edc") edcDetail([x.i], null);
  else if (x.kind === "grp") edcDetail(x.idx, x.key);
  else if (x.kind === "lvm") lvmDetail(x.i);
  else atmDetail(D.atm.machines[x.i]);
}

/* ---- EDC & e-commerce: satu MID, atau grup official name ---- */
const mv = (m,k,j,i) => (m[k][j] ? m[k][j][i] : null);
const pBl = v => v==null || !isFinite(v) ? "–" : (v*100).toLocaleString("id-ID",{minimumFractionDigits:2,maximumFractionDigits:2})+"%";   // blended = fee ÷ SV
function mdrList(m, idx){
  const a = [...new Set(idx.map(i=>m.mc[i]).filter(v=>v!=null))], b = [...new Set(idx.map(i=>m.mq[i]).filter(v=>v!=null))];
  const f = arr => arr.length ? arr.sort((x,y)=>x-y).map(v=>String(v).replace(".",",")+"%").join(" / ") : null;
  const p = []; if (f(a)) p.push(`Off-us kartu kredit ${f(a)}`); if (f(b)) p.push(`QRIS off-us ${f(b)}`);
  return p.join("; ") || "–";
}
function listText(arr, fmt=v=>v){
  const u = [...new Set(arr.filter(Boolean))];
  if (!u.length) return "–";
  return u.slice(0,3).map(v=>esc(fmt(v))).join("<br>") + (u.length>3 ? `<small>dan ${u.length-3} lainnya</small>` : "");
}
const isGrp = (m,i) => !!(m.gab && m.gab[i]);
const midHtml = (m,i) => isGrp(m,i) ? `<span class="pill grp">Group</span>${m.mids && m.mids[i] ? `<small class="muted">${esc(m.mids[i].split(" ").join(", "))}</small>` : ""}` : (m.mid[i]||"–");
const midTxt = (m,i) => isGrp(m,i) ? "Group" + (m.mids && m.mids[i] ? ` (${m.mids[i].split(" ").join(", ")})` : "") : (m.mid[i]||"");
const lobLbl = () => (D && D.edc && D.edc.lobsrc && D.edc.lobsrc !== "LOB") ? "LOB MCC" : "LOB";
function edcDetail(idx, groupKey){
  const m = BOX.merchant, L = m.labels.length, iY = L-3, iP = L-4, iW = L-1, iW1 = L-2, w = m.week, y = m.year;
  const single = idx.length === 1 && !groupKey, i0 = idx[0];
  // jumlahkan per label; avg funding dihitung sekali per rekening
  const tot = {};
  for (const k of ["sv","tx","md","fd"]) tot[k] = m.labels.map((_,j) => {
    if (!m[k][j]) return null;
    if (k !== "fd") return sum(idx, i => m[k][j][i]);
    const seen = new Set(); let s = 0;
    for (const i of idx){ const r = m.rek[i]; if (r && seen.has(r)) continue; if (r) seen.add(r); s += m[k][j][i]; }
    return s; });
  const val = (k,j) => tot[k][j];
  const wk = (k,fmt) => `W${w}: ${fmt(val(k,iW)||0)} ${grHtml(val(k,iW)||0, val(k,iW1)||0, `vs W${w-1}`)}`;
  const areasTxt = [...new Set(idx.map(i=>m.a[i]))].map(title).join(", ");
  const head = single
    ? `<h2>${esc(m.nm[i0]||"–")}</h2><span class="pill">${esc(areasTxt)}</span>`
    : `<h2>${esc(m.on[i0]||groupKey)}</h2><span class="pill">${fN(idx.length)} MID</span><span class="pill">${esc(areasTxt)}</span>`;
  const fields = single ? [
      ["Nama merchant", esc(m.nm[i0]||"–")], ["MID", isGrp(m,i0) ? `Group${m.mids && m.mids[i0] ? `<small>MID: ${esc(m.mids[i0].split(" ").join(", "))}</small>` : ""}` : (m.mid[i0]||"–")], ["Official name", esc(m.on[i0]||"–")],
      ["Cabang pengelola", esc(m.c[i0]+" - "+bn(m.c[i0]))], ["Segment", esc(m.s[i0]||"–")],
      [lobLbl(), esc(m.l[i0]||"–") + (m.l5[i0] && m.l5[i0]!=="Lainnya" ? `<small>LOB fokus: ${esc(m.l5[i0])}</small>` : "")],
      ["MDR", mdrList(m,[i0])], ["No. rekening", m.rek[i0]||"–"], ["Jumlah EDC", `${fN(m.edc[i0])} ${edcTag(m.edc[i0])}`], ["Alamat", esc((m.al&&m.al[i0])||"–")]]
    : [
      ["Official name", esc(m.on[i0]||"–")], ["Jumlah MID", fN(idx.length)],
      ["Jumlah nama merchant", fN(new Set(idx.map(i=>m.nm[i])).size)],
      ["Cabang pengelola", listText(idx.map(i=>m.c[i]), c=>c+" - "+bn(c))], ["Segment", listText(idx.map(i=>m.s[i]))],
      [lobLbl(), listText(idx.map(i=>m.l[i]))], ["MDR", mdrList(m,idx)], ["Alamat", m.al ? listText(idx.map(i=>m.al[i])) : "–"],
      ["No. rekening", `${fN(new Set(idx.map(i=>m.rek[i]).filter(Boolean)).size)} rekening`], ["Jumlah EDC", `${fN(sum(idx,i=>m.edc[i]))} ${edcTag(sum(idx,i=>m.edc[i]))}<br><small class="muted">${fN(idx.filter(i=>m.edc[i]>0).length)} MID EDC Active, ${fN(idx.filter(i=>!(m.edc[i]>0)).length)} MID EDC Inactive</small>`]];
  const members = single ? "" : `<div class="panel"><div class="panel-head"><h3>Merchant dalam official name ini</h3><p>Klik baris untuk melihat performance per MID</p></div><div id="msMembers"></div></div>`;
  $("msDetail").innerHTML = `
    <div class="panel ms-head"><div class="ms-title">${head}</div><dl class="ms-fields">${fields.map(f=>fieldHtml(f[0],f[1])).join("")}</dl></div>
    <div class="kpis">
      ${kpi(`Sales volume YTD W${w} ${y}`, fRp(val("sv",iY)||0), grHtml(val("sv",iY)||0, val("sv",iP)||0, `dibanding ${y-1}`) + "<br>" + wk("sv",fRp))}
      ${kpi(`Frekuensi YTD W${w} ${y}`, fN(val("tx",iY)||0), grHtml(val("tx",iY)||0, val("tx",iP)||0, `dibanding ${y-1}`) + "<br>" + wk("tx",fN))}
      ${kpi(`MDFG YTD W${w} ${y}`, fRp(val("md",iY)||0), grHtml(val("md",iY)||0, val("md",iP)||0, `dibanding ${y-1}`) + "<br>" + wk("md",fRp))}
      ${(() => { const b = j => val("sv",j) ? (val("md",j)||0)/val("sv",j) : null, c = b(iY), p = b(iP), cw = b(iW), pw = b(iW1);
        const p2 = v => v==null ? "–" : (v*100).toLocaleString("id-ID",{minimumFractionDigits:2,maximumFractionDigits:2})+"%";
        const pp = (a,z,t) => a==null || z==null ? "" : (d => `<span class="${d>=0?"up":"down"}">${d>=0?"▲ +":"▼ "}${d.toLocaleString("id-ID",{minimumFractionDigits:2,maximumFractionDigits:2})} pp</span> ${t}`)((a-z)*100);
        return kpi(`MDR blended YTD W${w} ${y}`, p2(c), `${pp(c,p,`dibanding ${y-1} (${p2(p)})`) || "MDFG ÷ sales volume"}<br>W${w}: ${p2(cw)} ${pp(cw,pw,`vs W${w-1}`)}`); })()}
      ${kpi(`Avg funding W${w} ${y}`, fRp(val("fd",iY)||0), grHtml(val("fd",iY)||0, val("fd",iP)||0, `dibanding W${w} ${y-1}`) + (single?"":"<br>dihitung sekali per rekening"))}
    </div>
    <div class="grid g2">
      ${[["sv","Sales volume (SV)"],["tx","Frekuensi transaksi"],["md","MDFG"],["fd","Avg funding"]].map(([k,t]) =>
        `<div class="panel"><div class="panel-head"><h3>${t}</h3><p>Full year per tahun, lalu YTD minggu ${w} ${y-1} dan ${y}</p></div><div class="chart sm"><div id="msc_${k}" class="mc"></div></div></div>`).join("")}
    </div>${members}`;
  const labs = m.labels.slice(0, L-2).map(l => l.replace(`YTD W${w} `, "YTD "));
  const colr = labs.map((_,j) => j === L-3 ? C.s2 : j === L-4 ? C.prev : "#f5b49a");
  for (const k of ["sv","tx","md","fd"])
    drawChart($("msc_"+k), {labels:labs, fmt:k==="tx"?fN:fC, series:[S_({sv:"Sales volume",tx:"Frekuensi",md:"MDFG",fd:"Avg funding"}[k], labs.map((_,j)=>val(k,j)), colr)]});
  if (!single){
    table($("msMembers"), {sort:"sv", page:15, full:true, search:idx.length>15, csv:"merchant_"+(m.on[i0]||"grup").slice(0,30), rowKey:x=>String(x.i), onRow:k => { MS.sel = {kind:"edc", i:+k}; msShow(); $("msDetail").scrollIntoView({behavior:"smooth", block:"start"}); },
      rows:idx.map(i=>({i, nm:m.nm[i], mid:midTxt(m,i), c:m.c[i], s:m.s[i], sv:mv(m,"sv",iY,i)||0, svp:mv(m,"sv",iP,i)||0, md:mv(m,"md",iY,i)||0})), cols:[
      {k:"nm",l:"Nama merchant"}, {k:"mid",l:"MID"}, {k:"cb",l:"Cabang pengelola",v:x=>x.c+" - "+bn(x.c)}, {k:"s",l:"Segment"},
      {k:"svp",l:`SV YTD ${y-1}`,num:1,f:fC}, {k:"sv",l:`SV YTD ${y}`,num:1,f:fC}, {k:"g",l:"Growth",num:1,v:x=>gr(x.sv,x.svp),h:(x,v)=>gtag(v)}, {k:"md",l:"MDFG YTD",num:1,f:fC}]});
  }
}

/* ---- Livin' Merchant ---- */
function lvmDetail(i){
  const m = BOX.lvm, [y,mo,d] = m.asof.split("-").map(Number);
  const prevM = BLN[(mo+10)%12] + " " + (mo===1?y-1:y), curM = `${BLN[mo-1]} ${y}`, lyM = `${BLN[mo-1]} ${y-1}`;
  const pct = (g, now) => (now-g) ? g/(now-g) : null;
  const fields = [
    ["Nama merchant", esc(m.nm[i]||"–")], ["MID static", m.mid[i]||"–"], ["MID dynamic", m.mid2[i]||"–"], ["No. rekening", m.rek[i]||"–"],
    ["Cabang pengelola", esc(m.c[i]+" - "+bn(m.c[i]))], ["LOB", esc(cv(m.lob,i))], ["Alamat", esc((m.al && m.al[i]) || "–")],
    ["Kecamatan", m.kec ? esc(cv(m.kec,i)) : "–"], ["Kabupaten/kota", esc(cv(m.kab,i))],
    ["Tanggal registrasi", m.d[i] ? m.d[i].split("-").reverse().join("-") : "–"], ["Jenis usaha", esc(cv(m.ct,i))], ["Tipe akun", esc(cv(m.ta,i))],
    ["Status transaksi", esc(cv(m.st,i))], ["Grading", esc(cv(m.g,i))], ["USAK", m.u[i] ? "Ya" : "Tidak"],
    ["Status rekening", esc(cv(m.sr,i))], ["Card dongle", esc(cv(m.dg,i))], ["Tagging akuisisi", esc(cv(m.tg,i))]];
  const dongle = m.dsvy[i] || m.dfqy[i];
  $("msDetail").innerHTML = `
    <div class="panel ms-head"><div class="ms-title"><h2>${esc(m.nm[i]||"–")}</h2><span class="pill">${esc(title(cv(m.a,i)))}</span><span class="pill">${esc(cv(m.g,i))}</span></div>
      <dl class="ms-fields">${fields.map(f=>fieldHtml(f[0],f[1])).join("")}</dl></div>
    <div class="kpis">
      ${kpi("Frekuensi YTD", fN(m.fqy[i]), `MTD ${BLN[mo-1]}: ${fN(m.fqm[i])}` + (dongle?`<br>Card dongle YTD: ${fN(m.dfqy[i])}`:""))}
      ${kpi("Sales volume YTD", fRp(m.svy[i]), `MTD ${BLN[mo-1]}: ${fRp(m.svm[i])}` + (dongle?`<br>Card dongle YTD: ${fRp(m.dsvy[i])}`:""))}
      ${kpi("Fee based income YTD", fRp(m.fby[i]), `MTD ${BLN[mo-1]}: ${fRp(m.fbm[i])}` + (dongle?`<br>Card dongle YTD: ${fRp(m.dfby[i])}`:""))}
      ${kpi("Blended YTD", pBl(m.svy[i] ? m.fby[i]/m.svy[i] : null), `Fee based income ÷ sales volume<br>MTD ${BLN[mo-1]}: ${pBl(m.svm[i] ? m.fbm[i]/m.svm[i] : null)}`)}
      ${kpi("Avg balance tabungan", fRp(m.bal[i]), `${gtag(pct(m.balm[i],m.bal[i]))} MoM<br>${gtag(pct(m.baly[i],m.bal[i]))} YoY`)}
      ${kpi("Avg balance CIF", fRp(m.cif[i]), `${gtag(pct(m.cifm[i],m.cif[i]))} MoM<br>${gtag(pct(m.cify[i],m.cif[i]))} YoY`)}
    </div>
    <div class="grid g2">
      <div class="panel"><div class="panel-head"><h3>Avg balance tabungan</h3><p>${lyM}, ${prevM}, dan ${curM}</p></div><div class="chart sm"><div id="msl_bal" class="mc"></div></div></div>
      <div class="panel"><div class="panel-head"><h3>Avg balance CIF</h3><p>${lyM}, ${prevM}, dan ${curM}</p></div><div class="chart sm"><div id="msl_cif" class="mc"></div></div></div>
    </div>`;
  const qh = document.createElement("div"); qh.className = "panel ms-qrp"; qh.id = "msQr"; qh.hidden = true;
  $("msDetail").querySelector(".ms-head").after(qh);
  if (window.PJ && window.PJ.qrSection) window.PJ.qrSection(qh, [m.mid[i], m.mid2[i]]);
  const labs = [lyM, prevM, curM], cols = [C.prev, "#86d9b9", C.s3];
  drawChart($("msl_bal"), {labels:labs, fmt:fC, series:[S_("Avg balance tabungan", [m.bal[i]-m.baly[i], m.bal[i]-m.balm[i], m.bal[i]], cols)]});
  drawChart($("msl_cif"), {labels:labs, fmt:fC, series:[S_("Avg balance CIF", [m.cif[i]-m.cify[i], m.cif[i]-m.cifm[i], m.cif[i]], cols)]});
}

/* ---- ATM / CRM per ID mesin ---- */
function atmDetail(x, host="msDetail", pfx="msa_"){
  const A = D.atm, n = A.last+1, L = BLN[A.last];
  const k = (lbl, key, fmt) => kpi(`${lbl} YTD ${A.year}`, fmt(sum(x[key])), `${L}: ${fmt(x[key][n-1])} ${n>1?grHtml(x[key][n-1], x[key][n-2], "MoM"):""}`);
  const crm = x.j === "CRM";
  $(host).innerHTML = `
    <div class="panel ms-head"><div class="ms-title"><h2>${esc(x.nm)}</h2><span class="pill">${x.j}</span><span class="pill">${esc(title(x.a))}</span>${host!=="msDetail"?`<button class="btn-sm ms-close" data-close>Tutup</button>`:""}</div>
      <dl class="ms-fields">${[["ID mesin", esc(x.id)], ["Nama lokasi", esc(x.nm)], ["Jenis", x.j], ["Tipe mesin", esc(x.ms||"–")],
        ["Lokasi", esc(title(x.g))], ["Kota", esc(x.kt||"–")], ["Cabang pengelola", esc(x.c+" - "+bn(x.c))], ["Area", esc(title(x.a))],
        [crm?`Kuadran ${L}`:`Tier ${L}`, qChip(x.q)], ["Jenis lokasi", esc(title(x.jl||"–"))], ["Alamat", esc(x.al||"–")],
        ["Koordinat", x.ll ? `<a href="https://www.google.com/maps?q=${x.ll[0]},${x.ll[1]}" target="_blank" rel="noopener">${x.ll[0].toFixed(5)}, ${x.ll[1].toFixed(5)}</a>` : "–"]].map(f=>fieldHtml(f[0],f[1])).join("")}</dl></div>
    <div class="panel"><div class="panel-head"><h3>Series kuadran</h3><p>Posisi kuadran mesin ini setiap bulan, Januari–${L} ${A.year}</p></div>
      <div class="q-series">${(x.qs||[]).map((q,i)=>`<div><span>${BLN[i]}</span>${qChip(q)}</div>`).join("")}</div></div>
    <div class="kpis">${k("Transaksi","t",fN)}${k("Volume","v",fRp)}${k("Fee based income","f",fRp)}${crm ? k("Volume setor tunai","vs",fRp) + k("Transaksi setor tunai","ts",fN) : ""}</div>
    <div class="grid g2">
      ${[["t","Transaksi per bulan"],["v","Volume per bulan"],["f","Fee based income per bulan"]].concat(crm?[["vs","Volume setor tunai per bulan"]]:[]).map(([kk,t]) =>
        `<div class="panel"><div class="panel-head"><h3>${t}</h3><p>Januari–${L} ${A.year}</p></div><div class="chart sm"><div id="${pfx}${kk}" class="mc"></div></div></div>`).join("")}
    </div>`;
  for (const kk of ["t","v","f"].concat(crm?["vs"]:[]))
    drawChart($(pfx+kk), {labels:BLN.slice(0,n), fmt:kk==="t"?fN:fC, series:[S_("Nilai", x[kk], C.s1)]});
  const cl = $(host).querySelector("[data-close]"); if (cl) cl.onclick = () => { $(host).innerHTML = ""; if (MAP.sel) { MAP.sel = null; mapMarkers(); } };
}

/* ---- Kuadran: warna & series ---- */
const Q_STYLE = {A:["#dff3e6","#0c6a36"], B:["#e1edfb","#1d5fae"], C:["#e3f4f6","#127080"], D:["#fbe4e3","#b42a2a"], E:["#fdeeda","#a2560b"], F:["#eceef1","#5b6672"],
                 "Tier 1":["#dff3e6","#0c6a36"], "Tier 2":["#e1edfb","#1d5fae"], "Tier 3":["#fdf1d3","#8a5a00"], "Tier 4":["#fbe4e3","#b42a2a"]};
const Q_NAME = {A:"Best performance", B:"FBI driven", C:"Trx driven", D:"Non performing", E:"Under performing", F:"Kategori khusus",
                "Tier 1":"Tier 1, terbaik", "Tier 2":"Tier 2", "Tier 3":"Tier 3", "Tier 4":"Tier 4, terendah"};
function qChip(q){
  const st = Q_STYLE[q]; if (!st) return `<span class="qchip">${esc(q||"–")}</span>`;
  return `<span class="qchip" style="background:${st[0]};color:${st[1]}" title="${esc(Q_NAME[q]||q)}">${esc(q.replace("Tier ","T"))}</span>`;
}
const qStrip = qs => `<span class="qstrip">${(qs||[]).map((q,i)=>`<i style="background:${(Q_STYLE[q]||["#eceef1"])[0]};color:${(Q_STYLE[q]||[0,"#5b6672"])[1]}" title="${BLN[i]}: ${esc(q)}">${esc(String(q).replace("Tier ","").slice(0,1))}</i>`).join("")}</span>`;
function renderQSeries(ms, n){
  const jenis = [...new Set(ms.map(m => m.j))].filter(j => j==="CRM" || j==="ATM").sort((a,b) => a==="CRM" ? -1 : 1);
  const ORDER = ["A","B","C","D","E","F","Tier 1","Tier 2","Tier 3","Tier 4","-"];
  $("atmQSeries").innerHTML = jenis.map(j => {
    const g = ms.filter(m => m.j === j);
    const cats = ORDER.filter(q => g.some(m => (m.qs||[]).includes(q)));
    const cnt = (q,i) => g.filter(m => (m.qs||[])[i] === q).length;
    const head = `<tr><th>${j==="CRM"?"CRM":"ATM tunai"} (${fN(g.length)} mesin)</th>${BLN.slice(0,n).map(b=>`<th class="num">${b}</th>`).join("")}</tr>`;
    const body = cats.map(q => `<tr><td>${qChip(q)} <span class="qname">${esc(Q_NAME[q] || (q==="-"?"Tanpa kuadran":""))}</span></td>${
      Array.from({length:n},(_,i)=>{ const c = cnt(q,i), share = g.length ? c/g.length : 0;
        const al = Math.min(.85, share*1.15);
        return `<td class="num qcell" style="background:rgba(42,120,214,${al.toFixed(3)})${al>.5?";color:#fff":""}" title="${BLN[i]}: ${fN(c)} mesin (${fP(share)})">${c?fN(c):"·"}</td>`; }).join("")}</tr>`).join("");
    return `<div class="tbl-wrap full q-tbl"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
  }).join("") || `<p class="note">Tidak ada mesin untuk filter ini.</p>`;
}

/* ---- Peta ATM (Leaflet + OpenStreetMap, dimuat saat dibutuhkan) ---- */
const MAP = {L:null, map:null, layer:null, sel:null, loading:null, ms:[]};
function loadLeaflet(){
  if (window.L) return Promise.resolve(window.L);
  if (MAP.loading) return MAP.loading;
  MAP.loading = new Promise((ok, no) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css"; document.head.appendChild(css);
    const js = document.createElement("script"); js.src = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";
    js.onload = () => ok(window.L); js.onerror = () => { MAP.loading = null; no(new Error("library peta tidak bisa dimuat")); };
    document.head.appendChild(js);
    setTimeout(() => { if (!window.L) { MAP.loading = null; no(new Error("waktu habis memuat library peta")); } }, 15000);
  });
  return MAP.loading;
}
async function renderAtmMap(ms){
  MAP.ms = ms;
  const box = $("atmMap"), note = $("atmMapNote");
  const withLL = ms.filter(m => m.ll);
  note.textContent = `${fN(withLL.length)} mesin di peta${withLL.length < ms.length ? `, ${fN(ms.length - withLL.length)} tanpa koordinat` : ""}. Klik titik untuk melihat performance lengkap.`;
  let L;
  try { L = await loadLeaflet(); }
  catch(e){ box.innerHTML = `<div class="map-fail">Peta tidak bisa ditampilkan: ${esc(e.message)}. Kemungkinan jaringan memblokir cdn.jsdelivr.net atau tile.openstreetmap.org.</div>`; return; }
  if (!MAP.map){
    box.innerHTML = "";
    MAP.map = L.map(box, {zoomControl:true, scrollWheelZoom:false, preferCanvas:true}).setView([-8.6, 117.5], 7);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'}).addTo(MAP.map);
    MAP.map.on("focus", () => MAP.map.scrollWheelZoom.enable());
    MAP.map.on("blur", () => MAP.map.scrollWheelZoom.disable());
  }
  setTimeout(() => MAP.map.invalidateSize(), 0);
  mapMarkers(true);
}
const PIN_CACHE = {};
function pinIcon(color, big){       // ikon lokasi (pin) berwarna sesuai jenis mesin
  const k = color + big; if (PIN_CACHE[k]) return PIN_CACHE[k];
  const w = big ? 34 : 24, h = Math.round(w * 1.33);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 24 32"><path d="M12 0.8C5.8 0.8 0.8 5.7 0.8 11.9c0 8.3 9.6 18.3 10.4 19.1a1.1 1.1 0 0 0 1.6 0c.8-.8 10.4-10.8 10.4-19.1C23.2 5.7 18.2.8 12 .8Z" fill="${color}" stroke="${big?"#0e2a47":"#fff"}" stroke-width="${big?2:1.6}"/><circle cx="12" cy="11.8" r="4.3" fill="#fff"/></svg>`;
  return PIN_CACHE[k] = window.L.divIcon({className:"atm-pin", html:svg, iconSize:[w,h], iconAnchor:[w/2,h-1], tooltipAnchor:[0,0]});
}
function mapMarkers(fit){
  const L = window.L; if (!L || !MAP.map) return;
  if (MAP.layer) MAP.layer.remove();
  MAP.layer = L.featureGroup();
  const n = D.atm.last + 1;
  for (const m of MAP.ms){
    if (!m.ll) continue;
    const on = MAP.sel === m.id;
    const mk = L.marker(m.ll, {icon:pinIcon(m.j==="CRM"?C.s2:C.s1, on), zIndexOffset:on?1000:0, riseOnHover:true, keyboard:false});
    mk.bindTooltip(`<b>${esc(m.nm)}</b><br>${esc(m.id)} · ${m.j} · kuadran ${esc(m.q)}<br>FBI YTD ${fRp(sum(m.f))}`, {direction:"top", offset:[0, on?-38:-28]});
    mk.on("click", () => { MAP.sel = m.id; mapMarkers(); atmDetail(m, "atmMapDetail", "mpa_"); $("atmMapDetail").scrollIntoView({behavior:"smooth", block:"start"}); });
    MAP.layer.addLayer(mk);
  }
  MAP.layer.addTo(MAP.map);
  if (fit && MAP.layer.getLayers().length) MAP.map.fitBounds(MAP.layer.getBounds(), {padding:[24,24], maxZoom:13});
}

/* ================================================================== KELOLA PENGGUNA (admin) */
let US_ROWS = [];
const avatarHtml = (foto, nama, cls="") => foto
  ? `<span class="avatar ${cls}" style="background-image:url(${foto})"></span>`
  : `<span class="avatar ${cls}"><span>${esc(String(nama||"?").trim().split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase())}</span></span>`;
let PW_REQ = [];
function usBadge(){
  const pend = US_ROWS.filter(u => u.status === "menunggu").length + PW_REQ.length;
  $("pendBadge").hidden = !pend; $("pendBadge").textContent = pend;
  $("pendBadge").title = "Pendaftaran menunggu dan permintaan lupa password";
}
async function loadUsers(){
  US_ROWS = await sb("/rest/v1/profiles?select=id,username,nama,jabatan,unit_kerja,foto,status,role,akses,created_at,wajib_ganti_pw,pw_reset_at&order=created_at.desc") || [];
  try { PW_REQ = await sb("/rest/v1/pw_request?status=eq.menunggu&select=*&order=created_at.asc") || []; } catch(e){ PW_REQ = []; }
  usBadge();
}
const canResetPw = u => !!USER && u.id !== (SESSION && SESSION.user && SESSION.user.id) && (USER.role === "raja" || !["admin","ratu","raja"].includes(u.role));
function tempPw(){
  const L = "ABCDEFGHJKMNPQRSTUVWXYZ", l = "abcdefghjkmnpqrstuvwxyz", d = "23456789", r = new Uint32Array(8); crypto.getRandomValues(r);
  return "Tbr" + [l,l,L,l,d,d,d,d].map((s, i) => s[r[i] % s.length]).join("");
}
function openResetPw(u, req){
  dlgOpen("Atur ulang password", `Akun ${u.username} (${u.nama})`, `
    <form id="rpForm" class="rs-form" autocomplete="off">
      <p class="rs-by">Password akun yang sama diganti dengan password sementara. Riwayat, pengajuan, dan data akun tetap utuh. Semua sesi akun ini di perangkat lain akan dikeluarkan, dan pengguna wajib membuat password baru saat masuk.</p>
      ${req && req.catatan ? `<p class="rs-by"><b>Catatan dari pengguna:</b> ${esc(req.catatan)}</p>` : ""}
      <label>Password sementara<div class="rp-row"><input type="text" id="rpPw" value="${tempPw()}" minlength="8" maxlength="40" spellcheck="false" autocapitalize="none" required><button type="button" class="kc-dl rs-back" id="rpGen">Buat acak</button></div></label>
      <p class="rs-err" id="rpErr" role="alert"></p>
      <div class="rs-btns"><button type="button" class="kc-dl rs-back" id="rpCancel">Batal</button><button type="submit" class="head-btn" id="rpSave">Atur ulang password</button></div>
    </form>`);
  $("rpGen").onclick = () => { $("rpPw").value = tempPw(); };
  $("rpCancel").onclick = dlgClose;
  $("rpForm").onsubmit = async ev => {
    ev.preventDefault();
    const pw = $("rpPw").value.trim(), err = $("rpErr"), btn = $("rpSave");
    err.textContent = "";
    if (pw.length < 8 || !/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) { err.textContent = "Password sementara minimal 8 karakter, berisi huruf dan angka."; return; }
    btn.disabled = true; btn.textContent = "Menyimpan…";
    try {
      await sb("/rest/v1/rpc/admin_reset_password", {method:"POST", body:{uid:u.id, temp_pw:pw}});
      logAct("atur ulang password", u.username);
      u.wajib_ganti_pw = true; PW_REQ = PW_REQ.filter(r => r.user_id !== u.id); usBadge(); drawUsers();
      const pesan = `Halo ${u.nama}, password akun Dashboard Transaction Banking Retail Anda (username: ${u.username}) sudah diatur ulang.\nPassword sementara: ${pw}\nBuka https://enncreative.github.io/tbrsebelas/ lalu masuk. Anda akan diminta membuat password baru. Jangan bagikan password ini ke orang lain.`;
      const hp = req && req.catatan ? (req.catatan.replace(/[\s.()-]/g, "").match(/(\+?62|0)8\d{7,12}/) || [])[0] : null;
      const wa = hp ? "62" + hp.replace(/^\+?62|^0/, "") : "";
      $("mDlgBody").innerHTML = `<div class="rs-form">
        <p class="rs-err rs-ok">Password ${esc(u.username)} sudah diatur ulang.</p>
        <p class="rs-by">Kirim password sementara ini ke pengguna lewat jalur pribadi. Password ini tidak disimpan dan tidak bisa dilihat lagi setelah jendela ditutup.</p>
        <div class="rp-show"><code>${esc(pw)}</code></div>
        <div class="rs-btns"><button type="button" class="kc-dl rs-back" id="rpCopy">Salin pesan</button>
        <a class="head-btn" id="rpWa" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(pesan)}">Kirim lewat WhatsApp${hp ? ` ke ${esc(hp)}` : ""}</a></div>
      </div>`;
      $("rpCopy").onclick = async () => { try { await navigator.clipboard.writeText(pesan); $("rpCopy").textContent = "Tersalin"; } catch(e){ prompt("Salin pesan ini:", pesan); } };
    } catch(e){ err.textContent = "Gagal: " + e.message; btn.disabled = false; btn.textContent = "Atur ulang password"; }
  };
}
function drawPwReq(){
  const box = $("pwReqPanel"); if (!box) return;
  box.hidden = !PW_REQ.length;
  if (!PW_REQ.length) return;
  $("pwReqList").innerHTML = `<div class="tbl-wrap full"><table class="us-tbl"><thead><tr><th>Pegawai</th><th>Username</th><th>Peran</th><th>Diminta</th><th>Catatan</th><th></th></tr></thead><tbody>
    ${PW_REQ.map(r => { const u = US_ROWS.find(x => x.id === r.user_id) || {nama:"–", username:"–"}; const ok = u.id && canResetPw(u);
      return `<tr data-r="${r.id}"><td><div class="us-who">${avatarHtml(u.foto, u.nama, "sm")}<b>${esc(u.nama)}</b></div></td><td>${esc(u.username)}</td>
      <td>${esc((ROLE_OPTS.find(x => x[0] === u.role) || ["", u.role || "–"])[1])}</td>
      <td>${new Date(r.created_at).toLocaleString("id-ID",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}</td><td>${esc(r.catatan || "–")}</td>
      <td class="us-act"><button class="btn-sm pri" data-act="rp"${ok ? "" : ' disabled title="Akun admin hanya bisa diatur ulang oleh Super Admin"'}>Atur ulang password</button><button class="btn-sm" data-act="tolak">Tolak</button></td></tr>`; }).join("")}</tbody></table></div>`;
  $("pwReqList").querySelectorAll("tr[data-r]").forEach(tr => {
    const r = PW_REQ.find(x => String(x.id) === tr.dataset.r), u = US_ROWS.find(x => x.id === r.user_id);
    tr.querySelector('[data-act="rp"]').onclick = () => u && openResetPw(u, r);
    tr.querySelector('[data-act="tolak"]').onclick = async () => {
      if (!confirm(`Tolak permintaan lupa password dari ${u ? u.username : "akun ini"}?`)) return;
      try { await sb("/rest/v1/rpc/admin_tolak_reset", {method:"POST", body:{req_id:r.id}}); logAct("tolak permintaan lupa password", u ? u.username : "");
            PW_REQ = PW_REQ.filter(x => x.id !== r.id); usBadge(); drawPwReq(); }
      catch(e){ alert("Gagal: " + e.message); }
    };
  });
}
async function renderUsers(){
  if (!isAdm()) { $("usList").innerHTML = `<p class="note">Menu ini hanya untuk admin.</p>`; return; }
  $("usList").innerHTML = `<p class="note">Memuat daftar pengguna…</p>`;
  try { await loadUsers(); } catch(e){ $("usList").innerHTML = `<p class="note">Gagal memuat: ${esc(e.message)}</p>`; return; }
  drawUsers();
}
const ROLE_OPTS = [["user","Pengguna TBR"],["user_atf","Pengguna ATF"],["outbranch","Outbranch"],["bm","Branch Manager"],["admin","Admin TBR"],["atf","Admin ATF"],["ratu","Admin Ratu"],["raja","Super Admin"],["yokke","Marketing Yokke"]];
function drawUsers(){
  drawPwReq();
  const st = $("usStatus").value, rows = US_ROWS.filter(u => !st || u.status === st);
  const opt = (vals, cur) => vals.map(([v,l]) => `<option value="${v}" ${v===cur?"selected":""}>${l}</option>`).join("");
  const AKS = [["REGION","Seluruh Region XI"], ...D.areas.map(a=>[a, title(a)])];
  $("usList").innerHTML = !rows.length ? `<p class="note">Tidak ada pengguna dengan status ini.</p>` :
    `<div class="tbl-wrap full"><table class="us-tbl"><thead><tr><th>Pegawai</th><th>Jabatan</th><th>Unit kerja</th><th>Username</th><th>Terdaftar</th><th>Status</th><th>Akses</th><th>Peran</th><th></th></tr></thead><tbody>
    ${rows.map(u => { const lk = u.role === "raja" && USER.role !== "raja" ? " disabled" : ""; return `<tr data-id="${u.id}"${lk?' title="Akun Super Admin hanya bisa diubah oleh Super Admin"':""}>
      <td><div class="us-who">${avatarHtml(u.foto, u.nama, "sm")}<b>${esc(u.nama)}</b>${u.wajib_ganti_pw ? `<span class="us-pw" title="Diatur ulang ${u.pw_reset_at ? new Date(u.pw_reset_at).toLocaleString("id-ID",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}) : ""}">Belum ganti password</span>` : ""}</div></td>
      <td>${esc(u.jabatan||"–")}</td><td>${esc(u.unit_kerja||"–")}</td><td>${esc(u.username)}</td>
      <td>${new Date(u.created_at).toLocaleDateString("id-ID",{day:"numeric",month:"short",year:"numeric"})}</td>
      <td><select data-f="status" class="st-${u.status}"${lk}>${opt([["menunggu","Menunggu"],["aktif","Aktif"],["nonaktif","Nonaktif"]], u.status)}</select></td>
      <td><select data-f="akses"${lk}>${opt(AKS, u.akses)}</select></td>
      <td><select data-f="role"${lk}>${opt(ROLE_OPTS, u.role)}</select></td>
      <td class="us-act"><button class="btn-sm pri" data-act="save"${lk}>Simpan</button><button class="btn-sm" data-act="rp" title="Atur ulang password akun ini"${canResetPw(u) && !lk ? "" : " disabled"}>Reset password</button><button class="btn-sm danger" data-act="del" title="Hapus akun"${lk}>Hapus</button></td>
    </tr>`; }).join("")}</tbody></table></div>`;
  $("usList").querySelectorAll("tr[data-id]").forEach(tr => {
    const id = tr.dataset.id, u = US_ROWS.find(x => x.id === id);
    tr.querySelector('[data-act="save"]').onclick = async ev => {
      const b = ev.target, val = f => tr.querySelector(`[data-f="${f}"]`).value;
      b.disabled = true; b.textContent = "Menyimpan…";
      try { await sb("/rest/v1/rpc/admin_set_user", {method:"POST", body:{uid:id, p_status:val("status"), p_akses:val("akses"), p_role:val("role")}});
            Object.assign(u, {status:val("status"), akses:val("akses"), role:val("role")}); b.textContent = "Tersimpan";
            usBadge();
            setTimeout(drawUsers, 700); }
      catch(e){ alert("Gagal menyimpan: " + e.message); b.disabled = false; b.textContent = "Simpan"; }
    };
    tr.querySelector('[data-act="rp"]').onclick = () => openResetPw(u, PW_REQ.find(r => r.user_id === u.id));
    tr.querySelector('[data-act="del"]').onclick = async () => {
      if (!confirm(`Hapus akun ${u.username} (${u.nama})? Akun yang dihapus tidak bisa dikembalikan.`)) return;
      try { await sb("/rest/v1/rpc/admin_delete_user", {method:"POST", body:{uid:id}}); US_ROWS = US_ROWS.filter(x => x.id !== id); drawUsers(); }
      catch(e){ alert("Gagal menghapus: " + e.message); }
    };
  });
}
$("usStatus").addEventListener("change", drawUsers);
$("usReload").addEventListener("click", renderUsers);

/* ================================================================== RINGKASAN */
function prodPanel({tab, color, name, per, lbl, val, cmp, subs, spark, sl}){
  return `<button class="prod" data-go="${tab}" style="--pc:${color}">
    <div class="p-top"><span class="p-name">${name}</span><span class="p-per">${per}</span></div>
    <div class="p-lbl">${lbl}</div><div class="p-val">${val}</div><div class="p-cmp">${cmp}</div>
    <div class="spark-l">${sl||""}</div><div class="spark" data-spark="${spark}"></div>
    <div class="p-sub">${subs.map(s=>`<div><b>${s[1]}</b><span>${s[0]}</span></div>`).join("")}</div>
    <div class="p-go">Lihat detail ${name}</div></button>`;
}
/* ---- Peta merchant hasil pin point Outbranch (Overview): penanda logo Mandiri, klik untuk performance + grafik garis */
const OVM = {rows:null, at:0, map:null, layer:null, sel:null, icon:{}};
async function ovmLoad(force){
  if (!force && OVM.rows && Date.now() - OVM.at < 300000) return OVM.rows;
  OVM.rows = await sb("/rest/v1/ob_aktivitas?select=id,jenis,mkey,mid,nama_merchant,kode_cabang,tgl,catatan,lat,lng,akurasi,created_by_nama,created_at&tipe=eq.pin&lat=not.is.null&order=created_at.desc&limit=5000") || [];
  OVM.at = Date.now(); return OVM.rows;
}
function ovmPins(){                               // pin terbaru per merchant, mengikuti filter area
  const seen = new Set(), out = [];
  for (const r of OVM.rows || []){ if (seen.has(r.mkey)) continue; seen.add(r.mkey); if (inArea(BAREA[r.kode_cabang] || "")) out.push(r); }
  return out;
}
function ovmSize(){ const z = OVM.map ? OVM.map.getZoom() : 10; return z >= 16 ? "l" : z >= 13 ? "m" : "s"; }   // ukuran logo ikut zoom
function ovmIcon(on, sz = ovmSize()){                // titik tepat di koordinat + label logo Mandiri kecil di atasnya
  const k = (on ? "on" : "off") + sz; if (OVM.icon[k]) return OVM.icon[k];
  const w = {s:32, m:40, l:50}[sz], ih = Math.round(w * .3), cw = w + 10, h = ih + 5 + 6 + 10;
  return OVM.icon[k] = window.L.divIcon({className:"ovm-mk", iconSize:[cw, h], iconAnchor:[cw / 2, h - 4], tooltipAnchor:[0, -(h - 4)],
    html:`<div class="ovm-pt${on ? " on" : ""}"><span class="ovm-tag"><img src="assets/mandiri-logo.png" alt="" style="width:${w}px;height:${ih}px"></span><i class="ovm-stem"></i><i class="ovm-dot"></i></div>`});
}
function loadCluster(){                           // pengelompokan penanda supaya logo tidak saling tumpuk
  if (window.L && window.L.markerClusterGroup) return Promise.resolve(true);
  if (OVM.clLoad) return OVM.clLoad;
  return OVM.clLoad = new Promise(ok => {
    for (const f of ["MarkerCluster.css", "MarkerCluster.Default.css"]){ const c = document.createElement("link"); c.rel = "stylesheet"; c.href = "https://cdn.jsdelivr.net/npm/leaflet.markercluster@1.5.3/dist/" + f; document.head.appendChild(c); }
    const js = document.createElement("script"); js.src = "https://cdn.jsdelivr.net/npm/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js";
    js.onload = () => ok(!!window.L.markerClusterGroup); js.onerror = () => ok(false); document.head.appendChild(js);
    setTimeout(() => ok(!!(window.L && window.L.markerClusterGroup)), 10000);
  });
}
async function renderOvMap(){
  const box = $("ovMap"), note = $("ovMapNote"); if (!box) return;
  if (!OVM.rows){ note.textContent = "Memuat pin point Outbranch…"; try { await ovmLoad(); } catch(e){ note.textContent = "Gagal memuat pin point Outbranch: " + e.message; return; } }
  if (TAB !== "ringkasan") return;
  const pins = ovmPins();
  note.textContent = pins.length ? `${fN(pins.length)} merchant Bank Mandiri dipin Outbranch${AREA ? ", " + title(AREA) : ""}. Klik logo Mandiri di peta untuk melihat performance.`
    : `Belum ada pin point Outbranch${AREA ? " di " + title(AREA) : ""}. Outbranch membuat pin lokasi dari kartu merchant di menu Kelolaan.`;
  let L; try { L = await loadLeaflet(); } catch(e){ box.innerHTML = `<div class="map-fail">Peta tidak bisa ditampilkan: ${esc(e.message)}.</div>`; return; }
  if (!OVM.map){
    box.innerHTML = "";
    OVM.map = L.map(box, {zoomControl:true, scrollWheelZoom:false}).setView([-8.6, 117.5], 7);
    OVM.map.on("zoomend", () => { const sz = ovmSize(); if (sz !== OVM.sz){ OVM.sz = sz; (OVM.mks || []).forEach(([mk, r]) => mk.setIcon(ovmIcon(OVM.sel === r.mkey, sz))); } });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'}).addTo(OVM.map);
    OVM.map.on("focus", () => OVM.map.scrollWheelZoom.enable()); OVM.map.on("blur", () => OVM.map.scrollWheelZoom.disable());
  }
  setTimeout(() => OVM.map.invalidateSize(), 0);
  ovmMarkers(pins, true);
  const sel = pins.find(r => r.mkey === OVM.sel);
  if (!BOX.merchant) loadBox("merchant").catch(() => {});      // dimuat lebih dulu supaya rincian langsung tampil saat titik diklik
  $("ovMapDetail").onclick = e => { if (e.target.closest(".ovm-x")) ovmClose(); };
  if (sel){ $("ovMapDetail").hidden = false; ovmDetail(sel); } else { OVM.sel = null; $("ovMapDetail").hidden = true; }
}
function ovmMark(mkey, on){                      // tandai titik terpilih tanpa mengganti elemen ikon
  const it = (OVM.mks || []).find(([, x]) => x.mkey === mkey); if (!it) return;
  const el = it[0].getElement(), pt = el && el.querySelector(".ovm-pt"); if (pt) pt.classList.toggle("on", on);
  if (!on) it[0].setZIndexOffset(0);
}
function ovmClose(){
  ovmMark(OVM.sel, false);
  OVM.sel = null; $("ovMapDetail").hidden = true; $("ovMapDetail").innerHTML = "";
}
function ovmMarkers(pins, fit){
  const L = window.L; if (!L || !OVM.map) return;
  if (OVM.layer) OVM.layer.remove();
  OVM.layer = L.featureGroup();                   // semua titik tampil satu per satu sesuai lat/long
  OVM.mks = []; OVM.sz = ovmSize();
  for (const r of pins){
    const on = OVM.sel === r.mkey;
    const mk = L.marker([+r.lat, +r.lng], {icon:ovmIcon(on), zIndexOffset:on ? 1000 : 0, riseOnHover:true, title:r.nama_merchant || r.mid || "Merchant", alt:"Merchant Bank Mandiri"});
    OVM.mks.push([mk, r]);
    const open = () => {                           // satu klik/sentuh langsung membuka performance
      if (OVM.sel === r.mkey && !$("ovMapDetail").hidden) return;
      ovmMark(OVM.sel, false); OVM.sel = r.mkey; ovmMark(r.mkey, true); mk.setZIndexOffset(1000);
      $("ovMapDetail").hidden = false; ovmDetail(r);
      if (innerWidth < 900) $("ovMapDetail").scrollIntoView({behavior:"smooth", block:"nearest"});
    };
    mk.on("click", open); mk.on("mousedown touchstart", open);
    OVM.layer.addLayer(mk);
  }
  OVM.layer.addTo(OVM.map);
  if (fit && OVM.layer.getLayers().length) OVM.map.fitBounds(OVM.layer.getBounds(), {padding:[50, 50], maxZoom:16});
}
async function ovmDetail(r){
  const el = $("ovMapDetail");
  const head = (nm, sub) => `<div class="ovm-dh"><img src="assets/mandiri-logo.png" alt="Bank Mandiri" width="60" height="18"><div><h4>${esc(nm)}</h4><p>${sub}</p></div><button type="button" class="ovm-x" aria-label="Tutup rincian">×</button></div>`;
  const pinInfo = `<p class="ovm-pinf">Dipin ${esc(r.created_by_nama || "Outbranch")}, ${new Date(r.created_at).toLocaleDateString("id-ID", {day:"numeric", month:"short", year:"numeric"})}${r.akurasi ? `, akurasi ±${fN(r.akurasi)} m` : ""}. <a href="https://www.google.com/maps/search/?api=1&query=${+r.lat},${+r.lng}" target="_blank" rel="noopener">Buka di Google Maps</a></p>`;
  const sub = `${r.mid ? "MID " + esc(r.mid) + " · " : ""}${esc(bn(r.kode_cabang))}`;
  if (r.jenis === "lvm"){
    if (!BOX.lvm){ el.innerHTML = head(r.nama_merchant || "–", sub) + `<p class="note">Memuat data Livin' Merchant…</p>`; try { await loadBox("lvm"); } catch(e){ el.innerHTML = head(r.nama_merchant || "–", sub) + `<p class="note">Gagal memuat data: ${esc(e.message)}</p>`; return; } }
    if (OVM.sel !== r.mkey) return;
    const m = BOX.lvm, k = String(r.mid || "").replace(/\D/g, ""); let i = -1;
    for (let j = 0; j < m.n && i < 0; j++) if (String(m.mid[j] || "").replace(/\D/g, "") === k || String(m.mid2[j] || "").replace(/\D/g, "") === k) i = j;
    el.innerHTML = head(r.nama_merchant || "–", sub + " · Livin' Merchant") + (i < 0 ? `<p class="note">MID tidak ditemukan di data Livin' Merchant terbaru.</p>` : `<div class="ovm-k">
      <div><span>Sales volume YTD</span><b>${fRp(m.svy[i] || 0)}</b></div><div><span>Sales volume MTD</span><b>${fRp(m.svm[i] || 0)}</b></div>
      <div><span>Transaksi YTD</span><b>${fN(m.fqy[i] || 0)}</b></div><div><span>Transaksi MTD</span><b>${fN(m.fqm[i] || 0)}</b></div></div>`) + pinInfo;
    return;
  }
  if (!BOX.merchant){ el.innerHTML = head(r.nama_merchant || "–", sub) + `<p class="note">Memuat data performance merchant…</p>` + pinInfo; try { await loadBox("merchant"); } catch(e){ el.innerHTML = head(r.nama_merchant || "–", sub) + `<p class="note">Gagal memuat data: ${esc(e.message)}</p>`; return; } }
  if (OVM.sel !== r.mkey) return;
  const m = BOX.merchant, w = kelWk(r.mid), i = w ? w.i : null;
  if (i == null){ el.innerHTML = head(r.nama_merchant || "–", sub) + `<p class="note">MID ini tidak ditemukan di data e-Channel minggu ${m.week} ${m.year}.</p>` + pinInfo; return; }
  const L = m.labels.length, yi = [...Array(L - 4).keys(), L - 3];
  const labs = yi.map(j => j === L - 3 ? `${m.year} YTD` : m.labels[j]), sv = yi.map(j => mv(m, "sv", j, i) || 0);
  const svY = mv(m, "sv", L - 3, i) || 0, svP = mv(m, "sv", L - 4, i) || 0, svW = mv(m, "sv", L - 1, i) || 0, svW1 = mv(m, "sv", L - 2, i) || 0;
  el.innerHTML = head(m.nm[i] || r.nama_merchant || "–", `MID ${esc(midTxt(m, i))} · ${esc(bn(m.c[i]))}${m.s[i] ? " · " + esc(m.s[i]) : ""}`) + `
    <div class="ovm-k">
      <div><span>Sales volume YTD W${m.week}</span><b>${fRp(svY)}</b><small class="ovm-g">${grHtml(svY, svP, "YoY")}</small></div>
      <div><span>Sales volume minggu W${m.week}</span><b>${fRp(svW)}</b><small class="ovm-g">${grHtml(svW, svW1, "vs W" + (m.week - 1))}</small></div>
      <div><span>Transaksi YTD</span><b>${fN(mv(m, "tx", L - 3, i) || 0)}</b></div>
      <div><span>MDFG / Fee YTD</span><b>${fRp(mv(m, "md", L - 3, i) || 0)}</b></div>
    </div>
    <p class="ovm-ct">Sales volume per tahun</p><div class="ovm-chart"><div id="ovMapChart" class="mc"></div></div>
    <button class="head-btn ovm-open" id="ovMapOpen">Performance lengkap</button>` + pinInfo;
  chart("ovMapChart", {labels:labs, fmt:fC, series:[S_("Sales volume", sv, C.s1, {type:"line", dots:true, pointLabels:true})]});
  $("ovMapOpen").onclick = () => kelOpen("edc", i);
}

function renderSummary(){
  renderOvDrops();
  renderOvMap();
  const A = D.atm, E = D.edc, L = D.lvm, n = A.last+1;
  const at = atmSummary(AREA), ed = edcSummary(AREA), lv = lvmSummary(AREA);
  const {y,m,d} = lvmDate();
  const lvP = lv.tgt.akYtd ? lv.akY/lv.tgt.akYtd : null;
  $("sumProducts").innerHTML =
    prodPanel({tab:"atm", color:C.s1, name:"ATM & CRM", per:`Jan–${BLN[A.last]} ${A.year}`, lbl:"Fee based income YTD", sl:"FBI per bulan",
      val:fRp(at.f), cmp:grHtml(at.f,at.fp,`dibanding ${A.year-1}`), spark:"atm",
      subs:[["Transaksi YTD", fC(at.t)], ["Jumlah mesin", fN(at.n)]]}) +
    prodPanel({tab:"edc", color:C.s2, name:"e-Channel", per:`s.d. minggu ${E.week} ${E.year}`, lbl:"Sales volume YTD", sl:"Sales volume per tahun",
      val:fRp(ed.sv), cmp:grHtml(ed.sv,ed.svp,`dibanding ${E.year-1}`), spark:"edc",
      subs:[["MDFG YTD", fRp(ed.md)], ["Merchant", fN(ed.merch)]]}) +
    prodPanel({tab:"lvm", color:C.s3, name:"Livin' Merchant", per:`s.d. ${d} ${BLN[m-1]} ${y}`, lbl:"Akuisisi merchant baru YTD", sl:"Akuisisi per bulan",
      val:fN(lv.akY), cmp:`${pctHtml(lvP)} dari target s.d. hari ini (${fN(lv.tgt.akYtd)})`, spark:"lvm",
      subs:[["Merchant USAK", `${fN(lv.usak)} <small class="${pctCls(lv.tgt.usak?lv.usak/lv.tgt.usak:null)}">${fP(lv.tgt.usak?lv.usak/lv.tgt.usak:null)}</small>`], ["Sales volume YTD", fRp(lv.svy)]]});
  // sparklines: nilai di atas batang, bulan/tahun di bawah
  const atmMs = A.machines.filter(x => inArea(x.a));
  drawChart(document.querySelector('[data-spark=atm]'), {spark:true, labels:BLN.slice(0,n), cats:BLN.slice(0,n), values:fShort, fmt:fRp,
    series:[S_("FBI", Array.from({length:n},(_,i)=>sum(atmMs,x=>x.f[i])), C.s1)]});
  const yrs = Object.keys(E.hist);
  drawChart(document.querySelector('[data-spark=edc]'), {spark:true, labels:yrs, cats:yrs.map(yy => yy.includes("YTD") ? "YTD" : "'"+yy.slice(2)), values:fShort, fmt:fRp,
    series:[S_("Sales volume", yrs.map(yy => sum(areas(), a => E.hist[yy][a]||0)), yrs.map(yy=>yy.includes("YTD")?C.s2:"#f5b49a"))]});
  const acq = L.acq.filter(r => inArea(BAREA[r[0]]));
  drawChart(document.querySelector('[data-spark=lvm]'), {spark:true, labels:BLN.slice(0,m), cats:BLN.slice(0,m), values:fShort, fmt:fN,
    series:[S_("Akuisisi", Array.from({length:m},(_,i)=>sum(acq.filter(r=>r[1]===y&&r[2]===i+1),r=>r[3])), C.s3)]});
  document.querySelectorAll("[data-go]").forEach(b => b.onclick = () => goTab(b.dataset.go));

  // ---- posisi data terakhir
  const atmEnd = new Date(A.year, A.last+1, 0);
  $("sumAsOf").innerHTML = `<span class="asof-t">Posisi data terakhir</span>
    <span class="asof-i"><i class="dot d-atm"></i>ATM &amp; CRM <b>${atmEnd.getDate()} ${BLN[A.last]} ${A.year}</b></span>
    <span class="asof-i"><i class="dot d-edc"></i>e-Channel <b>Minggu ke-${E.week} ${E.year}</b></span>
    <span class="asof-i"><i class="dot d-lvm"></i>Livin' Merchant <b>${d} ${BLN[m-1]} ${y}</b></span>
    ${D.duta?`<span class="asof-i"><i class="dot d-duta"></i>Duta Transaksi <b>${esc(D.duta.asof)}</b></span>`:""}
    <button class="head-btn asof-btn" id="copyUpd" title="Salin daftar posisi data untuk dibagikan (WhatsApp, email)">Copy update data</button>
    <span class="asof-i upd">Diperbarui ${esc(D.generated)}</span>`;
  $("copyUpd").onclick = e => { copyText(updateDataText(), e.currentTarget); logAct("salin", "Copy update data"); };

  // ---- Ringkasan KPI (kartu per produk)
  renderKpiCards();

  // ---- pie chart
  const tot = at.f + ed.md + lv.fby;
  drawPie($("cSumPie1"), {fmt:fRp, center:["total FBI", fRp(tot).replace("Rp ","")], items:[
    {label:"ATM & CRM", value:at.f, color:C.s1}, {label:"e-Channel", value:ed.md, color:C.s2}, {label:"Livin' Merchant", value:lv.fby, color:C.s3}]});
  const PAL = [C.s1, C.s2, C.s3, C.s4, "#7b61d1", "#d1559b"], OTHER = C.prev;
  const groups = AREA ? branchSlices() : areas().map((a,i) => ({label:title(a).replace("Area ",""), color:AREA_COLOR[a]||PAL[i%PAL.length], fbi:(x=>x.at.f+x.ed.md+x.lv.fby)({at:atmSummary(a), ed:edcSummary(a), lv:lvmSummary(a)}),
                                                                 ak:lvmSummary(a).akY, tak:lvmSummary(a).tgt.akYtd}));
  $("sumPie2T").textContent = AREA ? `Fee based income per cabang, ${title(AREA)}` : "Fee based income per area";
  $("sumPie3T").textContent = AREA ? `Akuisisi Livin' Merchant per cabang, ${title(AREA)}` : "Akuisisi Livin' Merchant per area";
  const fbiSum = sum(groups, g=>g.fbi), akSum = sum(groups, g=>g.ak);
  drawPie($("cSumPie2"), {fmt:fRp, center:[AREA?"total area":"total region", fRp(fbiSum).replace("Rp ","")], items:groups.map(g => ({label:g.label, value:g.fbi, color:g.color}))});
  drawPie($("cSumPie3"), {fmt:fN, center:["merchant baru", fN(akSum)], items:groups.map(g => ({label:g.label, value:g.ak, color:g.color, note:g.tak?`${fP(g.ak/g.tak)} target`:""}))});
}
// ---- teks "update data" untuk dibagikan
const BLN_L = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
function tglPanjang(v){            // "2026-11-24" / Date / teks bebas -> "24 November 2026"
  if (!v) return "";
  const d = v instanceof Date ? v : /^\d{4}-\d{2}-\d{2}/.test(v) ? new Date(v.slice(0,10)+"T00:00:00") : null;
  return d && !isNaN(d) ? `${d.getDate()} ${BLN_L[d.getMonth()]} ${d.getFullYear()}` : String(v);
}
function updateDataText(){
  const A = D.atm, E = D.edc, L = D.lvm, rows = [];
  rows.push(["ATM & CRM", `data s.d. ${tglPanjang(new Date(A.year, A.last+1, 0))}`]);
  rows.push(["e-Channel (Merchant)", `YTD minggu ke-${E.week} ${E.year}`]);
  rows.push(["Livin' Merchant", `data s.d. ${tglPanjang(L.asof)}`]);
  if (D.wpr) { const w = D.wpr.weeks; rows.push(["Weekly Performance Report", `minggu ke-${w[0]} s.d. ${w[w.length-1]} ${D.wpr.year}`]); }
  if (D.duta) rows.push(["GMM Duta Transaksi", `posisi ${D.duta.asof}`]);
  if (D.usak) rows.push(["GMM USAK Livin' Merchant Fase 3", D.usak.asof ? `posisi ${D.usak.asof}` : D.usak.period]);
  if (D.senator) rows.push(["Monitoring Senator", `posisi ${D.senator.posisi}`]);
  if (D.akuisisi) rows.push(["Akuisisi EDC", `posisi ${tglPanjang(D.akuisisi.posisi)}`]);
  if (D.klik) rows.push(["Experience KLIK Livin' Food", `posisi ${tglPanjang(D.klik.posisi)}`]);
  const [gd, gt] = String(D.generated||"").split(" ");
  return [`*Update Dashboard Transaction Banking Retail*`, `Diperbarui ${tglPanjang(gd)}${gt?` pukul ${gt} WITA`:""}`, ``,
    ...rows.filter(r => r[1]).map((r,i) => `${i+1}. ${r[0]}: ${r[1]}`), ``,
    `Dashboard: ${location.origin}${location.pathname.replace(/index\.html$/,"")}`].join("\n");
}
async function copyText(txt, btn){
  let ok = false;
  try { await navigator.clipboard.writeText(txt); ok = true; } catch(e){
    const ta = document.createElement("textarea"); ta.value = txt; ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta); ta.select(); try { ok = document.execCommand("copy"); } catch(_){} ta.remove();
  }
  if (!btn) return ok;
  const t0 = btn.dataset.t0 || (btn.dataset.t0 = btn.textContent);
  btn.textContent = ok ? "Tersalin ✓" : "Gagal menyalin"; btn.classList.toggle("ok", ok);
  clearTimeout(btn._t); btn._t = setTimeout(() => { btn.textContent = t0; btn.classList.remove("ok"); }, 2000);
  return ok;
}
function branchSlices(){            // 5 cabang terbesar + lainnya, untuk area terpilih
  const R = {}, g = c => R[c] || (R[c] = {c, fbi:0, ak:0});
  for (const m of D.atm.machines) if (inArea(m.a)) g(m.c).fbi += sum(m.f);
  const EI = Object.fromEntries(D.edc.cols.map((c,i)=>[c,i]));
  for (const r of D.edc.cube) if (inArea(r[0])) g(r[1]).fbi += r[EI.md];
  for (const r of D.lvm.cube) if (inArea(r[0])) { const o = g(r[1]); o.fbi += r[13]; if (r[3].startsWith("New Akuisisi")) o.ak += r[4]; }
  const rows = Object.values(R).filter(o => o.c).sort((a,b) => b.fbi - a.fbi);
  const PAL = [C.s1, C.s2, C.s3, C.s4, "#7b61d1"];
  const top = rows.slice(0,5).map((o,i) => ({label:bn(o.c), color:PAL[i], fbi:o.fbi, ak:o.ak, tak:tgtFor([o.c]).akYtd}));
  const rest = rows.slice(5);
  if (rest.length) top.push({label:`${rest.length} cabang lainnya`, color:C.prev, fbi:sum(rest,o=>o.fbi), ak:sum(rest,o=>o.ak), tak:tgtFor(rest.map(o=>o.c)).akYtd});
  return top;
}


/* ================================================================== WPR (Weekly Performance Report) */
const WPR = {sel:-1};
const wl = w => "W" + w;
function wprIdx(){
  const W = BOX.wpr, seg = $("wSeg").value, env = $("wEnv").value, cab = $("wCab").value, out = [];
  for (let i=0;i<W.n;i++){
    if (!inArea(W.a[i])) continue;
    if (seg && W.s[i] !== seg) continue;
    if (env && !W.e[i].split("/").includes(env)) continue;
    if (cab && W.c[i] !== cab) continue;
    out.push(i);
  }
  return out;
}
function wprFilters(){
  const W = BOX.wpr, inA = []; for (let i=0;i<W.n;i++) if (inArea(W.a[i])) inA.push(i);
  opts($("wSeg"), [...new Set(inA.map(i=>W.s[i]).filter(Boolean))].sort(), "Semua segmen");
  opts($("wEnv"), [...new Set(inA.flatMap(i=>W.e[i].split("/")).filter(Boolean))].sort(), "Semua");
  cabOptions($("wCab"), inA.map(i=>W.c[i]));
}
async function renderWPR(){
  if (!D.wpr){ $("wInfo").textContent = "Belum ada data WPR. Taruh file Performance_WPR_... di folder data lalu jalankan update."; $("wBody").hidden = true; return; }
  if (!BOX.wpr){
    $("wBody").hidden = true; $("wInfo").textContent = "Menyiapkan data WPR…";
    try { await loadBox("wpr"); } catch(e){ $("wInfo").textContent = "Gagal memuat data WPR: " + e.message; return; }
    if (TAB !== "wpr") return;
  }
  const W = BOX.wpr, K = W.weeks.length, last = K-1, prev = K-2, LW = wl(W.weeks[last]), PW = wl(W.weeks[prev]);
  wprFilters();
  const idx = wprIdx();
  $("wBody").hidden = false;
  $("wInfo").textContent = `${fN(idx.length)} merchant (dari ${fN(W.nmids)} MID; nama merchant yang sama sudah digabung).`;
  const tot = (k,j) => sum(idx, i => W[k][j][i]), ytd = k => sum(idx, i => W[k][i]);
  const act = idx.filter(i => W.sv[last][i] > 0).length, actP = idx.filter(i => W.sv[prev][i] > 0).length;
  const avg4 = sum(W.weeks.map((_,j) => tot("sv",j))) / K;
  $("wKpis").innerHTML =
    kpi(`Sales volume ${LW}`, fRp(tot("sv",last)), grHtml(tot("sv",last), tot("sv",prev), `vs ${PW}`)) +
    kpi(`Frekuensi ${LW}`, fN(tot("fq",last)), grHtml(tot("fq",last), tot("fq",prev), `vs ${PW}`)) +
    kpi(`Fee based income ${LW}`, fRp(tot("fb",last)), grHtml(tot("fb",last), tot("fb",prev), `vs ${PW}`)) +
    kpi(`Rata-rata SV 4 minggu`, fRp(avg4), `${LW} ${grHtml(tot("sv",last), avg4, "vs rata-rata")}`) +
    kpi(`Merchant aktif ${LW}`, fN(act), `${fP(idx.length ? act/idx.length : 0)} dari ${fN(idx.length)}<br>${PW}: ${fN(actP)}`) +
    kpi(`Sales volume YTD`, fRp(ytd("svy")), `Frek ${fC(ytd("fqy"))}`) +
    kpi(`Fee based income YTD`, fRp(ytd("fby")), `rata-rata ${fRp(ytd("fby")/Math.max(1, W.weeks[last]))}/minggu`);
  const labs = W.weeks.map(wl);
  for (const [k, fmt, col] of [["sv",fC,C.s2],["fq",fN,C.s1],["fb",fC,C.s3]])
    drawChart($("cW_"+k), {labels:labs, fmt, series:[S_({sv:"Sales volume",fq:"Frekuensi",fb:"FBI"}[k], labs.map((_,j)=>tot(k,j)), labs.map((_,j)=> j===last ? col : col+"88"))]});

  // per segmen
  const bySeg = {};
  for (const i of idx){ const g = bySeg[W.s[i]||"Lainnya"] || (bySeg[W.s[i]||"Lainnya"] = {s:W.s[i]||"Lainnya", n:0, w:W.weeks.map(()=>0), y:0, fb:0});
    g.n++; W.weeks.forEach((_,j) => g.w[j] += W.sv[j][i]); g.y += W.svy[i]; g.fb += W.fby[i]; }
  const ySum = ytd("svy");
  const wkCols = W.weeks.map((w,j) => ({k:"w"+j, l:`SV ${wl(w)}`, num:1, v:x=>x.w[j], f:fC}));
  const segRows = Object.values(bySeg);
  $("tWSeg")._st = null;
  table($("tWSeg"), {rows:segRows, sort:"y", search:false, full:true, page:20, csv:"wpr_segmen", cols:[
    {k:"s",l:"Segmen"}, {k:"n",l:"Merchant",num:1,f:fN}, ...wkCols,
    {k:"g",l:`${LW} vs ${PW}`,num:1,v:x=>gr(x.w[last],x.w[prev]),h:(x,v)=>growthTag(v)},
    {k:"y",l:"SV YTD",num:1,f:fC}, {k:"sh",l:"Porsi YTD",num:1,v:x=>ySum?x.y/ySum:0,f:fP}, {k:"fb",l:"FBI YTD",num:1,f:fC}],
    foot: r => ["Total", fN(sum(r,x=>x.n)), ...W.weeks.map((_,j)=>fC(sum(r,x=>x.w[j]))), growthTag(gr(sum(r,x=>x.w[last]), sum(r,x=>x.w[prev]))), fC(sum(r,x=>x.y)), "", fC(sum(r,x=>x.fb))]});

  // naik / turun
  const mvRow = i => ({i, nm:W.nm[i], cb:W.c[i]+" - "+bn(W.c[i]), s:W.s[i], nmid:W.nmid[i], p:W.sv[prev][i], c:W.sv[last][i], d:W.sv[last][i]-W.sv[prev][i]});
  const moved = idx.map(mvRow);
  $("wMoveT").textContent = `Naik & turun terbesar ${LW} vs ${PW}`;
  // per segmen: tiap segmen punya tombol ▲ naik dan ▼ turun yang membuka sub-daftar 10 merchant
  const segMv = {};
  for (const x of moved){ const k = x.s || "Lainnya"; (segMv[k] || (segMv[k] = {s:k, rows:[], p:0, c:0})).rows.push(x); }
  const segL = Object.values(segMv).map(g => { g.p = sum(g.rows, x=>x.p); g.c = sum(g.rows, x=>x.c);
    g.up = g.rows.filter(x=>x.d>0).sort((a,b)=>b.d-a.d).slice(0,10); g.dn = g.rows.filter(x=>x.d<0).sort((a,b)=>a.d-b.d).slice(0,10); return g; })
    .sort((a,b)=>b.c-a.c);
  WPR.mv = WPR.mv || new Set();
  const sel = v => `<span class="${v>=0?"up":"down"}">${v>=0?"+":""}${fC(v)}</span>`;
  const sub = (g, dir) => { const L = dir === "up" ? g.up : g.dn;
    return `<tr class="mv-sub"><td colspan="7"><div class="mv-box mv-${dir}"><p class="mv-cap">${dir==="up"?"▲ Naik terbesar":"▼ Turun terbesar"}, segmen ${esc(g.s)}</p>
      ${L.length ? `<table class="mv-t"><thead><tr><th class="num">#</th><th>Merchant</th><th class="num">SV ${PW}</th><th class="num">SV ${LW}</th><th class="num">Selisih</th></tr></thead><tbody>
      ${L.map((x,n)=>`<tr class="clk" data-wi="${x.i}" title="Klik untuk melihat performance lengkap"><td class="num">${n+1}</td><td class="txt"><b>${esc(x.nm)}</b><small>${esc(x.cb)}</small></td><td class="num">${fC(x.p)}</td><td class="num">${fC(x.c)}</td><td class="num">${sel(x.d)}</td></tr>`).join("")}</tbody></table>`
      : `<p class="note">Tidak ada merchant yang ${dir==="up"?"naik":"turun"}.</p>`}</div></td></tr>`; };
  const drawMv = () => {
    const el = $("tWMove");
    el.innerHTML = `<div class="tbl-wrap full"><table class="mv-seg"><thead><tr><th>Segmen</th><th class="num">Merchant</th><th class="num">SV ${PW}</th><th class="num">SV ${LW}</th><th class="num">Selisih</th><th>Naik</th><th>Turun</th></tr></thead><tbody>
      ${segL.map(g => { const ku = g.s+"|up", kd = g.s+"|dn", ou = WPR.mv.has(ku), od = WPR.mv.has(kd);
        return `<tr class="mv-row${ou||od?" open":""}"><td class="txt"><b>${esc(g.s)}</b></td><td class="num">${fN(g.rows.length)}</td><td class="num">${fC(g.p)}</td><td class="num">${fC(g.c)}</td><td class="num">${sel(g.c-g.p)}</td>
          <td class="mv-c"><button class="mv-btn up${ou?" on":""}" data-mv="${esc(ku)}" aria-expanded="${ou}" ${g.up.length?"":"disabled"}><span class="mv-ar">▲</span>${g.up.length}<span class="mv-ch">▾</span></button></td>
          <td class="mv-c"><button class="mv-btn dn${od?" on":""}" data-mv="${esc(kd)}" aria-expanded="${od}" ${g.dn.length?"":"disabled"}><span class="mv-ar">▼</span>${g.dn.length}<span class="mv-ch">▾</span></button></td></tr>
          ${ou ? sub(g,"up") : ""}${od ? sub(g,"dn") : ""}`; }).join("") || `<tr><td colspan="7" class="note">Tidak ada data</td></tr>`}</tbody></table></div>`;
    el.querySelectorAll("[data-mv]").forEach(b => b.onclick = () => { const k = b.dataset.mv; WPR.mv.has(k) ? WPR.mv.delete(k) : WPR.mv.add(k); drawMv(); });
    el.querySelectorAll("[data-wi]").forEach(tr => tr.onclick = () => wprDetail(+tr.dataset.wi));
  };
  drawMv();

  // per cabang & merchant: filter area, cabang, cari nama merchant -> performance per minggu + grafik garis
  WPR.base = idx; wprCab();

  // daftar merchant (pivot per nama)
  table($("tWMer"), {rows:idx.map(i => ({i, nm:W.nm[i], nmid:W.nmid[i], cb:W.c[i]+" - "+bn(W.c[i]), s:W.s[i], e:W.e[i], l:W.l[i],
      w:W.weeks.map((_,j)=>W.sv[j][i]), y:W.svy[i], fb:W.fby[i], fq:W.fqy[i], mids:W.mids[i]})),
    sort:"y", page:25, full:true, freeze:2, csv:"wpr_merchant", rowKey:x=>x.i, onRow:k => wprDetail(+k),
    needQuery:`Ketik nama merchant, MID, cabang, atau segmen di kolom pencarian untuk menampilkan data (${fN(idx.length)} merchant tersedia).`, cols:[
    {k:"nm",l:"Merchant"}, {k:"nmid",l:"MID",num:1,f:fN}, {k:"cb",l:"Cabang"}, ...wkCols,
    {k:"g",l:`${LW} vs ${PW}`,num:1,v:x=>gr(x.w[last],x.w[prev]),h:(x,v)=>growthTag(v)},
    {k:"y",l:"SV YTD",num:1,f:fC}, {k:"fb",l:"FBI YTD",num:1,f:fC}, {k:"fq",l:"Frek YTD",num:1,f:fN},
    {k:"s",l:"Segmen"}, {k:"e",l:"Business env"}, {k:"l",l:"LOB"}, {k:"mids",l:"Daftar MID",h:(x,v)=>`<span class="mids">${esc(v)}</span>`}]});
  if (WPR.sel >= 0 && idx.includes(WPR.sel)) wprDetail(WPR.sel, true); else { WPR.sel = -1; $("wDetail").innerHTML = ""; }
}
function wprCab(){
  const W = BOX.wpr, base = WPR.base || [], el = $("tWCab"); if (!el) return;
  const K = W.weeks.length, labs = W.weeks.map(wl);
  if (!el.querySelector("#wcA")){
    el.innerHTML = `<div class="wc-flt"><label>Area<select id="wcA"></select></label><label>Cabang<select id="wcC"></select></label>
      <label class="wc-q">Nama merchant<input id="wcQ" type="search" placeholder="Ketik nama merchant…" autocomplete="off"></label></div>
      <div id="wcOut"></div>`;
    $("wcA").onchange = () => { WPR.ca = $("wcA").value; WPR.cc = ""; wprCab(); };
    $("wcC").onchange = () => { WPR.cc = $("wcC").value; wprCab(); };
    $("wcQ").oninput = () => { clearTimeout(WPR.cqT); WPR.cqT = setTimeout(() => { WPR.cq = $("wcQ").value.trim(); wprCab(); }, 220); };
  }
  const areas = [...new Set(base.map(i => W.a[i]).filter(Boolean))].sort();
  if (WPR.ca && !areas.includes(WPR.ca)) WPR.ca = "";
  $("wcA").innerHTML = `<option value="">Semua area</option>` + areas.map(a => `<option value="${esc(a)}">${esc(title(a))}</option>`).join(""); $("wcA").value = WPR.ca || "";
  const inA = WPR.ca ? base.filter(i => W.a[i] === WPR.ca) : base;
  const cabs = [...new Set(inA.map(i => W.c[i]))].filter(Boolean).sort((x,y) => bn(x).localeCompare(bn(y)));
  if (WPR.cc && !cabs.includes(WPR.cc)) WPR.cc = "";
  $("wcC").innerHTML = `<option value="">Semua cabang</option>` + cabs.map(c => `<option value="${c}">${esc(c+" - "+bn(c))}</option>`).join(""); $("wcC").value = WPR.cc || "";
  if ($("wcQ").value.trim() !== (WPR.cq || "") && document.activeElement !== $("wcQ")) $("wcQ").value = WPR.cq || "";
  const q = (WPR.cq || "").toLowerCase();
  const ix = inA.filter(i => (!WPR.cc || W.c[i] === WPR.cc) && (!q || String(W.nm[i]).toLowerCase().includes(q)));
  const wk = labs.map((l, j) => ({l, sv:sum(ix, i => W.sv[j][i]), fq:sum(ix, i => W.fq[j][i]), fb:sum(ix, i => W.fb[j][i]), act:ix.filter(i => W.sv[j][i] > 0).length}));
  const scope = [q ? `"${esc(WPR.cq)}"` : "", WPR.cc ? esc(WPR.cc+" - "+bn(WPR.cc)) : WPR.ca ? esc(title(WPR.ca)) : "Semua cabang"].filter(Boolean).join(" di ");
  const last = wk[K-1], prev = wk[K-2] || {sv:0};
  $("wcOut").innerHTML = !ix.length ? `<div class="empty-q">Tidak ada merchant yang cocok dengan filter ini.</div>` : `
    <p class="wc-sum"><b>${scope}</b>: ${fN(ix.length)} merchant. SV ${last.l} <b>${fC(last.sv)}</b> ${growthTag(gr(last.sv, prev.sv))} vs ${prev.l || ""}</p>
    <div class="wc-grid">
      <div class="wc-chart" id="wcChart"></div>
      <div class="tbl-wrap"><table class="wc-t"><thead><tr><th>Minggu</th><th class="num">Sales volume</th><th class="num">vs minggu lalu</th><th class="num">Frekuensi</th><th class="num">FBI</th><th class="num">Merchant aktif</th></tr></thead><tbody>
        ${wk.map((w, j) => `<tr class="${j === K-1 ? "wc-last" : ""}"><td class="txt"><b>${w.l}</b></td><td class="num">${fC(w.sv)}</td><td class="num">${j ? growthTag(gr(w.sv, wk[j-1].sv)) : "–"}</td><td class="num">${fN(w.fq)}</td><td class="num">${fC(w.fb)}</td><td class="num">${fN(w.act)}</td></tr>`).join("")}
      </tbody><tfoot><tr><td>Rata-rata</td><td class="num">${fC(sum(wk, w => w.sv) / K)}</td><td></td><td class="num">${fN(Math.round(sum(wk, w => w.fq) / K))}</td><td class="num">${fC(sum(wk, w => w.fb) / K)}</td><td></td></tr></tfoot></table></div>
    </div>
    ${q || WPR.cc ? `<h4 class="wc-h">Merchant${q ? " yang cocok" : " di cabang ini"}</h4><div id="wcMer"></div>` : ""}`;
  if (!ix.length) return;
  wcLine($("wcChart"), wk);
  if ($("wcMer")){
    $("wcMer")._st = null;
    table($("wcMer"), {rows:ix.map(i => ({i, nm:W.nm[i], cb:W.c[i]+" - "+bn(W.c[i]), w:W.weeks.map((_,j) => W.sv[j][i]), wl:W.sv[K-1][i], d:gr(W.sv[K-1][i], W.sv[K-2][i])})),
      sort:"wl", page:10, search:false, full:true, rowKey:x => x.i, onRow:k => wprDetail(+k), cols:[
      {k:"nm",l:"Merchant"}, {k:"cb",l:"Cabang"}, ...W.weeks.map((w,j) => ({k:"w"+j, l:`SV ${wl(w)}`, num:1, v:x => x.w[j], f:fC})),
      {k:"d",l:`${labs[K-1]} vs ${labs[K-2]}`,num:1,h:(x,v) => growthTag(v)}]});
  }
}
function wcLine(el, wk){                        // grafik garis halus (kurva) sales volume per minggu, dengan tooltip saat disentuh
  const W = 640, H = 230, L = 8, R = 8, T = 26, B = 28, n = wk.length;
  const vals = wk.map(w => w.sv), mx = Math.max(...vals), mn = Math.min(...vals), pad = (mx - mn) * 0.35 || mx * 0.1 || 1;
  const lo = Math.max(0, mn - pad), hi = mx + pad * 0.6;
  const x = j => L + (n === 1 ? (W - L - R) / 2 : j * (W - L - R) / (n - 1)), y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const P = vals.map((v, j) => [x(j), y(v)]);
  let d = `M${P[0][0]},${P[0][1]}`;
  for (let j = 1; j < n; j++){ const [x0,y0] = P[j-1], [x1,y1] = P[j], [xa,ya] = P[j-2] || P[j-1], [xb,yb] = P[j+1] || P[j];
    const c1x = x0 + (x1 - xa) / 6, c1y = y0 + (y1 - ya) / 6, c2x = x1 - (xb - x0) / 6, c2y = y1 - (yb - y0) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`; }
  const area = `${d} L${P[n-1][0]},${H-B} L${P[0][0]},${H-B} Z`;
  const grid = [0, .5, 1].map(t => H - B - t * (H - T - B));
  el.innerHTML = `<div class="wc-cap">Sales volume per minggu</div><div class="wc-svg"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Sales volume per minggu: ${wk.map(w => `${w.l} ${fC(w.sv)}`).join(", ")}">
    <defs><linearGradient id="wcGr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="wc-g1"/><stop offset="1" class="wc-g2"/></linearGradient></defs>
    ${grid.map(g => `<line x1="${L}" x2="${W-R}" y1="${g}" y2="${g}" class="wc-gl"/>`).join("")}
    <path d="${area}" fill="url(#wcGr)" class="wc-area"/><path d="${d}" class="wc-ln" vector-effect="non-scaling-stroke"/></svg>
    ${P.map(([px,py], j) => `<span class="wc-pt${j === n-1 ? " on" : ""}" style="left:${(px / W * 100).toFixed(2)}%;top:${(py / H * 100).toFixed(2)}%"></span>`).join("")}
    ${P.map(([px], j) => `<span class="wc-xl${j === n-1 ? " on" : ""}" style="left:${(px / W * 100).toFixed(2)}%${j === 0 && n > 1 ? ";transform:none" : j === n-1 && n > 1 ? ";transform:translateX(-100%)" : ""}">${wk[j].l}</span>`).join("")}
    <span class="wc-vl" style="left:${(P[n-1][0] / W * 100).toFixed(2)}%;top:${(P[n-1][1] / H * 100).toFixed(2)}%">${fC(vals[n-1])}</span>
    <div class="wc-tip" hidden></div>
    ${P.map(([px], j) => `<button class="wc-hit" data-j="${j}" style="left:${((j ? (px + P[j-1][0]) / 2 : 0) / W * 100).toFixed(2)}%;width:${(((j < n-1 ? (px + P[j+1][0]) / 2 : W) - (j ? (px + P[j-1][0]) / 2 : 0)) / W * 100).toFixed(2)}%" aria-label="${wk[j].l}: ${fC(vals[j])}"></button>`).join("")}</div>`;
  const tip = el.querySelector(".wc-tip");
  el.querySelectorAll(".wc-hit").forEach(b => {
    const show = () => { const j = +b.dataset.j, w = wk[j];
      tip.innerHTML = `<b>${w.l}</b><span>SV <b>${fC(w.sv)}</b></span><span>Frek ${fN(w.fq)}</span><span>FBI ${fC(w.fb)}</span>${j ? `<span>${growthTag(gr(w.sv, wk[j-1].sv))} vs ${wk[j-1].l}</span>` : ""}`;
      tip.style.left = (P[j][0] / W * 100) + "%"; tip.style.top = (P[j][1] / H * 100) + "%"; tip.classList.toggle("lft", j > n / 2); tip.hidden = false;
      el.querySelectorAll(".wc-pt").forEach((p, k) => p.classList.toggle("hv", k === j)); };
    b.onmouseenter = show; b.onfocus = show; b.onclick = show;
    b.onmouseleave = () => { tip.hidden = true; el.querySelectorAll(".wc-pt").forEach(p => p.classList.remove("hv")); };
  });
}
function wprDetail(i, quiet){
  const W = BOX.wpr, K = W.weeks.length, last = K-1, prev = K-2, LW = wl(W.weeks[last]), PW = wl(W.weeks[prev]);
  WPR.sel = i;
  const labs = W.weeks.map(wl);
  $("wDetail").innerHTML = `
    <div class="panel ms-head"><div class="ms-title"><h2>${esc(W.nm[i])}</h2><span class="pill">${fN(W.nmid[i])} MID</span><span class="pill">${esc(title(W.a[i]))}</span><button class="btn-sm ms-close" data-close>Tutup</button></div>
      <dl class="ms-fields">${[["Official name", esc(W.on[i]||"–")], ["Cabang pengelola", esc(W.c[i]+" - "+bn(W.c[i]))], ["Segmen", esc(W.s[i]||"–")],
        ["Business env", esc(W.e[i]||"–")], ["LOB", esc(W.l[i]||"–")], ["Jumlah rekening", fN(W.nrek[i])], ["Alamat", esc(W.al[i]||"–")],
        ["MID", `<span class="mids">${esc(W.mids[i])}</span>`]].map(f=>fieldHtml(f[0],f[1])).join("")}</dl></div>
    <div class="kpis">
      ${kpi(`Sales volume ${LW}`, fRp(W.sv[last][i]), grHtml(W.sv[last][i], W.sv[prev][i], `vs ${PW}`))}
      ${kpi(`Frekuensi ${LW}`, fN(W.fq[last][i]), grHtml(W.fq[last][i], W.fq[prev][i], `vs ${PW}`))}
      ${kpi(`FBI ${LW}`, fRp(W.fb[last][i]), grHtml(W.fb[last][i], W.fb[prev][i], `vs ${PW}`))}
      ${kpi("Sales volume YTD", fRp(W.svy[i]), `Frek ${fN(W.fqy[i])}`)}
      ${kpi("FBI YTD", fRp(W.fby[i]), "")}
    </div>
    <div class="grid g3">${[["sv","Sales volume"],["fq","Frekuensi"],["fb","Fee based income"]].map(([k,t]) =>
      `<div class="panel"><div class="panel-head"><h3>${t} per minggu</h3></div><div class="chart sm"><div id="wd_${k}" class="mc"></div></div></div>`).join("")}</div>`;
  for (const [k, fmt, col] of [["sv",fC,C.s2],["fq",fN,C.s1],["fb",fC,C.s3]])
    drawChart($("wd_"+k), {labels:labs, fmt, series:[S_(k, labs.map((_,j)=>W[k][j][i]), labs.map((_,j)=> j===last ? col : col+"88"))]});
  $("wDetail").querySelector("[data-close]").onclick = () => { WPR.sel = -1; $("wDetail").innerHTML = ""; };
  if (!quiet) $("wDetail").scrollIntoView({behavior:"smooth", block:"start"});
}

/* ================================================================== OVERVIEW: TOP 10 DROP */
async function renderOvDrops(){
  // ATM & CRM: volume bulan terakhir vs bulan sebelumnya, per mesin
  const A = D.atm, n = A.last+1, Lm = BLN[A.last], Pm = BLN[A.last-1];
  const ms = A.machines.filter(m => inArea(m.a) && n > 1 && m.v[n-2] > 0 && m.v[n-1] < m.v[n-2])
    .map(m => ({id:m.id, nm:m.nm, j:m.j, cb:m.c+" - "+bn(m.c), p:m.v[n-2], c:m.v[n-1], d:m.v[n-1]-m.v[n-2], g:gr(m.v[n-1], m.v[n-2])}))
    .sort((a,b) => a.d - b.d).slice(0,10).map((x,i) => ({...x, rk:i+1}));
  $("ovAtmT").textContent = `Top 10 volume drop ATM & CRM, ${Lm} vs ${Pm} ${A.year}`;
  $("ovAtmInfo").textContent = "Data per mesin hanya tersedia per bulan tahun berjalan, jadi pembandingnya bulan sebelumnya. Klik baris untuk performance lengkap.";
  $("tOvAtmDrop")._st = null;
  table($("tOvAtmDrop"), {rows:ms, search:false, full:true, page:10, csv:"top10_drop_atm", rowKey:x=>x.id, onRow:id => openInSearch("atm","id",id), cols:[
    {k:"rk",l:"#",num:1}, {k:"id",l:"ID mesin"}, {k:"nm",l:"Nama lokasi"}, {k:"j",l:"Jenis",h:(x,v)=>`<span class="pill">${v}</span>`}, {k:"cb",l:"Cabang"},
    {k:"p",l:`Volume ${Pm}`,num:1,f:fC}, {k:"c",l:`Volume ${Lm}`,num:1,f:fC}, {k:"d",l:"Penurunan",num:1,h:(x,v)=>`<span class="down">${fC(v)}</span>`}, {k:"g",l:"%",num:1,h:(x,v)=>growthTag(v)}]});

  // e-Channel: SV YTD vs tahun lalu, per nama merchant (MID dengan nama sama digabung)
  if (!BOX.merchant){
    $("ovEdcInfo").textContent = "Menyiapkan data merchant…";
    try { await loadBox("merchant"); } catch(e){ $("ovEdcInfo").textContent = "Gagal memuat data merchant: " + e.message; return; }
    if (TAB !== "ringkasan") return;
  }
  const m = BOX.merchant, L = m.labels.length, iY = L-3, iP = L-4;
  const segs = new Set(); for (let i=0;i<m.n;i++) if (inArea(m.a[i]) && m.s[i]) segs.add(m.s[i]);
  opts($("ovEdcSeg"), [...segs].sort(), "Semua segmen");
  const seg = $("ovEdcSeg").value, G = new Map();
  for (let i=0;i<m.n;i++){
    if (!inArea(m.a[i]) || (seg && m.s[i] !== seg)) continue;
    const k = (m.nm[i]||("MID "+m.mid[i])).toUpperCase().replace(/\s+/g," ").trim();
    const g = G.get(k) || (G.set(k, {nm:m.nm[i]||k, idx:[], c:0, p:0}), G.get(k));
    g.idx.push(i); g.c += mv(m,"sv",iY,i)||0; g.p += mv(m,"sv",iP,i)||0;
  }
  const rows = [...G.values()].filter(g => g.p > 0 && g.c < g.p).map(g => {
      const top = g.idx.reduce((a,b) => ((mv(m,"sv",iP,b)||0) > (mv(m,"sv",iP,a)||0) ? b : a));
      return {nm:g.nm, mid:m.mid[top]||"", nmid:g.idx.length, edc:g.idx.reduce((t,i)=>t+edcN(i),0), cb:m.c[top]+" - "+bn(m.c[top]), s:m.s[top], p:g.p, c:g.c, d:g.c-g.p, g:gr(g.c,g.p)}; })
    .sort((a,b) => a.d - b.d).slice(0,10).map((x,i) => ({...x, rk:i+1}));
  $("ovEdcInfo").textContent = `Sales volume YTD minggu ke-${m.week} ${m.year} dibanding minggu yang sama ${m.year-1}, per nama merchant (MID dengan nama sama digabung). Klik baris untuk performance lengkap.`;
  $("tOvEdcDrop")._st = null;
  table($("tOvEdcDrop"), {rows, search:false, full:true, page:10, csv:"top10_sv_drop_edc", rowKey:x=>x.nm, onRow:nm => openMerchantMenu((rows.find(r => r.nm === nm)||{}).mid || "", nm), cols:[
    {k:"rk",l:"#",num:1}, {k:"nm",l:"Merchant",h:(x,v)=>`${esc(v)} ${edcTag(x.edc)}`}, {k:"nmid",l:"MID",num:1,f:fN}, {k:"cb",l:"Cabang"}, {k:"s",l:"Segmen"},
    {k:"p",l:`SV ${m.year-1}`,num:1,f:fC}, {k:"c",l:`SV ${m.year}`,num:1,f:fC}, {k:"d",l:"Penurunan",num:1,h:(x,v)=>`<span class="down">${fC(v)}</span>`}, {k:"g",l:"%",num:1,h:(x,v)=>growthTag(v)}]});
}

/* ================================================================== app */

/* ================================================================== DUTA TRANSAKSI (sub-page Overview) */
const p90Cls = p => p==null ? "" : p>=.9 ? "good" : p>=.8 ? "mid" : "bad";
const p90Html = p => `<span class="${p90Cls(p)}">${fP(p)}</span>`;
const fJt = v => fRp((v||0)*1e6);
function renderDuta(){
  const T = D.duta;
  if (!T){ $("dtKpis").innerHTML = `<p class="note">File Duta Transaksi belum ada di folder data.</p>`; return; }
  // unit: [area, unit, peg, part, on, off, pctOn, svOn, svOff, p90, pctP90, poin, rank]
  const units = T.units.filter(u => inArea(u[0]));
  const t = AREA ? {peg:sum(units,u=>u[2]), part:sum(units,u=>u[3]), on:sum(units,u=>u[4]), off:sum(units,u=>u[5]), svOn:sum(units,u=>u[7]), svOff:sum(units,u=>u[8]), p90:sum(units,u=>u[9])}
                 : {peg:T.tot[0], part:T.tot[1], on:T.tot[2], off:T.tot[3], svOn:T.tot[4], svOff:T.tot[5], p90:T.tot[6]};
  const trx = t.on + t.off;
  $("dtKpis").innerHTML =
    kpi("Total pegawai", fN(t.peg), `${fN(t.part)} berpartisipasi (${fP(t.peg?t.part/t.peg:0)})`, "", t.peg?t.part/t.peg:null) +
    kpi("Transaksi On Us", fN(t.on), `${fP(trx?t.on/trx:0)} dari total frekuensi<br>SV ${fJt(t.svOn)}`) +
    kpi("Transaksi Off Us", fN(t.off), `${fP(trx?t.off/trx:0)} dari total frekuensi<br>SV ${fJt(t.svOff)}`) +
    kpi("Pegawai On Us min 90%", fN(t.p90), `${p90Html(t.peg?t.p90/t.peg:null)} dari total pegawai<br>GAP ${fN(t.p90 - t.peg)} pegawai`, "", t.peg?t.p90/t.peg:null);

  // grafik per unit bisnis (area + unit region)
  const ar = T.areas.filter(a => inArea(a[0])).map(a => ({n:a[1], p:a[2]?a[8]/a[2]:0})).sort((x,y)=>y.p-x.p);
  chart("cDtArea", {labels:ar.map(a=>a.n), fmt:fP, values:fP, horizontal:true, series:[
    S_("% pegawai On Us ≥90%", ar.map(a=>a.p), ar.map(a=>a.p>=.9?C.s3:a.p>=.8?C.s4:C.s2))]});
  drawPie($("cDtPie"), {fmt:fN, center:["transaksi", fN(trx)], items:[{label:"On Us", value:t.on, color:C.s1, note:fP(trx?t.on/trx:0)}, {label:"Off Us", value:t.off, color:C.s2, note:fP(trx?t.off/trx:0)}]});

  // bottom 5 per area
  const areas = AREA ? [AREA] : D.areas;
  $("dtBotT").textContent = AREA ? "Bottom 10 unit kerja pegawai On Us 90%" : "Bottom 5 unit kerja pegawai On Us 90%";
  $("dtBottom").className = "grid bot-grid " + (AREA ? "g1" : "g4");
  $("dtBottom").innerHTML = areas.map(a => {
    const list = T.units.filter(u => u[0]===a && u[2]>0).sort((x,y) => x[10]-y[10] || y[2]-x[2]).slice(0, AREA?10:5);
    return `<div class="bot"><h4>${esc(title(a))}</h4><ol>${list.map(u => `<li><span>${esc(u[1])}</span><b class="${p90Cls(u[10])}">${fP(u[10])}</b><small>${u[9]} dari ${u[2]} pegawai</small></li>`).join("") || "<li>Tidak ada data</li>"}</ol></div>`;
  }).join("");

  table($("tDtUnit"), {csv:"duta_transaksi_unit", sort:"pp", dir:1, page:15, rows:units.map(u => ({a:u[0], n:u[1], peg:u[2], part:u[3], on:u[4], off:u[5], po:u[6], sv:u[7], p90:u[9], pp:u[10], poin:u[11], rk:u[12]||null})), cols:[
    {k:"a",l:"Area",f:a=>a==="REGION"?"Region":title(a).replace("Area ","")}, {k:"n",l:"Unit kerja"}, {k:"peg",l:"Pegawai",num:1,f:fN}, {k:"part",l:"Partisipasi",num:1,f:fN},
    {k:"on",l:"Frek On Us",num:1,f:fN}, {k:"off",l:"Frek Off Us",num:1,f:fN}, {k:"po",l:"% On Us",num:1,f:p90Html}, {k:"sv",l:"SV On Us",num:1,f:fJt},
    {k:"p90",l:"Pegawai ≥90%",num:1,f:fN}, {k:"pp",l:"% pegawai ≥90%",num:1,f:p90Html}, {k:"poin",l:"Poin program",num:1,f:fN}, {k:"rk",l:"Rank di area",num:1,f:v=>v?fN(v):"–"}],
    foot: r => { const s_ = k => sum(r,x=>x[k]); return ["","Total",fN(s_("peg")),fN(s_("part")),fN(s_("on")),fN(s_("off")),p90Html(s_("on")+s_("off")?s_("on")/(s_("on")+s_("off")):null),fJt(s_("sv")),fN(s_("p90")),p90Html(s_("peg")?s_("p90")/s_("peg"):null),fN(s_("poin")),""]; }});

  // pegawai: [nama, area, unit, part, on, off, pctOn, poin, need, p90]
  const st = $("dtStat").value;
  const peg = T.peg.filter(x => inArea(x[1]) && (st==="" || (st==="np" ? !x[3] : String(x[9])===st)));
  table($("tDtPeg"), {csv:"duta_transaksi_pegawai", sort:"need", page:15, rows:peg.map(x => ({nm:x[0], a:x[1], u:x[2], on:x[4], off:x[5], po:x[6], poin:x[7], need:x[8], ok:x[9], part:x[3]})), cols:[
    {k:"nm",l:"Nama pegawai"}, {k:"u",l:"Unit kerja"}, {k:"a",l:"Area",f:a=>a==="REGION"?"Region":title(a).replace("Area ","")},
    {k:"on",l:"Frek On Us",num:1,f:fN}, {k:"off",l:"Frek Off Us",num:1,f:fN}, {k:"po",l:"% On Us",num:1,f:(v,x)=>x.part?p90Html(v):"–"},
    {k:"need",l:"Kebutuhan tambahan",num:1,f:v=>v?`<b class="bad">${fN(v)}</b>`:"0"}, {k:"poin",l:"Poin program",num:1,f:fN},
    {k:"ok",l:"Status",f:(v,x)=>!x.part?`<span class="tag bad">Belum partisipasi</span>`:v?`<span class="tag good">Sudah 90%</span>`:`<span class="tag mid">Belum 90%</span>`}]});

  $("dtNotes").innerHTML = `<h3>Catatan</h3><ol>${T.notes.map(n=>`<li>${esc(n)}</li>`).join("")}</ol><p class="note">Sumber: ${esc(T.file)}</p>`;
}

/* ================================================================== USAK (sub-page Livin' Merchant) */
const usCls = p => p==null ? "" : p>=.7 ? "good" : p>=.56 ? "mid" : "bad";
const usHtml = p => `<span class="${usCls(p)}">${fP(p)}</span>`;
const tgt70 = rows => { const a = {}; for (const r of rows) a[r.a] = (a[r.a]||0) + r.n; return sum(Object.values(a), v => Math.ceil(v*.7 - 1e-9)); };
function renderUsak(){
  const U = D.usak;
  if (!U){ $("usKpis").innerHTML = `<p class="note">File Dashboard USAK belum ada di folder data.</p>`; return; }
  // cab: [kode, nama, kelas, area, n[3], u[3], sv, fr, tgt]
  const cabs = U.cab.filter(c => inArea(c[3]));
  const sel = $("usCab"), cur = sel.value;
  sel.innerHTML = `<option value="">Semua unit${AREA?` ${title(AREA)}`:" Region XI"}</option>` + [...cabs].sort((x,y)=>x[1].localeCompare(y[1])).map(c => `<option value="${esc(c[0])}">${esc(c[1])}${/^\d+$/.test(c[0])?" ("+c[0]+")":""}</option>`).join("");
  sel.value = cabs.some(c => c[0]===cur) ? cur : "";
  const cab = sel.value, cs = cabs.filter(c => !cab || c[0]===cab);
  const n = sum(cs, c => c[4][0]+c[4][1]+c[4][2]), u = sum(cs, c => c[5][0]+c[5][1]+c[5][2]);
  // target 70% dihitung per area (sama dengan file sumber), atau per unit saat satu unit dipilih
  const byA = {}; for (const c of cs) byA[c[3]] = (byA[c[3]]||0) + c[4][0]+c[4][1]+c[4][2];
  const tgt = cab ? cs[0][8] : sum(Object.values(byA), v => Math.ceil(v*.7 - 1e-9));
  const ms = U.m.filter(m => cs.some(c => c[0]===m[3]));
  const pegs = new Set(ms.map(m => m[2]));
  $("usKpis").innerHTML =
    kpi("Merchant diakuisisi (UREG)", fN(n), `oleh ${fN(pegs.size)} pegawai`) +
    kpi("Sudah USAK", fN(u), `${usHtml(n?u/n:null)} dari UREG (target 70%)`, "", n?u/n:null) +
    kpi("Belum USAK", fN(n-u), `${fP(n?(n-u)/n:0)} dari UREG`) +
    kpi("Target realisasi 70%", fN(tgt), `GAP <b class="${u>=tgt?"good":"bad"}">${fN(u-tgt)}</b> merchant`, "", tgt?u/tgt:null) +
    kpi("Sales volume", fRp(sum(cs,c=>c[6])), `Frekuensi ${fN(sum(cs,c=>c[7]))} transaksi`);

  // grafik per area (atau per unit di area terpilih)
  const grp = {};
  const key = AREA ? (c => c[1]) : (c => c[3]);
  for (const c of cs){ const g = grp[key(c)] || (grp[key(c)] = {n:0,u:0,t:0}); const k = c[4][0]+c[4][1]+c[4][2]; g.n += k; g.u += c[5][0]+c[5][1]+c[5][2]; g.t += AREA ? c[8] : 0; }
  if (!AREA) for (const a in grp) grp[a].t = Math.ceil(grp[a].n*.7 - 1e-9);
  let gl = Object.keys(grp);
  if (AREA) gl = gl.sort((x,y)=>grp[y].n-grp[x].n).slice(0,12);
  else gl.sort((x,y) => (D.areas.indexOf(x)+1||99) - (D.areas.indexOf(y)+1||99));
  $("usChT").textContent = AREA ? `USAK per unit kerja, 12 UREG terbanyak ${title(AREA)}` : "USAK per area";
  const lbl = g => AREA ? g : g==="REGION" ? "Region" : title(g).replace("Area ","");
  chart("cUsArea", {labels:gl.map(lbl), fmt:fN, series:[S_("UREG", gl.map(g=>grp[g].n), C.prev), S_("USAK", gl.map(g=>grp[g].u), C.s3), S_("Target 70%", gl.map(g=>grp[g].t), C.s2)]});
  const pn = [0,1,2].map(i => sum(cs,c=>c[4][i])), pu = [0,1,2].map(i => sum(cs,c=>c[5][i]));
  chart("cUsPrio", {labels:["Prio 1","Prio 2","Prio 3"], fmt:fN, series:[S_("UREG", pn, C.prev), S_("USAK", pu, C.s3)]});

  const unitRow = c => { const k = c[4][0]+c[4][1]+c[4][2], v = c[5][0]+c[5][1]+c[5][2];
    return {kd:c[0], nm:c[1], kl:c[2]||"–", a:c[3], n:k, u:v, b:k-v, p:k?v/k:null, p1:c[4][0], p2:c[4][1], p3:c[4][2], t:c[8], gap:v-c[8], sv:c[6]}; };
  table($("tUsCab"), {csv:"usak_unit_kerja", sort:"gap", dir:1, page:15, rows:cabs.map(unitRow), rowKey:x=>x.kd, onRow:k => { $("usCab").value = k; renderUsak(); $("usKpis").scrollIntoView({behavior:"smooth", block:"start"}); }, cols:[
    {k:"a",l:"Area",f:a=>a==="REGION"?"Region":title(a).replace("Area ","")}, {k:"kl",l:"Kelas"}, {k:"kd",l:"Kode",f:v=>/^\d+$/.test(v)?v:"–"}, {k:"nm",l:"Unit kerja"},
    {k:"n",l:"UREG",num:1,f:fN}, {k:"u",l:"USAK",num:1,f:fN}, {k:"b",l:"Belum USAK",num:1,f:fN}, {k:"p",l:"% USAK",num:1,f:usHtml},
    {k:"p1",l:"Prio 1",num:1,f:fN}, {k:"p2",l:"Prio 2",num:1,f:fN}, {k:"p3",l:"Prio 3",num:1,f:fN},
    {k:"t",l:"Target 70%",num:1,f:fN}, {k:"gap",l:"GAP",num:1,f:v=>`<b class="${v>=0?"good":"bad"}">${fN(v)}</b>`}, {k:"sv",l:"Sales volume",num:1,f:fC}],
    foot: r => { const s_ = k => sum(r,x=>x[k]), t = tgt70(r); return ["","","","Total",fN(s_("n")),fN(s_("u")),fN(s_("b")),usHtml(s_("n")?s_("u")/s_("n"):null),fN(s_("p1")),fN(s_("p2")),fN(s_("p3")),fN(t),`<b class="${s_("u")>=t?"good":"bad"}">${fN(s_("u")-t)}</b>`,fC(s_("sv"))]; }});

  // peg: [nama, unit, area, tipe, n, usak, sv, fr, kode]
  const pg = U.peg.filter(p => inArea(p[2]) && (!cab || p[8]===cab));
  table($("tUsPeg"), {csv:"usak_pegawai", sort:"u", page:15, rows:pg.map(p => ({nm:p[0], un:p[1], ty:p[3], n:p[4], u:p[5], p:p[4]?p[5]/p[4]:null, sv:p[6], fr:p[7]})), cols:[
    {k:"nm",l:"Nama pegawai"}, {k:"un",l:"Unit kerja"}, {k:"ty",l:"Tipe",f:v=>v?title(v).replace("Tad","TAD"):"–"},
    {k:"n",l:"UREG",num:1,f:fN}, {k:"u",l:"USAK",num:1,f:fN}, {k:"p",l:"% USAK",num:1,f:usHtml}, {k:"fr",l:"Frekuensi",num:1,f:fN}, {k:"sv",l:"Sales volume",num:1,f:fC}]});

  // m: [merchant, mid, pegIdx, kode, usak, prio, frek, sv, kurangFrek, kurangSv, milestone, alamat]
  const pr = $("usPrio").value;
  const bu = ms.filter(m => !m[4] && (!pr || String(m[5])===pr));
  const unitNm = Object.fromEntries(U.cab.map(c => [c[0], c[1]]));
  table($("tUsMer"), {csv:"merchant_belum_usak", sort:"dist", dir:1, page:15, rows:bu.map(m => ({nm:m[0], mid:m[1], pg:U.peg[m[2]][0], un:unitNm[m[3]]||m[3], pr:m[5], fr:m[6], sv:m[7], kf:m[8], ks:m[9],
      dist:(m[8]>0?1:0)+(m[9]>0?1:0)+m[8]/100+m[9]/1e7, al:m[11]})),
    rowKey:x=>x.mid ? "mid:"+x.mid : "nm:"+x.nm, onRow:k => openInSearch("lvm", k.slice(0,k.indexOf(":")), k.slice(k.indexOf(":")+1)), cols:[
    {k:"nm",l:"Merchant",f:(v,x)=>`<span class="nm-cut" title="${esc(v)}${x.mid?" · MID "+x.mid:""}">${esc(v)}</span>`}, {k:"pg",l:"Pegawai (unit kerja)",f:(v,x)=>`${esc(v)} <small class="muted">${esc(x.un)}</small>`}, {k:"pr",l:"Prio",f:v=>"Prio "+v},
    {k:"fr",l:"Frekuensi",num:1,f:fN}, {k:"sv",l:"Sales volume",num:1,f:fRp},
    {k:"kf",l:"Kurang frek",num:1,f:v=>v?`<b class="bad">${fN(v)}</b>`:`<span class="good">✓</span>`}, {k:"ks",l:"Kurang SV",num:1,f:v=>v?`<b class="bad">${fRp(v)}</b>`:`<span class="good">✓</span>`}]});

  $("usNotes").innerHTML = `<h3>Keterangan</h3><ol>${U.gates.map(g=>`<li>${esc(g)}</li>`).join("")}<li>Target realisasi = 70% dari jumlah merchant UREG; GAP negatif berarti USAK masih di bawah target.</li></ol><p class="note">Sumber: ${esc(U.file)}</p>`;
}


/* ================================================================== SENATOR */
const SN_ROW = c => ({kd:c[0], nm:c[1], kl:c[2]||"–", a:c[3], pic:c[4], uni:c[5], gold:c[6], pg:c[5]?c[6]/c[5]:Infinity, sep:c[7], okt:c[8], w1:c[9], w2:c[10],
  cbg:c[11], usak:c[12], pu:c[11]?c[12]/c[11]:null, fr:c[13], sv:c[14], fbi:c[15], cap:c[21], fu:c[22]});
const pctPlain = (p, good=.5) => `<span class="${p==null?"":p>=good?"good":p>=good*.8?"mid":"bad"}">${fP(p)}</span>`;
function botList(el, titleTxt, rows, val, sub){
  el.innerHTML = `<h4>${esc(titleTxt)}</h4><ol>${rows.map(r => `<li><span>${esc(r.nm)}</span><b class="bad">${val(r)}</b><small>${sub(r)}</small></li>`).join("") || "<li>Tidak ada data</li>"}</ol>`;
}
function renderSenator(){
  const S = D.senator;
  if (!S){ $("snKpis").innerHTML = `<p class="note">File Dashboard Monitoring Senator belum ada di folder data.</p>`; return; }
  const rows = S.cab.filter(c => inArea(c[3])).map(SN_ROW);
  const t = k => sum(rows, r => r[k]);
  const uni = t("uni"), gold = t("gold"), cbg = t("cbg"), usak = t("usak");
  const g = gr(t("w2"), t("okt"));
  $("snKpis").innerHTML =
    kpi("Universe Senator", fN(uni), `${fN(rows.length)} cabang`) +
    kpi("Klaim Gold", fN(gold), `${fP(uni?gold/uni:0)} dari universe<br>${fN(uni-gold)} masih Blue`, "", uni?gold/uni:null) +
    kpi(`Klaim Gold ${S.plbl[3]||""}`, fN(t("w2")), `${growthTag(g)} dibanding ${S.plbl[1]||"bulan lalu"} (${fN(t("okt"))})`) +
    kpi("Akuisisi CBG", fN(cbg), `Sales volume YTD ${fRp(t("sv"))}`) +
    kpi("USAK LVM Senator", fN(usak), `${pctPlain(cbg?usak/cbg:null)} dari akuisisi CBG`, "", cbg?usak/cbg:null);

  chart("cSnProg", {labels:S.plbl, fmt:fN, series:[S_("Klaim Gold", [t("sep"), t("okt"), t("w1"), t("w2")], C.s4)]});
  const grp = {}; const key = AREA ? (r => r.nm) : (r => r.a);
  for (const r of rows){ const o = grp[key(r)] || (grp[key(r)] = {uni:0,gold:0,cbg:0,usak:0}); o.uni+=r.uni; o.gold+=r.gold; o.cbg+=r.cbg; o.usak+=r.usak; }
  let gl = Object.keys(grp);
  if (AREA) gl = gl.sort((x,y)=>grp[y].uni-grp[x].uni).slice(0,12); else gl.sort((x,y)=>(D.areas.indexOf(x)+1||99)-(D.areas.indexOf(y)+1||99));
  $("snAreaT").textContent = AREA ? `Klaim Gold dan USAK, 12 cabang universe terbesar ${title(AREA)}` : "Klaim Gold dan USAK per area";
  chart("cSnArea", {labels:gl.map(x => AREA ? x : title(x).replace("Area ","")), fmt:fP, values:fP, series:[
    S_("% klaim Gold", gl.map(x => grp[x].uni ? grp[x].gold/grp[x].uni : 0), C.s4), S_("% USAK", gl.map(x => grp[x].cbg ? grp[x].usak/grp[x].cbg : 0), C.s3)]});

  botList($("snBotGold"), "Klaim Gold terendah", rows.filter(r=>r.uni>0).sort((a,b)=>a.pg-b.pg).slice(0,10), r=>fP(r.pg), r=>`${fN(r.gold)} dari ${fN(r.uni)} universe`);
  botList($("snBotUsak"), "USAK Senator terendah", rows.filter(r=>r.cbg>0).sort((a,b)=>a.pu-b.pu).slice(0,10), r=>fP(r.pu), r=>`${fN(r.usak)} dari ${fN(r.cbg)} akuisisi CBG`);

  table($("tSnCab"), {csv:"senator_cabang", sort:"pg", dir:1, page:15, rows, rowKey:x=>x.kd, onRow:k => { $("snCab").value = k; $("snUniPanel").scrollIntoView({behavior:"smooth"}); renderSenatorUni(); }, cols:[
    {k:"a",l:"Area",f:a=>title(a).replace("Area ","")}, {k:"kl",l:"Kelas"}, {k:"kd",l:"Kode"}, {k:"nm",l:"Cabang"}, {k:"pic",l:"PIC"},
    {k:"uni",l:"Universe",num:1,f:fN}, {k:"gold",l:"Gold",num:1,f:fN}, {k:"pg",l:"% Gold",num:1,f:p=>pctPlain(p,.15)},
    {k:"okt",l:S.plbl[1]||"Bulan lalu",num:1,f:fN}, {k:"w2",l:S.plbl[3]||"Terakhir",num:1,f:fN},
    {k:"cbg",l:"Akuisisi CBG",num:1,f:fN}, {k:"usak",l:"USAK",num:1,f:fN}, {k:"pu",l:"% USAK",num:1,f:p=>pctPlain(p)}, {k:"sv",l:"SV YTD",num:1,f:fC}, {k:"fu",l:"Follow up",num:1,f:fN}],
    foot: r => { const s_ = k => sum(r,x=>x[k]); return ["","","","Total","",fN(s_("uni")),fN(s_("gold")),pctPlain(s_("uni")?s_("gold")/s_("uni"):null,.15),fN(s_("okt")),fN(s_("w2")),fN(s_("cbg")),fN(s_("usak")),pctPlain(s_("cbg")?s_("usak")/s_("cbg"):null),fC(s_("sv")),fN(s_("fu"))]; }});

  const sel = $("snCab"), cur = sel.value;
  sel.innerHTML = `<option value="">Semua cabang${AREA?` ${title(AREA)}`:""}</option>` + [...rows].sort((a,b)=>a.nm.localeCompare(b.nm)).map(r => `<option value="${r.kd}">${esc(r.nm)} (${r.kd})</option>`).join("");
  sel.value = rows.some(r => r.kd===cur) ? cur : "";
  renderSenatorUni();
  $("snNotes").innerHTML = `<h3>Catatan</h3><ol>${S.notes.map(n=>`<li>${esc(n)}</li>`).join("")}<li>Posisi data Senator ${esc(S.posisi)}${S.cbg?`; akuisisi CBG ${esc(S.cbg)}`:""}.</li></ol><p class="note">Sumber: ${esc(S.file)}</p>`;
}
async function renderSenatorUni(){
  const el = $("tSnUni");
  if (!BOX.senator){
    $("snUniInfo").textContent = "Menyiapkan daftar merchant universe…";
    try { await loadBox("senator"); } catch(e){ $("snUniInfo").textContent = "Daftar merchant universe belum tersedia."; return; }
    if (TAB !== "senator") return;
    $("snUniInfo").textContent = "Merchant di sekitar cabang. Klik nama untuk membuka lokasinya di Google Maps.";
  }
  const cab = $("snCab").value, st = $("snStat").value;
  const nm = Object.fromEntries(D.senator.cab.map(c => [c[0], c[1]])), ar = Object.fromEntries(D.senator.cab.map(c => [c[0], c[3]]));
  const rows = BOX.senator.u.filter(u => (cab ? u[1]===cab : inArea(ar[u[1]])) && (st==="" || String(u[2])===st))
    .map(u => ({nm:u[0], kd:u[1], cb:nm[u[1]]||u[1], g:u[2], ty:u[3], al:u[4], pid:u[5], mid:u[6]}));
  el._st = el._st && el._st.key === cab+"|"+st ? el._st : null;
  table(el, {csv:"universe_senator", sort:"g", dir:1, page:15, rows, cols:[
    {k:"nm",l:"Nama merchant",f:(v,x)=>x.pid?`<a class="map-a" href="https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(x.pid)}" target="_blank" rel="noopener">${esc(v)}</a>`:esc(v)},
    {k:"ty",l:"Jenis usaha"}, {k:"al",l:"Alamat",f:v=>`<span class="addr" title="${esc(v)}">${esc(v)}</span>`}, {k:"cb",l:"Cabang"},
    {k:"g",l:"Status",f:(v,x)=>v?`<span class="tag good">Gold</span>${x.mid?` <small class="muted">MID ${esc(x.mid)}</small>`:""}`:`<span class="tag mid">Blue</span>`}]});
  el._st.key = cab+"|"+st;
}

/* ================================================================== AKUISISI EDC */
function renderAkuisisi(){
  const Q = D.akuisisi;
  if (!Q){ $("aqKpis").innerHTML = `<p class="note">File Dashboard Akuisisi EDC belum ada di folder data.</p>`; return; }
  const kls = [...new Set(Q.cab.map(c => c[2]).filter(Boolean))].sort();
  const ks = $("aqKelas"), kv = ks.value;
  ks.innerHTML = `<option value="">Semua</option>` + kls.map(k => `<option>${esc(k)}</option>`).join(""); ks.value = kls.includes(kv) ? kv : "";
  const dt = new Date(Q.posisi), mi = isNaN(dt) ? Q.months.length-2 : dt.getMonth()+1;   // indeks bulan berjalan pada deret (0 = Des tahun lalu)
  const mName = Q.months[mi] || "MTD", dStr = isNaN(dt) ? Q.posisi : `${dt.getDate()} ${BLN[dt.getMonth()]} ${dt.getFullYear()}`;
  // cab: [kode, nama, kelas, area, months[13], nihilBln, mtdReg, mtdAob, mtd, tgtMtd, close, nett, tgtYtd, frek, sv, fbi, avbal, newCif]
  const rows = Q.cab.filter(c => inArea(c[3]) && (!ks.value || c[2]===ks.value)).map(c => ({kd:c[0], nm:c[1], kl:c[2]||"–", a:c[3], m:c[4], nb:c[5],
    reg:c[6], aob:c[7], mtd:c[8], tm:c[9], pm:c[9]?c[8]/c[9]:null, gm:c[8]-c[9], cl:c[10], net:c[11], ty:c[12], py:c[12]?c[11]/c[12]:null, gy:c[11]-c[12],
    gross:c[4].slice(1, mi+1).reduce((x,y)=>x+y,0), fr:c[13], sv:c[14], fbi:c[15], cif:c[17]}));
  const t = k => sum(rows, r => r[k]);
  const nihil = rows.filter(r => r.mtd === 0);
  $("aqKpis").innerHTML =
    kpi(`Akuisisi MTD ${mName}`, fN(t("mtd")), `${pctHtml(t("tm")?t("mtd")/t("tm"):null)} dari target ${fN(t("tm"))}<br>GAP ${fN(t("mtd")-t("tm"))}`, "", t("tm")?t("mtd")/t("tm"):null) +
    kpi("Nett akuisisi YTD", fN(t("net")), `${pctHtml(t("ty")?t("net")/t("ty"):null)} dari target ${fN(t("ty"))}<br>GAP ${fN(t("net")-t("ty"))}`, "", t("ty")?t("net")/t("ty"):null) +
    kpi("Akuisisi YTD (gross)", fN(t("gross")), `${fN(t("cl"))} EDC close YTD`) +
    kpi("Sales volume YTD", fRp(t("sv")), `FBI YTD ${fRp(t("fbi"))}`) +
    kpi("Cabang nihil MTD", fN(nihil.length), `dari ${fN(rows.length)} cabang`);

  const labels = Q.months.slice(0, mi+1);
  chart("cAqMon", {labels, fmt:fN, series:[S_("Akuisisi", labels.map((_,i) => sum(rows, r => r.m[i])), labels.map((_,i)=> i===mi ? C.s2 : i===0 ? C.prev : C.s1))]});
  const grp = {}; const key = AREA ? (r => r.nm) : (r => r.a);
  for (const r of rows){ const o = grp[key(r)] || (grp[key(r)] = {m:0,t:0}); o.m += r.mtd; o.t += r.tm; }
  let gl = Object.keys(grp);
  if (AREA) gl = gl.sort((x,y)=>grp[y].t-grp[x].t).slice(0,12); else gl.sort((x,y)=>(D.areas.indexOf(x)+1||99)-(D.areas.indexOf(y)+1||99));
  $("aqAreaT").textContent = AREA ? `Akuisisi MTD, 12 cabang target terbesar ${title(AREA)}` : "Akuisisi MTD per area";
  chart("cAqArea", {labels:gl.map(x => AREA ? x : title(x).replace("Area ","")), fmt:fN, series:[S_("Target MTD", gl.map(x=>grp[x].t), C.prev), S_("Akuisisi MTD", gl.map(x=>grp[x].m), C.s1)]});

  const byK = {}; for (const r of rows) (byK[r.kl] || (byK[r.kl] = [])).push(r);
  const kk = Object.keys(byK).sort();
  const line = r => `<li><span>${esc(r.kl)} · ${esc(r.nm)}</span><b class="${pctCls(r.pm)}">${fP(r.pm)}</b><small>${fN(r.mtd)} dari target ${fN(r.tm)}, GAP ${fN(r.gm)}</small></li>`;
  const ord = (a,b) => (a.pm??-1)-(b.pm??-1) || a.mtd-b.mtd;
  $("aqKelasBox").innerHTML =
    `<div class="bot"><h4>Tertinggi per kelas</h4><ol class="nonum">${kk.map(k => line([...byK[k]].sort(ord).pop())).join("")}</ol></div>` +
    `<div class="bot"><h4>Terendah per kelas</h4><ol class="nonum">${kk.map(k => line([...byK[k]].sort(ord)[0])).join("")}</ol></div>`;

  const n3 = rows.filter(r => mi >= 3 && r.m[mi]===0 && r.m[mi-1]===0 && r.m[mi-2]===0);
  $("aqNihilP").textContent = `Posisi ${dStr}`;
  const chip = r => `<li><span>${esc(r.nm)}</span><b>${esc(r.kl)}</b><small>${title(r.a)}</small></li>`;
  $("aqNihil").innerHTML = `<div class="bot"><h4>Nihil MTD ${esc(mName)} (${nihil.length})</h4><ol class="nonum cols2">${nihil.map(chip).join("") || "<li>Tidak ada</li>"}</ol></div>` +
    `<div class="bot"><h4>Nihil 3 bulan terakhir, ${esc(Q.months[mi-2]||"")}–${esc(mName)} (${n3.length})</h4><ol class="nonum cols2">${n3.map(chip).join("") || "<li>Tidak ada</li>"}</ol></div>`;

  table($("tAqCab"), {csv:"akuisisi_edc_cabang", sort:"pm", page:20, rows, cols:[
    {k:"a",l:"Area",f:a=>title(a).replace("Area ","")}, {k:"kl",l:"Kelas"}, {k:"kd",l:"Kode"}, {k:"nm",l:"Cabang"},
    {k:"reg",l:"MTD Reg",num:1,f:fN}, {k:"aob",l:"MTD AOB",num:1,f:fN}, {k:"mtd",l:"MTD",num:1,f:fN}, {k:"tm",l:"Target MTD",num:1,f:fN}, {k:"pm",l:"% MTD",num:1,f:pctHtml}, {k:"gm",l:"GAP MTD",num:1,f:v=>`<b class="${v>=0?"good":"bad"}">${fN(v)}</b>`},
    {k:"net",l:"Nett YTD",num:1,f:fN}, {k:"ty",l:"Target YTD",num:1,f:fN}, {k:"py",l:"% YTD",num:1,f:pctHtml}, {k:"cl",l:"Close YTD",num:1,f:fN},
    {k:"sv",l:"SV YTD",num:1,f:fC}, {k:"cif",l:"New CIF",num:1,f:fN}],
    foot: r => { const s_ = k => sum(r,x=>x[k]); return ["","","","Total",fN(s_("reg")),fN(s_("aob")),fN(s_("mtd")),fN(s_("tm")),pctHtml(s_("tm")?s_("mtd")/s_("tm"):null),fN(s_("mtd")-s_("tm")),fN(s_("net")),fN(s_("ty")),pctHtml(s_("ty")?s_("net")/s_("ty"):null),fN(s_("cl")),fC(s_("sv")),fN(s_("cif"))]; }});
}

/* ================================================================== EXPERIENCE KLIK LIVIN' FOOD */
let KL_PER = "dtd";
function renderKlik(){
  const K = D.klik;
  if (!K){ $("klKpis").innerHTML = `<p class="note">File Experience KLIK Livin' Food belum diupload. Upload lewat menu Update data.</p>`; return; }
  document.querySelectorAll("#klPer button").forEach(b => { b.classList.toggle("on", b.dataset.p===KL_PER); b.setAttribute("aria-selected", b.dataset.p===KL_PER); });
  const kls = [...new Set(K.cab.map(c => c[2]).filter(Boolean))].sort();
  const ks = $("klKelas"), kv = ks.value;
  ks.innerHTML = `<option value="">Semua</option>` + kls.map(k => `<option>${esc(k)}</option>`).join(""); ks.value = kls.includes(kv) ? kv : "";
  const pi = KL_PER === "live" ? 6 : 7, perL = KL_PER === "live" ? K.live : K.dtd, perS = KL_PER === "live" ? "sejak live" : "harian";
  // cab: [kode, nama, kelas, area, pegawai, nasabah, live[6], dtd[6]]; blok: [user ke cabang, tidak klik, klik, frek klik, frek trx, SV Rp]
  const mk = c => { const b = c[pi], l = c[6], d = c[7];
    return {kd:c[0], nm:c[1], kl:c[2]||"–", a:c[3], base:c[4]+c[5], peg:c[4], nas:c[5],
      u:b[0], nk:b[1], k:b[2], p:b[0]?b[2]/b[0]:null, f:b[3], fu:b[2]?b[3]/b[2]:null, tx:b[4], sv:b[5], tk:b[4]?b[5]/b[4]:null,
      pl:l[0]?l[2]/l[0]:null, pd:d[0]?d[2]/d[0]:null, lu:l[0], lk:l[2], du:d[0], dk:d[2]}; };
  const all = K.cab.filter(c => inArea(c[3])).map(mk);
  const rows = all.filter(r => !ks.value || r.kl === ks.value);
  // peringkat per kelas (seperti file sumber)
  const byK = {}; for (const r of rows) (byK[r.kl] || (byK[r.kl] = [])).push(r);
  for (const g of Object.values(byK)) [...g].sort((x,y) => (y.p??-1)-(x.p??-1) || y.k-x.k).forEach((r,i) => { r.rk = i+1; r.rn = g.length; });
  const t = k => sum(rows, r => r[k]);
  const T = {u:t("u"), k:t("k"), f:t("f"), tx:t("tx"), sv:t("sv")};
  const tl = t("lu"), tlk = t("lk"), td = t("du"), tdk = t("dk");
  const pc = v => v==null ? "–" : (v*100).toLocaleString("id-ID",{minimumFractionDigits:2,maximumFractionDigits:2})+"%";
  $("klKpis").innerHTML =
    kpi(`User ke cabang ${perS}`, fN(T.u), `${esc(perL)}`) +
    kpi("User klik Livin' Food", fN(T.k), `<b>${pc(T.u?T.k/T.u:null)}</b> dari user ke cabang<br>${fN(T.u-T.k)} user tidak klik`) +
    kpi("Frekuensi klik", fN(T.f), `${(T.k?T.f/T.k:0).toLocaleString("id-ID",{maximumFractionDigits:2})} klik per user`) +
    kpi("Transaksi Livin' Food", fN(T.tx), `SV ${fRp(T.sv)}${T.tx?`<br>rata-rata ${fRp(T.sv/T.tx)} per transaksi`:""}`) +
    kpi("% klik harian vs sejak live", pc(td?tdk/td:null), `Sejak live ${pc(tl?tlk/tl:null)}<br>${fN(t("base"))} nasabah dan pegawai terdaftar`);

  // grafik per area (atau per cabang bila filter area aktif)
  const grp = {}, key = AREA ? (r => r.nm) : (r => r.a);
  for (const c of K.cab.filter(c => inArea(c[3]) && (!ks.value || (c[2]||"–") === ks.value))){
    const r = mk(c), o = grp[key(r)] || (grp[key(r)] = {lu:0,lk:0,du:0,dk:0}); o.lu += c[6][0]; o.lk += c[6][2]; o.du += c[7][0]; o.dk += c[7][2]; }
  let gl = Object.keys(grp);
  if (AREA) gl = gl.sort((x,y) => grp[y].du-grp[x].du).slice(0,12); else gl.sort((x,y)=>(D.areas.indexOf(x)+1||99)-(D.areas.indexOf(y)+1||99));
  $("klAreaT").textContent = AREA ? `% user klik, 12 cabang dengan user harian terbanyak di ${title(AREA)}` : "% user klik per area";
  const fp1 = v => fP(v);
  chart("cKlArea", {labels:gl.map(x => AREA ? x : title(x).replace("Area ","")), fmt:fp1, values:fp1, series:[
    S_("Sejak live", gl.map(x => grp[x].lu ? grp[x].lk/grp[x].lu : 0), C.prev), S_("Harian (DTD)", gl.map(x => grp[x].du ? grp[x].dk/grp[x].du : 0), C.s1)]});
  const gk = {}; for (const c of K.cab.filter(c => inArea(c[3]))){ const o = gk[c[2]||"–"] || (gk[c[2]||"–"] = {lu:0,lk:0,du:0,dk:0}); o.lu += c[6][0]; o.lk += c[6][2]; o.du += c[7][0]; o.dk += c[7][2]; }
  const kl2 = Object.keys(gk).sort();
  chart("cKlKelas", {labels:kl2, fmt:fp1, values:fp1, series:[
    S_("Sejak live", kl2.map(x => gk[x].lu ? gk[x].lk/gk[x].lu : 0), C.prev), S_("Harian (DTD)", kl2.map(x => gk[x].du ? gk[x].dk/gk[x].du : 0), C.s1)]});

  // tertinggi dan terendah per kelas
  const kk = Object.keys(byK).sort();
  const elig = g => g.filter(r => r.u > 0);
  const ord = (a,b) => (a.p??-1)-(b.p??-1) || a.k-b.k;
  const line = r => r ? `<li><span>${esc(r.kl)} · ${esc(r.nm)}</span><b>${pc(r.p)}</b><small>${fN(r.u)} user ke cabang, ${fN(r.k)} klik${AREA?"":`, ${title(r.a).replace("Area ","")}`}</small></li>` : "";
  $("klBotP").textContent = `Berdasarkan % user klik ${perS}${KL_PER==="dtd"?`, ${K.dtd}`:""}`;
  $("klKelasBox").innerHTML =
    `<div class="bot"><h4>Tertinggi per kelas</h4><ol class="nonum">${kk.map(k => line([...elig(byK[k])].sort(ord).pop())).join("")}</ol></div>` +
    `<div class="bot"><h4>Terendah per kelas</h4><ol class="nonum">${kk.map(k => line([...elig(byK[k])].sort(ord)[0])).join("")}</ol></div>`;

  table($("tKlCab"), {csv:`experience_klik_${KL_PER}`, sort:"p", page:20, rows, cols:[
    {k:"a",l:"Area",f:a=>title(a).replace("Area ","")}, {k:"kl",l:"Kelas"}, {k:"kd",l:"Kode"}, {k:"nm",l:"Cabang"},
    {k:"rk",l:"Rank kelas",num:1,f:(v,x)=>`<span class="nw">${v} <small class="muted">dari ${x.rn}</small></span>`},
    {k:"u",l:"User ke cabang",num:1,f:fN}, {k:"nk",l:"Tidak klik",num:1,f:fN}, {k:"k",l:"User klik",num:1,f:fN}, {k:"p",l:"% klik",num:1,f:v=>`<b>${pc(v)}</b>`},
    {k:"f",l:"Frek klik",num:1,f:fN}, {k:"fu",l:"Klik/user",num:1,f:v=>v==null?"–":v.toLocaleString("id-ID",{maximumFractionDigits:2})},
    {k:"tx",l:"Frek trx",num:1,f:fN}, {k:"sv",l:"SV",num:1,f:v=>v?fC(v):"–"},
    {k:KL_PER==="dtd"?"pl":"pd",l:KL_PER==="dtd"?"% klik sejak live":"% klik harian",num:1,f:pc},
    {k:"base",l:"Terdaftar",num:1,f:(v,x)=>`<span title="${fN(x.peg)} pegawai, ${fN(x.nas)} nasabah">${fN(v)}</span>`}],
    foot: r => { const s_ = k => sum(r,x=>x[k]); return ["","","","Total","",fN(s_("u")),fN(s_("nk")),fN(s_("k")),`<b>${pc(s_("u")?s_("k")/s_("u"):null)}</b>`,fN(s_("f")),
      (s_("k")?s_("f")/s_("k"):0).toLocaleString("id-ID",{maximumFractionDigits:2}),fN(s_("tx")),s_("sv")?fC(s_("sv")):"–","",fN(s_("base"))]; }});
}
$("klPer").addEventListener("click", e => { const b = e.target.closest("button[data-p]"); if (!b) return; KL_PER = b.dataset.p; renderKlik(); });
$("klKelas").addEventListener("change", () => renderKlik());

/* ================================================================== MEJA KERJA (khusus Admin Ratu) */
const RU_COLS = ["Jan-Mei", "Fase 3 (GMM dan Senator)", "MtD", "Update Cakra Merchant Nihil"];
const RU = {db:[], grid:null, area:"", periodes:[], loaded:""};
const ruToday = () => { const d = new Date(Date.now() + 8*3600e3); return d.toISOString().slice(0,10); };   // WITA
const ruMtd = () => `MtD ${$("ruBln").value || BLN_FULL[new Date($("ruTgl").value || ruToday()).getMonth()]}`;
const BLN_FULL = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
const ruCabang = area => Object.keys(D.targets).filter(c => D.targets[c].area === area).sort().map(c => ({kode:c, nama:bn(c)}));
const ruAreaOf = kode => { if (D.targets[kode]) return D.targets[kode].area; const k = Object.keys(D.targets).find(c => c.slice(0,3) === String(kode).slice(0,3)); return k ? D.targets[k].area : ""; };
const ruHead = () => `No | Kode Cabang | Nama Cabang | ${RU_COLS[0]} | ${RU_COLS[1]} | ${ruMtd()} | ${RU_COLS[3]}`;

// baca teks absen: "3. 14502 Denpasar Udayana |0|0|2|2✅", "6. 14511 Singaraja l 0 | 1 | 1 | 1✅", "24. 14581 Rendang |1/0/0/0✅"
function ruParse(txt){
  const out = [];
  for (const raw of String(txt).split(/\r?\n/)){
    const line = raw.replace(/[⁠​ ]/g, " ");
    const m = line.match(/(^|[^\d])(\d{5})(?!\d)/);
    if (!m) continue;
    const kode = m[2], rest = line.slice(m.index + m[0].length);
    const ok = /✅|✔|☑/.test(rest);
    const body = rest.replace(/✅|✔️?|☑️?/g, " ");
    const cP = body.search(/[|\/\t;]/), cL = body.search(/\s[lI]\s*\d/);      // pemisah "|", "/", tab, atau huruf l
    let cut = cP < 0 ? (cL < 0 ? -1 : cL + 1) : (cL >= 0 && cL + 1 < cP ? cL + 1 : cP);
    let nama = (cut >= 0 ? body.slice(0, cut) : body.replace(/[\d\s,]+$/, "")).trim();
    const vals = cut >= 0 ? (body.slice(cut).match(/\d+/g) || []).map(Number) : ((body.match(/(?:\s\d+){1,4}\s*$/) || [""])[0].match(/\d+/g) || []).map(Number);
    out.push({kode, nama, v:[0,1,2,3].map(i => vals[i] ?? null), ok, diisi: vals.length > 0 || ok});
  }
  return out;
}
function ruBuildGrid(area){
  const db = new Map(RU.db.filter(r => r.area === area || (!r.area && ruAreaOf(r.kode) === area)).map(r => [r.kode, r]));
  RU.grid = ruCabang(area).map(c => { const r = db.get(c.kode);
    return {kode:c.kode, nama:c.nama, v:r ? [r.jan_mei, r.fase3, r.mtd, r.cakra] : [null,null,null,null], ok:!!(r && r.ok), diisi:!!(r && r.diisi)}; });
  for (const r of db.values()) if (!RU.grid.find(g => g.kode === r.kode)) RU.grid.push({kode:r.kode, nama:r.nama||r.kode, v:[r.jan_mei,r.fase3,r.mtd,r.cakra], ok:!!r.ok, diisi:!!r.diisi});
  RU.area = area;
  ruDrawGrid();
}
function ruDrawGrid(){
  const g = RU.grid || [];
  const n = g.filter(r => r.diisi).length;
  $("ruGrid").innerHTML = `<div class="ru-sum"><b>${esc(title(RU.area))}</b>: ${fN(n)} dari ${fN(g.length)} cabang sudah mengisi</div>
  <div class="tbl-wrap"><table class="ru-tbl"><thead><tr><th>No</th><th>Kode</th><th>Nama cabang</th>${[RU_COLS[0], RU_COLS[1], ruMtd(), RU_COLS[3]].map(h => `<th class="ru-h">${esc(h)}</th>`).join("")}<th class="ru-h">Cek</th></tr></thead>
  <tbody>${g.map((r,i) => `<tr class="${r.diisi?"on":""}" data-i="${i}"><td class="n">${i+1}</td><td>${esc(r.kode)}</td><td>${esc(r.nama)}</td>${r.v.map((v,j) => `<td class="ru-c"><input class="ru-box" type="text" inputmode="numeric" maxlength="4" data-j="${j}" value="${v==null?"":v}" aria-label="${esc(r.nama)} ${esc(j===2?ruMtd():RU_COLS[j])}"></td>`).join("")}<td class="ru-c"><label class="ru-ok"><input type="checkbox" data-ok="1" ${r.ok?"checked":""} aria-label="${esc(r.nama)} sudah dicek"><span>✅</span></label></td></tr>`).join("")}</tbody></table></div>`;
}
$("ruGrid").addEventListener("input", e => {
  const tr = e.target.closest("tr[data-i]"); if (!tr) return; const r = RU.grid[+tr.dataset.i];
  if (e.target.dataset.ok) r.ok = e.target.checked;
  else { const v = e.target.value.replace(/\D/g, ""); e.target.value = v; r.v[+e.target.dataset.j] = v === "" ? null : +v; }
  r.diisi = r.ok || r.v.some(x => x != null); tr.classList.toggle("on", r.diisi);
  const n = RU.grid.filter(x => x.diisi).length; $("ruGrid").querySelector(".ru-sum").innerHTML = `<b>${esc(title(RU.area))}</b>: ${fN(n)} dari ${fN(RU.grid.length)} cabang sudah mengisi`;
});
function ruText(withVals){
  const tgl = tglPanjang($("ruTgl").value);
  return [`*REKAP MANUAL USAK dan UPDATE CAKRA MERCHANT NIHIL*`, `${title(RU.area)}, posisi ${tgl}`, ``, ruHead(),
    ...RU.grid.map((r,i) => `${i+1}. ${r.kode} ${r.nama} |` + (withVals && r.diisi ? r.v.map(v => v ?? "").join("|") + (r.ok ? "✅" : "") : ""))].join("\n");
}
async function ruLoad(){
  const p = $("ruTgl").value;
  try {
    RU.db = await sb(`/rest/v1/rekap_usak?periode=eq.${p}&select=*&order=kode`) || [];
    const ps = await sb(`/rest/v1/rekap_usak?select=periode&order=periode.desc&limit=2000`) || [];
    RU.periodes = [...new Set(ps.map(r => r.periode))].slice(0, 12);
    const lbl = RU.db.find(r => r.mtd_label); if (lbl && !$("ruBln").dataset.user) $("ruBln").value = lbl.mtd_label.replace(/^MtD\s*/, "");
    RU.loaded = p; $("ruSaveMsg").textContent = "";
  } catch(e){ RU.db = []; $("ruSaveMsg").textContent = "Gagal memuat rekap: " + e.message; }
  ruBuildGrid($("ruArea").value);
  ruDash();
}
async function ruSave(){
  const b = $("ruSave"), p = $("ruTgl").value; if (!RU.grid || !p) return;
  b.disabled = true; $("ruSaveMsg").textContent = "Menyimpan…";
  const rows = RU.grid.map(r => ({periode:p, kode:r.kode, nama:r.nama, area:RU.area, jan_mei:r.v[0], fase3:r.v[1], mtd:r.v[2], cakra:r.v[3], ok:r.ok, diisi:r.diisi,
    mtd_label:ruMtd(), updated_by:SESSION.user.id, updated_by_nama:USER.nama, updated_at:new Date().toISOString()}));
  try {
    await sb("/rest/v1/rekap_usak?on_conflict=periode,kode", {method:"POST", body:rows, headers:{Prefer:"resolution=merge-duplicates,return=minimal"}});
    logAct("rekap usak", `${title(RU.area)} ${p}, ${rows.filter(r=>r.diisi).length} cabang terisi`);
    await ruLoad();
    $("ruSaveMsg").textContent = `Tersimpan: ${title(RU.area)}, ${tglPanjang(p)}.`;
  } catch(e){ $("ruSaveMsg").textContent = "Gagal menyimpan: " + e.message; }
  b.disabled = false;
}
function ruDash(){
  const p = $("ruTgl").value, rows = RU.db;
  $("ruDashT").textContent = `Dashboard rekap, posisi ${tglPanjang(p)}`;
  $("ruHist").innerHTML = RU.periodes.length ? `Riwayat: ` + RU.periodes.map(x => `<button class="chip${x===p?" on":""}" data-p="${x}">${esc(tglPanjang(x))}</button>`).join("") : "";
  const mtdL = (rows.find(r => r.mtd_label) || {}).mtd_label || ruMtd();
  const areas = D.areas.filter(a => ruCabang(a).length);
  const A = areas.map(a => { const cab = ruCabang(a), rr = rows.filter(r => (r.area || ruAreaOf(r.kode)) === a), isi = rr.filter(r => r.diisi);
    const s = k => sum(isi, r => r[k] || 0);
    return {a, n:cab.length, isi:isi.length, p:cab.length ? isi.length/cab.length : null, jm:s("jan_mei"), f3:s("fase3"), mtd:s("mtd"), ck:s("cakra"), ok:isi.filter(r => r.ok).length,
      belum:cab.filter(c => !isi.find(r => r.kode === c.kode))}; });
  const T = k => sum(A, x => x[k]);
  $("ruKpis").innerHTML =
    kpi("Cabang sudah mengisi", `${fN(T("isi"))} / ${fN(T("n"))}`, `${fP(T("n") ? T("isi")/T("n") : null)} cabang Region XI`, "", T("n") ? T("isi")/T("n") : null) +
    kpi(RU_COLS[0], fN(T("jm")), "total merchant") + kpi("Fase 3", fN(T("f3")), "GMM dan Senator") + kpi(mtdL, fN(T("mtd")), "total merchant") +
    kpi("Update Cakra merchant nihil", fN(T("ck")), `${fN(T("ok"))} cabang sudah dicek ✅`);
  table($("ruAreaTbl"), {csv:`rekap_usak_area_${p}`, sort:"a", dir:1, rows:A, cols:[
    {k:"a",l:"Area",f:a=>title(a)}, {k:"n",l:"Cabang",num:1,f:fN}, {k:"isi",l:"Sudah isi",num:1,f:fN}, {k:"p",l:"% isi",num:1,f:pctHtml},
    {k:"jm",l:RU_COLS[0],num:1,f:fN}, {k:"f3",l:"Fase 3",num:1,f:fN}, {k:"mtd",l:mtdL,num:1,f:fN}, {k:"ck",l:"Update Cakra",num:1,f:fN}, {k:"ok",l:"✅",num:1,f:fN}],
    foot: r => ["Region XI", fN(T("n")), fN(T("isi")), pctHtml(T("n")?T("isi")/T("n"):null), fN(T("jm")), fN(T("f3")), fN(T("mtd")), fN(T("ck")), fN(T("ok"))]});
  $("ruBelum").innerHTML = A.map(x => `<details class="bot ru-det"${x.isi && x.belum.length ? " open" : ""}><summary><b>${esc(title(x.a))}</b>: ${x.belum.length ? `${fN(x.belum.length)} cabang belum mengisi` : "semua cabang sudah mengisi"}</summary>${x.belum.length ? `<ol class="nonum cols2">${x.belum.map(c => `<li><span>${esc(c.kode)} ${esc(c.nama)}</span></li>`).join("")}</ol>` : ""}</details>`).join("");
  table($("ruAll"), {csv:`rekap_usak_cabang_${p}`, sort:"kd", dir:1, page:25, search:true, rows:rows.map(r => ({a:r.area||ruAreaOf(r.kode), kd:r.kode, nm:r.nama||bn(r.kode), jm:r.jan_mei, f3:r.fase3, mt:r.mtd, ck:r.cakra, ok:r.ok, d:r.diisi, by:r.updated_by_nama||"", at:r.updated_at})),
    cols:[{k:"a",l:"Area",f:a=>title(a).replace("Area ","")}, {k:"kd",l:"Kode"}, {k:"nm",l:"Cabang"},
      {k:"jm",l:RU_COLS[0],num:1,f:v=>v??"–"}, {k:"f3",l:"Fase 3",num:1,f:v=>v??"–"}, {k:"mt",l:mtdL,num:1,f:v=>v??"–"}, {k:"ck",l:"Update Cakra",num:1,f:v=>v??"–"},
      {k:"ok",l:"Cek",f:(v,x)=>v ? "✅" : x.d ? "" : `<span class="muted">belum isi</span>`}, {k:"by",l:"Disimpan oleh"}]});
}
function renderMeja(){
  if (!isRatu()){ goTab("ringkasan"); return; }
  const SC = [
    ["Rekap USAK dan Cakra", "Tempel absen cabang, simpan, lihat rekapnya", () => $("ruPanel").scrollIntoView({behavior:"smooth"})],
    ["Salin teks update data", "Posisi data semua dashboard, siap kirim ke WhatsApp", (b) => { copyText(updateDataText(), b.querySelector("b")); logAct("salin", "Copy update data"); }],
    ["Presentasi semua dashboard", "Susun slide Overview sampai Weekly Report, unduh PDF", () => { goTab("ringkasan"); setTimeout(() => $("pvBtn").click(), 300); }],
    ["Update data", "Upload file Excel terbaru", () => goTab("upload")],
    ...(isRaja() ? [["Aktivitas Outbranch", "Kunjungan, Pin Point merchant, dan Reason SV Drop", () => goTab("aktob")], ["Permintaan QR", "QR dari menu Add QRIS Outbranch dan Branch Manager", () => goTab("qris")]] : []),
    ["Pencarian merchant", "Cari merchant e-Channel, Livin' Merchant, ATM", () => goTab("merchant")],
    ["Kelola pengguna", "Setujui pendaftaran dan atur akses", () => goTab("users")],
    ["Log aktivitas", "Siapa membuka dashboard dan apa yang diunduh", () => goTab("log")]];
  $("mkShort").innerHTML = SC.map((s,i) => `<button class="mk-card" data-i="${i}"><b>${esc(s[0])}</b><span>${esc(s[1])}</span></button>`).join("");
  $("mkShort").onclick = e => { const b = e.target.closest(".mk-card"); if (b) SC[+b.dataset.i][2](b); };
  const as = $("ruArea"); if (!as.options.length){
    as.innerHTML = D.areas.filter(a => ruCabang(a).length).map(a => `<option value="${esc(a)}">${esc(title(a))}</option>`).join("");
    $("ruBln").innerHTML = BLN_FULL.map(b => `<option>${b}</option>`).join("");
    $("ruTgl").value = ruToday(); $("ruBln").value = BLN_FULL[new Date().getMonth()];
  }
  if (!RU.loaded) ruLoad(); else { ruBuildGrid(as.value); ruDash(); }
}
$("ruArea").addEventListener("change", () => ruBuildGrid($("ruArea").value));
$("ruTgl").addEventListener("change", () => { delete $("ruBln").dataset.user; ruLoad(); });
$("ruBln").addEventListener("change", () => { $("ruBln").dataset.user = 1; ruDrawGrid(); });
$("ruTpl").addEventListener("click", e => { copyText(ruText(false), e.currentTarget); logAct("salin", "Template rekap USAK " + title(RU.area)); });
$("ruCopy").addEventListener("click", e => { copyText(ruText(true), e.currentTarget); logAct("salin", "Hasil rekap USAK " + title(RU.area)); });
$("ruRead").addEventListener("click", () => {
  const P = ruParse($("ruTxt").value);
  if (!P.length){ $("ruMsg").textContent = "Tidak ada baris dengan kode cabang 5 digit."; return; }
  // pilih area sesuai mayoritas kode yang ditempel
  const cnt = {}; for (const r of P){ const a = ruAreaOf(r.kode); if (a) cnt[a] = (cnt[a]||0) + 1; }
  const top = Object.keys(cnt).sort((x,y) => cnt[y]-cnt[x])[0];
  if (top && top !== RU.area){ $("ruArea").value = top; ruBuildGrid(top); }
  let isi = 0, baru = 0;
  for (const r of P){
    let g = RU.grid.find(x => x.kode === r.kode);
    if (!g){ if (ruAreaOf(r.kode) !== RU.area) continue; g = {kode:r.kode, nama:r.nama||r.kode, v:[null,null,null,null], ok:false, diisi:false}; RU.grid.push(g); baru++; }
    g.v = r.v; g.ok = r.ok; g.diisi = r.diisi; if (r.diisi) isi++;
  }
  ruDrawGrid();
  const lain = P.filter(r => ruAreaOf(r.kode) && ruAreaOf(r.kode) !== RU.area).length;
  $("ruMsg").textContent = `${P.length} baris terbaca, ${isi} cabang terisi${baru?`, ${baru} kode cabang baru`:""}${lain?`, ${lain} baris dari area lain dilewati`:""}. Periksa kotaknya, lalu klik Simpan rekap.`;
});
$("ruClear").addEventListener("click", () => { $("ruTxt").value = ""; $("ruMsg").textContent = ""; });
$("ruSave").addEventListener("click", ruSave);
$("ruHist").addEventListener("click", e => { const b = e.target.closest("button[data-p]"); if (!b) return; $("ruTgl").value = b.dataset.p; delete $("ruBln").dataset.user; ruLoad(); });

/* ------------------------------------------------------------------ Ringkasan KPI (Overview) */
let KC_PROD = "edc", KC_LAST = null, KC_JR = "";
const kcBadge = (c, p, unit="%") => {            // pertumbuhan YoY -> {cls, txt}
  if (unit === "pp"){ if (c==null || p==null) return null; const d = (c-p)*100; return {cls:d>=0?"up":"down", txt:`${d>=0?"▲":"▼"} ${d>=0?"+":""}${d.toLocaleString("id-ID",{minimumFractionDigits:2,maximumFractionDigits:2})} pp YoY`}; }
  const g = gr(c,p); return g==null ? null : {cls:g>=0?"up":"down", txt:`${g>=0?"▲":"▼"} ${fP(Math.abs(g))} YoY`};
};
const kcTgt = (c, t) => { const p = t ? c/t : null; return p==null ? null : {cls:p>=1?"up":p>=.8?"mid":"down", txt:`${fP(p)} dari target`}; };
const fNum = v => fC(v).replace(/^Rp\s*/,"");
// rincian per kategori untuk kartu KPI: rows = [{k, ...nilai}], fv = format nilai, fb = badge
function kcBreak(groups, val, fmt, badge, limit=7){
  let list = Object.entries(groups).map(([k,o]) => ({k, o, v:val(o)})).filter(x => x.v != null && isFinite(x.v) && (x.v || (badge && badge(x.o))));
  list.sort((x,y) => y.v - x.v);
  return list.slice(0, limit).map(x => ({l:title(x.k), v:fmt(x.v), b:badge ? badge(x.o) : null}));
}
const kcShort = b => b ? {cls:b.cls, txt:b.txt.replace(" YoY","").replace(" dari target","")} : null;
function kpiCardsData(){
  const E = D.edc, A = D.atm, W = `W${E.week} ${E.year}`;
  const scope = AREA ? title(AREA) : "Region XI";
  if (KC_PROD === "edc"){
    const ME = ["sv","svp","tx","txp","md","mdp","fd","fdp","merch","edc","cff","cfp","one"];
    const add = (o, r) => { ME.forEach((k,i) => o[k] = (o[k]||0) + r[3+i]); return o; };
    let s, seg = {}, fj = {}, rows = null;
    if (E.ecube){
      const ec = E.ecube.filter(r => !AREA || r[0]===AREA);
      for (const r of ec) add(fj[r[2]] || (fj[r[2]] = {}), r);              // tabel jenis rekening selalu lengkap
      if (KC_JR && !fj[KC_JR]) KC_JR = "";
      const f = ec.filter(r => !KC_JR || r[2]===KC_JR);
      s = {}; for (const r of f){ add(s, r); add(seg[r[1]] || (seg[r[1]] = {}), r); }
      for (const k of ME) s[k] = s[k] || 0;
      rows = s.one;
    } else {                                                               // data lama tanpa kubus jenis rekening
      s = edcSummary(AREA); const I = Object.fromEntries(E.cols.map((c,i)=>[c,i]));
      for (const r of E.cube) if (!AREA || r[0]===AREA){ const o = seg[r[2]] || (seg[r[2]] = {}); for (const k of ["sv","svp","tx","txp","md","mdp","fd","fdp","merch","edc"]) o[k] = (o[k]||0) + r[I[k]]; }
      for (const [a,j,v,vp,n,nf] of E.fundj || []) if (!AREA || a===AREA){ const o = fj[j] || (fj[j] = {fd:0,fdp:0,cff:0,cfp:0}); o.fd+=v; o.fdp+=vp; o.cff+=n||0; o.cfp+=nf||0; }
    }
    const B = (val, fmt, cur, prev, unit) => kcBreak(seg, val, fmt, cur ? (o => kcShort(kcBadge(cur(o), prev(o), unit))) : null);
    const jrTxt = KC_JR ? `, rekening ${KC_JR}` : "";
    const fts = s.sv ? s.fd/(s.sv*52/E.week) : null, ftsp = s.svp ? s.fdp/(s.svp*52/E.week) : null;
    const tk = s.tx ? s.sv/s.tx : 0, tkp = s.txp ? s.svp/s.txp : 0, mdr = s.sv ? s.md/s.sv : null, mdrp = s.svp ? s.mdp/s.svp : null;
    const pct2 = v => (v*100).toLocaleString("id-ID",{minimumFractionDigits:2,maximumFractionDigits:2})+"%";
    const fsel = KC_JR ? (fj[KC_JR] || {}) : null;
    const nRek = fsel ? fsel.cff||0 : sum(Object.values(fj), o=>o.cff||0), nRekF = fsel ? fsel.cfp||0 : sum(Object.values(fj), o=>o.cfp||0);
    return {info:`${rows!=null?fN(rows)+" baris, ":""}${scope}${jrTxt}`, jr:KC_JR, file:`ringkasan_kpi_echannel_${W.replace(" ","_")}${KC_JR?"_"+KC_JR.toLowerCase():""}`, cards:[
      {l:"Total sales volume", v:fNum(s.sv), sub:`YTD ${W}`, b:kcBadge(s.sv,s.svp), lt:"Per segmen", list:B(o=>o.sv, fNum, o=>o.sv, o=>o.svp)},
      {l:"Total frekuensi", v:fNum(s.tx), sub:`YTD ${W}`, b:kcBadge(s.tx,s.txp), lt:"Per segmen", list:B(o=>o.tx, fNum, o=>o.tx, o=>o.txp)},
      {l:"Total fee based income", v:fNum(s.md), sub:`YTD ${W} (MDFG)`, b:kcBadge(s.md,s.mdp), lt:"Per segmen", list:B(o=>o.md, fNum, o=>o.md, o=>o.mdp)},
      {l:"Total average balance", v:fNum(s.fd), sub:`Posisi ${W}, Count For Funding = 1. FTS ${fP(fts)} (${ftsp!=null?((fts-ftsp)*100>=0?"+":"")+((fts-ftsp)*100).toLocaleString("id-ID",{maximumFractionDigits:2})+" pp YoY":"–"})`, b:kcBadge(s.fd,s.fdp),
       lt:"Per jenis rekening, klik untuk filter", tbl:{h:["Jenis","Rek.","Saldo","YoY"], rows:Object.entries(fj).filter(([,o])=>o.fd||o.fdp||o.cff).sort((x,y)=>y[1].fd-x[1].fd)
         .map(([j,o]) => [j, fN(o.cff||0), fNum(o.fd), kcShort(kcBadge(o.fd,o.fdp))]),
         note:`${KC_JR?`Filter ${KC_JR}: `:"Total "}${fN(nRek)} rekening (Count For Funding = 1), ${fN(nRekF)} di antaranya bersaldo. Rata-rata ${fNum(nRek ? s.fd/nRek : 0)} per rekening.`}},
      {l:"Merchant aktif (MID)", v:fN(s.merch), sub:`Snapshot ${W}, merch = 1`, lt:"Per segmen", list:B(o=>o.merch, fN)},
      {l:"Jumlah EDC", v:fN(s.edc), sub:`Snapshot ${W}`, lt:"Per segmen", list:B(o=>o.edc, fN)},
      {l:"Average ticket size", v:"Rp "+fN(Math.round(tk)), sub:`YTD ${W}, SV ÷ frekuensi`, b:kcBadge(tk,tkp), lt:"Per segmen (Rp)", list:B(o=>o.tx?o.sv/o.tx:null, v=>fN(Math.round(v)), o=>o.tx?o.sv/o.tx:null, o=>o.txp?o.svp/o.txp:null)},
      {l:"MDR blended", v:mdr==null?"–":pct2(mdr), sub:`YTD ${W}, FBI ÷ SV`, b:kcBadge(mdr,mdrp,"pp"), lt:"Per segmen", list:B(o=>o.sv?o.md/o.sv:null, pct2, o=>o.sv?o.md/o.sv:null, o=>o.svp?o.mdp/o.svp:null, "pp")}]};
  }
  if (KC_PROD === "atm"){
    const s = atmSummary(AREA), P = `Jan–${BLN[A.last]} ${A.year}`, n = A.last+1;
    const ms = A.machines.filter(m => !AREA || m.a===AREA), pv = A.prev.filter(p => !AREA || p.a===AREA);
    const grp = (key) => { const g = {};
      for (const m of ms){ const o = g[m[key]||"Lainnya"] || (g[m[key]||"Lainnya"] = {n:0,t:0,v:0,f:0,vs:0,ts:0,tp:0,vp:0,fp:0}); o.n++; o.t+=mYtd(m,"t"); o.v+=mYtd(m,"v"); o.f+=mYtd(m,"f"); o.vs+=mYtd(m,"vs"); o.ts+=mYtd(m,"ts"); }
      for (const p of pv){ const o = g[p[key]||"Lainnya"] || (g[p[key]||"Lainnya"] = {n:0,t:0,v:0,f:0,vs:0,ts:0,tp:0,vp:0,fp:0}); o.tp+=ytd(p.t,n); o.vp+=ytd(p.v,n); o.fp+=ytd(p.f,n); }
      return g; };
    const gl = grp("g"), gj = grp("j");
    const yb = (c,p) => o => kcShort(kcBadge(c(o), p(o)));
    const tk = s.t ? s.v/s.t : 0, tkp = s.tp ? s.vp/s.tp : 0;
    const keep = t => x => ({...x, l:t(x.l)});
    const up = l => l.length <= 4 ? l.toUpperCase() : l;
    return {info:`${fN(s.n)} mesin, ${scope}`, file:`ringkasan_kpi_atm_${A.year}_${A.last+1}`, cards:[
      {l:"Total transaksi", v:fNum(s.t), sub:`YTD ${P}`, b:kcBadge(s.t,s.tp), lt:"Per lokasi", list:kcBreak(gl, o=>o.t, fNum, yb(o=>o.t,o=>o.tp))},
      {l:"Total volume transaksi", v:fNum(s.v), sub:`YTD ${P}`, b:kcBadge(s.v,s.vp), lt:"Per lokasi", list:kcBreak(gl, o=>o.v, fNum, yb(o=>o.v,o=>o.vp))},
      {l:"Total fee based income", v:fNum(s.f), sub:`YTD ${P}`, b:kcBadge(s.f,s.fp), lt:"Per lokasi", list:kcBreak(gl, o=>o.f, fNum, yb(o=>o.f,o=>o.fp))},
      {l:"Volume setor tunai", v:fNum(s.vs), sub:`YTD ${P}, ${fC(s.ts)} transaksi setor`, lt:"Per lokasi", list:kcBreak(gl, o=>o.vs, fNum)},
      {l:"Jumlah mesin", v:fN(s.n), sub:`Posisi ${BLN[A.last]} ${A.year}`, lt:"Per jenis dan lokasi", list:[...kcBreak(gj, o=>o.n, fN).map(keep(up)), ...kcBreak(gl, o=>o.n, fN)]},
      {l:"Rata-rata nominal per transaksi", v:"Rp "+fN(Math.round(tk)), sub:`YTD ${P}, volume ÷ transaksi`, b:kcBadge(tk,tkp), lt:"Per jenis mesin (Rp)", list:kcBreak(gj, o=>o.t?o.v/o.t:null, v=>fN(Math.round(v)), yb(o=>o.t?o.v/o.t:null, o=>o.tp?o.vp/o.tp:null)).map(keep(up))},
      {l:"Transaksi per mesin per bulan", v:fN(Math.round(s.n ? s.t/s.n/n : 0)), sub:`Rata-rata ${P}`, lt:"Per jenis mesin", list:kcBreak(gj, o=>o.n?o.t/o.n/n:null, v=>fN(Math.round(v))).map(keep(up))},
      {l:"FBI per mesin", v:fNum(s.n ? s.f/s.n : 0), sub:`YTD ${P}`, lt:"Per jenis mesin", list:kcBreak(gj, o=>o.n?o.f/o.n:null, fNum).map(keep(up))}]};
  }
  const s = lvmSummary(AREA), {y,m,d} = lvmDate(), asof = `${d} ${BLN[m-1]} ${y}`;
  const rows = D.lvm.cube.filter(r => !AREA || r[0]===AREA);
  const byG = {}; for (const r of rows){ (byG[r[2]] || (byG[r[2]] = [])).push(r); }
  const gr_ = Object.fromEntries(Object.entries(byG).map(([k,v]) => [k, lvmAgg(v)]));
  const byK = {}; for (const r of rows){ const k = KELAS[r[1]] || "Lainnya"; (byK[k] || (byK[k] = {rows:[], codes:new Set()})); byK[k].rows.push(r); byK[k].codes.add(r[1]); }
  const kl = Object.fromEntries(Object.entries(byK).map(([k,v]) => [k, {...lvmAgg(v.rows), t:tgtFor([...v.codes].filter(c => D.targets[c]))}]));
  const kOrd = list => list.sort((a,b) => a.l.localeCompare(b.l));
  const kT = (val, tg) => kOrd(Object.entries(kl).map(([k,o]) => ({l:k, v:fN(val(o)), b:kcShort(kcTgt(val(o), tg(o)))})));
  const G = val => kcBreak(gr_, val, fNum);
  return {info:`${fN(s.n)} merchant terdaftar, ${scope}`, file:`ringkasan_kpi_lvm_${y}_${m}_${d}`, cards:[
    {l:"Merchant terdaftar", v:fN(s.n), sub:`Posisi ${asof}`, lt:"Per grading transaksi", list:kcBreak(gr_, o=>o.n, fN)},
    {l:"Merchant aktif bertransaksi", v:fN(s.act), sub:`${fP(s.n?s.act/s.n:0)} dari merchant terdaftar`, lt:"Per grading transaksi", list:kcBreak(gr_, o=>o.act, fN)},
    {l:"Akuisisi YTD", v:fN(s.akY), sub:`Target s.d. ${asof}: ${fN(s.tgt.akYtd)}`, b:kcTgt(s.akY, s.tgt.akYtd), lt:"Per kelas cabang, pencapaian target", list:kT(o=>o.akY, o=>o.t.akYtd)},
    {l:`Akuisisi MTD ${BLN[m-1]}`, v:fN(s.akM), sub:`Target s.d. ${asof}: ${fN(s.tgt.akMtdP)}`, b:kcTgt(s.akM, s.tgt.akMtdP), lt:"Per kelas cabang, pencapaian target", list:kT(o=>o.akM, o=>o.t.akMtdP)},
    {l:"Merchant USAK", v:fN(s.usak), sub:`Target ${fN(s.tgt.usak)}`, b:kcTgt(s.usak, s.tgt.usak), lt:"Per kelas cabang, pencapaian target", list:kT(o=>o.usak, o=>o.t.usak)},
    {l:"Total sales volume", v:fNum(s.svy), sub:`YTD, MTD ${BLN[m-1]} ${fNum(s.svm)}`, lt:"Per grading transaksi", list:G(o=>o.svy)},
    {l:"Total fee based income", v:fNum(s.fby), sub:`YTD, MTD ${BLN[m-1]} ${fNum(s.fbm)}`, lt:"Per grading transaksi", list:G(o=>o.fby)},
    {l:"Avg balance tabungan", v:fNum(s.bal), sub:`${fN(s.cls)} rekening merchant closed`, lt:"Per grading transaksi", list:G(o=>o.bal)}]};
}
function renderKpiCards(){
  const K = KC_LAST = kpiCardsData();
  $("kcInfo").innerHTML = esc(K.info) + (K.jr ? ` <button class="kc-reset" id="kcReset" title="Hapus filter jenis rekening">Semua rekening ✕</button>` : "");
  document.querySelectorAll("#kcProd button").forEach(b => { b.classList.toggle("on", b.dataset.p===KC_PROD); b.setAttribute("aria-selected", b.dataset.p===KC_PROD); });
  const badge = b => b ? `<span class="kc-b ${b.cls}">${esc(b.txt)}</span>` : "";
  const mini = b => b ? `<i class="${b.cls}">${esc(b.txt)}</i>` : "<i></i>";
  $("kcGrid").innerHTML = K.cards.map(c => `<div class="kc">
      <div class="kc-l">${esc(c.l)}</div><div class="kc-v">${esc(c.v)}</div><div class="kc-s">${esc(c.sub||"")}</div>${badge(c.b)}
      ${c.list && c.list.length ? `<div class="kc-list"><div class="kc-lt">${esc(c.lt||"")}</div>${c.list.map(x=>`<div><span title="${esc(x.l)}">${esc(x.l)}</span><b>${esc(x.v)}</b>${mini(x.b)}</div>`).join("")}</div>` : ""}
      ${c.tbl ? `<div class="kc-list"><div class="kc-lt">${esc(c.lt||"")}</div><table class="kc-tbl"><thead><tr>${c.tbl.h.map((h,i)=>`<th${i?' class="n"':""}>${esc(h)}</th>`).join("")}</tr></thead>
        <tbody>${c.tbl.rows.map(r=>`<tr class="kc-jr${K.jr===r[0]?" on":""}" data-jr="${esc(r[0])}" tabindex="0" role="button" aria-pressed="${K.jr===r[0]}" title="${K.jr===r[0]?"Klik lagi untuk menampilkan semua jenis rekening":"Filter semua KPI e-Channel ke rekening "+esc(r[0])}"><td>${esc(r[0])}</td><td class="n">${esc(r[1])}</td><td class="n"><b>${esc(r[2])}</b></td><td class="n">${mini(r[3])}</td></tr>`).join("")}</tbody></table>
        ${c.tbl.note?`<div class="kc-note">${esc(c.tbl.note)}</div>`:""}</div>` : ""}
    </div>`).join("");
}
function kcDownloadXls(){
  const K = KC_LAST; if (!K) return;
  const rows = [["Indikator","Nilai","Keterangan","Perubahan"]];
  for (const c of K.cards){ rows.push([c.l, c.v, c.sub||"", c.b?c.b.txt:""]);
    for (const x of c.list||[]) rows.push(["   "+(c.lt||"")+": "+x.l, x.v, "", x.b?x.b.txt:""]);
    if (c.tbl) for (const r of c.tbl.rows) rows.push(["   "+r[0], r[2], `${r[1]} rekening`, r[3]?r[3].txt:""]); }
  const html = `<html><head><meta charset="utf-8"></head><body><table border="1"><caption>Ringkasan KPI, ${esc(K.info)}</caption>${rows.map((r,i)=>`<tr>${r.map(v=>i?`<td>${esc(v)}</td>`:`<th>${esc(v)}</th>`).join("")}</tr>`).join("")}</table></body></html>`;
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([html], {type:"application/vnd.ms-excel"})); a.download = K.file + ".xls"; a.click(); logAct("unduh", K.file + ".xls"); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function kcDownloadPng(){
  const K = KC_LAST; if (!K) return;
  const cols = 4, cw = 330, gap = 16, pad = 24, rowsN = Math.ceil(K.cards.length/cols);
  const items = c => c.tbl ? c.tbl.rows.map(r => ({l:`${r[0]} (${r[1]} rek.)`, v:r[2], b:r[3]})) : (c.list || []);
  const ch = c => 166 + (items(c).length ? items(c).length*22 + 36 : 0);
  const rowH = Array.from({length:rowsN}, (_,r) => Math.max(...K.cards.slice(r*cols, r*cols+cols).map(ch)));
  const W = pad*2 + cols*cw + (cols-1)*gap, H = pad*2 + 50 + rowH.reduce((a,b)=>a+b+gap, 0), sc = 2;
  const cv = document.createElement("canvas"); cv.width = W*sc; cv.height = H*sc; const g = cv.getContext("2d"); g.scale(sc, sc);
  const F = getComputedStyle(document.body).fontFamily || "sans-serif";
  g.fillStyle = "#ffffff"; g.fillRect(0,0,W,H);
  g.fillStyle = "#0e2a47"; g.font = `700 18px ${F}`; g.fillText("Ringkasan KPI", pad, pad+16);
  g.fillStyle = "#4f5d6b"; g.font = `13px ${F}`; g.fillText(`${{edc:"e-Channel",atm:"ATM & CRM",lvm:"Livin' Merchant"}[KC_PROD]}, ${K.info}`, pad, pad+38);
  const rr = (x,y,w,h,r) => { g.beginPath(); g.moveTo(x+r,y); g.arcTo(x+w,y,x+w,y+h,r); g.arcTo(x+w,y+h,x,y+h,r); g.arcTo(x,y+h,x,y,r); g.arcTo(x,y,x+w,y,r); g.closePath(); };
  let y0 = pad + 56;
  K.cards.forEach((c,i) => {
    const col = i % cols, row = Math.floor(i/cols); if (col===0 && row>0) y0 += rowH[row-1] + gap;
    const x = pad + col*(cw+gap), h = rowH[row];
    rr(x,y0,cw,h,12); g.fillStyle="#fff"; g.fill(); g.strokeStyle="#dfe4ea"; g.lineWidth=1; g.stroke();
    const gr_ = g.createLinearGradient(0,y0,0,y0+h); gr_.addColorStop(0,"#f5b800"); gr_.addColorStop(1,"#0e2a47"); g.fillStyle = gr_; g.fillRect(x, y0+6, 4, h-12);
    g.fillStyle="#4f5d6b"; g.font=`700 12px ${F}`; g.fillText(c.l.toUpperCase(), x+22, y0+30);
    g.fillStyle="#0e2a47"; g.font=`800 26px ${F}`; g.fillText(c.v, x+22, y0+66);
    g.fillStyle="#8693a0"; g.font=`12px ${F}`;
    const lines = []; let cur = "";
    for (const w of String(c.sub||"").split(" ")){ const t = cur ? cur+" "+w : w; if (g.measureText(t).width > cw-44 && cur){ lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    lines.slice(0,2).forEach((ln,k) => g.fillText(k===1 && lines.length>2 ? ln+"…" : ln, x+22, y0+90+k*16));
    const by = y0 + 104 + (Math.min(lines.length,2)-1)*16;
    if (c.b){ g.font=`700 12px ${F}`; const tw = g.measureText(c.b.txt).width + 18; rr(x+22, by, tw, 24, 12);
      g.fillStyle = c.b.cls==="up" ? "#e3f3e8" : c.b.cls==="mid" ? "#fdf1d3" : "#fbe4e3"; g.fill();
      g.fillStyle = c.b.cls==="up" ? "#0c7a3e" : c.b.cls==="mid" ? "#8a5a00" : "#b42a2a"; g.fillText(c.b.txt, x+31, by+16); }
    const its = items(c);
    if (its.length){ g.strokeStyle="#dfe4ea"; g.setLineDash([3,3]); g.beginPath(); g.moveTo(x+22, y0+150); g.lineTo(x+cw-22, y0+150); g.stroke(); g.setLineDash([]);
      g.font=`700 11px ${F}`; g.fillStyle="#8693a0"; g.fillText((c.lt||"").toUpperCase(), x+22, y0+170); }
    its.forEach((it,j) => { const yy = y0 + 194 + j*22; g.font=`13px ${F}`; g.fillStyle="#4f5d6b";
      let lb = it.l; while (g.measureText(lb).width > 150 && lb.length > 3) lb = lb.slice(0,-2); g.fillText(lb + (lb!==it.l?"…":""), x+22, yy);
      g.font=`700 13px ${F}`; g.fillStyle="#0e2a47"; const vw = g.measureText(it.v).width; g.fillText(it.v, x+cw-110-vw, yy);
      if (it.b){ const t = it.b.txt; g.font=`700 12px ${F}`; g.fillStyle = it.b.cls==="up" ? "#0c7a3e" : it.b.cls==="mid" ? "#8a5a00" : "#b42a2a"; g.fillText(t, x+cw-22-g.measureText(t).width, yy); } });
  });
  cv.toBlob(bl => { const a = document.createElement("a"); a.href = URL.createObjectURL(bl); a.download = K.file + ".png"; a.click(); logAct("unduh", K.file + ".png"); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
}
$("kcProd").addEventListener("click", e => { const b = e.target.closest("button[data-p]"); if (!b) return; KC_PROD = b.dataset.p; renderKpiCards(); });
$("kcXls").addEventListener("click", kcDownloadXls);
const kcPickJr = el => { const tr = el.closest("[data-jr]"); if (!tr) return false; KC_JR = KC_JR === tr.dataset.jr ? "" : tr.dataset.jr; renderKpiCards(); const n = document.querySelector(`#kcGrid [data-jr="${CSS.escape(tr.dataset.jr)}"]`) || $("kcGrid"); n.focus && n.focus(); return true; };
$("kcGrid").addEventListener("click", e => kcPickJr(e.target));
$("kcGrid").addEventListener("keydown", e => { if ((e.key==="Enter" || e.key===" ") && kcPickJr(e.target)) e.preventDefault(); });
$("kcInfo").addEventListener("click", e => { if (e.target.id === "kcReset"){ KC_JR = ""; renderKpiCards(); } });
$("kcPng").addEventListener("click", kcDownloadPng);


/* ------------------------------------------------------------------ Excel (.xlsx) & ZIP tanpa library */
const XZ = (() => {
  const T = new Uint32Array(256); for (let n=0;n<256;n++){ let c=n; for (let k=0;k<8;k++) c = c&1 ? 0xEDB88320^(c>>>1) : c>>>1; T[n]=c>>>0; }
  const crc = u => { let c = 0xFFFFFFFF; for (let i=0;i<u.length;i++) c = T[(c^u[i])&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; };
  const enc = new TextEncoder();
  // ZIP tanpa kompresi (store); nama file UTF-8
  function zip(files){
    const parts = [], cen = []; let off = 0;
    const d = new Date(), dt = ((d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1)) & 0xFFFF, dd = (((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate()) & 0xFFFF;
    for (const f of files){
      const name = enc.encode(f.name), data = typeof f.data === "string" ? enc.encode(f.data) : f.data, c = crc(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0,0x04034b50,true); h.setUint16(4,20,true); h.setUint16(6,0x0800,true); h.setUint16(8,0,true); h.setUint16(10,dt,true); h.setUint16(12,dd,true);
      h.setUint32(14,c,true); h.setUint32(18,data.length,true); h.setUint32(22,data.length,true); h.setUint16(26,name.length,true); h.setUint16(28,0,true);
      parts.push(new Uint8Array(h.buffer), name, data);
      const e = new DataView(new ArrayBuffer(46));
      e.setUint32(0,0x02014b50,true); e.setUint16(4,20,true); e.setUint16(6,20,true); e.setUint16(8,0x0800,true); e.setUint16(10,0,true); e.setUint16(12,dt,true); e.setUint16(14,dd,true);
      e.setUint32(16,c,true); e.setUint32(20,data.length,true); e.setUint32(24,data.length,true); e.setUint16(28,name.length,true); e.setUint32(42,off,true);
      cen.push(new Uint8Array(e.buffer), name);
      off += 30 + name.length + data.length;
    }
    const cs = cen.reduce((a,b)=>a+b.length,0), z = new DataView(new ArrayBuffer(22));
    z.setUint32(0,0x06054b50,true); z.setUint16(8,files.length,true); z.setUint16(10,files.length,true); z.setUint32(12,cs,true); z.setUint32(16,off,true);
    const all = [...parts, ...cen, new Uint8Array(z.buffer)], out = new Uint8Array(all.reduce((a,b)=>a+b.length,0));
    let p = 0; for (const a of all){ out.set(a,p); p += a.length; }
    return out;
  }
  const x = v => String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"");
  const colL = i => { let s=""; i++; while (i){ const m=(i-1)%26; s=String.fromCharCode(65+m)+s; i=Math.floor((i-1)/26); } return s; };
  // style: 0 biasa, 1 judul, 2 header, 3 angka #,##0, 4 persen 0,0%, 5 keterangan abu, 6 angka merah
  const STY = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts>
<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="13"/><color rgb="FF0E2A47"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF6B7785"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FFB42A2A"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0E2A47"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border/><border><bottom style="thin"><color rgb="FFDFE4EA"/></bottom></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="3" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" applyFont="1"/><xf numFmtId="3" fontId="4" fillId="0" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  // sheets: [{name, rows:[[{v,s}|value]], widths:[], freeze:rowIndex}]
  function xlsx(sheets){
    const ws = sheets.map(sh => {
      const rows = sh.rows.map((r,ri) => `<row r="${ri+1}">${r.map((c,ci) => { if (c==null || c==="") return "";
        const o = typeof c === "object" ? c : {v:c}, ref = colL(ci)+(ri+1), st = o.s!=null ? ` s="${o.s}"` : (typeof o.v === "number" ? ' s="3"' : "");
        return typeof o.v === "number" && isFinite(o.v) ? `<c r="${ref}"${st}><v>${o.v}</v></c>` : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${x(o.v)}</t></is></c>`; }).join("")}</row>`).join("");
      const cols = sh.widths ? `<cols>${sh.widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
      const pane = sh.freeze ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze+1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : "";
      const dv = sh.dv && sh.dv.length ? `<dataValidations count="${sh.dv.length}">${sh.dv.map(v => `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${v.sqref}"><formula1>"${x(v.list.join(","))}"</formula1></dataValidation>`).join("")}</dataValidations>` : "";
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}${cols}<sheetData>${rows}</sheetData>${dv}</worksheet>`;
    });
    const nm = s => x(String(s).replace(/[\\\/\?\*\[\]:]/g," ").slice(0,31));
    return zip([
      {name:"[Content_Types].xml", data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${ws.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`},
      {name:"_rels/.rels", data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
      {name:"xl/workbook.xml", data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${nm(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets></workbook>`},
      {name:"xl/_rels/workbook.xml.rels", data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${ws.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join("")}<Relationship Id="rId${ws.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`},
      {name:"xl/styles.xml", data:STY},
      ...ws.map((d,i) => ({name:`xl/worksheets/sheet${i+1}.xml`, data:d}))]);
  }
  const save = (u8, file, type) => { logAct("unduh", file); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([u8], {type})); a.download = file; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  return {zip, xlsx, save};
})();

/* ---- tombol: Excel Top 20 SV Drop untuk semua cabang di area terpilih, dikemas ZIP */
async function edcDropZip(){
  const btn = $("edcDropZip"), info = $("edcRankInfo"), old = btn.textContent;
  btn.disabled = true; btn.textContent = "Menyiapkan…";
  try {
    if (!BOX.merchant) await loadBox("merchant");
    const m = BOX.merchant, L = m.labels.length, iY = L-3, iP = L-4, y = m.year, w = m.week;
    const sv = (i,j) => mv(m,"sv",j,i)||0, tx = (i,j) => mv(m,"tx",j,i)||0, md = (i,j) => mv(m,"md",j,i)||0;
    const F = edcMidFilter(m), byCab = {};
    for (let i=0;i<m.n;i++) if (inArea(m.a[i]) && F.ok(i)) (byCab[m.c[i]] || (byCab[m.c[i]] = [])).push(i);
    const codes = Object.keys(byCab).sort((a,b) => (m.a[byCab[a][0]]||"").localeCompare(m.a[byCab[b][0]]||"") || bn(a).localeCompare(bn(b)));
    const safe = s => String(s).replace(/[\\\/:*?"<>|]+/g," ").replace(/\s+/g," ").trim();
    const scope = AREA ? title(AREA) : "Region XI";
    const period = `YTD minggu ke-${w} ${y} dibanding minggu ke-${w} ${y-1}` + (F.on ? `. Filter: ${F.lbl}` : "");
    const head = ["No","MID","Nama merchant","Nama official","Alamat","Segmen","LOB",`SV YTD W${w} ${y-1}`,`SV YTD W${w} ${y}`,"Penurunan SV","% YoY",`Frek YTD W${w} ${y-1}`,`Frek YTD W${w} ${y}`,`MDFG YTD W${w} ${y-1}`,`MDFG YTD W${w} ${y}`,"Jumlah EDC","Status EDC"];
    const widths = [5,18,32,32,44,14,22,16,16,16,9,14,14,14,14,10,14];
    const files = [], sum_ = [["No","Area","Kode","Cabang","MID di cabang","MID SV turun","Total penurunan Top 20 (Rp)","Total penurunan semua MID turun (Rp)"].map(v=>({v,s:2}))];
    codes.forEach((c, k) => {
      const idx = byCab[c];
      const down = idx.filter(i => sv(i,iP) > 0 && sv(i,iY) < sv(i,iP));
      const top = [...down].sort((a,b) => (sv(a,iY)-sv(a,iP)) - (sv(b,iY)-sv(b,iP))).slice(0,20);
      const area = m.a[idx[0]] || "";
      const rows = [
        [{v:`Top 20 SV Drop Merchant e-Channel, ${bn(c)} (${c})`, s:1}],
        [{v:`${title(area)}. ${period}. Diurutkan dari penurunan sales volume terbesar.`, s:5}],
        [],
        head.map(v => ({v, s:2})),
        ...top.map((i,n) => { const a = sv(i,iP), b = sv(i,iY);
          return [n+1, String(m.mid[i]||""), m.nm[i]||"", (m.on && m.on[i]) || "", (m.al && m.al[i]) || "", m.s[i]||"", (m.l && m.l[i]) || "",
                  Math.round(a), Math.round(b), {v:Math.round(b-a), s:6}, {v:a ? (b-a)/a : 0, s:4}, Math.round(tx(i,iP)), Math.round(tx(i,iY)), Math.round(md(i,iP)), Math.round(md(i,iY)), m.edc ? (m.edc[i]||0) : "", (m.edc && m.edc[i] > 0) ? "EDC Active" : "EDC Inactive"]; })];
      if (!top.length) rows.push([{v:"Tidak ada merchant dengan penurunan sales volume di cabang ini.", s:5}]);
      rows.push([], [{v:`Sumber: Merchant W${w} ${y}. Diunduh dari Dashboard Transaction Banking Retail, ${new Date().toLocaleString("id-ID")}.`, s:5}]);
      const fname = `${safe(c+" - "+bn(c))}.xlsx`;
      files.push({name: AREA ? fname : `${safe(title(area))}/${fname}`, data: XZ.xlsx([{name:"Top 20 SV Drop", rows, widths, freeze:4}])});
      sum_.push([k+1, title(area), c, bn(c), idx.length, down.length, {v:Math.round(top.reduce((t,i)=>t+sv(i,iY)-sv(i,iP),0)), s:6}, {v:Math.round(down.reduce((t,i)=>t+sv(i,iY)-sv(i,iP),0)), s:6}]);
    });
    const ring = XZ.xlsx([{name:"Ringkasan", widths:[5,16,8,34,14,14,24,26], freeze:3, rows:[
      [{v:`Ringkasan Top 20 SV Drop per cabang, ${scope}`, s:1}], [{v:`${period}. Satu file Excel per cabang ada di dalam ZIP ini.`, s:5}], ...sum_]}]);
    files.unshift({name:`00 Ringkasan ${safe(scope)}.xlsx`, data:ring});
    const zipName = `Top20_SV_Drop_W${w}_${y}_${safe(scope).replace(/\s+/g,"_")}.zip`;
    XZ.save(XZ.zip(files), zipName, "application/zip");
    info.textContent = `${zipName} diunduh: ${codes.length} file cabang dan 1 ringkasan.`;
  } catch(e){ info.textContent = "Gagal menyiapkan ZIP: " + e.message; }
  finally { btn.disabled = false; btn.textContent = old; }
}
$("edcDropZip").addEventListener("click", edcDropZip);
$("edcRankStat").addEventListener("change", () => renderEdcRank());


/* ---- status EDC dari kolom G (edc) file Merchant: 0 / "-" = Inactive, angka > 0 = Active */
const edcN = i => (BOX.merchant && BOX.merchant.edc ? BOX.merchant.edc[i] || 0 : 0);
const edcTag = (n, full) => n > 0
  ? `<small class="et on" title="EDC Active: ${fN(n)} EDC terpasang">${full ? `EDC Active, ${fN(n)} EDC` : "EDC Active"}</small>`
  : `<small class="et off" title="EDC Inactive: tidak ada EDC terpasang (kolom edc = -)">EDC Inactive</small>`;

/* ================================================================== REASON SV DROP */
const RS_KAT = ["Musiman / sepi pembeli","Beralih ke EDC/QRIS bank lain","EDC rusak atau bermasalah","Tutup sementara / renovasi","Tutup permanen","Pindah lokasi","Usaha menurun","Transaksi dialihkan ke MID/rekening lain","Lainnya"];
const RSN = {rows:null, p:null};
const normNm = v => String(v||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function loadReasons(force){
  if (RSN.rows && !force) return Promise.resolve(RSN.rows);
  if (!RSN.p || force) RSN.p = sb("/rest/v1/merchant_reasons?select=*&order=created_at.desc&limit=20000")
    .then(r => { RSN.rows = r || []; return RSN.rows; })
    .catch(e => { RSN.p = null; throw e; });
  return RSN.p;
}
function reasonsFor(mid, nm){
  if (!RSN.rows) return [];
  const n = normNm(nm);
  // MID tetap sama antar minggu -> cocokkan MID; jika salah satu tidak punya MID, cocokkan nama merchant
  return RSN.rows.filter(r => r.mid && mid ? String(r.mid) === String(mid) : normNm(r.nama_merchant) === n);
}
const hasReason = (mid, nm) => reasonsFor(mid, nm).length > 0;
let MIDX = null;
function merchantIdx(mid, nm){
  const m = BOX.merchant; if (!m) return -1;
  if (!MIDX || MIDX.m !== m){ MIDX = {m, mid:new Map(), nm:new Map()}; for (let i=0;i<m.n;i++){ if (m.mid[i]) MIDX.mid.set(String(m.mid[i]), i); const k = normNm(m.nm[i]); if (k && !MIDX.nm.has(k)) MIDX.nm.set(k, i); } }
  if (mid && MIDX.mid.has(String(mid))) return MIDX.mid.get(String(mid));
  return nm ? (MIDX.nm.get(normNm(nm)) ?? -1) : -1;
}
function merchantInfo(i){
  const m = BOX.merchant, L = m.labels.length, a = mv(m,"sv",L-4,i)||0, b = mv(m,"sv",L-3,i)||0;
  return {i, edc:edcN(i), mid:String(m.mid[i]||""), nm:m.nm[i]||"–", on:(m.on&&m.on[i])||"", c:m.c[i], cb:bn(m.c[i]), a:m.a[i], seg:m.s[i], prev:a, cur:b, d:b-a, g:gr(b,a), week:`W${m.week} ${m.year}`};
}
const rsDate = v => { if (!v) return "–"; const d = new Date(v); return isNaN(d) ? v : `${d.getDate()} ${BLN[d.getMonth()]} ${d.getFullYear()}`; };
const rsTime = v => { if (!v) return "–"; const d = new Date(v); return isNaN(d) ? v : d.toLocaleString("id-ID", {day:"numeric", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit"}); };
const canEdit = r => isAdm() || (SESSION && SESSION.user && r.created_by === SESSION.user.id);

function dlgOpen(t, sub, html){
  $("mDlgT").textContent = t; $("mDlgS").textContent = sub || ""; $("mDlgBody").innerHTML = html;
  const d = $("mDlg"); if (!d.open) d.showModal();
}
function dlgClose(){ if (PW_LOCK) return; const d = $("mDlg"); if (d.open) d.close(); }
/* ---- ubah password sendiri: verifikasi password lama dulu, lalu simpan password baru.
   force: password baru saja diatur ulang admin, pengguna wajib membuat password baru dulu */
let PW_LOGIN = null, PW_LOCK = false;
function meFotoSet(){ const el = $("meFoto"); if (el) el.outerHTML = avatarHtml(USER.foto, USER.nama, "sm").replace('class="avatar sm"', 'class="avatar sm" id="meFoto" role="button" tabindex="0" title="Ubah foto profil"'); }
function openFotoForm(onDone){                    // semua pengguna: tambah, ganti, atau hapus foto profil
  let foto = USER.foto || null, changed = false;
  dlgOpen("Foto profil", `Akun ${USER.username}`, `
    <div class="fp-wrap"><div id="fpPrev"></div>
      <div class="fp-acts"><label class="head-btn fp-pick">Pilih foto<input type="file" id="fpFile" accept="image/jpeg,image/png,image/webp" hidden></label>
        <button type="button" class="kc-dl" id="fpDel">Hapus foto</button></div></div>
    <p class="rs-by">JPG atau PNG dari galeri atau kamera. Foto otomatis dipotong persegi dan diperkecil.</p>
    <p class="rs-err" id="fpErr" role="alert"></p>
    <div class="rs-btns"><button type="button" class="kc-dl rs-back" id="fpCancel">Batal</button><button type="button" class="head-btn" id="fpSave" disabled>Simpan foto</button></div>`);
  const prev = () => { $("fpPrev").innerHTML = avatarHtml(foto, USER.nama, "lg"); $("fpDel").hidden = !foto; $("fpSave").disabled = !changed; };
  prev();
  $("fpFile").onchange = async e => {
    const f = e.target.files[0]; $("fpErr").textContent = ""; if (!f) return;
    try { foto = await resizePhoto(f); changed = true; prev(); } catch(err){ $("fpErr").textContent = err.message; }
  };
  $("fpDel").onclick = () => { foto = null; changed = true; prev(); };
  $("fpCancel").onclick = () => dlgClose();
  $("fpSave").onclick = async () => {
    const b = $("fpSave"); b.disabled = true; b.textContent = "Menyimpan…";
    try {
      await sb(`/rest/v1/profiles?id=eq.${SESSION.user.id}`, {method:"PATCH", body:{foto}, headers:{Prefer:"return=minimal"}});
      USER.foto = foto; meFotoSet(); logAct(foto ? "ubah foto profil" : "hapus foto profil"); dlgClose(); if (onDone) onDone();
    } catch(err){ $("fpErr").textContent = "Gagal menyimpan foto: " + err.message; b.disabled = false; b.textContent = "Simpan foto"; }
  };
}
document.querySelector(".side-foot .me").addEventListener("click", e => { if (e.target.closest("#meFoto")) openFotoForm(); });
document.querySelector(".side-foot .me").addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.closest("#meFoto")) { e.preventDefault(); openFotoForm(); } });
$("fotoBtn").addEventListener("click", () => openFotoForm());
function openPwForm(opt={}){
  const force = !!opt.force, old0 = force && opt.old ? opt.old : "";
  PW_LOCK = force;
  dlgOpen(force ? "Buat password baru" : "Ubah password", `Akun ${USER.username}`, `
    <form id="pwForm" class="rs-form" autocomplete="on">
      ${force ? `<p class="pw-force">Password akun ini baru diatur ulang admin. Buat password baru untuk melanjutkan. Riwayat dan data akun Anda tetap utuh.</p>` : ""}
      <input type="text" name="username" autocomplete="username" value="${esc(USER.username)}" hidden>
      <label${old0 ? " hidden" : ""}>${force ? "Password sementara dari admin" : "Password lama"}<input type="password" id="pwOld" autocomplete="current-password" value="${esc(old0)}" required></label>
      <div class="rs-2">
        <label>Password baru<input type="password" id="pwNew" autocomplete="new-password" minlength="8" required></label>
        <label>Ulangi password baru<input type="password" id="pwNew2" autocomplete="new-password" minlength="8" required></label>
      </div>
      <label class="pw-show"><input type="checkbox" id="pwShow"> Tampilkan password</label>
      <p class="rs-by">Minimal 8 karakter, gunakan kombinasi huruf dan angka. Setelah diganti, login berikutnya memakai password baru.</p>
      <p class="rs-err" id="pwErr" role="alert"></p>
      <div class="rs-btns">
        <button type="button" class="kc-dl rs-back" id="pwCancel">${force ? "Keluar" : "Batal"}</button>
        <button type="submit" class="head-btn" id="pwSave">Simpan password</button>
      </div>
    </form>`);
  $("mDlgX").hidden = force;
  (old0 ? $("pwNew") : $("pwOld")).focus();
  $("pwShow").onchange = e => ["pwOld","pwNew","pwNew2"].forEach(id => $(id).type = e.target.checked ? "text" : "password");
  $("pwCancel").onclick = () => { if (!force) return dlgClose(); PW_LOCK = false; $("mDlgX").hidden = false; dlgClose(); $("logoutBtn").click(); };
  $("pwForm").onsubmit = async ev => {
    ev.preventDefault();
    const old = $("pwOld").value, nw = $("pwNew").value, err = $("pwErr"), btn = $("pwSave");
    err.className = "rs-err"; err.textContent = "";
    if (nw.length < 8) { err.textContent = "Password baru minimal 8 karakter."; $("pwNew").focus(); return; }
    if (!/[a-zA-Z]/.test(nw) || !/\d/.test(nw)) { err.textContent = "Password baru harus berisi huruf dan angka."; $("pwNew").focus(); return; }
    if (nw !== $("pwNew2").value) { err.textContent = "Ulangi password baru tidak sama."; $("pwNew2").focus(); return; }
    if (nw === old) { err.textContent = "Password baru harus berbeda dari password lama."; $("pwNew").focus(); return; }
    btn.disabled = true; btn.textContent = "Menyimpan…";
    try {
      try { setSession(await sb("/auth/v1/token?grant_type=password", {method:"POST", auth:false, body:{email:toEmail(USER.username), password:old}})); }
      catch(e){ throw new AuthErr(e.status === 400 || e.status === 401 ? "Password lama salah." : "Gagal memeriksa password lama: " + e.message); }
      try { await sb("/auth/v1/user", {method:"PUT", body:{password:nw}}); }
      catch(e){
        const t = (String(e.code||"") + " " + String(e.message||"")).toLowerCase();
        if (t.includes("same_password") || t.includes("different from the old")) throw new AuthErr("Password baru harus berbeda dari password lama.");
        if (t.includes("weak") || t.includes("at least")) throw new AuthErr("Password baru terlalu lemah: " + e.message);
        throw new AuthErr("Gagal menyimpan password baru: " + e.message);
      }
      logAct(force ? "buat password baru setelah diatur ulang" : "ubah password");
      try { await sb("/rest/v1/rpc/pw_sudah_diganti", {method:"POST", body:{}}); } catch(e){ console.warn(e); }
      PW_LOCK = false; $("mDlgX").hidden = false;
      $("pwForm").reset(); err.className = "rs-err rs-ok"; err.textContent = "Password berhasil diganti. Gunakan password baru saat login berikutnya.";
      btn.textContent = "Tersimpan"; setTimeout(() => { if ($("pwForm")) dlgClose(); }, 2500);
    } catch(e){ err.textContent = e.message; btn.disabled = false; btn.textContent = "Simpan password"; }
  };
}
$("pwBtn").addEventListener("click", () => { if (USER) openPwForm(); });
$("mDlgX").addEventListener("click", dlgClose);
$("mDlg").addEventListener("click", e => { if (e.target === $("mDlg")) dlgClose(); });
$("mDlg").addEventListener("cancel", e => { if (PW_LOCK) e.preventDefault(); });

// klik merchant di Merchant W46 -> pilihan Detail / Reason
async function openMerchantMenu(mid, nm){
  dlgOpen(nm || mid || "Merchant", "Menyiapkan data…", "");
  try { if (!BOX.merchant) await loadBox("merchant"); } catch(e){ $("mDlgBody").innerHTML = `<p class="note">Gagal memuat data merchant: ${esc(e.message)}</p>`; return; }
  const i = merchantIdx(mid, nm);
  const info = i >= 0 ? merchantInfo(i) : {i:-1, mid:mid||"", nm:nm||"–", c:"", cb:"", a:"", prev:0, cur:0, d:0, g:null, week:""};
  try { await loadReasons(); } catch(e){}
  const rs = reasonsFor(info.mid, info.nm), last = rs[0];
  dlgOpen(info.nm, [info.mid && "MID "+info.mid, info.cb && `${info.cb} (${info.c})`].filter(Boolean).join(", "), `
    ${info.i>=0 ? `<p class="md-edc">${edcTag(edcN(info.i), true)}</p>` : ""}
    <div class="md-sv">${info.i>=0 ? `<div><span>SV YTD ${esc(info.week)}</span><b>${fRp(info.cur)}</b></div><div><span>Tahun lalu</span><b>${fRp(info.prev)}</b></div><div><span>Selisih</span><b class="${info.d>=0?"good":"bad"}">${fRp(info.d)}</b></div><div><span>YoY</span><b>${growthTag(info.g)}</b></div>` : `<p class="note">Merchant tidak ditemukan di data minggu ini.</p>`}</div>
    ${last ? `<div class="md-last"><b>Reason terakhir</b> (${esc(rsDate(last.tgl_kontak))}, ${esc(last.created_by_nama||"–")}): ${last.kategori?`<span class="tag mid">${esc(last.kategori)}</span> `:""}${esc(last.alasan)}${rs.length>1?` <small class="muted">${rs.length} reason tersimpan</small>`:""}</div>` : ""}
    <div class="md-act">
      <button class="md-btn" id="mdDetail"><b>Detail merchant</b><span>Rincian dan performance lengkap di Pencarian</span></button>
      <button class="md-btn pri" id="mdReason"><b>Reason merchant</b><span>${rs.length ? "Lihat riwayat atau tambah reason" : "Isi alasan SV drop dan tanggal kontak"}</span></button>
    </div>`);
  $("mdDetail").onclick = () => { dlgClose(); openInSearch("edc", info.mid ? "mid" : "nm", info.mid || info.nm); };
  $("mdReason").onclick = () => openReasonForm(info);
}

function openReasonForm(info, edit){
  const rs = reasonsFor(info.mid, info.nm);
  const today = new Date(Date.now() - new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
  const e = edit || {};
  dlgOpen(edit ? "Ubah reason" : "Reason merchant", `${info.nm}${info.mid?", MID "+info.mid:""}${info.cb?", "+info.cb:""}`, `
    <form id="rsForm" class="rs-form">
      <label>Kategori alasan<select id="rfKat"><option value="">Pilih kategori</option>${RS_KAT.map(k=>`<option${e.kategori===k?" selected":""}>${esc(k)}</option>`).join("")}</select></label>
      <label>Alasan merchant<textarea id="rfAlasan" rows="4" maxlength="1000" required placeholder="Contoh: merchant beralih ke QRIS bank lain sejak Agustus karena biaya MDR; sudah ditawarkan program rate khusus.">${esc(e.alasan||"")}</textarea></label>
      <div class="rs-2">
        <label>Cara kontak<select id="rfCara">${["Visit","Telepon/WA","Lainnya"].map(k=>`<option${(e.cara_kontak||"Visit")===k?" selected":""}>${k}</option>`).join("")}</select></label>
        <label>Tanggal visit / terakhir dihubungi<input type="date" id="rfTgl" required max="${today}" value="${esc(e.tgl_kontak||today)}"></label>
      </div>
      <p class="rs-by">Diinput oleh <b>${esc(edit ? (e.created_by_nama||"–") : USER.nama)}</b>${(edit ? e.created_by_unit : USER.unit) ? `, ${esc(edit ? e.created_by_unit : USER.unit)}` : ""}${edit ? `, ${esc(rsTime(e.created_at))}` : ""}</p>
      <p class="rs-err" id="rfErr" role="alert"></p>
      <div class="rs-btns">
        <button type="button" class="kc-dl rs-back" id="rfBack">Kembali</button>
        ${edit && canEdit(e) ? `<button type="button" class="kc-dl rs-del" id="rfDel">Hapus</button>` : ""}
        <button type="submit" class="head-btn" id="rfSave">${edit ? "Simpan perubahan" : "Simpan reason"}</button>
      </div>
    </form>
    ${!edit && rs.length ? `<div class="rs-hist"><h4>Riwayat reason (${rs.length})</h4>${rs.map(r => `<div class="rs-h">
        <div><b>${esc(rsDate(r.tgl_kontak))}</b> · ${esc(r.cara_kontak||"")}${r.kategori?` <span class="tag mid">${esc(r.kategori)}</span>`:""}<p>${esc(r.alasan)}</p>
        <small class="muted">${esc(r.created_by_nama||"–")}${r.created_by_unit?`, ${esc(r.created_by_unit)}`:""}, diinput ${esc(rsTime(r.created_at))}${r.updated_at?`, diubah ${esc(rsTime(r.updated_at))}`:""}${r.minggu_data?`, data ${esc(r.minggu_data)}`:""}</small></div>
        ${canEdit(r) ? `<button class="kc-dl" data-edit="${r.id}">Ubah</button>` : ""}</div>`).join("")}</div>` : ""}`);
  $("rfBack").onclick = () => edit ? openReasonForm(info) : info._back ? info._back() : openMerchantMenu(info.mid, info.nm);
  document.querySelectorAll("#mDlgBody [data-edit]").forEach(b => b.onclick = () => openReasonForm(info, rs.find(r => String(r.id) === b.dataset.edit)));
  if ($("rfDel")) $("rfDel").onclick = async () => {
    if (!confirm("Hapus reason ini? Tindakan ini tidak bisa dibatalkan.")) return;
    try { await sb(`/rest/v1/merchant_reasons?id=eq.${e.id}`, {method:"DELETE"}); logAct("reason", "hapus: " + info.nm); await loadReasons(true); openReasonForm(info); afterReasonChange(); }
    catch(err){ $("rfErr").textContent = "Gagal menghapus: " + err.message; }
  };
  $("rsForm").onsubmit = async ev => {
    ev.preventDefault();
    const alasan = $("rfAlasan").value.trim(), tgl = $("rfTgl").value;
    if (alasan.length < 3){ $("rfErr").textContent = "Alasan minimal 3 karakter."; $("rfAlasan").focus(); return; }
    if (!tgl || tgl > today){ $("rfErr").textContent = "Tanggal kontak wajib diisi dan tidak boleh melewati hari ini."; $("rfTgl").focus(); return; }
    const body = {kategori:$("rfKat").value || null, alasan, cara_kontak:$("rfCara").value, tgl_kontak:tgl};
    $("rfSave").disabled = true; $("rfSave").textContent = "Menyimpan…"; $("rfErr").textContent = "";
    try {
      if (edit) await sb(`/rest/v1/merchant_reasons?id=eq.${e.id}`, {method:"PATCH", body, headers:{Prefer:"return=representation"}});
      else await sb("/rest/v1/merchant_reasons", {method:"POST", headers:{Prefer:"return=representation"}, body:{...body,
        mid:info.mid || null, nama_merchant:info.nm, kode_cabang:info.c || null, area:info.a || null,
        minggu_data:info.week || null, sv_turun:info.i>=0 ? Math.round(info.d) : null, sv_yoy:info.g!=null && isFinite(info.g) ? Math.round(info.g*10000)/10000 : null}});
      logAct("reason", (edit ? "ubah: " : "tambah: ") + info.nm);
      await loadReasons(true);
      openReasonForm(info);
      $("rfErr").className = "rs-ok"; $("rfErr").textContent = edit ? "Perubahan tersimpan." : "Reason tersimpan.";
      afterReasonChange();
    } catch(err){
      $("rfSave").disabled = false; $("rfSave").textContent = edit ? "Simpan perubahan" : "Simpan reason";
      $("rfErr").textContent = /relation|does not exist|42P01|PGRST/.test(err.message + (err.code||"")) ? "Tabel reason belum dibuat di server. Admin perlu menjalankan supabase_reason.sql di Supabase." : "Gagal menyimpan: " + err.message;
    }
  };
}
let REASON_HOOK = null;                  // dipasang aplikasi Outbranch (menu SV Drop)
function afterReasonChange(){ if (REASON_HOOK) { try { REASON_HOOK(); } catch(e){ console.warn(e); } } if (TAB === "reason") renderReason(); else if (TAB === "edc") renderEdcRank(); }

// halaman Reason SV Drop
function dropTargets(only, all){          // only: satu kode cabang (Outbranch); all: semua merchant yang turun, bukan hanya Top 20
  const m = BOX.merchant, L = m.labels.length, iY = L-3, iP = L-4, by = {};
  for (let i=0;i<m.n;i++) if (only ? String(m.c[i]) === String(only) : inArea(m.a[i])) (by[m.c[i]] || (by[m.c[i]] = [])).push(i);
  const sv = (i,j) => mv(m,"sv",j,i)||0, out = [];
  for (const c in by){
    by[c].filter(i => sv(i,iP) > 0 && sv(i,iY) < sv(i,iP)).sort((a,b) => (sv(a,iY)-sv(a,iP)) - (sv(b,iY)-sv(b,iP))).slice(0, all ? Infinity : 20).forEach((i,n) => out.push({...merchantInfo(i), rk:n+1}));
  }
  return {list:out, cabs:Object.keys(by)};
}
async function renderReason(){
  if (!isRaja()){ goTab("ringkasan"); return; }
  if (!BOX.merchant || !RSN.rows){
    $("rsKpis").innerHTML = `<p class="note">Menyiapkan data merchant dan reason…</p>`;
    try { await Promise.all([loadBox("merchant"), loadReasons()]); }
    catch(e){ $("rsKpis").innerHTML = `<p class="note">${/relation|does not exist|42P01|PGRST/.test(e.message+(e.code||"")) ? "Tabel reason belum dibuat di server. Admin perlu menjalankan supabase_reason.sql di Supabase." : "Gagal memuat: "+esc(e.message)}</p>`; return; }
    if (TAB !== "reason") return;
  }
  const {list, cabs} = dropTargets();
  const cs = $("rsCab"), cv_ = cs.value;
  cs.innerHTML = `<option value="">Semua cabang${AREA?` ${title(AREA)}`:""}</option>` + [...cabs].sort((a,b)=>bn(a).localeCompare(bn(b))).map(c => `<option value="${esc(c)}">${esc(bn(c))} (${esc(c)})</option>`).join("");
  cs.value = cabs.includes(cv_) ? cv_ : "";
  const ks = $("rsKat"), kv = ks.value;
  ks.innerHTML = `<option value="">Semua kategori</option>` + [...RS_KAT, "Tanpa kategori"].map(k => `<option>${esc(k)}</option>`).join(""); ks.value = kv;
  const cab = cs.value, kat = ks.value;
  // reason terbaru per merchant, hanya untuk merchant di area/cabang terpilih
  const latest = new Map();
  for (const r of RSN.rows){
    const key = r.mid || "nm:"+normNm(r.nama_merchant);
    if (latest.has(key)) { latest.get(key).n++; continue; }
    const i = merchantIdx(r.mid, r.nama_merchant), info = i >= 0 ? merchantInfo(i) : null;
    const area = info ? info.a : r.area, c = info ? info.c : r.kode_cabang;
    latest.set(key, {r, info, area, c, n:1});
  }
  const lat = [...latest.values()].filter(x => inArea(x.area) && (!cab || x.c === cab) && (!kat || (x.r.kategori || "Tanpa kategori") === kat));
  const tl = list.filter(x => !cab || x.c === cab);
  const done = tl.filter(x => hasReason(x.mid, x.nm)), todo = tl.filter(x => !hasReason(x.mid, x.nm));
  const wk = Date.now() - 7*864e5;
  const allRows = RSN.rows.filter(r => { const i = merchantIdx(r.mid, r.nama_merchant), a = i>=0 ? BOX.merchant.a[i] : r.area, c = i>=0 ? BOX.merchant.c[i] : r.kode_cabang; return inArea(a) && (!cab || c === cab); });
  $("rsKpis").innerHTML =
    kpi("Top 20 SV drop", fN(tl.length), `merchant, dari ${fN(cab ? 1 : cabs.length)} cabang`) +
    kpi("Sudah ada reason", fN(done.length), `${pctHtml(tl.length ? done.length/tl.length : null)} dari Top 20 SV drop`, "", tl.length ? done.length/tl.length : null) +
    kpi("Belum ada reason", fN(todo.length), `Penurunan SV ${fRp(sum(todo, x => x.d))}`) +
    kpi("Reason diinput", fN(allRows.length), `${fN(allRows.filter(r => new Date(r.created_at) >= wk).length)} dalam 7 hari terakhir, ${fN(lat.length)} merchant`);

  // cakupan per cabang
  const cov = {}; for (const x of tl){ const o = cov[x.c] || (cov[x.c] = {c:x.c, a:x.a, n:0, d:0, sv:0}); o.n++; if (hasReason(x.mid, x.nm)) o.d++; o.sv += x.d; }
  table($("tRsCov"), {csv:"reason_cakupan_cabang", sort:"p", dir:1, page:10, rows:Object.values(cov).map(o => ({kd:o.c, cb:bn(o.c), a:o.a, n:o.n, d:o.d, b:o.n-o.d, p:o.n ? o.d/o.n : null, sv:o.sv})),
    rowKey:x => x.kd, onRow:k => { $("rsCab").value = k; renderReason(); }, cols:[
    {k:"cb",l:"Cabang"}, {k:"a",l:"Area",f:a=>title(a).replace("Area ","")}, {k:"n",l:"Top 20 drop",num:1,f:fN}, {k:"d",l:"Sudah",num:1,f:fN}, {k:"b",l:"Belum",num:1,f:v=>v?`<b class="bad">${fN(v)}</b>`:"0"}, {k:"p",l:"% reason",num:1,f:pctHtml}],
    foot:r => ["Total","",fN(sum(r,x=>x.n)),fN(sum(r,x=>x.d)),fN(sum(r,x=>x.b)),pctHtml(sum(r,x=>x.n)?sum(r,x=>x.d)/sum(r,x=>x.n):null)]});

  const kc = {}; for (const x of lat){ const k = x.r.kategori || "Tanpa kategori"; kc[k] = (kc[k]||0) + 1; }
  const kl = Object.keys(kc).sort((a,b) => kc[b]-kc[a]);
  const kmax = Math.max(1, ...kl.map(k => kc[k])), ktot = sum(kl, k => kc[k]);
  $("cRsKat").innerHTML = kl.length ? kl.map(k => `<button class="rs-bar${kat===k?" on":""}" data-kat="${esc(k)}" title="Filter kategori ${esc(k)}">
      <span class="rs-bl">${esc(k)}</span><span class="rs-bt"><i style="width:${(kc[k]/kmax*100).toFixed(1)}%"></i></span><b>${fN(kc[k])}</b><small>${fP(kc[k]/ktot)}</small></button>`).join("")
    : `<p class="note">Belum ada reason untuk filter ini.</p>`;
  $("cRsKat").querySelectorAll("[data-kat]").forEach(b => b.onclick = () => { $("rsKat").value = kat === b.dataset.kat ? "" : b.dataset.kat; renderReason(); });

  table($("tRsList"), {csv:"reason_sv_drop", sort:"tgl", page:15, rows:lat.map(x => ({key:x.r.mid ? "mid:"+x.r.mid : "nm:"+x.r.nama_merchant, tgl:x.r.tgl_kontak, nm:x.info ? x.info.nm : x.r.nama_merchant, mid:x.r.mid||"", cb:x.c ? bn(x.c) : "–",
      d:x.info ? x.info.d : null, g:x.info ? x.info.g : null, edc:x.info ? x.info.edc : null, kat:x.r.kategori||"–", al:x.r.alasan, cara:x.r.cara_kontak||"–", by:x.r.created_by_nama||"–", at:x.r.created_at, n:x.n})),
    rowKey:x => x.key, onRow:k => { const [t, ...v] = k.split(":"); const val = v.join(":"); openReasonFromKey(t === "mid" ? val : "", t === "nm" ? val : (lat.find(x => x.r.mid === val)||{r:{}}).r.nama_merchant); }, cols:[
    {k:"tgl",l:"Tgl kontak",f:rsDate}, {k:"nm",l:"Merchant",f:(v,x)=>`<span class="nm-cut" title="${esc(v)}${x.mid?" · MID "+esc(x.mid):""}">${esc(v)}</span>`}, {k:"cb",l:"Cabang"},
    {k:"edc",l:"Status EDC",f:v=>v==null?"–":edcTag(v)}, {k:"d",l:"SV turun",num:1,f:v=>v==null?"–":`<span class="${v>=0?"good":"bad"}">${fC(v)}</span>`}, {k:"g",l:"YoY",num:1,f:v=>growthTag(v)},
    {k:"kat",l:"Kategori"}, {k:"al",l:"Alasan",f:v=>`<span class="addr" title="${esc(v)}">${esc(v)}</span>`}, {k:"cara",l:"Kontak"},
    {k:"by",l:"Diinput oleh"}, {k:"at",l:"Waktu input",f:rsTime}, {k:"n",l:"Riwayat",num:1,f:fN}]});

  table($("tRsTodo"), {csv:"top20_sv_drop_belum_reason", sort:"d", dir:1, page:15, rows:todo.map(x => ({...x, key:x.mid ? "mid:"+x.mid : "nm:"+x.nm})),
    rowKey:x => x.key, onRow:k => { const x = todo.find(t => (t.mid ? "mid:"+t.mid : "nm:"+t.nm) === k); if (x) openReasonForm(x); }, cols:[
    {k:"rk",l:"Rank",num:1}, {k:"nm",l:"Merchant",f:(v,x)=>`<span class="nm-cut" title="${esc(v)}${x.mid?" · MID "+esc(x.mid):""}">${esc(v)}</span>`}, {k:"mid",l:"MID"}, {k:"edc",l:"Status EDC",f:v=>edcTag(v)}, {k:"cb",l:"Cabang"}, {k:"seg",l:"Segmen",f:v=>title(v||"–")},
    {k:"prev",l:"SV tahun lalu",num:1,f:fC}, {k:"cur",l:"SV tahun ini",num:1,f:fC}, {k:"d",l:"Turun",num:1,f:v=>`<span class="bad">${fC(v)}</span>`}, {k:"g",l:"YoY",num:1,f:v=>growthTag(v)}]});
}
async function openReasonFromKey(mid, nm){
  if (!BOX.merchant) await loadBox("merchant");
  const i = merchantIdx(mid, nm);
  const r0 = reasonsFor(mid, nm)[0] || {};
  openReasonForm(i >= 0 ? merchantInfo(i) : {i:-1, mid:mid||r0.mid||"", nm:nm||r0.nama_merchant||"–", c:r0.kode_cabang||"", cb:r0.kode_cabang ? bn(r0.kode_cabang) : "", a:r0.area||"", d:0, g:null, week:""});
}
["rsCab","rsKat"].forEach(id => $(id).addEventListener("change", renderReason));

/* ---- upload bulk reason: template Excel -> diisi -> upload -> cek -> simpan sekaligus */
const XR = (() => {          // pembaca .xlsx/.csv sederhana (tanpa library)
  const dec = new TextDecoder();
  async function unzip(buf){
    const u = new Uint8Array(buf), dv = new DataView(buf); let e = -1;
    for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50){ e = i; break; }
    if (e < 0) throw new Error("File bukan Excel .xlsx yang valid.");
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const ent = {};
    for (let k = 0; k < n && dv.getUint32(p, true) === 0x02014b50; k++){
      const meth = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = dec.decode(u.subarray(p + 46, p + 46 + nl));
      const st = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      ent[name] = {meth, st, size}; p += 46 + nl + xl + cl;
    }
    return async name => {
      const f = ent[name]; if (!f) return null;
      const raw = u.subarray(f.st, f.st + f.size);
      if (f.meth === 0) return dec.decode(raw);
      if (f.meth !== 8) throw new Error("Kompresi Excel tidak didukung.");
      return await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    };
  }
  const xml = s => new DOMParser().parseFromString(s, "application/xml");
  const colIdx = r => { const m = /^([A-Z]+)/.exec(r || ""); let n = 0; for (const ch of (m ? m[1] : "A")) n = n*26 + ch.charCodeAt(0) - 64; return n - 1; };
  async function xlsx(buf, prefer){
    const get = await unzip(buf);
    const wb = xml(await get("xl/workbook.xml") || ""), rels = xml(await get("xl/_rels/workbook.xml.rels") || "");
    const sheets = [...wb.getElementsByTagName("sheet")];
    if (!sheets.length) throw new Error("Sheet tidak ditemukan di file Excel.");
    const sh = sheets.find(s => prefer && prefer.test(s.getAttribute("name"))) || sheets[0];
    const rid = sh.getAttribute("r:id") || sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const rel = [...rels.getElementsByTagName("Relationship")].find(r => r.getAttribute("Id") === rid);
    let tgt = rel ? rel.getAttribute("Target") : "worksheets/sheet1.xml";
    tgt = tgt.startsWith("/") ? tgt.slice(1) : "xl/" + tgt.replace(/^\.\//, "");
    const sstX = await get("xl/sharedStrings.xml");
    const sst = sstX ? [...xml(sstX).getElementsByTagName("si")].map(si => [...si.getElementsByTagName("t")].map(t => t.textContent).join("")) : [];
    const ws = xml(await get(tgt) || "");
    return [...ws.getElementsByTagName("row")].map(row => {
      const out = [];
      for (const c of row.getElementsByTagName("c")){
        const t = c.getAttribute("t"), v = c.getElementsByTagName("v")[0], vt = v ? v.textContent : "";
        out[colIdx(c.getAttribute("r"))] = t === "s" ? (sst[+vt] ?? "") : t === "inlineStr" ? [...c.getElementsByTagName("t")].map(x => x.textContent).join("")
          : (t === "str" || t === "b" || t === "e") ? vt : vt === "" ? "" : (isFinite(+vt) ? +vt : vt);
      }
      return out;
    });
  }
  function csv(text){
    text = text.replace(/^﻿/, "");
    const head = text.split(/\r?\n/).slice(0, 8).join("\n"), d = (head.match(/;/g)||[]).length >= (head.match(/,/g)||[]).length ? ";" : ",";
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < text.length; i++){
      const ch = text[i];
      if (q){ if (ch === '"'){ if (text[i+1] === '"'){ f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === d){ row.push(f); f = ""; }
      else if (ch === "\n" || ch === "\r"){ if (ch === "\r" && text[i+1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
      else f += ch;
    }
    if (f !== "" || row.length){ row.push(f); rows.push(row); }
    return rows;
  }
  return {async read(file, prefer){
    if (/\.csv$/i.test(file.name)) return csv(await file.text());
    if (/\.xlsx$/i.test(file.name)) return xlsx(await file.arrayBuffer(), prefer);
    throw new Error("Format file harus .xlsx atau .csv. File .xls lama: buka di Excel lalu simpan sebagai .xlsx.");
  }};
})();

const RS_CARA = ["Visit","Telepon/WA","Lainnya"];
const todayISO = () => new Date(Date.now() - new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
const BLN_ID = {jan:1,januari:1,feb:2,februari:2,mar:3,maret:3,apr:4,april:4,mei:5,may:5,jun:6,juni:6,jul:7,juli:7,agu:8,agt:8,ags:8,agustus:8,aug:8,sep:9,sept:9,september:9,okt:10,oktober:10,oct:10,nov:11,november:11,des:12,desember:12,dec:12};
function parseTgl(v){
  let y, m, d;
  if (typeof v === "number" && v > 20000 && v < 80000){ const t = new Date(Math.round((v - 25569) * 864e5)); y = t.getUTCFullYear(); m = t.getUTCMonth()+1; d = t.getUTCDate(); }
  else {
    const s = String(v ?? "").trim(); let r;
    if ((r = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s))) { y = +r[1]; m = +r[2]; d = +r[3]; }
    else if ((r = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2}|\d{4})$/.exec(s))) { d = +r[1]; m = +r[2]; y = +r[3] < 100 ? 2000 + +r[3] : +r[3]; }
    else if ((r = /^(\d{1,2})[\s-]+([A-Za-z]+)\.?[\s-]+(\d{4})$/.exec(s)) && BLN_ID[r[2].toLowerCase()]) { d = +r[1]; m = BLN_ID[r[2].toLowerCase()]; y = +r[3]; }
    else return null;
  }
  const t = new Date(Date.UTC(y, m-1, d));
  if (isNaN(t) || t.getUTCMonth() !== m-1 || t.getUTCDate() !== d || y < 2020) return null;
  return t.toISOString().slice(0,10);
}
function parseCara(v){
  const s = String(v ?? "").toLowerCase();
  if (!s.trim()) return null;
  if (/visit|kunjung|datang/.test(s)) return "Visit";
  if (/telp|telep|phone|wa\b|whats|^wa|chat/.test(s)) return "Telepon/WA";
  if (/lain/.test(s)) return "Lainnya";
  return null;
}
const normK = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function parseKat(v){
  const s = normK(v); if (!s) return "";
  return RS_KAT.find(k => normK(k) === s) || RS_KAT.find(k => normK(k).startsWith(s) || s.startsWith(normK(k))) || null;
}

async function rsTemplate(){
  const btn = $("rsTpl"), old = btn.textContent; btn.disabled = true; btn.textContent = "Menyiapkan…";
  try {
    if (!BOX.merchant) await loadBox("merchant");
    await loadReasons();
    const cab = $("rsCab").value, {list} = dropTargets();
    let rows = list.filter(x => (!cab || x.c === cab) && !hasReason(x.mid, x.nm));
    const allDone = !rows.length; if (allDone) rows = list.filter(x => !cab || x.c === cab);
    rows.sort((a,b) => (a.a||"").localeCompare(b.a||"") || a.cb.localeCompare(b.cb) || a.rk - b.rk);
    const scope = cab ? bn(cab) : AREA ? title(AREA) : "Region XI", H = s => ({v:s, s:2}), last = 5 + rows.length + 300;
    const u8 = XZ.xlsx([
      {name:"Isi reason", freeze:4, widths:[6,18,34,20,16,16,10,30,60,16,20],
       dv:[{sqref:`H5:H${last}`, list:RS_KAT}, {sqref:`J5:J${last}`, list:RS_CARA}],
       rows:[
        [{v:`Template reason SV drop, ${scope}`, s:1}],
        [{v:`${allDone ? "Semua Top 20 SV drop sudah punya reason; daftar ini untuk menambah riwayat. " : "Daftar Top 20 SV drop yang belum ada reason. "}Data YTD W${BOX.merchant.week} ${BOX.merchant.year}. Dibuat ${rsTime(new Date())} oleh ${USER.nama}.`, s:5}],
        [{v:"Isi kolom H sampai K. Baris yang Alasan-nya kosong dilewati. Boleh menambah baris merchant lain: cukup isi MID (atau nama persis) dan kolom H sampai K.", s:5}],
        ["No","MID","Nama merchant","Cabang","Area","SV turun (Rp)","YoY","Kategori alasan (pilih)","Alasan merchant (wajib)","Cara kontak (wajib)","Tanggal kontak (wajib, DD/MM/YYYY)"].map(H),
        ...rows.map((x,n) => [n+1, x.mid || "", x.nm, x.cb, title(x.a||"").replace("Area ",""), {v:Math.round(x.d), s:6}, x.g!=null && isFinite(x.g) ? {v:x.g, s:4} : "", "", "", "", ""])]},
      {name:"Petunjuk", widths:[34,80], rows:[
        [{v:"Petunjuk pengisian reason", s:1}], [],
        ["Kolom","Isi"].map(H),
        ["Kategori alasan","Pilih dari daftar di bawah. Boleh dikosongkan."],
        ["Alasan merchant","Wajib, 3 sampai 1.000 karakter. Baris tanpa alasan tidak diupload."],
        ["Cara kontak","Wajib: Visit, Telepon/WA, atau Lainnya."],
        ["Tanggal kontak","Wajib, format DD/MM/YYYY, tidak boleh melewati hari ini."],
        ["MID / Nama merchant","Jangan diubah untuk baris yang sudah ada. Untuk merchant lain isi MID-nya."], [],
        [H("Daftar kategori alasan")], ...RS_KAT.map(k => [k]), [],
        [H("Daftar cara kontak")], ...RS_CARA.map(k => [k])]}]);
    XZ.save(u8, `template_reason_sv_drop_${scope.replace(/[^A-Za-z0-9]+/g,"_")}_${todayISO()}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  } catch(e){ alert("Gagal membuat template: " + e.message); }
  btn.disabled = false; btn.textContent = old;
}

async function rsBulkFile(file){
  try {
    if (!BOX.merchant) await loadBox("merchant");
    await loadReasons();
    const rows = await XR.read(file, /reason/i);
    const cl = v => String(v ?? "").trim().toLowerCase();
    const hi = rows.findIndex(r => r && r.filter(v => cl(v)).length >= 3 && r.some(v => /^alasan/.test(cl(v))) && r.some(v => /^(mid|nama)/.test(cl(v))));
    if (hi < 0) throw new Error("Baris judul kolom tidak ditemukan. Gunakan file dari tombol Unduh template.");
    const H = rows[hi].map(v => String(v ?? "").toLowerCase());
    const ci = re => H.findIndex(h => re.test(h));
    const C = {mid:ci(/^mid|\bmid\b/), nm:ci(/nama/), kat:ci(/kategori/), al:H.findIndex(h => /alasan/.test(h) && !/kategori/.test(h)), cara:ci(/cara|kontak via/), tgl:ci(/tanggal|tgl/)};
    const miss = [["al","Alasan"],["cara","Cara kontak"],["tgl","Tanggal kontak"]].filter(([k]) => C[k] < 0).map(x => x[1]);
    if (C.mid < 0 && C.nm < 0) miss.unshift("MID atau Nama merchant");
    if (miss.length) throw new Error(`Kolom ${miss.join(", ")} tidak ditemukan. Gunakan file dari tombol Unduh template.`);
    const today = todayISO(), out = []; let skip = 0;
    const seen = new Set(RSN.rows.map(r => `${r.mid || normNm(r.nama_merchant)}|${r.tgl_kontak}|${normNm(r.alasan)}`));
    for (let k = hi + 1; k < rows.length; k++){
      const r = rows[k] || [], cell = i => i >= 0 ? r[i] : "";
      const al = String(cell(C.al) ?? "").trim();
      if (!al){ if (r.some(v => String(v ?? "").trim())) skip++; continue; }
      const mid = String(cell(C.mid) ?? "").trim().replace(/\.0$/, ""), nm = String(cell(C.nm) ?? "").trim();
      const o = {baris:k+1, mid, nm, al, err:[]};
      const i = merchantIdx(mid, nm);
      if (i < 0) o.err.push(`Merchant tidak ditemukan di data${mid ? ` (MID ${mid})` : ""}`);
      else {
        o.info = merchantInfo(i); o.nm = o.info.nm;
        if (USER.akses && USER.akses !== "REGION" && o.info.a !== USER.akses) o.err.push("Di luar akses area Anda");
      }
      if (al.length < 3 || al.length > 1000) o.err.push("Alasan harus 3 sampai 1.000 karakter");
      const kat = parseKat(cell(C.kat)); if (kat === null) o.err.push(`Kategori “${String(cell(C.kat)).trim()}” tidak ada di daftar`); o.kat = kat || null;
      o.cara = parseCara(cell(C.cara)); if (!o.cara) o.err.push(String(cell(C.cara) ?? "").trim() ? "Cara kontak harus Visit, Telepon/WA, atau Lainnya" : "Cara kontak kosong");
      o.tgl = parseTgl(cell(C.tgl));
      if (!o.tgl) o.err.push(String(cell(C.tgl) ?? "").trim() ? "Tanggal tidak terbaca (pakai DD/MM/YYYY)" : "Tanggal kontak kosong");
      else if (o.tgl > today) o.err.push("Tanggal melewati hari ini");
      if (!o.err.length){
        const key = `${o.info.mid || normNm(o.info.nm)}|${o.tgl}|${normNm(al)}`;
        if (seen.has(key)) o.dup = true; else seen.add(key);
      }
      out.push(o);
    }
    rsBulkPreview(file.name, out, skip);
  } catch(e){
    dlgOpen("Upload reason", file.name, `<p class="rs-err">${esc(e.message)}</p><div class="rs-btns"><button type="button" class="kc-dl rs-back" id="rbClose">Tutup</button></div>`);
    $("rbClose").onclick = dlgClose;
  }
}
function rsBulkPreview(fname, rows, skip){
  const ok = rows.filter(r => !r.err.length && !r.dup), bad = rows.filter(r => r.err.length), dup = rows.filter(r => r.dup);
  const list = [...bad, ...dup, ...ok].slice(0, 400);
  dlgOpen("Upload reason", fname, `
    <div class="rb-sum">
      <span class="rb-chip good">${fN(ok.length)} siap disimpan</span>
      <span class="rb-chip ${bad.length ? "bad" : "off"}">${fN(bad.length)} perlu diperbaiki</span>
      ${dup.length ? `<span class="rb-chip off">${fN(dup.length)} sudah pernah diupload</span>` : ""}
      ${skip ? `<span class="rb-chip off">${fN(skip)} baris belum diisi, dilewati</span>` : ""}
    </div>
    ${bad.length ? `<p class="rs-by">Baris yang perlu diperbaiki tidak ikut disimpan. Perbaiki di Excel lalu upload ulang file yang sama; baris yang sudah tersimpan akan otomatis dilewati.</p>` : ""}
    <div class="rb-wrap"><table class="rb-tbl"><thead><tr><th>Baris</th><th>Merchant</th><th>Kategori</th><th>Alasan</th><th>Kontak</th><th>Tanggal</th><th>Status</th></tr></thead><tbody>
    ${list.map(r => `<tr class="${r.err.length ? "rb-bad" : r.dup ? "rb-off" : ""}"><td>${r.baris}</td><td><span class="nm-cut" title="${esc(r.nm)}${r.mid ? " · MID "+esc(r.mid) : ""}">${esc(r.nm || r.mid || "–")}</span><small class="rb-cb">${esc(r.info ? r.info.cb : "")}</small></td><td>${esc(r.kat || "–")}</td>
      <td><span class="addr" title="${esc(r.al)}">${esc(r.al)}</span></td><td>${esc(r.cara || "–")}</td><td>${r.tgl ? esc(rsDate(r.tgl)) : "–"}</td>
      <td>${r.err.length ? `<b class="bad">${esc(r.err.join("; "))}</b>` : r.dup ? "Sudah ada, dilewati" : `<span class="good">Siap</span>`}</td></tr>`).join("")}
    </tbody></table></div>
    ${rows.length > 400 ? `<p class="rs-by">Menampilkan 400 dari ${fN(rows.length)} baris.</p>` : ""}
    ${!rows.length ? `<p class="rs-err">Tidak ada baris berisi alasan di file ini.</p>` : ""}
    <p class="rs-err" id="rbErr" role="alert"></p>
    <div class="rs-btns">
      <button type="button" class="kc-dl rs-back" id="rbCancel">Batal</button>
      <button type="button" class="head-btn" id="rbSave"${ok.length ? "" : " disabled"}>Simpan ${fN(ok.length)} reason</button>
    </div>`);
  $("rbCancel").onclick = dlgClose;
  $("rbSave").onclick = async () => {
    const btn = $("rbSave"), err = $("rbErr"); btn.disabled = true; $("rbCancel").disabled = true; err.className = "rs-err"; err.textContent = "";
    let done = 0;
    try {
      for (let k = 0; k < ok.length; k += 200){
        btn.textContent = `Menyimpan ${fN(Math.min(k + 200, ok.length))} dari ${fN(ok.length)}…`;
        await sb("/rest/v1/merchant_reasons", {method:"POST", headers:{Prefer:"return=minimal"}, body:ok.slice(k, k + 200).map(r => ({
          kategori:r.kat, alasan:r.al, cara_kontak:r.cara, tgl_kontak:r.tgl,
          mid:r.info.mid || null, nama_merchant:r.info.nm, kode_cabang:r.info.c || null, area:r.info.a || null, minggu_data:r.info.week || null,
          sv_turun:Math.round(r.info.d), sv_yoy:r.info.g!=null && isFinite(r.info.g) ? Math.round(r.info.g*10000)/10000 : null}))});
        done = Math.min(k + 200, ok.length);
      }
      logAct("reason", `upload bulk: ${done} reason dari ${fname}`);
      await loadReasons(true); afterReasonChange();
      err.className = "rs-err rs-ok"; err.textContent = `${fN(done)} reason tersimpan.`;
      btn.textContent = "Tersimpan"; $("rbCancel").disabled = false; $("rbCancel").textContent = "Tutup";
    } catch(e){
      if (done){ logAct("reason", `upload bulk: ${done} reason dari ${fname} (terhenti)`); await loadReasons(true).catch(() => {}); afterReasonChange(); }
      err.textContent = `${done ? `${fN(done)} reason sudah tersimpan, sisanya gagal: ` : "Gagal menyimpan: "}${e.message}. Upload ulang file yang sama untuk melanjutkan; yang sudah tersimpan akan dilewati.`;
      btn.disabled = false; btn.textContent = "Coba lagi"; $("rbCancel").disabled = false;
    }
  };
}
$("rsTpl").addEventListener("click", rsTemplate);
$("rsUpBtn").addEventListener("click", () => { $("rsUpFile").value = ""; $("rsUpFile").click(); });
$("rsUpFile").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) rsBulkFile(f); });


/* ================================================================== AKUISISI NEW CIF 3P + I (unit ATF, khusus Area Denpasar) */
let CIF_SEG = 5, CIF_KLS = "", CIF_CAB = "";
function renderCif(){
  const C = D.cif, box = $("cifBody");
  if (!C){ box.innerHTML = `<p class="note">Data Akuisisi New CIF belum diupload. Admin ATF mengupload lewat menu Update data.</p>`; return; }
  // seg: [NTB, Endbal Rp M, Target, %Acv, Gap, CIF Trx]; cab: [kode, kelas, nama, seg[], area]
  const S = C.seg, cabs = C.cab || [], kls = [...new Set(cabs.map(c => c[1]).filter(Boolean))].sort();
  const acv = s => s && s[2] ? s[0] / s[2] : null;
  const fM = v => (v || 0).toLocaleString("id-ID", {maximumFractionDigits:2});
  const sum = list => S.map((_, i) => list.reduce((t, c) => { const s = c[3][i]; return [t[0]+s[0], t[1]+s[1], t[2]+s[2], 0, t[4]+s[4], s[5]==null ? t[5] : (t[5]||0)+s[5]]; }, [0,0,0,0,0,null]));
  const sel = CIF_CAB && cabs.find(c => c[0] === CIF_CAB);
  if (CIF_CAB && !sel) CIF_CAB = "";
  const list = cabs.filter(c => !CIF_KLS || c[1] === CIF_KLS);
  const A = sel ? sel[3] : (!CIF_KLS && C.region) ? C.region : sum(list);
  const scope = sel ? `${sel[2]} (${sel[0]})` : CIF_KLS ? `Kelas ${CIF_KLS}, Region XI` : "Region XI";
  box.innerHTML = `
    <div class="filters cif-f">
      <label>Segmen <select id="cifSeg">${S.map((n, i) => `<option value="${i}" ${i===CIF_SEG?"selected":""}>${esc(n)}</option>`).join("")}</select></label>
      <label>Kelas cabang <select id="cifKls"><option value="">Semua</option>${kls.map(k => `<option ${k===CIF_KLS?"selected":""}>${esc(k)}</option>`).join("")}</select></label>
      <label class="cif-q">Cari cabang <input type="search" id="cifQ" list="cifList" placeholder="Ketik nama atau kode cabang" value="${sel ? esc(`${sel[2]} (${sel[0]})`) : ""}" autocomplete="off"></label>
      <datalist id="cifList">${cabs.map(c => `<option value="${esc(`${c[2]} (${c[0]})`)}">`).join("")}</datalist>
      ${sel ? `<button class="btn-sm" id="cifClr">Tampilkan semua cabang</button>` : ""}
      <span class="cif-scope">Menampilkan: <b>${esc(scope)}</b>, posisi ${esc(C.posisi || "–")}</span>
    </div>
    <div class="kpis cif-kpis">${S.map((nm, i) => { const s = A[i], p = acv(s); return `<button class="kpi cif-k${i===CIF_SEG?" on":""}" data-s="${i}">
      <div class="lbl">${esc(nm)}</div><div class="val">${fN(s[0])} <small>NTB</small></div>
      <div class="cmp">Target ${fN(Math.round(s[2]))}, capaian ${pctHtml(p)}<br>Gap ${fN(Math.round(s[4]))}, endbal Rp ${fM(s[1])} M${s[5]!=null?`<br>CIF trx ${fN(s[5])}`:""}</div>
      <div class="bar"><i style="width:${Math.min(100, Math.max(0, (p||0)*100))}%"></i></div></button>`; }).join("")}</div>
    ${sel ? (() => { const rk = [...cabs].map(c => ({k:c[0], p:acv(c[3][CIF_SEG])})).sort((a,b) => (b.p??-1) - (a.p??-1)).findIndex(r => r.k === sel[0]) + 1;
      return `<div class="panel cif-perf"><div class="panel-head"><h3>Performance ${esc(sel[2])}</h3><p>Kode ${esc(sel[0])}, kelas ${esc(sel[1]||"–")}, ${esc(title(sel[4]||""))}. Peringkat ${esc(S[CIF_SEG])}: <b>${rk} dari ${cabs.length}</b> cabang Region XI.</p></div>
      <div class="tbl-wrap"><table class="cif-tbl"><thead><tr><th>Segmen</th><th class="n">NTB</th><th class="n">CIF trx</th><th class="n">Target MtD</th><th class="n">% capaian</th><th class="n">Gap</th><th class="n">Endbal (Rp M)</th></tr></thead><tbody>
      ${S.map((nm, i) => { const s = sel[3][i]; return `<tr class="${i===S.length-1?"tot":""}"><td>${esc(nm)}</td><td class="n">${fN(s[0])}</td><td class="n">${s[5]==null?"–":fN(s[5])}</td><td class="n">${fN(Math.round(s[2]))}</td><td class="n">${pctHtml(acv(s))}</td><td class="n">${fN(Math.round(s[4]))}</td><td class="n">${fM(s[1])}</td></tr>`; }).join("")}</tbody></table></div></div>`; })() : ""}
    <div class="grid g2">
      <div class="panel"><div class="panel-head"><h3>Capaian per segmen</h3><p>NTB dibanding target MtD, ${esc(scope)}</p></div>
        <div class="cif-bars">${S.map((nm, i) => [nm, i]).filter(([nm]) => nm !== "Pebisnis Merchant").map(([nm, i]) => { const p = acv(A[i]); return `<div class="cif-row"><span>${esc(nm)}</span><div class="cif-track"><i class="${pctCls(p)}" style="width:${Math.min(100,(p||0)*100)}%"></i></div><b>${p==null?"–":fP(p)}</b></div>`; }).join("")}</div></div>
      <div class="panel"><div class="panel-head"><h3>Capaian per cabang: ${esc(S[CIF_SEG])}</h3><p>${CIF_KLS ? `Kelas ${esc(CIF_KLS)}, ` : ""}diurutkan dari capaian tertinggi${sel ? ". Cabang yang dicari ditandai" : ""}.</p></div>
        <div class="cif-bars cif-scroll" id="cifCabBars">${list.map(c => ({k:c[0], nm:c[2], p:acv(c[3][CIF_SEG])})).sort((a,b) => (b.p??-1) - (a.p??-1)).map(r => `<div class="cif-row${sel && r.k===sel[0]?" me":""}"><span title="${esc(r.nm)}">${esc(r.nm.replace(/^KCP? /,""))}</span><div class="cif-track"><i class="${pctCls(r.p)}" style="width:${Math.min(100,(r.p||0)*100)}%"></i></div><b>${r.p==null?"–":fP(r.p)}</b></div>`).join("")}</div></div>
    </div>
    <div class="panel"><div class="panel-head"><h3>Per cabang: ${esc(S[CIF_SEG])}</h3><p>${CIF_KLS ? `Kelas ${esc(CIF_KLS)}. ` : ""}Klik baris untuk melihat performance cabang. Endbal dalam Rp juta.</p></div><div id="tCif"></div></div>`;
  const go = () => { renderCif(); };
  box.querySelectorAll(".cif-k").forEach(b => b.onclick = () => { CIF_SEG = +b.dataset.s; go(); });
  $("cifSeg").onchange = e => { CIF_SEG = +e.target.value; go(); };
  $("cifKls").onchange = e => { CIF_KLS = e.target.value; go(); };
  const pick = v => { const m = String(v||"").match(/\((\d{5})\)\s*$/) || String(v||"").trim().match(/^(\d{5})$/);
    const q = String(v||"").trim().toLowerCase(); const c = m ? cabs.find(x => x[0] === m[1]) : cabs.find(x => x[2].toLowerCase() === q) || (q.length >= 3 ? cabs.filter(x => x[2].toLowerCase().includes(q))[0] : null);
    if (c){ CIF_CAB = c[0]; logAct("cari cabang CIF", `${c[0]} ${c[2]}`); go(); window.scrollTo({top:0, behavior:"smooth"}); } };
  $("cifQ").onchange = e => pick(e.target.value);
  $("cifQ").onkeydown = e => { if (e.key === "Enter") pick(e.target.value); };
  if ($("cifClr")) $("cifClr").onclick = () => { CIF_CAB = ""; go(); };
  const me = box.querySelector("#cifCabBars .me"); if (me) me.scrollIntoView({block:"center"});
  const rows = list.map(c => { const s = c[3][CIF_SEG]; return {kd:c[0], kl:c[1]||"–", nm:c[2], ar:title(c[4]||"").replace("Area ",""), n:s[0], t:s[2], p:acv(s), g:s[4], e:s[1], x:s[5]}; });
  const ind = cabs.length && cabs[0][3][CIF_SEG][5] != null;
  table($("tCif"), {csv:`akuisisi_new_cif_${S[CIF_SEG].toLowerCase().replace(/\s+/g,"_")}`, sort:"p", page:30, rows, rowKey:r => r.kd, onRow:k => { CIF_CAB = k; go(); window.scrollTo({top:0, behavior:"smooth"}); }, cols:[
    {k:"kd",l:"Kode"}, {k:"nm",l:"Cabang"}, {k:"ar",l:"Area"}, {k:"kl",l:"Kelas"}, {k:"n",l:"NTB",num:1,f:fN},
    ...(ind ? [{k:"x",l:"CIF trx",num:1,f:fN}] : []),
    {k:"t",l:"Target MtD",num:1,f:v=>fN(Math.round(v))}, {k:"p",l:"% capaian",num:1,f:pctHtml}, {k:"g",l:"Gap",num:1,f:v=>fN(Math.round(v))}, {k:"e",l:"Endbal (Rp M)",num:1,f:fM}]});
}

/* ================================================================== DASHBOARD USAK KOPRA (unit ATF) */
// rows: {n,t:'region|seg|sub|area|cab',k,s,a,L:[ureg,new,nonusak,nonelig,tot,usak,ideal,opt,freq,gtv,ebureg,uplift,ebusak,casa],tg,gap,km,gr,dl[],bb[],tr:[[tot,ureg]...],tk[]}
const KP = {view:"cab", area:"", cab:"", nsb:null, nf:{tier:"", pip:"", q:""}};
const KPI_ = (o, k) => o.L[KP_M.indexOf(k)] || 0;
const KP_M = ["ureg","new","nonusak","nonelig","tot","usak","ideal","opt","freq","gtv","ebureg","uplift","ebusak","casa"];
function kpSum(list){
  const o = {L:KP_M.map(() => 0), tg:0, gap:0, km:0, gr:0, dl:[], bb:[], tr:[], tk:[]};
  for (const r of list){
    r.L.forEach((v, i) => o.L[i] += v || 0); o.tg += r.tg || 0; o.gap += r.gap || 0; o.km += r.km || 0; o.gr += r.gr || 0;
    (r.dl||[]).forEach((v, i) => o.dl[i] = (o.dl[i] || 0) + (v || 0)); (r.bb||[]).forEach((v, i) => o.bb[i] = (o.bb[i] || 0) + (v || 0));
    (r.tr||[]).forEach((v, i) => { o.tr[i] = o.tr[i] || [0, 0]; o.tr[i][0] += v[0] || 0; o.tr[i][1] += v[1] || 0; });
    (r.tk||[]).forEach((v, i) => o.tk[i] = (o.tk[i] || 0) + (v || 0));
  }
  return o;
}
const kpName = nm => String(nm||"").replace(/^KCP?\s+/i, "");
function renderKopra(){
  const K = D.kopra, box = $("kopraBody");
  if (!K){ box.innerHTML = `<p class="note">Data Dashboard USAK Kopra belum diupload. Admin ATF mengupload lewat menu Update data (nama file mengandung kata "Kopra").</p>`; return; }
  const cabs = K.rows.filter(r => r.t === "cab"), areas = K.rows.filter(r => r.t === "area");
  const region = K.rows.find(r => r.t === "region") || kpSum(cabs);
  const sel = KP.cab && cabs.find(c => c.k === KP.cab); if (KP.cab && !sel) KP.cab = "";
  const list = cabs.filter(c => !KP.area || c.a === KP.area);
  const S = sel || (KP.area ? (areas.find(a => a.n.toUpperCase() === KP.area) || kpSum(list)) : region);
  const scope = sel ? `${title(sel.n)} (${sel.k})` : KP.area ? title(KP.area) : "Region XI";
  const g = k => KPI_(S, k), tgt = S.km || S.tg, ach = tgt ? g("tot") / tgt : null;
  const fJt = v => fN(Math.round(v || 0));
  const dl = (K.delta || []).map((l, i) => `${esc(l)}: <b class="${(S.dl[i]||0) >= 0 ? "up" : "down"}">${(S.dl[i]||0) >= 0 ? "+" : ""}${fN(S.dl[i]||0)}</b>`).join(" · ");
  box.innerHTML = `
    <div class="filters cif-f">
      <label>Area <select id="kpArea"><option value="">Region XI</option>${areas.map(a => `<option value="${esc(a.n.toUpperCase())}" ${a.n.toUpperCase()===KP.area?"selected":""}>${esc(title(a.n))}</option>`).join("")}</select></label>
      <label class="cif-q">Cari cabang <input type="search" id="kpQ" list="kpList" placeholder="Ketik nama atau kode cabang" value="${sel ? esc(`${title(sel.n)} (${sel.k})`) : ""}" autocomplete="off"></label>
      <datalist id="kpList">${cabs.map(c => `<option value="${esc(`${title(c.n)} (${c.k})`)}">`).join("")}</datalist>
      ${sel ? `<button class="btn-sm" id="kpClr">Tampilkan semua cabang</button>` : ""}
      <span class="cif-scope">Menampilkan: <b>${esc(scope)}</b>, posisi ${esc(K.posisi || "–")} (YtD)</span>
    </div>
    <div class="kpis kp-kpis">
      ${kpi("UREG", fN(g("ureg")), `New UREG ${fN(g("new"))}`)}
      ${kpi("Total USAK", fN(g("tot")), `${tgt ? `${pctHtml(ach)} dari komitmen ${fN(Math.round(tgt))}<br>Gap ${fN(Math.round(g("tot") - tgt))}` : "Komitmen belum ada"}`, "", ach)}
      ${kpi("USAK · Ideal · Optimal", `${fN(g("usak"))} <small>· ${fN(g("ideal"))} · ${fN(g("opt"))}</small>`, `USAK 1–79 trx, Ideal 80–199 trx, Optimal ≥200 trx`)}
      ${kpi("Non USAK", fN(g("nonusak")), `Eligible ${fN(g("nonelig"))}`)}
      ${kpi("Freq KOPRA", fN(g("freq")), `GTV ${fRp(g("gtv"))}`)}
      ${kpi("EB Giro UREG", fRp(g("ebureg")), `USAK ${fRp(g("ebusak"))}<br>CASA KOPRA ${fRp(g("casa"))}`)}
    </div>
    ${dl ? `<p class="note kp-delta">Perubahan Total USAK: ${dl}</p>` : ""}
    ${sel ? `<div class="panel"><div class="panel-head"><h3>${esc(title(sel.n))}</h3><p>Kode ${esc(sel.k)}, ${esc(title(sel.a))}, sales ${esc(sel.s || "–")}. Peringkat capaian komitmen: <b>${[...cabs].map(c => ({k:c.k, p:(c.km||c.tg) ? KPI_(c,"tot")/(c.km||c.tg) : -1})).sort((a,b) => b.p - a.p).findIndex(r => r.k === sel.k) + 1} dari ${cabs.length}</b> cabang.</p></div>
      <div class="btn-row"><button class="btn-sm pri" id="kpNsbCab">Lihat daftar nasabah ${esc(kpName(title(sel.n)))}</button></div></div>` : ""}
    <div class="grid g2">
      <div class="panel"><div class="panel-head"><h3>Tren Total USAK dan UREG</h3><p>Posisi YtD tiap bulan, ${esc(scope)}. Garis putus-putus: komitmen bulanan.</p></div><div class="chart"><div id="kpTrend" class="mc"></div></div></div>
      <div class="panel"><div class="panel-head"><h3>Sisa bahan baku Non USAK</h3><p>${esc(scope)}: nasabah UREG yang belum USAK, menurut status.</p></div>
        <div class="cif-bars">${(K.bb||[]).map((l, i) => [l, S.bb[i]||0]).filter(([l]) => l.toUpperCase() !== "TOTAL").map(([l, v], _, arr) => { const t = arr.reduce((a, x) => a + x[1], 0) || 1; return `<div class="cif-row"><span>${esc(l)}</span><div class="cif-track"><i class="pct-mid" style="width:${v/t*100}%"></i></div><b>${fN(v)}</b></div>`; }).join("") || `<p class="note">Tidak ada data bahan baku.</p>`}</div>
        ${K.rkap && !sel && !KP.area ? `<div class="panel-head" style="margin-top:18px"><h3>Target RKAP Region 11</h3><p>Dari sheet TARGET</p></div>
        <div class="tbl-wrap"><table class="cif-tbl"><thead><tr><th>Bulan</th><th class="n">Target UREG</th><th class="n">Target USAK</th></tr></thead><tbody>
        ${K.rkap.m.map((m, i) => `<tr><td>${esc(m)}</td><td class="n">${fN(K.rkap.ureg[i])}</td><td class="n">${fN(K.rkap.usak[i])}</td></tr>`).join("")}
        <tr class="tot"><td>Realisasi ${esc(K.posisi)}</td><td class="n">${fN(g("ureg"))} <small>(${pctHtml(K.rkap.ureg.at(-1) ? g("ureg")/K.rkap.ureg.at(-1) : null)})</small></td><td class="n">${fN(g("tot"))} <small>(${pctHtml(K.rkap.usak.at(-1) ? g("tot")/K.rkap.usak.at(-1) : null)})</small></td></tr></tbody></table></div>` : ""}
      </div>
    </div>
    <div class="panel"><div class="panel-head"><h3>Capaian komitmen USAK per cabang</h3><p>${KP.area ? esc(title(KP.area)) + ", " : ""}Total USAK dibanding komitmen ${esc(K.mon)}, diurutkan dari capaian tertinggi.</p></div>
      <div class="cif-bars cif-scroll" id="kpBars">${list.map(c => ({k:c.k, nm:c.n, p:(c.km||c.tg) ? KPI_(c,"tot")/(c.km||c.tg) : null})).sort((a,b) => (b.p??-1) - (a.p??-1)).map(r => `<div class="cif-row${sel && r.k===sel.k?" me":""}" data-k="${r.k}"><span title="${esc(r.nm)}">${esc(kpName(title(r.nm)))}</span><div class="cif-track"><i class="${pctCls(r.p)}" style="width:${Math.min(100,(r.p||0)*100)}%"></i></div><b>${r.p==null?"–":fP(r.p)}</b></div>`).join("")}</div></div>
    <div class="panel"><div class="panel-head"><h3>Rincian</h3><p>Pilih tampilan. Klik baris cabang untuk melihat performance-nya.</p></div>
      <div class="seg-tabs" role="tablist">${[["cab","Per cabang"],["seg","Per segmen"],["sales","Per sales"],["nsb","Daftar nasabah"]].map(([k,l]) => `<button role="tab" aria-selected="${KP.view===k}" class="${KP.view===k?"on":""}" data-kv="${k}">${l}</button>`).join("")}</div>
      <div id="kpTbl"></div></div>`;
  const ser = K.months.map((_, i) => S.tr[i] || [0, 0]);
  const labs = [...K.months, K.mon + "*"];
  const kom = labs.map(l => { const j = (K.km||[]).indexOf(l.replace("*","")); return j >= 0 ? (S.tk[j] || null) : null; });
  drawChart($("kpTrend"), {labels:labs, fmt:fN, series:[S_("Total USAK", [...ser.map(x => x[0]), g("tot")], C.s1), S_("UREG", [...ser.map(x => x[1]), g("ureg")], C.prev),
    ...(kom.some(v => v) ? [S_("Komitmen USAK", kom, C.s2, {type:"line", dash:1})] : [])]});
  const go = () => renderKopra();
  $("kpArea").onchange = e => { KP.area = e.target.value; KP.cab = ""; go(); };
  const pick = v => { const m = String(v||"").match(/\((\d{5})\)\s*$/) || String(v||"").trim().match(/^(\d{5})$/); const q = String(v||"").trim().toLowerCase();
    const c = m ? cabs.find(x => x.k === m[1]) : (q.length >= 3 ? cabs.find(x => x.n.toLowerCase().includes(q)) : null);
    if (c){ KP.cab = c.k; logAct("cari cabang Kopra", `${c.k} ${c.n}`); go(); window.scrollTo({top:0, behavior:"smooth"}); } };
  $("kpQ").onchange = e => pick(e.target.value); $("kpQ").onkeydown = e => { if (e.key === "Enter") pick(e.target.value); };
  if ($("kpClr")) $("kpClr").onclick = () => { KP.cab = ""; go(); };
  if ($("kpNsbCab")) $("kpNsbCab").onclick = () => { KP.view = "nsb"; go(); $("kpTbl").scrollIntoView({behavior:"smooth"}); };
  box.querySelectorAll("#kpBars [data-k]").forEach(r => r.onclick = () => { KP.cab = r.dataset.k; go(); window.scrollTo({top:0, behavior:"smooth"}); });
  box.querySelectorAll("[data-kv]").forEach(b => b.onclick = () => { KP.view = b.dataset.kv; go(); $("kpTbl").scrollIntoView({block:"nearest"}); });
  const me = box.querySelector("#kpBars .me"); if (me) me.scrollIntoView({block:"nearest"});
  const T = $("kpTbl");
  const metricCols = [{k:"ureg",l:"UREG",num:1,f:fN}, {k:"new",l:"New UREG",num:1,f:fN}, {k:"nonusak",l:"Non USAK",num:1,f:fN}, {k:"tot",l:"Total USAK",num:1,f:fN},
    {k:"usak",l:"USAK",num:1,f:fN}, {k:"ideal",l:"Ideal",num:1,f:fN}, {k:"opt",l:"Optimal",num:1,f:fN}, {k:"km",l:"Komitmen",num:1,f:fJt}, {k:"p",l:"% capaian",num:1,f:pctHtml},
    {k:"gap",l:"Gap",num:1,f:fJt}, ...(K.delta||[]).slice(0, 3).map((l, i) => ({k:"d"+i, l:"Δ " + esc(l), num:1, f:v => `<span class="${v>=0?"up":"down"}">${v>=0?"+":""}${fN(v)}</span>`})),
    {k:"freq",l:"Freq KOPRA",num:1,f:fN}, {k:"gtv",l:"GTV",num:1,f:fC}, {k:"ebureg",l:"EB Giro UREG",num:1,f:fC}];
  const flat = r => { const o = {}; KP_M.forEach(k => o[k] = KPI_(r, k)); const t = r.km || r.tg; Object.assign(o, {km:t, p:t ? o.tot/t : null, gap:t ? o.tot - t : 0});
    (r.dl||[]).forEach((v, i) => o["d"+i] = v); return o; };
  if (KP.view === "cab"){
    table(T, {csv:`usak_kopra_cabang_${K.posisi}`, sort:"p", page:30, rows:list.map(c => ({kd:c.k, nm:title(c.n), ar:title(c.a).replace("Area ",""), sl:c.s, ...flat(c)})),
      rowKey:r => r.kd, onRow:k => { KP.cab = k; go(); window.scrollTo({top:0, behavior:"smooth"}); }, freeze:2,
      cols:[{k:"kd",l:"Kode"}, {k:"nm",l:"Cabang"}, {k:"ar",l:"Area"}, {k:"sl",l:"Sales"}, ...metricCols]});
  } else if (KP.view === "seg"){
    const segs = K.rows.filter(r => ["region","seg","sub","area"].includes(r.t));
    table(T, {csv:`usak_kopra_segmen_${K.posisi}`, sort:null, page:60, search:false, rows:segs.map(r => ({nm:(r.t==="sub"?"  ↳ ":"") + title(r.n), tp:{region:"Region",seg:"Segmen",sub:"Sub segmen",area:"Area"}[r.t], ...flat(r)})),
      cols:[{k:"nm",l:"Segmen / area"}, {k:"tp",l:"Jenis"}, ...metricCols]});
  } else if (KP.view === "sales"){
    const by = {}; for (const c of list) (by[c.s || "(tanpa sales)"] = by[c.s || "(tanpa sales)"] || []).push(c);
    table(T, {csv:`usak_kopra_sales_${K.posisi}`, sort:"p", page:30, rows:Object.entries(by).map(([s, cs]) => ({sl:s, nc:cs.length, ...flat(kpSum(cs))})),
      cols:[{k:"sl",l:"Sales"}, {k:"nc",l:"Jumlah cabang",num:1,f:fN}, ...metricCols]});
  } else kpNasabah(T, sel, list);
}
async function kpNasabah(T, sel, list){
  if (!KP.nsb){ T.innerHTML = `<p class="note">Memuat daftar nasabah…</p>`;
    try { KP.nsb = await loadBox("kopra_nsb"); } catch(e){ T.innerHTML = `<p class="note bad">Daftar nasabah belum tersedia: ${esc(e.message)}</p>`; return; } }
  const N = KP.nsb, ci = Object.fromEntries(N.c.map((k, i) => [k, i])), L = N.l || {};
  const okCab = new Set((sel ? [sel] : list).map(c => c.k)), cnm = Object.fromEntries(D.kopra.rows.filter(r => r.t === "cab").map(r => [r.k, title(r.n)]));
  const rows0 = N.r.filter(r => okCab.has(r[ci.kc]));
  const tiers = [...new Set(rows0.map(r => r[ci.tier]).filter(Boolean))].sort(), pips = [...new Set(rows0.map(r => r[ci.pip]).filter(Boolean))].sort();
  const rows = rows0.filter(r => (!KP.nf.tier || r[ci.tier] === KP.nf.tier) && (!KP.nf.pip || r[ci.pip] === KP.nf.pip));
  T.innerHTML = `<div class="filters"><label>${esc(L.tier || "Tier")} <select id="kpnTier"><option value="">Semua</option>${tiers.map(t => `<option ${t===KP.nf.tier?"selected":""}>${esc(t)}</option>`).join("")}</select></label>
    <label>Status pipeline <select id="kpnPip"><option value="">Semua</option>${pips.map(t => `<option ${t===KP.nf.pip?"selected":""}>${esc(t)}</option>`).join("")}</select></label>
    <span class="cif-scope">${fN(rows.length)} nasabah${sel ? ` di ${esc(title(sel.n))}` : KP.area ? ` di ${esc(title(KP.area))}` : ""}</span></div><div id="kpnT"></div>`;
  $("kpnTier").onchange = e => { KP.nf.tier = e.target.value; kpNasabah(T, sel, list); };
  $("kpnPip").onchange = e => { KP.nf.pip = e.target.value; kpNasabah(T, sel, list); };
  logAct("lihat nasabah Kopra", sel ? sel.k : (KP.area || "Region XI"));
  table($("kpnT"), {csv:`nasabah_usak_kopra${sel ? "_" + sel.k : ""}`, sort:"fry", page:50, freeze:2,
    rows:rows.map(r => ({cif:r[ci.cif], nm:r[ci.nm], kc:r[ci.kc], cb:kpName(cnm[r[ci.kc]] || r[ci.kc]), sl:r[ci.sales], sg:r[ci.seg], db:r[ci.deb], sc:r[ci.sec], tr:r[ci.tier], op:r[ci.opt], el:r[ci.elig], pp:r[ci.pip],
      frm:r[ci.frm], fry:r[ci.fry], gty:r[ci.gty], cb2:r[ci.cbal], av:r[ci.avg]})),
    cols:[{k:"cif",l:"CIF"}, {k:"nm",l:"Nama nasabah"}, {k:"kc",l:"Kode"}, {k:"cb",l:"Cabang"}, {k:"sl",l:"Sales"}, {k:"sg",l:"Segmen"}, {k:"db",l:"Debitur"}, {k:"sc",l:"Sektor"},
      {k:"tr",l:esc(L.tier || "Tier")}, {k:"op",l:"Status USAK"}, {k:"el",l:"Non USAK eligible"}, {k:"pp",l:"Status pipeline"},
      {k:"frm",l:esc(L.frm || "Freq bulan ini"),num:1,f:fN}, {k:"fry",l:esc(L.fry || "Freq YtD"),num:1,f:fN}, {k:"gty",l:esc(L.gty || "GTV YtD"),num:1,f:fC},
      {k:"cb2",l:esc(L.cbal || "CBAL"),num:1,f:fC}, {k:"av",l:esc(L.avg || "AvgBal"),num:1,f:fC}]});
}

/* ================================================================== DASHBOARD GIRO NEW CIF (unit ATF) */
// cab: [kode, nama, area, kelas, BM, PIC wholesale, sales, jm[12], end[12], elig, belum, nonureg, tgt[12]]; sales: [nama, jm[12], end[12], elig]
const GR = {area:"", kls:"", cab:"", view:"cab", nsb:null, nf:{per:"mtd", flag:"", q:""}};
function renderGiro(){
  const G = D.giro, box = $("giroBody");
  if (!G){ box.innerHTML = `<p class="note">Data Dashboard Giro New CIF belum diupload. Admin ATF mengupload lewat menu Update data (nama file mengandung kata "Giro").</p>`; return; }
  const mi = G.mi, M = G.months, cabs = G.cab;
  const sel = GR.cab && cabs.find(c => c[0] === GR.cab); if (GR.cab && !sel) GR.cab = "";
  const list = cabs.filter(c => (!GR.area || c[2] === GR.area) && (!GR.kls || c[3] === GR.kls));
  const scopeList = sel ? [sel] : list;
  const scope = sel ? `${sel[1] || sel[0]} (${sel[0]})` : [GR.kls ? `Kelas ${GR.kls}` : "", GR.area ? title(GR.area) : "Region XI"].filter(Boolean).join(", ");

  const add = idx => { const o = Array(12).fill(0); scopeList.forEach(c => c[idx].forEach((v, j) => o[j] += v || 0)); return o; };
  const jm = add(7), en = add(8), tg = add(12);
  const mtd = jm[mi-1], tmtd = tg[mi-1], ytd = jm.slice(0, mi).reduce((a,b)=>a+b,0), tytd = tg.slice(0, mi).reduce((a,b)=>a+b,0);
  const belum = sum(scopeList, c => c[10]), nonureg = sum(scopeList, c => c[11]);
  const areas = [...new Set(cabs.map(c => c[2]).filter(Boolean))].sort(), klss = [...new Set(cabs.map(c => c[3]).filter(Boolean))].sort();
  const acvOf = c => c[12][mi-1] ? c[7][mi-1] / c[12][mi-1] : null;
  const fJt = v => (v/1e6).toLocaleString("id-ID", {maximumFractionDigits:1});
  box.innerHTML = `
    <div class="filters cif-f">
      <label>Area <select id="grArea"><option value="">Region XI</option>${areas.map(a => `<option value="${esc(a)}" ${a===GR.area?"selected":""}>${esc(title(a))}</option>`).join("")}</select></label>
      <label>Kelas cabang <select id="grKls"><option value="">Semua</option>${klss.map(k => `<option ${k===GR.kls?"selected":""}>${esc(k)}</option>`).join("")}</select></label>
      <label class="cif-q">Cari cabang <input type="search" id="grQ" list="grList" placeholder="Ketik nama atau kode cabang" value="${sel ? esc(`${sel[1]} (${sel[0]})`) : ""}" autocomplete="off"></label>
      <datalist id="grList">${cabs.map(c => `<option value="${esc(`${c[1] || c[0]} (${c[0]})`)}">`).join("")}</datalist>
      ${sel ? `<button class="btn-sm" id="grClr">Tampilkan semua cabang</button>` : ""}
      <span class="cif-scope">Menampilkan: <b>${esc(scope)}</b>, posisi ${esc(G.posisi || "–")}</span>
    </div>
    <div class="kpis kp-kpis">
      ${kpi(`J CIF MTD ${esc(M[mi-1])}`, fN(mtd), tmtd ? `${pctHtml(mtd/tmtd)} dari target ${fN(Math.round(tmtd))}<br>Gap ${fN(Math.round(mtd - tmtd))}` : "Target belum ada", "", tmtd ? mtd/tmtd : null)}
      ${kpi("J CIF YTD", fN(ytd), tytd ? `${pctHtml(ytd/tytd)} dari target YTD ${fN(Math.round(tytd))}<br>Gap ${fN(Math.round(ytd - tytd))}` : "", "", tytd ? ytd/tytd : null)}
      ${kpi("EndBal New CIF MTD", "Rp " + fJt(en[mi-1]) + " jt", `YTD Rp ${fJt(en.slice(0, mi).reduce((a,b)=>a+b,0))} jt`)}
      ${kpi("Belum setoran", fN(belum), `New CIF ${M[0].slice(-3)} yang belum ada saldo`)}
      ${kpi("Non UREG", fN(nonureg), "New CIF yang belum UREG Kopra")}
      ${kpi("Cabang", fN(scopeList.length), sel ? `Kelas ${esc(sel[3] || "–")}, sales ${esc(sel[6] || "–")}` : `${fN(scopeList.filter(c => (acvOf(c)||0) >= 1).length)} cabang capai target MTD`)}
    </div>
    ${sel ? `<div class="panel"><div class="panel-head"><h3>${esc(sel[1] || sel[0])}</h3><p>Kode ${esc(sel[0])}, ${esc(title(sel[2]))}, kelas ${esc(sel[3] || "–")}. Branch manager ${esc(sel[4] || "–")}, PIC wholesale ${esc(sel[5] || "–")}, sales ${esc(sel[6] || "–")}.
      Peringkat di kelas ${esc(sel[3] || "–")}: <b>${cabs.filter(c => c[3] === sel[3]).map(c => ({k:c[0], p:acvOf(c) ?? -1, n:c[7][mi-1]})).sort((a,b) => b.p - a.p || b.n - a.n).findIndex(r => r.k === sel[0]) + 1} dari ${cabs.filter(c => c[3] === sel[3]).length}</b>.</p></div>
      <div class="btn-row"><button class="btn-sm pri" id="grNsbCab">Lihat daftar nasabah ${esc(kpName(sel[1] || sel[0]))}</button></div></div>` : ""}
    <div class="grid g2">
      <div class="panel"><div class="panel-head"><h3>J CIF per bulan</h3><p>${esc(scope)}. Garis putus-putus: target bulanan.</p></div><div class="chart"><div id="grTrend" class="mc"></div></div></div>
      <div class="panel"><div class="panel-head"><h3>${esc(G.racing_title || "Racing")}</h3><p>Kategori, hadiah, dan pemenang program racing.</p></div>
        <div class="tbl-wrap"><table class="cif-tbl"><thead><tr><th>Kategori</th><th>Hadiah</th><th>Pemenang</th><th>PIC</th><th>Status</th></tr></thead><tbody>
        ${(G.racing||[]).map(r => `<tr class="${/^total/i.test(r[0])?"tot":""}"><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2]||"–")}</td><td>${esc(r[3]||"–")}</td><td>${esc(r[4]||"")}</td></tr>`).join("") || `<tr><td colspan="5" class="note">Tidak ada data racing</td></tr>`}</tbody></table></div></div>
    </div>
    <div class="panel"><div class="panel-head"><h3>Ranking cabang per kelas, MTD ${esc(M[mi-1])}</h3><p>${GR.area ? esc(title(GR.area)) + ". " : ""}Capaian J CIF MTD terhadap target. Klik cabang untuk melihat rinciannya.</p></div>
      <div class="gr-rank">${klss.filter(k => !GR.kls || k === GR.kls).map(k => { const rs = cabs.filter(c => c[3] === k && (!GR.area || c[2] === GR.area)).map(c => ({k:c[0], nm:c[1] || c[0], n:c[7][mi-1], p:acvOf(c)})).sort((a,b) => (b.p??-1) - (a.p??-1) || b.n - a.n);
        return `<div class="gr-col"><h4>Kelas ${esc(k)} <small>${rs.length} cabang</small></h4><ol>${rs.map(r => `<li class="${sel && r.k===sel[0]?"me":""}" data-k="${r.k}"><span title="${esc(r.nm)}">${esc(kpName(r.nm))}</span><b>${fN(r.n)}</b><em class="${pctCls(r.p)}">${r.p==null?"–":fP(r.p)}</em></li>`).join("")}</ol></div>`; }).join("")}</div></div>
    <div class="panel"><div class="panel-head"><h3>Rincian</h3><p>Pilih tampilan. Klik baris cabang untuk melihat performance-nya.</p></div>
      <div class="seg-tabs" role="tablist">${[["cab","Per cabang"],["sales","Per sales TB SVI"],["nsb","Daftar nasabah"]].map(([k,l]) => `<button role="tab" aria-selected="${GR.view===k}" class="${GR.view===k?"on":""}" data-gv="${k}">${l}</button>`).join("")}</div>
      <div id="grTbl"></div></div>`;
  drawChart($("grTrend"), {labels:M.map(m => m.slice(0, 3)), fmt:fN, series:[S_("J CIF", jm.map((v, i) => i < mi ? v : null), C.s1), S_("Target", tg.map(v => Math.round(v*10)/10), C.s2, {type:"line", dash:1})]});
  const go = () => renderGiro();
  $("grArea").onchange = e => { GR.area = e.target.value; GR.cab = ""; go(); };
  $("grKls").onchange = e => { GR.kls = e.target.value; GR.cab = ""; go(); };
  const pick = v => { const m = String(v||"").match(/\((\d{5})\)\s*$/) || String(v||"").trim().match(/^(\d{5})$/); const q = String(v||"").trim().toLowerCase();
    const c = m ? cabs.find(x => x[0] === m[1]) : (q.length >= 3 ? cabs.find(x => String(x[1]).toLowerCase().includes(q)) : null);
    if (c){ GR.cab = c[0]; logAct("cari cabang Giro", `${c[0]} ${c[1]}`); go(); window.scrollTo({top:0, behavior:"smooth"}); } };
  $("grQ").onchange = e => pick(e.target.value); $("grQ").onkeydown = e => { if (e.key === "Enter") pick(e.target.value); };
  if ($("grClr")) $("grClr").onclick = () => { GR.cab = ""; go(); };
  if ($("grNsbCab")) $("grNsbCab").onclick = () => { GR.view = "nsb"; go(); $("grTbl").scrollIntoView({behavior:"smooth"}); };
  box.querySelectorAll(".gr-rank [data-k]").forEach(r => r.onclick = () => { GR.cab = r.dataset.k; go(); window.scrollTo({top:0, behavior:"smooth"}); });
  box.querySelectorAll("[data-gv]").forEach(b => b.onclick = () => { GR.view = b.dataset.gv; go(); $("grTbl").scrollIntoView({block:"nearest"}); });
  const T = $("grTbl");
  if (GR.view === "cab"){
    table(T, {csv:`giro_new_cif_cabang_${G.posisi}`, sort:"p", page:30, freeze:2, rowKey:r => r.kd, onRow:k => { GR.cab = k; go(); window.scrollTo({top:0, behavior:"smooth"}); },
      rows:list.map(c => { const y = c[7].slice(0, mi).reduce((a,b)=>a+b,0), ty = c[12].slice(0, mi).reduce((a,b)=>a+b,0);
        return {kd:c[0], nm:c[1] || c[0], ar:title(c[2]).replace("Area ",""), kl:c[3], bm:c[4], pic:c[5], sl:c[6], m:c[7][mi-1], t:c[12][mi-1], p:acvOf(c), g:c[7][mi-1] - c[12][mi-1],
          y, ty, py:ty ? y/ty : null, e:c[8][mi-1], b:c[10], nu:c[11]}; }),
      cols:[{k:"kd",l:"Kode"}, {k:"nm",l:"Cabang"}, {k:"ar",l:"Area"}, {k:"kl",l:"Kelas"}, {k:"m",l:"J CIF MTD",num:1,f:fN}, {k:"t",l:"Target MTD",num:1,f:v=>fN(Math.round(v))},
        {k:"p",l:"Acv MTD",num:1,f:pctHtml}, {k:"g",l:"Gap",num:1,f:v=>fN(Math.round(v))}, {k:"y",l:"J CIF YTD",num:1,f:fN}, {k:"ty",l:"Target YTD",num:1,f:v=>fN(Math.round(v))},
        {k:"py",l:"Acv YTD",num:1,f:pctHtml}, {k:"e",l:"EndBal MTD (Rp jt)",num:1,f:fJt}, {k:"b",l:"Belum setoran",num:1,f:fN}, {k:"nu",l:"Non UREG",num:1,f:fN},
        {k:"sl",l:"Sales"}, {k:"bm",l:"Branch manager"}, {k:"pic",l:"PIC wholesale"}]});
  } else if (GR.view === "sales"){
    const okSales = new Set(scopeList.map(c => c[6]));
    const rows = (sel || GR.area || GR.kls ? G.sales.filter(s => okSales.has(s[0])) : G.sales).map(s => {
      const o = {sl:s[0], m:s[1][mi-1], y:s[1].slice(0, mi).reduce((a,b)=>a+b,0), e:s[2][mi-1]}; M.slice(0, mi).forEach((_, i) => o["m"+i] = s[1][i]); return o; });
    table(T, {csv:`giro_new_cif_sales_${G.posisi}`, sort:"m", page:30, search:false, rows,
      cols:[{k:"sl",l:"Sales TB SVI"}, ...M.slice(0, mi).map((m, i) => ({k:"m"+i, l:m.slice(0, 3), num:1, f:fN})), {k:"y",l:"YTD",num:1,f:fN}, {k:"e",l:"EndBal MTD (Rp jt)",num:1,f:fJt}],
      foot:r => ["Total", ...M.slice(0, mi).map((_, i) => fN(sum(r, x => x["m"+i]))), fN(sum(r, x => x.y)), fJt(sum(r, x => x.e))]});
  } else grNasabah(T, sel, scopeList);
}
async function grNasabah(T, sel, scopeList){
  if (!GR.nsb){ T.innerHTML = `<p class="note">Memuat daftar nasabah…</p>`;
    try { GR.nsb = await loadBox("giro_nsb"); } catch(e){ T.innerHTML = `<p class="note bad">Daftar nasabah belum tersedia: ${esc(e.message)}</p>`; return; } }
  const G = D.giro, N = GR.nsb, ci = Object.fromEntries(N.c.map((k, i) => [k, i])), mi = G.mi;
  const ok = new Set(scopeList.map(c => c[0]));
  const rows = N.r.filter(r => ok.has(r[ci.kc]) && (GR.nf.per === "ytd" || (GR.nf.per === "mtd" ? r[ci.mi] === mi : r[ci.mi] === +GR.nf.per))
    && (!GR.nf.flag || (GR.nf.flag === "belum" ? r[ci.belum] : GR.nf.flag === "nonureg" ? String(r[ci.ureg]).toUpperCase() === "NON UREG" : !r[ci.elig])));
  const cname = Object.fromEntries(G.cab.map(c => [c[0], c[1]]));
  T.innerHTML = `<div class="filters"><label>Periode <select id="grnPer"><option value="mtd" ${GR.nf.per==="mtd"?"selected":""}>MTD ${esc(G.months[mi-1])}</option><option value="ytd" ${GR.nf.per==="ytd"?"selected":""}>YTD</option>${G.months.slice(0, mi).map((m, i) => `<option value="${i+1}" ${GR.nf.per===String(i+1)?"selected":""}>${esc(m)}</option>`).join("")}</select></label>
    <label>Tampilkan <select id="grnFlag"><option value="">Semua New CIF</option><option value="belum" ${GR.nf.flag==="belum"?"selected":""}>Belum setoran</option><option value="nonureg" ${GR.nf.flag==="nonureg"?"selected":""}>Non UREG</option><option value="nonelig" ${GR.nf.flag==="nonelig"?"selected":""}>Tidak eligible racing</option></select></label>
    <span class="cif-scope">${fN(rows.length)} nasabah${sel ? ` di ${esc(sel[1] || sel[0])}` : ""}</span></div><div id="grnT"></div>`;
  $("grnPer").onchange = e => { GR.nf.per = e.target.value; grNasabah(T, sel, scopeList); };
  $("grnFlag").onchange = e => { GR.nf.flag = e.target.value; grNasabah(T, sel, scopeList); };
  logAct("lihat nasabah Giro", sel ? sel[0] : (GR.area || "Region XI"));
  table($("grnT"), {csv:`nasabah_giro_new_cif${sel ? "_" + sel[0] : ""}`, sort:"e", page:50, freeze:2,
    rows:rows.map(r => ({cif:r[ci.cif], nm:r[ci.nm], bl:G.months[r[ci.mi]-1] || "", kc:r[ci.kc], cb:kpName(cname[r[ci.kc]] || r[ci.kc]), sl:r[ci.sales], sg:r[ci.seg], kp:r[ci.kop],
      ur:r[ci.ureg], bs:r[ci.belum] ? "Belum setoran" : "", s1:r[ci.s1], el:r[ci.elig] ? "Eligible" : "Tidak", st:r[ci.st], e:r[ci.end], a:r[ci.avg], tr:r[ci.tier]})),
    cols:[{k:"cif",l:"CIF"}, {k:"nm",l:"Nama nasabah"}, {k:"bl",l:"Bulan buka"}, {k:"kc",l:"Kode"}, {k:"cb",l:"Cabang"}, {k:"sl",l:"Sales"}, {k:"sg",l:"Segmen"}, {k:"kp",l:"Kopra"},
      {k:"ur",l:"UREG"}, {k:"bs",l:"Setoran"}, {k:"s1",l:"Setoran ≥1 jt"}, {k:"el",l:"Racing"}, {k:"st",l:"Status rekening"}, {k:"tr",l:"Tier USAK"},
      {k:"e",l:`EndBal ${esc(G.posisi)}`,num:1,f:fC}, {k:"a",l:"AvgBal",num:1,f:fC}]});
}

/* ================================================================== UPDATE DATA (admin) */
const UP_JENIS = [
  // [kode, nama, kata kunci yang ditampilkan, wajib, pengenal nama file]
  ["atm","ATM & CRM","ATM",1, n => n.includes("ATM") && !/LVM|MERCHANT|WPR|USAK|DUTA|SENATOR|AKUISISI EDC/.test(n)],
  ["merchant","Merchant e-Channel","Merchant",1, n => n.includes("MERCHANT") && !/LVM|USAK|DUTA|SENATOR|AKUISISI EDC/.test(n)],
  ["lvm","Livin' Merchant","LVM",1, n => n.includes("LVM") && !/USAK|DUTA|SENATOR|AKUISISI EDC/.test(n)],
  ["wpr","WPR","WPR",0, n => n.includes("WPR") && !/USAK|DUTA|SENATOR|AKUISISI EDC/.test(n)],
  ["duta","GMM Duta Transaksi","Duta",0, n => n.includes("DUTA")],
  ["usak","GMM USAK Livin' Merchant","USAK",0, n => n.includes("USAK") && !/DUTA|KOPRA|GIRO/.test(n)],
  ["senator","Monitoring Senator","Senator",0, n => n.includes("SENATOR")],
  ["akuisisi","Akuisisi EDC","Akuisisi EDC",0, n => n.includes("AKUISISI EDC")],
  ["klik","Experience KLIK Livin' Food","KLIK",0, n => /(^|[^A-Z])KLIK([^A-Z]|$)/.test(n)],
  ["cif","Akuisisi New CIF 3P + I (ATF)","CIF",0, n => /(^|[^A-Z])CIF([^A-Z]|$)/.test(n) && !/KOPRA|GIRO/.test(n)],
  ["kopra","Dashboard USAK Kopra (ATF)","Kopra",0, n => n.includes("KOPRA")],
  ["giro","Dashboard Giro New CIF (ATF)","Giro",0, n => n.includes("GIRO") && !n.includes("KOPRA")]];
const UPJ = Object.fromEntries(UP_JENIS.map(j => [j[0], j]));
UPJ.mapp = ["mapp","Merchant Application (langsung tampil di Outbranch & Branch Manager)","Aplikasi Merchant",0, () => false];
const isMappFile = n => /APLIKASI/.test(n) && /MERCHANT/.test(n);
const upDetect = name => { const n = name.toUpperCase(); if (isMappFile(n)) return isAdm() ? "mapp" : ""; const hit = UP_JENIS.filter(j => j[4](n)); const k = hit.length === 1 ? hit[0][0] : hit.length > 1 ? "ganda" : ""; return k && k !== "ganda" && !upJenisOk(k) ? "" : k; };
const fMB = b => (b/1048576).toLocaleString("id-ID", {maximumFractionDigits:1}) + " MB";
const UP = {files:[], rows:null, timer:null, busy:false};
const UP_CHUNK = 45 * 1048576;
const UP_ST = {menunggu:["mid","Menunggu diolah"], diproses:["mid","Sedang diolah"], aktif:["good","Aktif dipakai"], diganti:["off","Diganti file baru"], gagal:["bad","Gagal"], dibatalkan:["off","Dibatalkan"], mengupload:["mid","Mengupload"]};

function upPut(path, blob, onProg){
  return new Promise((res, rej) => {
    const go = retry => {
      const x = new XMLHttpRequest();
      x.open("POST", `${SBU}/storage/v1/object/data-upload/${path}`);
      x.setRequestHeader("apikey", CFG.supabaseAnonKey);
      x.setRequestHeader("Authorization", "Bearer " + SESSION.access_token);
      x.setRequestHeader("x-upsert", "true");
      x.setRequestHeader("Content-Type", "application/octet-stream");
      x.upload.onprogress = e => e.lengthComputable && onProg(e.loaded);
      x.onload = async () => {
        if (x.status >= 200 && x.status < 300) return res();
        if ((x.status === 401 || x.status === 400 && /jwt|token/i.test(x.responseText)) && retry){ try { await refreshSession(SESSION.refresh_token); return go(false); } catch(e){} }
        let m = x.responseText; try { const j = JSON.parse(m); m = j.message || j.error || m; } catch(e){}
        rej(new Error(/bucket not found/i.test(m) ? "Penyimpanan upload belum dibuat. Jalankan supabase_upload.sql di Supabase." : /row-level|policy|unauthorized/i.test(m) ? "Akun ini tidak diizinkan mengupload (khusus admin aktif)." : `HTTP ${x.status}: ${m}`));
      };
      x.onerror = () => rej(new Error("Koneksi terputus saat mengupload. Coba lagi."));
      x.send(blob);
    };
    freshSession().then(() => go(true), rej);
  });
}
function upRenderList(){
  const L = UP.files;
  $("upGo").hidden = !L.some(f => f.jenis && UPJ[f.jenis] && f.st === "siap");
  $("upGo").disabled = UP.busy;
  $("upList").innerHTML = L.length ? `<table class="up-tbl"><thead><tr><th>File</th><th>Jenis data</th><th class="n">Ukuran</th><th>Status</th></tr></thead><tbody>${L.map((f,i) => `
    <tr><td><b>${esc(f.file.name)}</b></td>
      <td>${f.jenis && UPJ[f.jenis] ? esc(UPJ[f.jenis][1]) : `<span class="bad">${f.jenis === "ganda" ? "Nama file cocok untuk lebih dari satu jenis" : "Jenis tidak dikenali dari nama file"}</span>`}</td>
      <td class="n">${fMB(f.file.size)}</td>
      <td>${f.st === "upload" ? `<div class="up-bar"><i style="width:${(f.p*100).toFixed(0)}%"></i></div><small>${(f.p*100).toFixed(0)}%</small>`
        : f.st === "ok" ? `<span class="tag good">${f.okMsg ? esc(f.okMsg) : "Terupload, menunggu diolah"}</span>` : f.st === "err" ? `<span class="tag bad" title="${esc(f.err)}">Gagal</span> <small class="bad">${esc(f.err)}</small>`
        : f.jenis && UPJ[f.jenis] ? `<span class="tag mid">Siap diupload</span> <button class="kc-dl up-rm" data-rm="${i}">Hapus</button>` : `<button class="kc-dl up-rm" data-rm="${i}">Hapus</button>`}</td></tr>`).join("")}</tbody></table>` : "";
  $("upList").querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { UP.files.splice(+b.dataset.rm, 1); upRenderList(); });
  const bad = L.filter(f => !(f.jenis && UPJ[f.jenis]) && f.st === "siap").length;
  $("upMsg").textContent = bad ? `${bad} file belum dikenali. Ubah nama file agar mengandung kata kunci jenis datanya (lihat tabel di bawah), lalu pilih ulang.` : "";
}
function upAdd(list){
  for (const file of list){
    if (!/\.xls[xmb]?$/i.test(file.name)){ continue; }
    UP.files = UP.files.filter(f => f.file.name !== file.name || f.st !== "siap");
    UP.files.push({file, jenis:upDetect(file.name), st:"siap", p:0});
  }
  const per = {}; for (const f of UP.files.filter(f => f.st === "siap" && UPJ[f.jenis])) (per[f.jenis] || (per[f.jenis] = [])).push(f);
  upRenderList();
  const dup = Object.entries(per).filter(([,v]) => v.length > 1).map(([k]) => UPJ[k][1]);
  if (dup.length) $("upMsg").textContent = `Ada lebih dari satu file untuk ${dup.join(", ")}. Yang dipakai dashboard adalah file yang terakhir diupload.`;
}
async function upGo(){
  if (UP.busy) return; UP.busy = true; upRenderList();
  let ok = 0, fail = 0, okMapp = 0;
  for (const f of UP.files.filter(f => f.st === "siap" && UPJ[f.jenis])){
    f.st = "upload"; f.p = 0; upRenderList();
    if (f.jenis === "mapp") {
      try { const n = await mappImport(f.file, p => { f.p = p; upRenderList(); }); f.st = "ok"; f.okMsg = `${fN(n)} aplikasi tampil di menu Merchant Application`; okMapp++; logAct("upload data", `Merchant Application: ${f.file.name} (${n} aplikasi)`); }
      catch(e){ f.st = "err"; f.err = /mapp_ganti|function|42883|PGRST202/.test(e.message + (e.code || "")) ? "Fitur Merchant Application belum aktif di server." : e.message; fail++; }
      upRenderList(); continue;
    }
    const path = `${f.jenis}/${Date.now()}-${Math.random().toString(36).slice(2,8)}`, n = Math.max(1, Math.ceil(f.file.size / UP_CHUNK));
    try {
      for (let i=0;i<n;i++){
        const blob = f.file.slice(i*UP_CHUNK, Math.min(f.file.size, (i+1)*UP_CHUNK));
        await upPut(`${path}/part-${String(i).padStart(3,"0")}`, blob, done => { f.p = (i*UP_CHUNK + done) / f.file.size; upRenderList(); });
      }
      await sb("/rest/v1/data_uploads", {method:"POST", headers:{Prefer:"return=minimal"}, body:{jenis:f.jenis, nama_file:f.file.name, ukuran:f.file.size, bagian:n, path, status:"menunggu"}});
      f.st = "ok"; ok++; logAct("upload data", `${UPJ[f.jenis][1]}: ${f.file.name}`);
    } catch(e){ f.st = "err"; f.err = /relation|does not exist|42P01|PGRST/.test(e.message+(e.code||"")) ? "Tabel upload belum dibuat. Jalankan supabase_upload.sql di Supabase." : e.message; fail++; }
    upRenderList();
  }
  UP.busy = false; upRenderList();
  $("upMsg").textContent = [okMapp ? "Merchant Application sudah diperbarui dan langsung tampil di aplikasi Outbranch & Branch Manager." : "",
    ok ? `${ok} file terupload${fail?`, ${fail} gagal`:""}. GitHub akan mengolahnya otomatis; pantau statusnya di Riwayat upload.` : fail ? "Upload gagal. Lihat keterangan pada tiap file." : ""].filter(Boolean).join(" ");
  upLoad();
}
/* ---- Merchant Application: file Daftar Aplikasi Merchant dibaca di browser, lalu menggantikan data lama (tabel merchant_app) */
async function xlsxRows(file){
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer);
  let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("File bukan Excel .xlsx yang valid.");
  const cnt = dv.getUint16(e + 10, true); let o = dv.getUint32(e + 16, true); const ent = {};
  for (let i = 0; i < cnt; i++){
    const m = dv.getUint16(o + 10, true), cs = dv.getUint32(o + 20, true), nl = dv.getUint16(o + 28, true), xl = dv.getUint16(o + 30, true), cl = dv.getUint16(o + 32, true), lo = dv.getUint32(o + 42, true);
    ent[new TextDecoder().decode(buf.subarray(o + 46, o + 46 + nl))] = {m, cs, lo}; o += 46 + nl + xl + cl;
  }
  const read = async name => { const z = ent[name]; if (!z) return null;
    const st = z.lo + 30 + dv.getUint16(z.lo + 26, true) + dv.getUint16(z.lo + 28, true), d = buf.subarray(st, st + z.cs);
    const u8 = z.m === 0 ? d : new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    return new DOMParser().parseFromString(new TextDecoder().decode(u8), "application/xml"); };
  const ss = await read("xl/sharedStrings.xml"), S = ss ? [...ss.getElementsByTagName("si")].map(si => [...si.getElementsByTagName("t")].map(t => t.textContent).join("")) : [];
  const wbx = await read("xl/workbook.xml"), rel = await read("xl/_rels/workbook.xml.rels");
  let sheet = "xl/worksheets/sheet1.xml";
  try { const rid = wbx.getElementsByTagName("sheet")[0].getAttribute("r:id"); const t = [...rel.getElementsByTagName("Relationship")].find(r => r.getAttribute("Id") === rid).getAttribute("Target"); sheet = "xl/" + t.replace(/^\/?(xl\/)?/, ""); } catch(err){}
  const sx = await read(sheet); if (!sx) throw new Error("Sheet pertama tidak ditemukan di file.");
  const col = r => { let n = 0; for (const ch of r.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  return [...sx.getElementsByTagName("row")].map(row => { const a = [];
    for (const c of row.getElementsByTagName("c")){
      const t = c.getAttribute("t"), v = c.getElementsByTagName("v")[0], is = c.getElementsByTagName("is")[0];
      a[col(c.getAttribute("r"))] = t === "s" ? S[+v.textContent] : t === "inlineStr" ? (is ? is.textContent : "") : t === "str" || t === "b" ? (v ? v.textContent : "") : v ? +v.textContent : null;
    }
    return a; });
}
async function mappImport(file, prog){
  prog(0.1);
  const R = await xlsxRows(file), H = (R[0] || []).map(h => String(h == null ? "" : h).replace(/\s+/g, " ").trim());
  const ix = re => H.findIndex(h => re.test(h));
  const iSeq = ix(/^Apply Sequence/i), iNm = ix(/^Nama Merchant$/i);
  if (iSeq < 0 || iNm < 0) throw new Error("Kolom Apply Sequence No. dan Nama Merchant tidak ditemukan. Pastikan file Daftar Aplikasi Merchant.");
  const isTgl = h => /date|tgl/i.test(h);
  const tgl = v => { if (v == null || v === "") return ""; if (typeof v === "number") { const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 19) + "+08:00"; } return String(v); };
  const txt = v => v == null ? "" : typeof v === "number" ? (Number.isInteger(v) ? String(v) : String(v)) : String(v).trim();
  const lbl = h => h.replace(/^EDC\s+/i, "");          // tanpa menyebut produk
  const rows = [], seen = new Set();
  for (const r of R.slice(1)){
    const seq = txt(r[iSeq]); if (!/^\d+$/.test(seq) || seen.has(seq)) continue; seen.add(seq);
    const d = {}; H.forEach((h, j) => { if (!h) return; const v = isTgl(h) ? tgl(r[j]) : txt(r[j]); if (v !== "") d[lbl(h)] = v; });
    const g = re => { const j = ix(re); return j < 0 ? "" : txt(r[j]); };
    rows.push({seq, nama:txt(r[iNm]), mid:g(/^MID$/i), status:g(/^Status$/i), approval:g(/^Approval Status$/i), segment:g(/^Segment$/i), channel:g(/^Acquisition Channel$/i), register_at:(() => { const j = ix(/^Register Date$/i); return j < 0 ? "" : tgl(r[j]); })(), d});
  }
  if (!rows.length) throw new Error("Tidak ada baris aplikasi yang terbaca di file.");
  prog(0.6);
  const n = await sb("/rest/v1/rpc/mapp_ganti", {method:"POST", body:{rows, nama_file:file.name.slice(0, 200)}});
  prog(1);
  return n;
}
async function upLoad(){
  try { UP.rows = await sb("/rest/v1/data_uploads?select=*&order=created_at.desc&limit=200") || []; UP.err = ""; }
  catch(e){ UP.rows = UP.rows || []; UP.err = /relation|does not exist|42P01|PGRST/.test(e.message+(e.code||"")) ? "Tabel upload belum dibuat. Admin perlu menjalankan supabase_upload.sql di Supabase." : e.message; }
  if (TAB === "upload") upRenderTables();
}
function upRenderTables(){
  const R = UP.rows || [];
  $("upCurP").textContent = UP.err || "File terakhir per jenis data. Yang bertanda wajib harus sudah pernah diupload agar data bisa diolah.";
  const cur = j => R.find(r => r.jenis === j && ["menunggu","diproses"].includes(r.status)) || R.find(r => r.jenis === j && r.status === "aktif");
  const st = s => { const [c,t] = UP_ST[s] || ["off", s]; return `<span class="tag ${c==="off"?"":c}">${t}</span>`; };
  $("upCur").innerHTML = `<table class="up-tbl"><thead><tr><th>Jenis data</th><th>Kata kunci nama file</th><th>File</th><th>Diupload</th><th>Status</th></tr></thead><tbody>${UP_JENIS.filter(j => upJenisOk(j[0])).map(([k,nm,kw,w]) => { const r = cur(k), src = (D.sources||{})[k === "merchant" ? "edc" : k];
    return `<tr><td><b>${esc(nm)}</b>${w?` <small class="tag mid">wajib</small>`:""}</td><td><code>${esc(kw)}</code></td>
      <td>${r ? esc(r.nama_file) + ` <small class="muted">${fMB(r.ukuran)}</small>` : src ? `${esc(src)} <small class="muted">(dari update lewat laptop)</small>` : `<span class="muted">Belum ada</span>`}</td>
      <td>${r ? `${esc(r.uploaded_by_nama||"–")}<br><small class="muted">${esc(rsTime(r.created_at))}</small>` : "–"}</td>
      <td>${r ? st(r.status) : src ? `<span class="tag">Perlu diupload sekali</span>` : "–"}</td></tr>`; }).join("")}</tbody></table>`;
  table($("upHist"), {csv:"riwayat_upload_data", sort:"at", page:15, rows:R.map(r => ({id:r.id, at:r.created_at, j:(UPJ[r.jenis]||[,r.jenis])[1], f:r.nama_file, uk:r.ukuran, by:r.uploaded_by_nama||"–", s:r.status, ps:r.pesan||"", pr:r.processed_at})),
    rowKey:x => String(x.id), onRow:id => { const r = R.find(x => String(x.id) === id); if (r && r.status === "menunggu" && confirm(`Batalkan upload ${r.nama_file}? File ini tidak akan diolah.`))
      sb(`/rest/v1/data_uploads?id=eq.${r.id}`, {method:"PATCH", body:{status:"dibatalkan"}}).then(upLoad).catch(e => alert("Gagal membatalkan: " + e.message)); }, cols:[
    {k:"at",l:"Waktu upload",f:rsTime}, {k:"j",l:"Jenis"}, {k:"f",l:"File",f:v=>`<span class="up-msg" title="${esc(v)}">${esc(v)}</span>`}, {k:"uk",l:"Ukuran",num:1,f:fMB}, {k:"by",l:"Oleh"},
    {k:"s",l:"Status",f:(v,x)=>st(v)},
    {k:"ps",l:"Keterangan",f:v=>v?`<span class="up-msg" title="${esc(v)}">${esc(v.split("\n")[0])}</span>`:"–"}, {k:"pr",l:"Selesai diolah",f:v=>v?rsTime(v):"–"}]});
}
function renderUpload(){
  if (!isAdm() && !isAtf()){ goTab(USER.atf ? "cif" : "ringkasan"); return; }
  upRenderList();
  if (UP.rows) upRenderTables();
  upLoad();
  clearInterval(UP.timer);
  UP.timer = setInterval(() => { if (TAB === "upload" && !document.hidden) upLoad(); else if (TAB !== "upload") clearInterval(UP.timer); }, 30000);
}
$("upFile").addEventListener("change", e => { upAdd([...e.target.files]); e.target.value = ""; });
$("upGo").addEventListener("click", upGo);
["dragenter","dragover"].forEach(ev => $("upDrop").addEventListener(ev, e => { e.preventDefault(); $("upDrop").classList.add("on"); }));
["dragleave","drop"].forEach(ev => $("upDrop").addEventListener(ev, e => { e.preventDefault(); $("upDrop").classList.remove("on"); }));
$("upDrop").addEventListener("drop", e => upAdd([...e.dataTransfer.files]));
window.addEventListener("beforeunload", e => { if (UP.busy){ e.preventDefault(); e.returnValue = ""; } });

/* ------------------------------------------------------------------ Log aktivitas (khusus admin) */
const AL_AKSI = {"login":"Login", "lanjut sesi":"Buka ulang (sesi tersimpan)", "logout":"Logout", "buka halaman":"Buka halaman",
  "unduh":"Unduh file", "salin":"Salin teks", "reason":"Input reason", "upload data":"Upload data", "rekap usak":"Simpan rekap USAK", "aktivitas outbranch":"Aktivitas Outbranch", "ubah password":"Ubah password"};
const AL_PERAN = ROLE_LBL;
const AL = {rows:null, key:"", err:"", busy:false};
const alWita = v => new Date(v).toLocaleString("id-ID", {timeZone:"Asia/Makassar", day:"2-digit", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit", second:"2-digit"});
const alDay = v => new Date(v).toLocaleDateString("sv-SE", {timeZone:"Asia/Makassar"});      // 2026-11-30
function alRange(){
  const per = $("alPer").value, day = 864e5;
  const t0 = new Date(); t0.setHours(0,0,0,0);
  if (per === "c"){
    const f = $("alFrom").value, t = $("alTo").value;
    const a = f ? new Date(f + "T00:00:00") : new Date(t0 - 6*day), b = t ? new Date(new Date(t + "T00:00:00").getTime() + day) : new Date(t0.getTime() + day);
    return [a, b > a ? b : new Date(a.getTime() + day)];
  }
  return [new Date(t0.getTime() - (+per - 1)*day), new Date(t0.getTime() + day)];
}
async function alLoad(force){
  const [a, b] = alRange(), key = a.toISOString() + b.toISOString();
  if (!force && AL.rows && AL.key === key) return;
  AL.busy = true; AL.err = ""; $("alList").innerHTML = `<p class="note">Memuat log…</p>`;
  try {
    const out = [], step = 1000;
    for (let off = 0; off < 30000; off += step){      // Supabase membatasi 1000 baris per permintaan
      const part = await sb(`/rest/v1/activity_log?select=at,user_id,username,nama,peran,aksi,halaman,detail,area&at=gte.${encodeURIComponent(a.toISOString())}&at=lt.${encodeURIComponent(b.toISOString())}&order=at.desc&limit=${step}&offset=${off}`) || [];
      out.push(...part); if (part.length < step) break;
    }
    AL.rows = out; AL.key = key;
  } catch(e){
    AL.rows = []; AL.err = /relation|does not exist|42P01|PGRST/.test(e.message + (e.code||"")) ? "Tabel log aktivitas belum dibuat di server. Jalankan supabase_log.sql di Supabase." : "Gagal memuat log: " + e.message;
  }
  AL.busy = false;
}
function alFiltered(){
  const u = $("alUser").value, k = $("alAksi").value;
  return (AL.rows || []).filter(r => (!u || r.user_id === u) && (!k || r.aksi === k));
}
function alDraw(){
  const R = AL.rows || [], F = alFiltered(), u = $("alUser").value, k = $("alAksi").value;
  // pilihan filter: semua akun (termasuk yang belum pernah aktif) + akun yang muncul di log
  const people = new Map((US_ROWS || []).map(p => [p.id, p.nama || p.username]));
  for (const r of R) if (r.user_id && !people.has(r.user_id)) people.set(r.user_id, r.nama || r.username || "Akun terhapus");
  const ps = [...people].sort((x,y) => String(x[1]).localeCompare(String(y[1])));
  $("alUser").innerHTML = `<option value="">Semua pengguna</option>` + ps.map(([id,n]) => `<option value="${esc(id)}"${id===u?" selected":""}>${esc(n)}</option>`).join("");
  const ks = [...new Set([...Object.keys(AL_AKSI), ...R.map(r => r.aksi)])];
  $("alAksi").innerHTML = `<option value="">Semua aktivitas</option>` + ks.map(x => `<option value="${esc(x)}"${x===k?" selected":""}>${esc(AL_AKSI[x] || x)}</option>`).join("");
  $("alNote").textContent = AL.err;

  const [a, b] = alRange(), cnt = x => F.filter(r => r.aksi === x).length;
  const usersAct = new Set(F.map(r => r.user_id).filter(Boolean));
  $("alKpis").innerHTML = kpi("Total aktivitas", fN(F.length), `${new Date(a).toLocaleDateString("id-ID",{day:"numeric",month:"short"})} – ${new Date(b - 1).toLocaleDateString("id-ID",{day:"numeric",month:"short",year:"numeric"})}`)
    + kpi("Pengguna aktif", fN(usersAct.size), US_ROWS ? `dari ${fN(US_ROWS.filter(p => p.status === "aktif").length)} akun aktif` : "")
    + kpi("Login", fN(cnt("login") + cnt("lanjut sesi")), `${fN(cnt("login"))} login baru`)
    + kpi("Halaman dibuka", fN(cnt("buka halaman")), "")
    + kpi("Unduhan", fN(cnt("unduh")), `${fN(cnt("salin"))} salin teks`);

  // per jenis aktivitas (klik = filter)
  const byK = {}; for (const r of R.filter(r => !u || r.user_id === u)) byK[r.aksi] = (byK[r.aksi]||0) + 1;
  const kl = Object.keys(byK).sort((x,y) => byK[y]-byK[x]), kmax = Math.max(1, ...kl.map(x => byK[x])), ktot = sum(kl, x => byK[x]);
  $("alByAksi").innerHTML = kl.length ? kl.map(x => `<button class="rs-bar${k===x?" on":""}" data-k="${esc(x)}" title="Filter ${esc(AL_AKSI[x]||x)}"><span class="rs-bl">${esc(AL_AKSI[x]||x)}</span><span class="rs-bt"><i style="width:${(byK[x]/kmax*100).toFixed(1)}%"></i></span><b>${fN(byK[x])}</b><small>${fP(byK[x]/ktot)}</small></button>`).join("") : `<p class="note">Belum ada aktivitas pada periode ini.</p>`;
  $("alByAksi").querySelectorAll("[data-k]").forEach(bt => bt.onclick = () => { $("alAksi").value = k === bt.dataset.k ? "" : bt.dataset.k; alDraw(); });

  // per hari
  const byD = {}; for (const r of F){ const d = alDay(r.at); byD[d] = (byD[d]||0) + 1; }
  const days = []; for (let t = new Date(a); t < b && days.length < 120; t = new Date(t.getTime() + 864e5)) days.push(t.toLocaleDateString("sv-SE"));
  const dmax = Math.max(1, ...days.map(d => byD[d] || 0));
  $("alByDay").innerHTML = days.slice().reverse().map(d => { const n = byD[d] || 0, dt = new Date(d + "T00:00:00");
    return `<div class="rs-bar al-day"><span class="rs-bl">${dt.toLocaleDateString("id-ID",{weekday:"short", day:"numeric", month:"short"})}</span><span class="rs-bt"><i style="width:${(n/dmax*100).toFixed(1)}%"></i></span><b>${fN(n)}</b><small></small></div>`; }).join("");

  // ringkasan per pengguna (semua akun, termasuk yang tidak aktif di periode ini)
  const per = new Map();
  for (const p of (US_ROWS || [])) per.set(p.id, {id:p.id, nm:p.nama||"", un:p.username||"", pr:AL_PERAN[p.role]||p.role||"", ak:p.akses==="REGION"||!p.akses ? "Region XI" : title(p.akses), st:p.status, n:0, lg:0, pg:0, dl:0, last:""});
  for (const r of R.filter(r => !k || r.aksi === k)){
    const id = r.user_id || "?", o = per.get(id) || (per.set(id, {id, nm:r.nama||"", un:r.username||"", pr:AL_PERAN[r.peran]||r.peran||"", ak:"–", st:"", n:0, lg:0, pg:0, dl:0, last:""}), per.get(id));
    o.n++; if (r.aksi === "login" || r.aksi === "lanjut sesi") o.lg++; if (r.aksi === "buka halaman") o.pg++; if (r.aksi === "unduh") o.dl++;
    if (!o.last || r.at > o.last) o.last = r.at;
  }
  AL.per = [...per.values()].filter(o => o.st !== "menunggu" || o.n);
  table($("alUsers"), {csv:"log_aktivitas_per_pengguna", sort:"last", view:10, rows:AL.per, rowKey:x => x.id, onRow:id => { $("alUser").value = $("alUser").value === id ? "" : id; alDraw(); }, cols:[
    {k:"nm",l:"Nama"}, {k:"un",l:"Username"}, {k:"pr",l:"Peran"}, {k:"ak",l:"Akses"},
    {k:"lg",l:"Login",num:1,f:fN}, {k:"pg",l:"Halaman dibuka",num:1,f:fN}, {k:"dl",l:"Unduhan",num:1,f:fN}, {k:"n",l:"Total aktivitas",num:1,f:fN},
    {k:"last",l:"Terakhir aktif",f:v => v ? esc(alWita(v)) : `<span class="muted">Tidak ada aktivitas</span>`}]});
  $("alUsers").querySelectorAll("tr[data-key]").forEach(tr => { tr.title = "Klik untuk melihat aktivitas pengguna ini"; tr.classList.toggle("al-sel", tr.dataset.key === u); });

  table($("alList"), {csv:"log_aktivitas", sort:"at", view:25, rows:F.map(r => ({at:r.at, nm:r.nama||r.username||"–", un:r.username||"", pr:AL_PERAN[r.peran]||r.peran||"", ak:AL_AKSI[r.aksi]||r.aksi, hl:r.halaman||"", dt:r.detail||"", ar:r.area ? (r.area === "REGION" ? "Region XI" : title(r.area)) : ""})), cols:[
    {k:"at",l:"Waktu (WITA)",f:v => esc(alWita(v))}, {k:"nm",l:"Nama"}, {k:"un",l:"Username"}, {k:"pr",l:"Peran"}, {k:"ak",l:"Aktivitas"}, {k:"hl",l:"Halaman"},
    {k:"dt",l:"Detail",f:v => v ? `<span class="up-msg" title="${esc(v)}">${esc(v)}</span>` : "–"}, {k:"ar",l:"Filter area"}]});
}
function alExcel(){
  const F = alFiltered(), [a, b] = alRange(), H = s => ({v:s, s:2});
  const per = (AL.per || []).slice().sort((x,y) => (y.last||"").localeCompare(x.last||""));
  const lbl = `${a.toLocaleDateString("id-ID")} s.d. ${new Date(b - 1).toLocaleDateString("id-ID")}`;
  const u8 = XZ.xlsx([
    {name:"Log aktivitas", freeze:3, widths:[22,24,16,16,24,30,48,14], rows:[
      [{v:"Log aktivitas Dashboard Transaction Banking Retail", s:1}], [{v:`Periode ${lbl} (waktu WITA)`, s:5}],
      ["Waktu (WITA)","Nama","Username","Peran","Aktivitas","Halaman","Detail","Filter area"].map(H),
      ...F.map(r => [alWita(r.at), r.nama||"", r.username||"", AL_PERAN[r.peran]||r.peran||"", AL_AKSI[r.aksi]||r.aksi, r.halaman||"", r.detail||"", r.area==="REGION" ? "Region XI" : (r.area ? title(r.area) : "")])]},
    {name:"Per pengguna", freeze:3, widths:[26,16,16,16,10,16,10,16,22], rows:[
      [{v:"Ringkasan aktivitas per pengguna", s:1}], [{v:`Periode ${lbl}`, s:5}],
      ["Nama","Username","Peran","Akses","Login","Halaman dibuka","Unduhan","Total aktivitas","Terakhir aktif (WITA)"].map(H),
      ...per.map(o => [o.nm, o.un, o.pr, o.ak, o.lg, o.pg, o.dl, o.n, o.last ? alWita(o.last) : "Tidak ada aktivitas"])]}]);
  XZ.save(u8, `log_aktivitas_${alDay(a)}_sd_${alDay(new Date(b - 1))}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
async function renderLog(){
  if (!isAdm()){ goTab("ringkasan"); return; }
  if (!$("alTo").value){ const t = new Date(); $("alTo").value = t.toLocaleDateString("sv-SE"); $("alFrom").value = new Date(t - 6*864e5).toLocaleDateString("sv-SE"); }
  if (!US_ROWS.length) loadUsers().then(() => TAB === "log" && alDraw()).catch(() => {});
  if (AL.rows) alDraw();
  await alLoad(false); if (TAB === "log") alDraw();
}
$("alPer").addEventListener("change", () => { $("alRange").hidden = $("alPer").value !== "c"; renderLog(); });
["alFrom","alTo"].forEach(id => $(id).addEventListener("change", () => renderLog()));
["alUser","alAksi"].forEach(id => $(id).addEventListener("change", alDraw));
$("alReload").addEventListener("click", async () => { await alLoad(true); alDraw(); });
$("alXls").addEventListener("click", alExcel);

/* ================================================================== AKTIVITAS OUTBRANCH (Super Admin)
 * Kunjungan & Pin Point merchant kelolaan yang dicatat Outbranch di menu Kelolaan (tabel ob_aktivitas). */
const AO = {rows:null, ob:null, at:0};
const AO_JENIS = {edc:"e-Channel", lvm:"Livin' Merchant"};
const aoToday = () => new Date().toLocaleDateString("sv-SE", {timeZone:"Asia/Makassar"});
const aoBlnLbl = ym => { const [y, m] = ym.split("-"); return `${BLN_FULL[+m - 1]} ${y}`; };
const aoTgl = s => s ? s.slice(0, 10).split("-").reverse().join("-") : "";
const aoMaps = r => `https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}`;
async function aoLoad(force){
  if (!force && AO.rows && Date.now() - AO.at < 120000) return;
  const [rows, ob] = await Promise.all([
    sb("/rest/v1/ob_aktivitas?select=*&order=tgl.desc,created_at.desc&limit=50000"),
    sb("/rest/v1/profiles?role=eq.outbranch&status=eq.aktif&select=id,nama,kode_cabang,unit_kerja").catch(() => [])]);
  AO.rows = rows || []; AO.at = Date.now();
  AO.ob = (ob || []).map(u => ({nama:u.nama, kode_cabang:u.kode_cabang || (String(u.unit_kerja || "").match(/^\d{5}/) || [])[0] || ""}));
}
function aoData(){
  const cab = $("aoCab").value, jn = $("aoJenis").value, ym = $("aoBln").value;
  const ok = r => inArea(BAREA[r.kode_cabang]) && (!cab || r.kode_cabang === cab) && (!jn || r.jenis === jn);
  const R = AO.rows.filter(ok), vis = R.filter(r => r.tipe === "kunjungan" && r.tgl.slice(0, 7) === ym);
  const pins = new Map(), lastVis = new Map(), cnt = new Map();
  for (const r of R) { const key = r.jenis + "|" + r.kode_cabang + "|" + r.mkey;
    if (r.tipe === "pin" && !pins.has(key)) pins.set(key, r);
    if (r.tipe === "kunjungan" && !lastVis.has(key)) lastVis.set(key, r); }
  for (const r of vis) { const key = r.jenis + "|" + r.kode_cabang + "|" + r.mkey; cnt.set(key, (cnt.get(key) || 0) + 1); }
  return {cab, jn, ym, R, vis, pins:[...pins.entries()].map(([key, r]) => Object.assign({key, lv:lastVis.get(key)}, r)), cnt};
}
function aoDraw(){
  if (!AO.rows) return;
  const X = aoData(), {vis, pins, cnt, ym} = X, key = r => r.jenis + "|" + r.kode_cabang + "|" + r.mkey;
  const ganda = [...cnt.values()].filter(n => n > 1).length;
  const aktifOb = new Set(X.R.filter(r => r.tgl.slice(0, 7) === ym).map(r => r.created_by)).size;
  $("aoKpis").innerHTML =
    kpi(`Kunjungan ${esc(aoBlnLbl(ym))}`, fN(vis.length), `ke ${fN(cnt.size)} merchant`) +
    kpi("Kunjungan ganda", fN(ganda), ganda ? `<span class="bad">merchant dikunjungi lebih dari sekali bulan ini</span>` : "tidak ada merchant yang dikunjungi 2 kali") +
    kpi("Merchant ber-Pin Point", fN(pins.length), "titik lokasi tersimpan, semua periode") +
    kpi("Outbranch aktif", fN(aktifOb), `mencatat aktivitas ${esc(aoBlnLbl(ym))}`);
  // per cabang: cabang yang punya akun Outbranch aktif ikut tampil walau belum ada aktivitas
  const per = new Map(), row = c => per.get(c) || per.set(c, {c, a:BAREA[c] || "", nm:bn(c), v:0, m:new Set(), g:0, p:0, ob:new Set(), last:""}).get(c);
  for (const u of AO.ob || []) if (u.kode_cabang && inArea(BAREA[u.kode_cabang]) && (!X.cab || u.kode_cabang === X.cab)) row(u.kode_cabang).ob.add(u.nama);
  for (const r of vis) { const o = row(r.kode_cabang); o.v++; o.m.add(key(r)); }
  for (const [k2, n] of cnt) if (n > 1) row(k2.split("|")[1]).g++;
  for (const r of pins) row(r.kode_cabang).p++;
  for (const r of X.R) { const o = row(r.kode_cabang); if (r.created_at > o.last) o.last = r.created_at; }
  const cabRows = [...per.values()].map(o => ({c:o.c, a:o.a ? title(o.a).replace("Area ", "") : "", nm:o.nm, v:o.v, m:o.m.size, g:o.g, p:o.p, ob:[...o.ob].join(", "), last:o.last}));
  table($("aoCabT"), {csv:"aktivitas_outbranch_per_cabang", sort:"v", view:10, rows:cabRows, rowKey:x => x.c, onRow:c => { $("aoCab").value = $("aoCab").value === c ? "" : c; aoDraw(); }, cols:[
    {k:"a", l:"Area"}, {k:"c", l:"Kode"}, {k:"nm", l:"Cabang"}, {k:"v", l:"Kunjungan", num:1, f:fN}, {k:"m", l:"Merchant dikunjungi", num:1, f:fN},
    {k:"g", l:"Kunjungan ganda", num:1, f:v => v ? `<span class="bad">${fN(v)}</span>` : "0"}, {k:"p", l:"Pin Point", num:1, f:fN},
    {k:"ob", l:"Akun Outbranch", f:v => v ? esc(v) : `<span class="muted">–</span>`}, {k:"last", l:"Terakhir aktif", f:v => v ? esc(alWita(v)) : `<span class="muted">Belum ada aktivitas</span>`}]});
  $("aoCabT").querySelectorAll("tr[data-key]").forEach(tr => { tr.title = "Klik untuk memfilter cabang ini"; tr.classList.toggle("al-sel", tr.dataset.key === X.cab); });
  table($("aoPinT"), {csv:"pin_point_merchant", sort:"tgl", view:10, rows:pins.map(r => ({tgl:r.tgl, nm:r.nama_merchant, mid:r.mid || "", jn:AO_JENIS[r.jenis], cab:`${r.kode_cabang} ${bn(r.kode_cabang)}`, lat:r.lat, lng:r.lng, ak:r.akurasi, by:r.created_by_nama || "", lv:r.lv ? r.lv.tgl : "", r})), cols:[
    {k:"tgl", l:"Tanggal pin", f:v => esc(aoTgl(v))}, {k:"nm", l:"Merchant"}, {k:"mid", l:"MID"}, {k:"jn", l:"Jenis"}, {k:"cab", l:"Cabang"},
    {k:"lat", l:"Latitude", num:1, f:v => (+v).toFixed(6)}, {k:"lng", l:"Longitude", num:1, f:v => (+v).toFixed(6)}, {k:"ak", l:"Akurasi", num:1, f:v => v != null ? `${fN(Math.round(v))} m` : "–"},
    {k:"by", l:"Oleh"}, {k:"lv", l:"Kunjungan terakhir", f:v => v ? esc(aoTgl(v)) : `<span class="muted">–</span>`},
    {k:"map", l:"Peta", v:x => "", h:x => `<a href="${aoMaps(x.r)}" target="_blank" rel="noopener">Maps</a>`}]});
  table($("aoVisT"), {csv:"kunjungan_outbranch_" + ym, sort:"tgl", view:25, rows:vis.map(r => ({tgl:r.tgl, nm:r.nama_merchant, mid:r.mid || "", jn:AO_JENIS[r.jenis], cab:`${r.kode_cabang} ${bn(r.kode_cabang)}`, by:r.created_by_nama || "", ct:r.catatan || "", g:cnt.get(key(r)) || 1})), cols:[
    {k:"tgl", l:"Tanggal", f:v => esc(aoTgl(v))}, {k:"nm", l:"Merchant"}, {k:"mid", l:"MID"}, {k:"jn", l:"Jenis"}, {k:"cab", l:"Cabang"}, {k:"by", l:"Outbranch"},
    {k:"ct", l:"Catatan", f:v => v ? `<span class="up-msg" title="${esc(v)}">${esc(v)}</span>` : "–"},
    {k:"g", l:"Kunjungan bulan ini", num:1, f:v => v > 1 ? `<span class="bad">${fN(v)} kali</span>` : "1 kali"}]});
}
function aoExcel(){
  if (!AO.rows) return;
  const X = aoData(), H = v => ({v, s:2}), n0 = v => v == null || v === "" ? "" : {v:+v, s:0}, key = r => r.jenis + "|" + r.kode_cabang + "|" + r.mkey;
  const scope = [AREA ? title(AREA) : "Region XI", X.cab ? `${X.cab} ${bn(X.cab)}` : "", X.jn ? AO_JENIS[X.jn] : ""].filter(Boolean).join(", ");
  const u8 = XZ.xlsx([
    {name:"Pin Point", freeze:4, widths:[5,12,9,26,15,20,32,13,13,10,12,22,15,48], rows:[
      [{v:"Titik lokasi merchant (Pin Point) Outbranch", s:1}], [{v:`${scope}. Titik terakhir per merchant. Diunduh ${alWita(new Date().toISOString())} WITA`, s:5}],
      [{v:"Kolom Latitude dan Longitude bisa langsung dipakai di Google My Maps (Impor), Google Earth, atau aplikasi peta lain.", s:5}],
      ["No","Area","Kode cabang","Cabang","Jenis","MID","Nama merchant","Latitude","Longitude","Akurasi (m)","Tanggal pin","Dipin oleh","Kunjungan terakhir","Link Google Maps"].map(H),
      ...X.pins.sort((a, b) => a.kode_cabang.localeCompare(b.kode_cabang) || a.nama_merchant.localeCompare(b.nama_merchant))
        .map((r, i) => [i + 1, title(BAREA[r.kode_cabang] || ""), r.kode_cabang, bn(r.kode_cabang), AO_JENIS[r.jenis], r.mid || "", r.nama_merchant, n0(r.lat), n0(r.lng), r.akurasi != null ? Math.round(r.akurasi) : "", aoTgl(r.tgl), r.created_by_nama || "", r.lv ? aoTgl(r.lv.tgl) : "", aoMaps(r)])]},
    {name:"Kunjungan " + aoBlnLbl(X.ym), freeze:3, widths:[5,12,12,9,26,15,20,32,24,48,12], rows:[
      [{v:`Kunjungan Outbranch, ${aoBlnLbl(X.ym)}`, s:1}], [{v:scope, s:5}],
      ["No","Tanggal","Area","Kode cabang","Cabang","Jenis","MID","Nama merchant","Outbranch","Catatan","Kunjungan bulan ini"].map(H),
      ...X.vis.slice().sort((a, b) => a.tgl.localeCompare(b.tgl) || a.kode_cabang.localeCompare(b.kode_cabang))
        .map((r, i) => [i + 1, aoTgl(r.tgl), title(BAREA[r.kode_cabang] || ""), r.kode_cabang, bn(r.kode_cabang), AO_JENIS[r.jenis], r.mid || "", r.nama_merchant, r.created_by_nama || "", r.catatan || "", X.cnt.get(key(r)) || 1])]}]);
  XZ.save(u8, `aktivitas_outbranch_${X.ym}_${aoToday()}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
async function renderAktOb(){
  if (!isRaja()){ goTab("ringkasan"); return; }
  const bs = $("aoBln"); if (!bs.options.length) { const t = aoToday(); let [y, m] = t.split("-").map(Number); const o = [];
    for (let i = 0; i < 12; i++) { o.push(`${y}-${String(m).padStart(2, "0")}`); if (--m < 1) { m = 12; y--; } }
    bs.innerHTML = o.map(v => `<option value="${v}">${aoBlnLbl(v)}</option>`).join(""); }
  const cs = $("aoCab"), cv0 = cs.value, cabs = Object.keys(D.branches).filter(c => inArea(BAREA[c]) && BAREA[c]).sort((a, b) => bn(a).localeCompare(bn(b)));
  cs.innerHTML = `<option value="">Semua cabang${AREA ? ` ${title(AREA)}` : ""}</option>` + cabs.map(c => `<option value="${esc(c)}">${esc(bn(c))} (${esc(c)})</option>`).join("");
  cs.value = cabs.includes(cv0) ? cv0 : "";
  $("aoNote").textContent = "";
  if (!AO.rows) $("aoKpis").innerHTML = `<p class="note">Memuat aktivitas Outbranch…</p>`;
  try { await aoLoad(false); }
  catch(e){ $("aoNote").textContent = /relation|does not exist|42P01|PGRST/.test(e.message + (e.code || "")) ? "Tabel aktivitas belum dibuat di server. Jalankan supabase_aktivitas_ob.sql di Supabase." : "Gagal memuat: " + e.message; return; }
  if (TAB === "aktob") aoDraw();
}
["aoCab","aoJenis","aoBln"].forEach(id => $(id).addEventListener("change", aoDraw));
$("aoReload").addEventListener("click", async () => { const b = $("aoReload"); b.disabled = true; try { await aoLoad(true); aoDraw(); } catch(e){ $("aoNote").textContent = "Gagal memuat: " + e.message; } b.disabled = false; });
$("aoXls").addEventListener("click", aoExcel);
document.querySelectorAll(".ao-seg [data-go]").forEach(b => b.addEventListener("click", () => goTab(b.dataset.go)));

/* ================================================================== PROYEKSI USAK (Super Admin)
 * Sumber: data Livin' Merchant (UREG bulan berjalan, transaksi MTD) + tabel usak_proyeksi yang diisi Outbranch.
 * Proyeksi transaksi = maks(transaksi MTD sekarang, transaksi MTD saat diisi + transaksi diusahakan). USAK bila >= 20. */
const PU = {rows:null, per:"", at:0, err:"", busy:false};
const puKey = (m, i) => String(m.mid[i] || m.mid2[i] || ("nm:" + String(m.nm[i] || "").trim().toUpperCase())).slice(0, 200);
async function puLoad(per, force){
  if (!force && PU.rows && PU.per === per && Date.now() - PU.at < 120000) return PU.rows;
  PU.busy = true;
  try { PU.rows = await sb(`/rest/v1/usak_proyeksi?select=id,periode,mkey,mid,nama_merchant,kode_cabang,trx_usaha,fqm_saat_isi,catatan,created_by_nama,updated_at&periode=eq.${per}&order=updated_at.desc&limit=20000`) || []; PU.per = per; PU.at = Date.now(); PU.err = ""; }
  finally { PU.busy = false; }
  return PU.rows;
}
function renderProyUsak(){
  const note = t => { $("puAsof").innerHTML = t; };
  if (!BOX.lvm){ note("Memuat data Livin' Merchant…"); $("puKpi").innerHTML = ""; loadBox("lvm").then(() => { if (TAB === "proyusak") renderProyUsak(); }).catch(e => note("Gagal memuat data Livin' Merchant: " + esc(e.message))); return; }
  const m = BOX.lvm, asof = m.asof, ym = asof.slice(0, 7), per = ym + "-01";
  if (!PU.rows || PU.per !== per){
    if (!PU.busy) puLoad(per).then(() => { if (TAB === "proyusak") renderProyUsak(); }).catch(e => { PU.err = e.message; if (TAB === "proyusak") note("Gagal memuat input Outbranch: " + esc(e.message)); });
    if (!PU.rows || PU.per !== per){ note("Memuat input Outbranch…"); return; }
  }
  const map = new Map(PU.rows.map(r => [r.mkey, r])), cab = {}, det = [];
  for (let i = 0; i < m.n; i++){
    if (String(m.d[i] || "").slice(0, 7) !== ym) continue;
    const kc = m.c[i] || "", a = BAREA[kc] || ""; if (!inArea(a)) continue;
    const o = cab[kc] || (cab[kc] = {kc, nm:bn(kc), a, n:0, u:0, isi:0, add:0, proses:0, gap:0});
    const fqm = m.fqm[i] || 0; o.n++;
    if (fqm >= 20){ o.u++; continue; }
    o.gap += 20 - fqm;
    const r = map.get(puKey(m, i)); if (!r) continue;
    const eff = Math.max(fqm, r.fqm_saat_isi + r.trx_usaha), ok = eff >= 20;
    o.isi++; if (ok) o.add++; else o.proses++;
    det.push({kc, cb:bn(kc), a, nm:String(m.nm[i] || r.nama_merchant || "–"), mid:m.mid[i] || m.mid2[i] || "", fqm, add:r.trx_usaha, eff, sisa:Math.max(0, 20 - eff), ok, by:r.created_by_nama || "–", tg:r.updated_at, ct:r.catatan || ""});
  }
  const rows = Object.values(cab).map(o => Object.assign(o, {pu:o.u + o.add, pn:o.n ? o.u / o.n : null, pp:o.n ? (o.u + o.add) / o.n : null}));
  const S = k => sum(rows, x => x[k]), N = S("n"), U = S("u"), A = S("add"), P = U + A;
  const [y, mo, d] = asof.split("-").map(Number);
  note(`Posisi data Livin' Merchant <b>${d} ${BLN[mo-1]} ${y}</b>, UREG bulan ${BLN[mo-1]} ${y}${AREA ? ", " + esc(title(AREA)) : ", Region XI"}. Input Outbranch dimuat ${new Date(PU.at).toLocaleTimeString("id-ID", {hour:"2-digit", minute:"2-digit"})} WITA <button class="kc-dl" id="puReload">Muat ulang</button>`);
  $("puReload").onclick = async () => { $("puReload").disabled = true; try { await puLoad(per, true); } catch(e){ alert("Gagal memuat: " + e.message); } renderProyUsak(); };
  $("puKpi").innerHTML =
    kpi("UREG bulan ini", fN(N), `${fN(rows.length)} cabang`) +
    kpi("Sudah USAK", fN(U), `${fP(N ? U / N : null)} dari UREG`, "", N ? U / N : null) +
    kpi("Diisi Outbranch", fN(S("isi")), `dari ${fN(N - U)} merchant belum USAK`) +
    kpi("Tambahan proyeksi", fN(A), `${fN(S("proses"))} masih kurang transaksi`) +
    kpi("Proyeksi USAK", fN(P), `${fP(N ? P / N : null)} dari UREG`, "", N ? P / N : null);
  const pct = v => v == null ? "–" : `<b class="${v >= .7 ? "good" : v >= .5 ? "" : "bad"}">${fP(v)}</b>`;
  table($("puCab"), {csv:"proyeksi_usak_cabang", sort:"pu", page:25, rows, cols:[
    {k:"a", l:"Area", f:a => title(a).replace("Area ", "") || "–"}, {k:"kc", l:"Kode"}, {k:"nm", l:"Cabang"},
    {k:"n", l:"UREG", num:1, f:fN}, {k:"u", l:"Sudah USAK", num:1, f:fN}, {k:"pn", l:"% USAK", num:1, h:(x, v) => pct(v)},
    {k:"gap", l:"Gap transaksi", num:1, f:fN}, {k:"isi", l:"Diisi Outbranch", num:1, f:fN}, {k:"add", l:"Tambahan proyeksi", num:1, f:v => v ? `<b class="good">+${fN(v)}</b>` : "0"},
    {k:"pu", l:"Proyeksi USAK", num:1, f:v => `<b>${fN(v)}</b>`}, {k:"pp", l:"% Proyeksi", num:1, h:(x, v) => pct(v)}],
    foot:r => ["", "", "Total", fN(sum(r, x => x.n)), fN(sum(r, x => x.u)), pct(sum(r, x => x.n) ? sum(r, x => x.u) / sum(r, x => x.n) : null), fN(sum(r, x => x.gap)), fN(sum(r, x => x.isi)), "+" + fN(sum(r, x => x.add)), fN(sum(r, x => x.pu)), pct(sum(r, x => x.n) ? sum(r, x => x.pu) / sum(r, x => x.n) : null)]});
  table($("puDet"), {csv:"proyeksi_usak_input", sort:"tg", page:25, rows:det, cols:[
    {k:"tg", l:"Diisi", f:v => v ? new Date(v).toLocaleString("id-ID", {day:"numeric", month:"short", hour:"2-digit", minute:"2-digit"}) : "–"},
    {k:"cb", l:"Cabang"}, {k:"nm", l:"Merchant"}, {k:"mid", l:"MID"},
    {k:"fqm", l:"Transaksi MTD", num:1, f:fN}, {k:"add", l:"Diusahakan", num:1, f:v => "+" + fN(v)}, {k:"eff", l:"Proyeksi transaksi", num:1, f:v => fN(v) + " / 20"},
    {k:"ok", l:"Status", h:x => x.ok ? `<span class="pct-good">Proyeksi USAK</span>` : `<span class="pct-bad">Kurang ${fN(x.sisa)}</span>`},
    {k:"by", l:"Diisi oleh"}, {k:"ct", l:"Catatan"}]});
}
const RENDER = {proyusak:renderProyUsak, ringkasan:renderSummary, atm:renderATM, edc:renderEDC, lvm:renderLVM, cabang:renderCabang, merchant:renderMerchant, users:renderUsers, pjob:() => window.PJ && window.PJ.renderOb(), qris:() => window.PJ && window.PJ.renderQris && window.PJ.renderQris(), qrisadd:() => window.PJ && window.PJ.renderQrisAdd && window.PJ.renderQrisAdd(), pengajuan:() => window.PJ && window.PJ.renderAdm(), wpr:renderWPR, duta:renderDuta, usak:renderUsak, senator:renderSenator, akuisisi:renderAkuisisi, klik:renderKlik, cif:renderCif, kopra:renderKopra, giro:renderGiro, meja:renderMeja, aktob:renderAktOb, reason:renderReason, upload:renderUpload, log:renderLog};
let TAB = "ringkasan";
const TITLES = {proyusak:"Proyeksi USAK Livin' Merchant", ringkasan:"Overview", atm:"ATM & CRM", edc:"EDC Merchant", lvm:"Livin' Merchant", cabang:"Scorecard cabang", merchant:"Pencarian", users:"Kelola pengguna", wpr:"Weekly Performance Report", duta:"Dashboard GMM Duta Transaksi", usak:"Dashboard GMM USAK Livin' Merchant Fase 3", senator:"Dashboard Monitoring Senator", akuisisi:"Dashboard Akuisisi EDC", klik:"Experience KLIK Livin' Food", cif:"Akuisisi New CIF 3P + I", kopra:"Dashboard USAK Kopra", giro:"Dashboard Giro New CIF", meja:"Meja Kerja", aktob:"Aktivitas Outbranch", qris:"Aktivitas Outbranch", qrisadd:"Add QRIS", reason:"Reason SV Drop", upload:"Update data", log:"Log aktivitas", pjob:"Pengajuan Payment Link", pengajuan:"Pengajuan"};
const PARENT = {duta:"ringkasan", usak:"lvm", reason:"aktob", qris:"aktob"};        // halaman turunan: tidak punya menu sendiri
function subTitle(){
  if (USER && USER.atf) return TAB === "upload" ? "Khusus Admin ATF. Upload file Akuisisi New CIF, Dashboard USAK Kopra, atau Dashboard Giro New CIF terbaru; data diolah otomatis lalu terupdate untuk Pengguna ATF."
    : TAB === "kopra" ? (D.kopra ? `Monitoring UREG dan USAK Kopra TB SVI Region XI, posisi ${D.kopra.posisi} (YtD). Data unit ATF.` : "")
    : TAB === "giro" ? (D.giro ? `Monitoring akuisisi Giro New CIF Region XI (source TBW Group), posisi ${D.giro.posisi}. Data unit ATF.` : "")
    : D.cif ? `Monitoring akuisisi New CIF Tabungan All Segmen 3P + I, Region XI, posisi ${D.cif.posisi}. Data unit ATF.` : "";
  if (USER.lim) return TAB === "pjob" ? "" : `Cari merchant e-Channel atau Livin' Merchant, lalu lihat performance lengkapnya`;
  const {y,m,d} = D.lvm && D.lvm.asof ? lvmDate() : {};
  return {
    ringkasan:`Kinerja Transaction Banking Retail Region XI: ATM & CRM, e-Channel, dan Livin' Merchant`,
    atm:`Januari–${BLN[D.atm.last]} ${D.atm.year}, dibanding periode yang sama ${D.atm.year-1}`,
    edc:`Year to date minggu ${D.edc.week} ${D.edc.year}, dibanding minggu yang sama ${D.edc.year-1}`,
    lvm:`Data sampai ${d} ${BLN[m-1]} ${y}`,
    cabang:`ATM ${BLN[D.atm.last]}, EDC minggu ${D.edc.week}, Livin' Merchant ${d} ${BLN[m-1]} ${y}`,
    merchant: USER.lim ? `Cari merchant e-Channel atau Livin' Merchant, lalu lihat performance lengkapnya` : `Cari merchant e-Channel, Livin' Merchant, atau mesin ATM, lalu lihat performance lengkapnya`,
    users:`Setujui pendaftaran, atur akses area, dan nonaktifkan akun`,
    pengajuan: "Admin TBR, Admin Ratu, Super Admin. Antrian pengajuan Payment Link dan EDC dari Outbranch, dipisah per menu: periksa dokumen bersama Tim Pengecekan, kirim ke MTI lewat email, lalu isi MID.",
    cif: D.cif ? `Monitoring akuisisi New CIF Tabungan All Segmen 3P + I, Region XI, posisi ${D.cif.posisi}. Data unit ATF.` : "",
    kopra: D.kopra ? `Monitoring UREG dan USAK Kopra TB SVI Region XI, posisi ${D.kopra.posisi} (YtD). Data unit ATF.` : "",
    giro: D.giro ? `Monitoring akuisisi Giro New CIF Region XI (source TBW Group), posisi ${D.giro.posisi}. Data unit ATF.` : "",
    meja: "Khusus Admin Ratu dan Super Admin. Jalan pintas pekerjaan harian, rekap manual USAK, dan update Cakra merchant nihil.",
    log: "Khusus admin. Siapa membuka dashboard, halaman apa, dan file apa yang diunduh. Waktu dalam WITA.",
    upload: USER && USER.atf ? "Khusus Admin ATF. Upload file Akuisisi New CIF terbaru; data diolah otomatis lalu terupdate untuk Pengguna ATF." : "Upload file Excel terbaru sesuai unit Anda; data diolah otomatis lalu dashboard terupdate untuk pengguna unit tersebut.",
    proyusak: "Khusus Super Admin. UREG Livin' Merchant bulan berjalan per cabang: yang sudah USAK, ditambah transaksi yang sudah diusahakan Outbranch (diinput di menu UREG MTD) untuk memproyeksikan jumlah merchant USAK.",
    aktob: "Khusus Super Admin. Kunjungan Outbranch ke merchant kelolaan dan titik lokasi merchant (Pin Point) dari menu Kelolaan.",
    qrisadd: "Super Admin dan Admin TBR. Upload QR untuk Livin' Merchant yang belum punya QRIS. QR tersimpan sesuai MID dan langsung tampil di Livin' Merchant Outbranch.",
    qris: "Khusus Super Admin. Permintaan QR dari menu Add QRIS Outbranch dan Branch Manager. Upload atau tempel gambar QR, lalu QR muncul di Kelolaan cabang pengaju.",
    reason: `Khusus Super Admin. Alasan penurunan sales volume merchant e-Channel, diisi oleh tim cabang. Pembanding: Top 20 SV drop per cabang, YTD W${D.edc.week} ${D.edc.year}`,
    duta: D.duta ? `Region XI Bali & Nusra, posisi ${D.duta.asof}${D.duta.since?`, dihitung sejak ${D.duta.since}`:""}` : "",
    usak: D.usak ? `Akuisisi Livin' Merchant oleh pegawai${D.usak.period?`, ${D.usak.period}`:""}${D.usak.asof && !D.usak.period.endsWith(D.usak.asof)?`, posisi USAK ${D.usak.asof}`:""}` : "",
    senator: D.senator ? `Region XI Bali & Nusra, posisi ${D.senator.posisi} (tarikan EDA)` : "",
    akuisisi: D.akuisisi ? `Akuisisi new merchant EDC channel cabang (mass retail), posisi ${(() => { const d = new Date(D.akuisisi.posisi); return isNaN(d) ? D.akuisisi.posisi : d.getDate()+" "+BLN[d.getMonth()]+" "+d.getFullYear(); })()}` : "",
    klik: D.klik ? `Nasabah yang datang ke cabang lalu klik Livin' Food (TagOn), posisi ${tglPanjang(D.klik.posisi)}. ${D.klik.live}` : "",
    wpr: D.wpr ? `Merchant e-Channel, minggu ke-${D.wpr.weeks[0]} sampai ${D.wpr.weeks[D.wpr.weeks.length-1]} ${D.wpr.year} dan year to date. Sumber: ${D.wpr.file}` : ""}[TAB];
}
function renderTab(){
  const hb = {lvm: D.usak ? `<button class="head-btn" data-go="usak">Dashboard USAK</button>` : ""}[TAB] || "";
  $("headBtn").innerHTML = hb; $("headBtn").querySelectorAll("[data-go]").forEach(b => b.onclick = () => goTab(b.dataset.go));
  $("pageTitle").textContent = TAB === "edc" ? `Merchant W${D.edc.week} ${D.edc.year}` : TAB === "wpr" && D.wpr ? `WPR W${D.wpr.weeks[D.wpr.weeks.length-1]} ${D.wpr.year}` : TITLES[TAB]; $("pageSub").textContent = subTitle();
  try { RENDER[TAB](); } catch(e){ console.error(e); }
  pvBtnSet();
}
function goTab(t){
  if (USER.lim && !(["outbranch","bm"].includes(USER.role) && t === "pjob")) t = "merchant";
  if (USER.atf && !(ATF_TABS.includes(t) || (t === "upload" && isAtf()))) t = atfHome();
  if ((t === "aktob" || t === "reason" || t === "qris" || t === "proyusak") && !isRaja()) t = "ringkasan";
  if (t === "qrisadd" && !isQrisAdm()) t = "ringkasan";
  TAB = t; document.body.dataset.tab = t;
  $("areaPills").hidden = t === "upload" || t === "users" || t === "log" || t === "meja" || t === "pengajuan" || t === "pjob" || t === "qris" || ATF_TABS.includes(t);
  const navT = document.querySelector(`#tabs button[data-tab="${t}"]`) ? t : (PARENT[t] || t);
  document.querySelectorAll("#tabs button[data-tab]").forEach(x => x.classList.toggle("active", x.dataset.tab===navT));
  { const ab = document.querySelector("#tabs button.active"), g = ab && ab.closest(".nav-group"); if (g && !g.classList.contains("open")) navGroup(g, true); }
  document.querySelectorAll(".tab").forEach(s => s.hidden = s.id !== "tab-"+t);
  window.scrollTo(0,0); renderTab();
  if (!PV.busy) logAct("buka halaman");
}
// ===== Presentasi (slide 16:9) dan PDF =====
const PV = {busy:false, i:0, n:0};
const PV_SKIP = ["merchant","users","upload","log","meja","pengajuan","pjob","aktob","qris","qrisadd","proyusak"];
const PV_ALL = ["ringkasan","edc","atm","lvm","cabang","reason","wpr","duta","usak","senator","akuisisi","klik"];
function pvAvail(t){
  if (t === "reason") return isRaja();
  if (t === "ringkasan" || t === "atm" || t === "lvm" || t === "cabang" || t === "edc") return true;
  return !!D[t];
}
function pvBtnSet(){
  const b = $("pvBtn"); if (!b) return;
  const show = !USER.lim && !PV_SKIP.includes(TAB);
  b.hidden = !show;
  b.textContent = TAB === "ringkasan" ? "Presentasi semua dashboard (PDF)" : "Presentasi halaman ini (PDF)";
}
const pvSleep = ms => new Promise(r => setTimeout(r, ms));
async function pvIdle(sec){
  await pvSleep(450);
  const t0 = Date.now();
  while (Date.now() - t0 < 25000){
    const txt = sec.innerText || "";
    if (!/Menyiapkan|Memuat/.test(txt)) break;
    await pvSleep(300);
  }
  await pvSleep(250);
}
function pvClean(el){
  const c = el.cloneNode(true);
  const om = el.querySelectorAll(".mc"), cm = c.querySelectorAll(".mc");
  om.forEach((o,i) => { if (cm[i]) { if (o._cfg) cm[i]._pvc = o._cfg; if (o._pie) cm[i]._pvp = o._pie; } });
  c.querySelectorAll("[id]").forEach(x => x.removeAttribute("id")); c.removeAttribute("id");
  c.querySelectorAll("select,input,textarea,.filters,.tbl-tools,.pager,.kc-dl,.kc-tools,.head-btn,.btn-sm,.map-panel,[hidden],script").forEach(x => x.remove());
  const lim = 12;
  c.querySelectorAll("table tbody").forEach(tb => [...tb.rows].slice(lim).forEach(r => r.remove()));
  c.querySelectorAll(".tbl-wrap").forEach(w => { w.style.maxHeight = "none"; w.style.overflow = "visible"; });
  c.querySelectorAll("button").forEach(b => b.setAttribute("tabindex","-1"));
  return c;
}
function pvSplit(c){              // panel besar dipecah supaya tiap slide tetap terbaca
  const head = c.querySelector(":scope > .panel-head, :scope > .kc-head");
  const mk = parts => { const p = document.createElement("div"); p.className = c.className; if (head) p.appendChild(head.cloneNode(true)); parts.forEach(x => p.appendChild(x)); return p; };
  const kg = c.querySelector(":scope > .kc-grid");
  if (kg && kg.children.length > 4){
    const cards = [...kg.children], out = [];
    for (let i = 0; i < cards.length; i += 4){ const g = document.createElement("div"); g.className = kg.className; cards.slice(i, i+4).forEach(x => g.appendChild(x)); out.push(mk([g])); }
    return out;
  }
  const tris = [...c.querySelectorAll(".tri")];
  if (tris.length > 1) return tris.map(t => { t.querySelectorAll("tbody").forEach(tb => [...tb.rows].slice(10).forEach(r => r.remove())); const h = t.previousElementSibling && t.previousElementSibling.matches("h4") ? t.previousElementSibling : null; return mk(h ? [h, t] : [t]); });
  const rg = c.querySelector(".rank-grid");
  if (rg && rg.children.length > 1) return [...rg.children].map(ch => mk([ch]));
  return [c];
}
function pvBlocks(sec){
  const out = [];
  const walk = par => {
    for (const el of par.children){
      if (el.hidden || el.offsetParent === null) continue;
      if (el.matches(".map-panel,.asof,.filters,.tools,[id$=Detail]")) continue;
      if (!(el.innerText||"").trim()) continue;
      if (!el.matches(".kpis,.panel,.grid,.products,.kc-panel") && el.querySelector(":scope > .panel, :scope > .grid, :scope > .kpis")) { walk(el); continue; }
      const c = pvClean(el);
      if (!c.querySelector("table,svg,.kpi,.kc-grid,.kpis") && /Ketik|Tidak ada data/.test(c.innerText)) continue;
      out.push(...pvSplit(c));
    }
  };
  walk(sec);
  return out;
}
function pvShell(){
  let o = $("pv");
  if (o) return o;
  o = document.createElement("div"); o.id = "pv"; o.hidden = true;
  o.innerHTML = `<div class="pv-bar"><b id="pvTtl">Presentasi</b><span id="pvProg" class="pv-prog"></span>
    <span class="pv-sp"></span><button id="pvPdf" class="pv-b pri" disabled>Unduh PDF</button><button id="pvPlay" class="pv-b" disabled>Layar penuh</button><button id="pvX" class="pv-b">Tutup</button></div>
    <p class="pv-hint">Di jendela cetak, pilih tujuan <b>Simpan sebagai PDF</b>. Ukuran halaman sudah diatur 16:9, satu slide per halaman.</p>
    <div id="pvSlides" class="pv-slides"></div><div id="pvMeasure" class="pv-measure"></div>`;
  document.body.appendChild(o);
  $("pvX").onclick = pvClose;
  $("pvPdf").onclick = pvPrint;
  $("pvPlay").onclick = () => pvPresent(0);
  document.addEventListener("keydown", e => {
    if ($("pv").hidden) return;
    if (o.classList.contains("play")){
      if (["ArrowRight","PageDown"," ","Enter"].includes(e.key)) { e.preventDefault(); pvGo(PV.i+1); }
      else if (["ArrowLeft","PageUp","Backspace"].includes(e.key)) { e.preventDefault(); pvGo(PV.i-1); }
      else if (e.key === "Escape") pvStop();
    } else if (e.key === "Escape" && !PV.busy) pvClose();
  });
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && o.classList.contains("play")) pvStop(true); });
  window.addEventListener("resize", pvFit);
  return o;
}
function pvFit(){
  const o = $("pv"); if (!o || o.hidden) return;
  const z = o.classList.contains("play") ? Math.min(innerWidth/1280, innerHeight/720) : Math.min(1, (innerWidth-48)/1280);
  $("pvSlides").style.zoom = z;
}
function pvClose(){ if (PV.busy) return; pvStop(); $("pv").hidden = true; document.body.classList.remove("pv-open"); $("pvSlides").innerHTML = ""; }
function pvPresent(i){
  const o = $("pv"); o.classList.add("play"); pvGo(i);
  if (o.requestFullscreen) o.requestFullscreen().catch(() => {});
}
function pvGo(i){
  const sl = $("pvSlides").children; if (!sl.length) return;
  PV.i = Math.max(0, Math.min(sl.length-1, i));
  [...sl].forEach((s,k) => s.classList.toggle("cur", k === PV.i)); pvFit();
}
function pvStop(fromFs){
  const o = $("pv"); if (!o) return; o.classList.remove("play");
  if (!fromFs && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  pvFit();
}
function pvPrint(){
  const st = document.createElement("style"); st.id = "pvPage";
  st.textContent = "@page{size:1280px 720px;margin:0}";
  document.head.appendChild(st);
  const t0 = document.title;
  document.title = `Presentasi Transaction Banking Retail ${AREA ? title(AREA)+" " : ""}${new Date().toISOString().slice(0,10)}`;
  document.body.classList.add("pv-printing");
  const done = () => { st.remove(); document.title = t0; document.body.classList.remove("pv-printing"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  logAct("unduh PDF presentasi", $("pvTtl").textContent);
  setTimeout(() => { window.print(); setTimeout(done, 1500); }, 60);
}
function pvSlide(hd, sub, bodyEls, cls){
  const s = document.createElement("section"); s.className = "pv-slide" + (cls ? " "+cls : "");
  const area = AREA ? title(AREA) : "Region XI";
  s.innerHTML = `<header class="pv-hd"><div><h2>${esc(hd)}</h2>${sub?`<p>${esc(sub)}</p>`:""}</div><span class="pv-area">${esc(area)}</span></header>
    <div class="pv-body"><div class="pv-in"></div></div><footer class="pv-ft"><span>Transaction Banking Retail Region XI</span><span class="pv-no"></span></footer>`;
  const inn = s.querySelector(".pv-in");
  bodyEls.forEach(e => inn.appendChild(e));
  return s;
}
const PV_W = 1200, PV_H = 548;
function pvDraw(root){            // gambar ulang grafik sesuai lebar slide (bukan lebar layar)
  root.querySelectorAll(".mc").forEach(m => {
    if (m._ro) { m._ro.disconnect(); m._ro = null; } if (m._pro) { m._pro.disconnect(); m._pro = null; }
    try {
      if (m._pvc) { drawChart(m, m._pvc); if (m._ro) { m._ro.disconnect(); m._ro = null; } }
      else if (m._pvp) { drawPie(m, m._pvp); if (m._pro) { m._pro.disconnect(); m._pro = null; } }
    } catch(e){ console.warn(e); }
  });
}
function pvLayout(blocks){        // susun di area ukur: grafik digambar ulang, diperbesar mengisi slide
  const ms = $("pvMeasure"); ms.innerHTML = "";
  const box = document.createElement("div"); box.className = "pv-in"; ms.appendChild(box);
  blocks.forEach(b => box.appendChild(b));
  pvDraw(box);
  const hgt = () => box.getBoundingClientRect().height;
  let tot = hgt();
  const holders = [...box.querySelectorAll(".chart,.pie")].filter(h => h.querySelector(".mc") && (h.querySelector(".mc")._pvc || h.querySelector(".mc")._pvp));
  if (holders.length && tot < PV_H - 30){
    const rows = new Set(holders.map(h => Math.round(h.getBoundingClientRect().top)));
    const add = Math.min(260, (PV_H - 8 - tot) / rows.size);
    holders.forEach(h => { h.style.height = Math.min(h.classList.contains("pie") ? 360 : 520, h.getBoundingClientRect().height + add) + "px"; });
    pvDraw(box); tot = hgt();
  } else if (holders.length && tot > PV_H){      // terlalu tinggi: kecilkan grafik dulu sebelum seluruh slide diperkecil
    const rows = new Set(holders.map(h => Math.round(h.getBoundingClientRect().top)));
    const cut = (tot - PV_H + 4) / rows.size;
    holders.forEach(h => { const cur = h.getBoundingClientRect().height; h.style.height = Math.max(Math.min(cur, 230), cur - cut) + "px"; });
    pvDraw(box); tot = hgt();
  }
  ms.innerHTML = "";
  return {box, tot};
}
function pvPack(hd, sub, blocks, host){
  const ms = $("pvMeasure"); const hs = [];
  for (const b of blocks){
    ms.innerHTML = ""; const tmp = document.createElement("div"); tmp.className = "pv-in"; ms.appendChild(tmp); tmp.appendChild(b);
    pvDraw(tmp);
    let sw = 0; b.querySelectorAll("table").forEach(t => { sw = Math.max(sw, t.scrollWidth + 40); }); sw = Math.max(sw, b.scrollWidth);
    const wz = sw > PV_W + 4 ? PV_W / sw : 1;
    if (wz < 1) b.style.zoom = wz;
    hs.push(b.getBoundingClientRect().height + 16);
  }
  ms.innerHTML = "";
  let cur = [], h = 0, part = 0;
  const flush = () => {
    if (!cur.length) return;
    const {box, tot} = pvLayout(cur.map(x => x.b));
    const s = pvSlide(hd, part++ ? sub ? sub + " (lanjutan)" : "(lanjutan)" : sub, []);
    s.querySelector(".pv-in").replaceWith(box);
    host.appendChild(s);
    if (tot > PV_H){ const z = Math.max(0.42, PV_H / tot); box.style.zoom = z; box.style.marginLeft = ((PV_W - PV_W*z) / 2 / z) + "px"; }
    cur = []; h = 0;
  };
  blocks.forEach((b,i) => {
    const bh = hs[i];
    const kpiOnly = cur.length === 1 && cur[0].b.matches(".kpis");   // strip KPI selalu ikut blok berikutnya
    if (cur.length && !kpiOnly && h + bh > PV_H * 1.15) flush();
    cur.push({b, h:bh}); h += bh;
    if (h >= PV_H) flush();
  });
  flush();
}
async function pvBuild(tabs){
  if (PV.busy) return;
  const o = pvShell(); PV.busy = true;
  const orig = TAB, origKc = KC_PROD, y0 = scrollY;
  o.hidden = false; document.body.classList.add("pv-open"); o.classList.remove("play");
  $("pvSlides").innerHTML = ""; $("pvPdf").disabled = $("pvPlay").disabled = true;
  const all = tabs.length > 1;
  $("pvTtl").textContent = all ? "Presentasi semua dashboard" : `Presentasi ${TITLES[orig] || ""}`;
  pvFit();
  const host = document.createDocumentFragment();
  // sampul
  const area = AREA ? title(AREA) : "Region XI Bali & Nusra";
  const cover = document.createElement("section"); cover.className = "pv-slide pv-cover";
  const tgl = new Date().toLocaleDateString("id-ID", {day:"numeric", month:"long", year:"numeric"});
  cover.innerHTML = `<div class="pv-cv"><p class="pv-k">Transaction Banking Retail</p><h1>${esc(all ? "Kinerja Dashboard TBR" : (TITLES[orig]||""))}</h1>
    <p class="pv-cs">${esc(area)}</p><p class="pv-cd">Disusun ${esc(tgl)} oleh ${esc(USER.nama||"")}. ${esc(`Data diperbarui ${D.generated}`)}</p>
    ${all ? `<ol class="pv-toc">${tabs.map(t => `<li>${esc(TITLES[t])}</li>`).join("")}</ol>` : ""}</div><footer class="pv-ft"><span>Transaction Banking Retail Region XI</span><span class="pv-no"></span></footer>`;
  host.appendChild(cover);
  try {
    for (let k = 0; k < tabs.length; k++){
      const t = tabs[k];
      $("pvProg").textContent = `Menyiapkan ${TITLES[t]} (${k+1}/${tabs.length})…`;
      goTab(t);
      const sec = $("tab-"+t);
      await pvIdle(sec);
      const hd = $("pageTitle").textContent, sub = $("pageSub").textContent;
      if (all){
        const dv = document.createElement("section"); dv.className = "pv-slide pv-div";
        dv.innerHTML = `<div class="pv-cv"><p class="pv-k">Bagian ${k+1}</p><h1>${esc(hd)}</h1><p class="pv-cs">${esc(sub)}</p></div><footer class="pv-ft"><span>Transaction Banking Retail Region XI</span><span class="pv-no"></span></footer>`;
        host.appendChild(dv);
      }
      if (t === "ringkasan"){
        for (const p of ["edc","atm","lvm"]){
          KC_PROD = p; renderKpiCards(); await pvSleep(200);
          const kc = sec.querySelector(".kc-panel");
          pvPack(hd, `Ringkasan KPI ${({edc:"e-Channel",atm:"ATM & CRM",lvm:"Livin' Merchant"})[p]}`, pvSplit(pvClean(kc)), host);
        }
        KC_PROD = origKc; renderKpiCards();
        pvPack(hd, sub, pvBlocks(sec).filter(b => !b.classList.contains("kc-panel")), host);
      } else pvPack(hd, sub, pvBlocks(sec), host);
    }
  } catch(e){ console.error(e); }
  goTab(orig); KC_PROD = origKc; if (orig === "ringkasan") renderKpiCards();
  scrollTo(0, y0);
  $("pvSlides").appendChild(host);
  const sl = [...$("pvSlides").children]; PV.n = sl.length;
  sl.forEach((s,i) => { const n = s.querySelector(".pv-no"); if (n) n.textContent = `${i+1} / ${sl.length}`; });
  $("pvProg").textContent = `${sl.length} slide`;
  $("pvPdf").disabled = $("pvPlay").disabled = false;
  PV.busy = false;
  logAct("buat presentasi", all ? "semua dashboard" : (TITLES[orig]||orig));
  pvFit();
}
$("pvBtn").addEventListener("click", () => {
  const tabs = TAB === "ringkasan" ? PV_ALL.filter(t => pvAvail(t) && !document.querySelector(`#tabs [data-tab="${t}"]`)?.hidden) : [TAB];
  pvBuild(tabs);
});
function renderPills(scope){
  const list = scope ? [scope] : ["", ...D.areas];
  $("areaPills").innerHTML = list.map(a => `<button data-a="${a}" class="${a===AREA?"on":""}" ${scope?"disabled":""}>${a ? title(a).replace("Area ","") : "Region XI"}</button>`).join("");
  $("areaPills").querySelectorAll("button").forEach(b => b.onclick = () => { if (scope) return; AREA = b.dataset.a; renderPills(scope); renderTab(); });
  cifNav();
}
// menu Akuisisi New CIF (unit ATF) hanya muncul saat filter Area Denpasar
const ATF_TABS = ["cif","kopra","giro"];
const atfHome = () => D && D.cif ? "cif" : D && D.kopra ? "kopra" : D && D.giro ? "giro" : "cif";
function cifNav(){ const on = k => !!(D && D[k] && USER && !USER.lim) || (k === "cif" && USER && USER.atf);
  [["navCif","cif"],["navKopra","kopra"],["navGiro","giro"]].forEach(([id, k]) => { const n = $(id); if (n) n.hidden = !on(k); }); }
// Admin TBR, Admin Ratu, Super Admin: pengelola Pengajuan Payment Link
const isPjAdm = () => isAdm();
// Add QRIS (upload QR per Livin' Merchant): Super Admin dan Admin TBR
const isQrisAdm = () => !!USER && (USER.role === "raja" || USER.role === "admin");
function start(){
  const lim = USER.lim;
  const ORD = ["AREA DENPASAR","AREA KUTA","AREA MATARAM","AREA KUPANG"];
  D.areas.sort((x,y) => (ORD.indexOf(x)+1||99) - (ORD.indexOf(y)+1||99));
  const scope = USER.akses && USER.akses !== "REGION" ? USER.akses : "";
  if (scope) AREA = scope; else if (!D.areas.includes(AREA)) AREA = "";
  renderPills(scope);
  const atf = USER.atf;
  document.querySelectorAll("#tabs button").forEach(b => b.hidden = (lim && b.dataset.tab !== "merchant") || (atf && !ATF_TABS.includes(b.dataset.tab) && !(b.dataset.tab === "upload" && isAtf())));
  document.body.classList.toggle("atf-mode", !!atf);
  if (!lim && !atf){
    prep();
    opts($("edcSeg"), [...new Set(D.edc.cube.map(r=>r[2]))].sort());
    opts($("edcLob"), [...new Set(D.edc.cube.map(r=>r[3]))].sort());
    opts($("edcTipe"), [...new Set(D.edc.cube.map(r=>r[4]))].filter(v=>v!=="-").sort());
    opts($("lvmKelas"), [...new Set(Object.values(KELAS))].sort());
    if ($("navEdcWk")) $("navEdcWk").textContent = `W${D.edc.week}`; else $("navEdc").textContent = `Merchant W${D.edc.week}`;
    $("navWpr").hidden = !D.wpr;
    $("navDuta").hidden = !D.duta; $("navUsak").hidden = !D.usak; $("navSenator").hidden = !D.senator; $("navAkq").hidden = !D.akuisisi; $("navKlik").hidden = !D.klik;
    if (D.wpr) { const w = `W${D.wpr.weeks[D.wpr.weeks.length-1]}`; if ($("navWprWk")) $("navWprWk").textContent = w; else $("navWpr").textContent = `WPR ${w} ${D.wpr.year}`; }
  }
  $("userLine").textContent = USER.nama;
  $("roleLine").textContent = [lim || atf ? ROLE_LBL[USER.role] : USER.jabatan, USER.unit].filter(Boolean).join(", ");
  meFotoSet();
  $("navUsers").hidden = !isAdm();
  $("navUpload").hidden = !isAdm() && !isAtf();
  $("navLog").hidden = !isAdm();
  $("navMeja").hidden = !isRatu();
  $("navPj").hidden = !isPjAdm();
  $("navAktOb").hidden = !isRaja();
  if ($("navProyUsak")) $("navProyUsak").hidden = !isRaja();
  if ($("navQrisAdd")) $("navQrisAdd").hidden = !isQrisAdm();
  if ($("navYokke")) $("navYokke").hidden = !isRaja();
  $("navWeekly").hidden = lim || atf || !(D.duta || D.usak || D.senator || D.akuisisi || D.klik);
  if (isAdm()) loadUsers().catch(e => console.warn(e));
  else if (TAB === "users" || (TAB === "upload" && !isAtf()) || TAB === "log") TAB = "ringkasan";
  cifNav();
  if (TAB === "meja" && !isRatu()) TAB = "ringkasan";
  if (USER.role === "ratu" && !start._ratu) { start._ratu = 1; TAB = "meja"; }
  if (lim) { TAB = ["outbranch","bm"].includes(USER.role) ? "pjob" : "merchant"; MS.sel = null; }
  if (atf && !ATF_TABS.includes(TAB)) TAB = atfHome();
  if (TAB === "pengajuan" && !isPjAdm()) TAB = "ringkasan";
  if (window.PJ) window.PJ.onStart();
  $("footLine").textContent = `Data diperbarui ${D.generated}`;
  $("footLine").title = "Sumber: " + Object.values(D.sources || {}).filter(Boolean).join(", ");
  $("login").hidden = true; $("app").hidden = false;
  goTab(TAB);
}
/* ---- menu samping: kelompok dropdown (Kerja admin, Data produk, Akuisisi & dana, Weekly Report) dengan animasi buka-tutup pelan */
const NAV_KEY = "tbr-nav-open";
const navSaved = () => { try { return JSON.parse(localStorage.getItem(NAV_KEY) || "{}") || {}; } catch(e){ return {}; } };
function navGroup(g, open, anim = true){
  if (!g) return;
  const sub = g.querySelector(".nav-sub"), btn = g.querySelector(".nav-grp-btn");
  if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
  if (anim && g.classList.contains("open") === open) return;
  clearTimeout(sub._t);
  if (!anim || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)){ g.classList.toggle("open", open); sub.style.maxHeight = open ? "none" : ""; return; }
  if (open){ g.classList.add("open"); sub.style.maxHeight = "0px"; void sub.offsetHeight; sub.style.maxHeight = sub.scrollHeight + "px"; sub._t = setTimeout(() => { if (g.classList.contains("open")) sub.style.maxHeight = "none"; }, 720); }
  else { sub.style.maxHeight = sub.scrollHeight + "px"; void sub.offsetHeight; g.classList.remove("open"); sub.style.maxHeight = "0px"; }
}
function setWeekly(open){ navGroup($("navWeekly"), open); }
document.querySelectorAll("#tabs .nav-group").forEach(g => {
  const saved = navSaved()[g.id];
  navGroup(g, saved === undefined ? g.id !== "navWeekly" && g.id !== "grpDana" : !!saved, false);
  g.querySelector(".nav-grp-btn").addEventListener("click", () => {
    const open = !g.classList.contains("open"); navGroup(g, open);
    const m = navSaved(); m[g.id] = open; try { localStorage.setItem(NAV_KEY, JSON.stringify(m)); } catch(e){}
  });
});
$("tabs").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) goTab(b.dataset.tab); });
function navSec(){                     // judul kelompok menu tampil hanya bila ada menu terlihat di bawahnya
  let sec = null, any = false;
  const flush = () => { if (sec && sec.hidden !== !any) sec.hidden = !any; };   // ubah hanya bila berbeda (hindari loop observer)
  for (const el of $("tabs").children) {
    if (el.classList.contains("nav-sec")) { flush(); sec = el; any = false; }
    else if (!el.hidden) any = true;
  }
  flush();
  for (const g of $("tabs").querySelectorAll(".nav-sec-grp")){   // kelompok dropdown disembunyikan bila semua menunya tersembunyi
    const h = ![...g.querySelectorAll(".nav-sub > button")].some(b => !b.hidden);
    if (g.hidden !== h) g.hidden = h;
  }
}
new MutationObserver(ms => { if (ms.some(m => !m.target.classList.contains("nav-sec"))) navSec(); }).observe($("tabs"), {subtree:true, attributes:true, attributeFilter:["hidden"]});
navSec();
/* ---- Super Admin: masuk ke Dashboard Yokke tanpa login (token sekali pakai dari Edge Function Yokke) */
const YOKKE = {url:"https://enncreative.github.io/DashboardYokke/", fn:"https://tdeofaooumcvzynfyvvv.supabase.co/functions/v1/masuk-dari-tbr"};
if ($("navYokke")) $("navYokke").addEventListener("click", async () => {
  const b = $("navYokke"); if (b.disabled || !isRaja() || !SESSION) return;
  b.disabled = true; b.classList.add("busy");
  const w = window.open("about:blank", "_blank");          // dibuka langsung saat diklik supaya tidak diblokir browser
  if (w) { try { w.opener = null; w.document.title = "Membuka Dashboard Yokke…"; w.document.body.innerHTML = '<p style="font:16px system-ui;padding:24px">Membuka Dashboard Yokke…</p>'; } catch(e){} }
  try {
    await freshSession();
    const call = () => fetch(YOKKE.fn, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({tbr_token:SESSION.access_token})});
    let r = await call();
    if (r.status === 401 && SESSION.refresh_token) { await refreshSession(SESSION.refresh_token); r = await call(); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.token_hash) throw new Error(j.error || `Layanan Yokke belum siap (HTTP ${r.status})`);
    const url = YOKKE.url + "#tbr=" + encodeURIComponent(j.token_hash);
    if (w && !w.closed) w.location.replace(url); else window.open(url, "_blank", "noopener");
    logAct("buka dashboard yokke", j.username || "");
  } catch(e){ if (w && !w.closed) w.close(); alert("Tidak bisa masuk ke Dashboard Yokke: " + e.message); }
  b.disabled = false; b.classList.remove("busy");
});
["atmJenis","atmGroup","atmMetric","edcSeg","edcLob","edcTipe","lvmKelas"].forEach(id => $(id).addEventListener("change", renderTab));
$("lobArea").addEventListener("change", () => { $("lobCab").value = ""; renderEdcLob(); });
$("edcRankCab").addEventListener("change", renderEdcRank);
$("lvmUsakCab").addEventListener("change", renderLvmUsak);
$("lvmUsakArea").addEventListener("change", () => { $("lvmUsakCab").value = ""; renderLvmUsak(); });
$("lvFmt").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { LV.f = b.dataset.f; $("lvFmt").querySelectorAll("button").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", x === b); }); lvRe(); }));
$("lvBln").addEventListener("change", e => { LV.bln = +e.target.value; lvRe(); });
$("lvCab").addEventListener("change", lvRe);
$("lvScale").addEventListener("click", () => { LV.scale = LV.scale === "fokus" ? "nol" : "fokus"; lvRe(); });
["dtStat","usCab","usPrio","aqKelas"].forEach(id => $(id).addEventListener("change", renderTab));
["snCab","snStat"].forEach(id => $(id).addEventListener("change", renderSenatorUni));
$("ovEdcSeg").addEventListener("change", renderOvDrops);
["wSeg","wEnv"].forEach(id => $(id).addEventListener("change", () => { $("wCab").value = ""; renderWPR(); }));
$("wCab").addEventListener("change", renderWPR);
$("lobCab").addEventListener("change", renderEdcLob);
let msT; $("msQ").addEventListener("input", () => { clearTimeout(msT); msT = setTimeout(() => { MS.sel = null; MS.page = 0; msSearch(); }, 200); });
$("msField").addEventListener("change", () => { MS.sel = null; MS.page = 0; msSearch(); $("msQ").focus(); });
const toTop = $("toTop");
window.addEventListener("scroll", () => { toTop.classList.toggle("show", window.scrollY > 500); }, {passive:true});
toTop.addEventListener("click", () => window.scrollTo({top:0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"}));
// menu Kelolaan Outbranch: semua merchant milik satu kode cabang
function kelEdc(kc){
  const m = BOX.merchant; if (!m) return null;
  const L = m.labels.length, iY = L-3, iP = L-4, out = [];
  for (let i = 0; i < m.n; i++) if (m.c[i] === kc) out.push({i, nm:m.nm[i] || "–", mid:midTxt(m,i), on:m.on[i] || "", seg:m.s[i] || "", lob:m.l[i] || "",
    al:(m.al && m.al[i]) || "", edc:m.edc[i] || 0, rek:m.rek[i] || "", sv:mv(m,"sv",iY,i) || 0, svp:mv(m,"sv",iP,i) || 0, md:mv(m,"md",iY,i) || 0, tx:mv(m,"tx",iY,i) || 0});
  return {list:out, week:m.week, year:m.year};
}
function kelLvm(kc){
  const m = BOX.lvm; if (!m) return null; const out = [];
  const c = (o, i) => { const v = o ? cv(o, i) : ""; return v == null || v === "0" ? "" : String(v); };
  for (let i = 0; i < m.n; i++) if (m.c[i] === kc) out.push({i, nm:m.nm[i] || "–", mid:m.mid[i] || "", mid2:m.mid2[i] || "", g:c(m.g,i), st:c(m.st,i), lob:c(m.lob,i),
    al:(m.al && m.al[i]) || "", kab:c(m.kab,i), reg:m.d[i] || "", usak:!!m.u[i], sv:m.svy[i] || 0, fq:m.fqy[i] || 0, fb:m.fby[i] || 0, svm:m.svm[i] || 0, fqm:m.fqm[i] || 0});
  return {list:out, asof:m.asof};
}
function kelLvmAll(){                       // Add QRIS Super Admin: semua Livin' Merchant + area cabangnya
  const m = BOX.lvm; if (!m) return null; const out = [];
  const c = (o, i) => { const v = o ? cv(o, i) : ""; return v == null || v === "0" ? "" : String(v); };
  for (let i = 0; i < m.n; i++) out.push({i, kc:m.c[i] || "", area:BAREA[m.c[i]] || "", nm:String(m.nm[i] || "–"), mid:m.mid[i] || "", mid2:m.mid2[i] || "",
    lob:c(m.lob,i), al:(m.al && m.al[i]) || "", kab:c(m.kab,i), sv:m.svy[i] || 0});
  return {list:out, asof:m.asof};
}
function kelFind(q){                       // Add QRIS: cari MID di semua cabang (e-Channel dan Livin' Merchant)
  const key = v => String(v == null ? "" : v).replace(/[^0-9A-Za-z]/g, "").toUpperCase(), k = key(q), out = [];
  if (!k) return out;
  const me = BOX.merchant, ml = BOX.lvm;
  if (me) for (let i = 0; i < me.n; i++) if (key(midTxt(me, i)) === k) { const c = me.c[i]; const x = (kelEdc(c) || {list:[]}).list.find(r => r.i === i); if (x) out.push(Object.assign({k:"edc", kc:c}, x)); }
  if (ml) for (let i = 0; i < ml.n; i++) if (key(ml.mid[i]) === k || key(ml.mid2[i]) === k) { const c = ml.c[i]; const x = (kelLvm(c) || {list:[]}).list.find(r => r.i === i); if (x) out.push(Object.assign({k:"lvm", kc:c}, x)); }
  return out;
}
let KEL_WK = null;                         // MID e-Channel -> indeks baris, untuk tren minggu ini vs minggu lalu
function kelWk(mid){
  const m = BOX.merchant; if (!m) return null;
  if (!KEL_WK || KEL_WK.m !== m) { const ix = new Map(); for (let i = 0; i < m.n; i++) { const k = String(m.mid[i] || "").replace(/\D/g, ""); if (k && !ix.has(k)) ix.set(k, i); } KEL_WK = {m, ix}; }
  const i = KEL_WK.ix.get(String(mid || "").replace(/\D/g, "")); if (i == null) return null;
  const L = m.labels.length;
  return {i, week:m.week, sv:mv(m,"sv",L-1,i) || 0, svPrev:mv(m,"sv",L-2,i) || 0, tx:mv(m,"tx",L-1,i) || 0, txPrev:mv(m,"tx",L-2,i) || 0};
}
function kelOpen(kind, i){                 // buka performance lengkap di Cari Merchant
  const m = BOX[MS_MODES[kind].box]; if (!m) return;
  MS.mode = kind; MS.page = 0; MS.sel = {kind, i}; msModes();
  const nm = String(m.nm[i] || "").trim(), byNm = nm.length >= 3 || !m.mid[i];
  $("msField").value = byNm ? "nm" : "mid"; $("msQ").value = byNm ? nm : m.mid[i];
  goTab("merchant");
  setTimeout(() => { const d = $("msDetail"); if (d && d.innerHTML) d.scrollIntoView({block:"start"}); }, 400);
}
// jembatan untuk assets/pengajuan.js (fitur Pengajuan Payment Link)
window.TBR = {$, esc, sb, avatarHtml, editFoto:openFotoForm, goTab, logAct, dlgOpen, dlgClose, AuthErr, isPjAdm, xz:XZ, wpr:() => loadBox("wpr"),
  user:() => USER, tab:() => TAB, token:() => SESSION && SESSION.access_token, uid:() => SESSION && SESSION.user && SESSION.user.id,
  refresh:() => freshSession(true), fresh:() => freshSession(), jwtBad:JWT_BAD, base:SBU, key:CFG.supabaseAnonKey,
  // menu SV Drop Outbranch: merchant cabang sendiri + reason
  drop:{load:force => Promise.all([loadBox("merchant"), loadReasons(force)]), targets:dropTargets, reasonsFor, rsDate, rsTime, RS_KAT,
    box:() => BOX.merchant, form:(info, edit) => openReasonForm(info, edit), hook:fn => { REASON_HOOK = fn; },
    fC, fP, fRp, fN, edcTag, bn:c => bn(c), cabang:() => suCabangList(), cabangOptions, title},
  kelola:{load:k => loadBox(k === "lvm" ? "lvm" : "merchant"), edc:kelEdc, lvm:kelLvm, all:kelLvmAll, open:kelOpen, find:kelFind, wk:kelWk}, area:() => AREA,
  akq:() => D && D.akuisisi || null, lvmAcq:() => D && D.lvm && D.lvm.acq ? {asof:D.lvm.asof, acq:D.lvm.acq} : null};
})();
