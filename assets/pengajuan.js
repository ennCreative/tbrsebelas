/* Pengajuan Payment Link dan EDC (Pengajuan EDC tampil terkunci sampai 1 Januari 2027, lihat EDC_BUKA)
 * Outbranch: mengisi data, mengunduh template dokumen, mengisi Surat Pernyataan Overseas dari sistem,
 * mengupload dokumen PDF, mengirim, dan memantau status. Admin mengupload template dokumen.
 * Admin TBR, Admin Ratu, Super Admin: antrian pengajuan, Tim Pengecekan, pemeriksaan per dokumen, kirim email ke MTI,
 * balasan MTI, dan input MID. Setelah MID diisi, file dokumen dihapus dari sistem (riwayat tetap) dan performance WPR
 * merchant tampil di aplikasi Outbranch.
 * Dibuka untuk semua Outbranch mulai 14 Desember 2026 00.00 WITA; sebelum itu Versi Beta / akun penguji.
 */
(() => {
"use strict";
const T = window.TBR; if (!T) return;
const {$, esc, sb} = T;

const BUKA = new Date("2026-12-14T00:00:00+08:00");
const MAX_MB = 10;
const BEBAS_UKURAN = ["formulir"]; // Formulir Aplikasi boleh berukuran berapa pun (batas akhir dari penyimpanan Supabase)
const STAT = [
  {n:"Draf", d:"Belum dikirim. Lengkapi data dan dokumen, lalu kirim pengajuan.", c:"draft"},
  {n:"Aplikasi Masuk", d:"Mohon ditunggu karena sedang dalam antrian.", c:"in"},
  {n:"Aplikasi sedang di Cek", d:"Admin sedang memeriksa dokumen Anda.", c:"cek"},
  {n:"Dikembalikan", d:"Ada dokumen yang perlu diperbaiki. Lihat keterangan admin, ganti dokumennya, lalu kirim ulang.", c:"back"},
  {n:"Dokumen selesai di cek", d:"Semua dokumen lengkap dan sudah diperiksa admin.", c:"done"},
  {n:"Dokumen sudah ke MTI", d:"Dokumen sudah dikirim ke MTI. MID akan tampil di sini setelah merchant aktif.", c:"mti"},
  {n:"MID terbit", d:"Merchant sudah punya MID. Performance transaksinya tampil di bawah.", c:"mid"}];
const TIM = ["Endri", "Dedy", "Intan"];
const STEP_LBL = ["Masuk", "Dicek", "Selesai cek", "Ke MTI", "MID terbit"];
const stepLbl = () => STEP_LBL;
// EDC tahap 5: Super Admin meneruskan ke MTI (Dashboard Yokke); begitu Admin MTI membuka pengajuannya, status menjadi "sedang di cek SQM MTI"
const STAT_SQM = {n:"Dokumen sedang di cek SQM MTI", d:"Admin MTI sedang memeriksa dokumen Anda. MID akan tampil di sini setelah merchant aktif.", c:"mti"};
const stx = (s, prod, p) => prod === "edc" && s === 5 && p && p.sqm_at ? STAT_SQM : STAT[s];
// staging pengajuan Payment Link di MTI (diisi admin setelah dokumen sudah ke MTI)
const STAGE = [[10, "Doc Reg"], [20, "Data Entry"], [50, "Merchant Analyst"], [61, "Member Bank Approval 1"], [70, "Approval Completed"]];
const stageLbl = v => { const x = STAGE.find(a => a[0] === +v); return x ? `${x[0]} - ${x[1]}` : ""; };
const stageTag = p => p.mti_stage ? `<span class="pj-stage s${p.mti_stage}" title="Staging MTI">${esc(stageLbl(p.mti_stage))}</span>` : "";
const PROD = {edc:"EDC", plink:"Payment Link"};
const EDC_BUKA = new Date("2027-01-01T00:00:00+08:00");   // Pengajuan EDC tampil tapi terkunci sampai tanggal ini
const edcResmi = () => Date.now() >= EDC_BUKA.getTime();
const edcOn = () => edcResmi() || OB.betaEdc || !!(OB.me && OB.me.penguji_edc);   // resmi, Beta EDC dibuka, atau akun penguji EDC
const edcBeta = () => !edcResmi() && edcOn();
const EDC_ON = edcResmi();
const FITUR = EDC_ON ? "Pengajuan EDC & Payment Link" : "Pengajuan Payment Link";
const PRODUK_TXT = EDC_ON ? "EDC dan Payment Link" : "Payment Link";
const PG = {doku:"Doku", faspay:"Faspay", reddot:"Reddot", midtrans:"Midtrans"};
// template dokumen yang disediakan admin untuk Outbranch (kode sama dengan kode dokumen pengajuan)
const TPL = [
  {k:"rekomendasi", l:"Surat Rekomendasi Cabang", fmt:"docx", isi:1},
  {k:"formulir", l:"Formulir Aplikasi", fmt:"pdf"},
  {k:"overseas", l:"Surat Pernyataan Overseas", fmt:"docx", isi:1},
  ...Object.entries(PG).map(([g, n]) => ({k:"fds_pg", pg:g, l:`FDS Payment Gateway ${n}`, fmt:"pdf"})),
  {k:"foto_lokasi", l:"Foto Lokasi", fmt:"word"}];
// form yang diunduh Outbranch di Pengajuan EDC (formulir khusus EDC, terpisah dari formulir Payment Link)
const TPL_EDC = [{k:"formulir", pg:"edc", l:"Formulir Aplikasi EDC", fmt:"pdf", edc:1}];
const FMT = {pdf:{acc:".pdf,application/pdf", re:/\.pdf$/i, n:"PDF"}, word:{acc:".docx,.doc", re:/\.docx?$/i, n:"Word"}, docx:{acc:".docx", re:/\.docx$/i, n:"Word (.docx)"}};
const MIME = {pdf:"application/pdf", docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc:"application/msword"};
const JENIS = {perorangan:"Perorangan", badan:"Badan Usaha"};
const LBL = {
  rekomendasi:"Surat Rekomendasi Cabang", formulir:"Formulir Aplikasi", bds:"Capture BDS", nib_sku:"NIB / SKU", bapum:"Bapum", ktp_pemilik:"KTP Pemilik", foto_lokasi:"Foto Lokasi",
  npwp:"NPWP Perusahaan", nib:"NIB", akta:"Akta Pendirian / Perubahan Terakhir", sk:"SK Pendirian / Perubahan Terakhir",
  fds_pg:"FDS Payment Gateway", overseas:"Surat Pernyataan Overseas", akta_pendirian:"Akta Pendirian", sk_pendirian:"SK Pendirian",
  akta_perubahan:"Akta Perubahan Terakhir", sk_perubahan:"SK Perubahan Terakhir", sertifikat:"Sertifikat Standar", ktp_direktur:"KTP Direktur",
  ktp_pengurus:"KTP Pengurus", pricelist:"Pricelist (IDR / Rp)", invoice:"Invoice (IDR / Rp)"};
const AKSI = {login:"Login", buat:"Membuat pengajuan", upload:"Upload dokumen", ganti:"Ganti dokumen", "hapus dokumen":"Hapus dokumen",
  "ubah data":"Update data pengajuan", kirim:"Mengirim pengajuan", "kirim ulang":"Mengirim ulang pengajuan", status:"Status diubah admin", periksa:"Dokumen diperiksa admin",
  "tim pengecekan":"Tim Pengecekan", email:"Email ke MTI diantrikan", "email terkirim":"Email terkirim ke MTI", "email gagal":"Email ke MTI gagal",
  "balasan mti":"Balasan dari MTI", mid:"MID diisi", "dokumen dihapus":"File dokumen dihapus dari sistem", "buat surat":"Membuat surat dari sistem", yokke:"Dokumen ke MTI", "staging mti":"Staging MTI", sqm:"Dicek SQM MTI", "download zip":"Download ZIP dokumen"};
const AKSI_OB = {"staging mti":"Staging MTI", sqm:"Dicek SQM MTI", status:"Status diperbarui", "email terkirim":"Dokumen dikirim ke MTI", mid:"MID terbit", "dokumen dihapus":"File dokumen dihapus dari sistem"};

// daftar slot dokumen sesuai jenis pengajuan; urutan = urutan tampil
function slots(p){
  const s = (k, o={}) => Object.assign({k, l:LBL[k]}, o);
  if (p.produk === "plink") return [s("rekomendasi", {tpl:1, isi:1}), s("formulir", {tpl:1}), s("fds_pg", {tpl:1, pg:1}), s("overseas", {tpl:1, isi:1}), s("bds"), s("akta_pendirian"), s("sk_pendirian"), s("akta_perubahan"), s("sk_perubahan"),
    s("nib"), s("sertifikat", {opt:1, hint:"Jika ada"}), s("npwp"), s("ktp_direktur"), s("ktp_pengurus", {opt:1, multi:1, hint:"Jika ada. Tambahkan satu file untuk setiap pengurus."}),
    s("foto_lokasi", {tpl:1}), s("pricelist"), s("invoice")];
  if (p.jenis === "badan") return [s("formulir", {tpl:1}), s("npwp"), s("bds"), s("nib"), s("ktp_pemilik"), s("foto_lokasi", {tpl:1}), s("akta"), s("sk")];
  return [s("formulir", {tpl:1}), s("bds"), {k:"izin", l:"Izin usaha", choice:1}, s("ktp_pemilik"), s("foto_lokasi", {tpl:1})];
}
const izinKode = p => p.izin === "tidak" ? "bapum" : p.izin === "ada" ? "nib_sku" : null;
function wajib(p){            // kode dokumen wajib (sama dengan fungsi pj_wajib di server)
  return slots(p).filter(x => !x.opt).map(x => x.choice ? (izinKode(p) || "izin") : x.k);
}
const docsOf = (p, k) => (p.pengajuan_dok || []).filter(d => d.kode === k).sort((a,b) => a.urut - b.urut);
const kurangWajib = p => wajib(p).filter(k => !docsOf(p, k).length);
const kodePj = p => "PJ-" + new Date(p.created_at).toLocaleDateString("en-CA", {timeZone:"Asia/Makassar"}).slice(2,7).replace("-","") + "-" + String(p.id).padStart(4, "0");
const prodLbl = p => p.produk === "edc" ? `EDC ${JENIS[p.jenis] || ""}`.trim() : "Payment Link";
const fT = x => x ? new Date(x).toLocaleString("id-ID", {timeZone:"Asia/Makassar", day:"numeric", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit"}).replace(/\./g, ".") + " WITA" : "–";
const fD = x => x ? new Date(x).toLocaleDateString("id-ID", {timeZone:"Asia/Makassar", day:"numeric", month:"short", year:"numeric"}) : "–";
const fKB = n => n == null ? "" : n >= 1048576 ? (n/1048576).toLocaleString("id-ID", {maximumFractionDigits:1}) + " MB" : Math.max(1, Math.round(n/1024)) + " KB";
const statHtml = (s, prod, p) => `<span class="pj-st st-${stx(s, prod, p).c}">${esc(stx(s, prod, p).n)}</span>`;
const PDF_ICO = `<svg class="pj-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h8l5 5v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" fill="#fde8e6" stroke="#c0392b" stroke-width="1.4"/><path d="M14 2v5h5" fill="none" stroke="#c0392b" stroke-width="1.4"/><text x="12" y="17.5" text-anchor="middle" font-size="5.6" font-weight="800" fill="#c0392b" font-family="Arial">PDF</text></svg>`;

/* ------------------------------------------------------------------ server */
async function raw(path, opt={}, retry=true){             // permintaan ke Storage (bukan JSON)
  if (retry) await T.fresh();
  const r = await fetch(T.base + path, Object.assign({}, opt, {headers:Object.assign({apikey:T.key, Authorization:"Bearer " + T.token()}, opt.headers || {})}));
  if (retry && (r.status === 401 || (r.status === 400 || r.status === 403) && T.jwtBad.test(await r.clone().text().catch(() => "")))){ await T.refresh(); return raw(path, opt, false); }
  if (!r.ok){
    let m = "HTTP " + r.status; try { const j = await r.json(); m = j.message || j.error || m; } catch(e){}
    if (/mime|type/i.test(m)) m = "File harus berformat PDF.";
    if (/size|large|exceed/i.test(m)) m = "File terlalu besar untuk penyimpanan (batas 50 MB per file). Perkecil ukuran PDF lalu upload lagi.";
    if (/row-level|policy|unauthor/i.test(m)) m = "Tidak punya akses. Pengajuan yang sedang diproses admin tidak bisa diubah.";
    throw new Error(m);
  }
  return r;
}
const enc = path => path.split("/").map(encodeURIComponent).join("/");
const putFile = (path, file) => raw(`/storage/v1/object/pengajuan/${enc(path)}`, {method:"POST", headers:{"Content-Type":"application/pdf", "x-upsert":"false"}, body:file});
const getFile = path => raw(`/storage/v1/object/authenticated/pengajuan/${enc(path)}`).then(r => r.blob());
const delFile = path => raw(`/storage/v1/object/pengajuan`, {method:"DELETE", headers:{"Content-Type":"application/json"}, body:JSON.stringify({prefixes:[path]})}).catch(() => {});
const logPj = (aksi, detail="", pid=null) => sb("/rest/v1/pengajuan_log", {method:"POST", headers:{Prefer:"return=minimal"},
  body:{aksi, detail:String(detail || "").slice(0, 300), pengajuan_id:pid}}).catch(() => {});
const SEL = "select=*,pengajuan_dok(*)";
async function loadMine(){ return await sb(`/rest/v1/pengajuan?${SEL}&order=updated_at.desc`) || []; }
async function loadOne(id){ const r = await sb(`/rest/v1/pengajuan?id=eq.${id}&${SEL},profiles(nama,unit_kerja,username,jabatan)`); return r && r[0]; }
const errMsg = e => String(e && e.message || e).replace(/^.*?Dokumen wajib belum lengkap: (.*)$/, (m, k) => "Dokumen wajib belum lengkap: " + k.split(", ").map(x => LBL[x] || x).join(", "));

async function openPdf(d, target){                       // target: iframe untuk pratinjau, atau tab baru
  const w = target ? null : window.open("", "_blank");
  try {
    const url = URL.createObjectURL(await getFile(d.path));
    if (target) { target.src = url; return url; }
    if (w) w.location.href = url;
    else { const a = document.createElement("a"); a.href = url; a.download = d.nama_file || "dokumen.pdf"; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  } catch(e){ if (w) w.close(); alert("Dokumen tidak bisa dibuka: " + e.message); }
}

// format foto lokasi: dokumen Word (.doc) yang bisa langsung diisi foto, lalu disimpan sebagai PDF
function downloadFormatFoto(p){
  const cell = t => `<td style="border:1px solid #333;width:50%;height:230px;vertical-align:top;padding:6px"><b style="font-size:10pt">${t}</b><br><br><span style="color:#888;font-size:9pt">Tempel foto di sini</span></td>`;
  const row = (a, b) => `<tr><td style="border:1px solid #333;padding:5px;width:32%"><b>${a}</b></td><td style="border:1px solid #333;padding:5px">${esc(b || "")}</td></tr>`;
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>Format Foto Lokasi</title>
<style>@page{size:A4;margin:2cm}body{font-family:Arial;font-size:11pt}table{border-collapse:collapse;width:100%}</style></head><body>
<p style="text-align:center;font-size:14pt;font-weight:bold;margin:0">FORMAT FOTO LOKASI USAHA</p>
<p style="text-align:center;margin:2px 0 14px">Lampiran Pengajuan ${esc(PROD[p.produk])}${p.jenis ? " " + esc(JENIS[p.jenis]) : ""}</p>
<table>${row("Nama merchant", p.nama_merchant)}${row("Kode cabang", p.kode_cabang)}${row("Alamat lokasi usaha", "")}${row("Tanggal foto", "")}</table><br>
<table><tr>${cell("1. Tampak depan usaha, papan nama terlihat")}${cell("2. Tampak dalam / area usaha")}</tr>
<tr>${cell("3. Area kasir / tempat transaksi")}${cell("4. Lingkungan sekitar / akses jalan")}</tr></table>
<p style="font-size:9pt;color:#555">Petunjuk: tempel foto pada setiap kotak, isi alamat dan tanggal, lalu simpan sebagai PDF (File &gt; Save As &gt; PDF) sebelum diupload.</p>
<br><table style="width:60%"><tr><td style="padding:4px">Petugas,</td></tr><tr><td style="height:60px"></td></tr><tr><td style="border-top:1px solid #333;padding:4px">Nama &amp; tanda tangan</td></tr></table>
</body></html>`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿", html], {type:"application/msword"}));
  a.download = `Format_Foto_Lokasi_${String(p.nama_merchant || "Merchant").replace(/[^\w]+/g, "_").slice(0, 40)}.doc`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

/* ------------------------------------------------------------------ template dokumen (diupload admin) */
let TPLS = null;
const tplKey = (k, pg) => k + (pg ? ":" + pg : "");
async function loadTpl(force){
  if (TPLS && !force) return TPLS;
  try { const r = await sb("/rest/v1/pj_template?select=*"); TPLS = {}; (r || []).forEach(t => TPLS[tplKey(t.kode, t.pg)] = t); }
  catch(e){ TPLS = TPLS || {}; }
  return TPLS;
}
const tplOf = (k, pg) => TPLS && TPLS[tplKey(k, pg)];
const tplPath = path => `/storage/v1/object/pj_template/${enc(path)}`;
const getTpl = path => raw(`/storage/v1/object/authenticated/pj_template/${enc(path)}`).then(r => r.blob());
const delTplFile = path => raw(`/storage/v1/object/pj_template`, {method:"DELETE", headers:{"Content-Type":"application/json"}, body:JSON.stringify({prefixes:[path]})}).catch(() => {});
function tplHint(s){
  if (s.isi) return "Isi data surat dari sistem: Word dan PDF-nya dibuat otomatis. Bisa juga download template kosong.";
  if (s.pg) return "Pilih Payment Gateway, download template FDS-nya, isi, lalu upload sebagai PDF.";
  const t = TPL.find(x => x.k === s.k);
  return t && t.fmt === "pdf" ? "Download template, isi, lalu upload sebagai PDF." : "Download template Word, isi, simpan sebagai PDF, lalu upload.";
}
function saveBlob(blob, name){
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const safeNm = s => String(s || "Merchant").replace(/[^\w]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "Merchant";
async function dlTpl(k, p, btn){
  const pg = k === "fds_pg" ? p.pg : k === "formulir" && p.produk === "edc" ? "edc" : "";
  if (k === "fds_pg" && !pg) { alert("Pilih Payment Gateway dulu, lalu download template FDS-nya."); return; }
  const old = btn ? btn.innerHTML : ""; if (btn) { btn.disabled = true; btn.textContent = "Mengunduh…"; }
  try {
    await loadTpl(true);
    const t = tplOf(k, pg);
    if (t) saveBlob(await getTpl(t.path), t.nama_file || `${LBL[k]}.${t.path.split(".").pop()}`);
    else if (k === "foto_lokasi") downloadFormatFoto(p);
    else if (k === "overseas") saveBlob(await ovDefault(), "Template_Surat_Pernyataan_Overseas.docx");
    else if (k === "rekomendasi") saveBlob(await rekBlank(), "Template_Surat_Rekomendasi_Cabang.docx");
    else alert(`Template ${k === "fds_pg" ? `FDS Payment Gateway ${PG[pg]}` : pg === "edc" ? "Formulir Aplikasi EDC" : LBL[k]} belum disediakan admin. Hubungi Admin TBR.`);
  } catch(e){ alert("Template tidak bisa diunduh: " + e.message); }
  if (btn) { btn.disabled = false; btn.innerHTML = old; }
}

/* ------------------------------------------------------------------ Surat Pernyataan Overseas: isi otomatis dari sistem */
const LIB = {
  jszip:"https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js",
  docx:"https://cdn.jsdelivr.net/npm/docx-preview@0.3.5/dist/docx-preview.min.js",
  h2c:"https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js",
  jspdf:"https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js",
  ovdef:"assets/tpl_overseas.js?v=1",
  rekdef:"assets/tpl_rekomendasi.js?v=1"};
const LIBP = {};
const loadLib = k => LIBP[k] || (LIBP[k] = new Promise((ok, no) => {
  const sc = document.createElement("script"); sc.src = LIB[k]; sc.async = true;
  if (/^https:/.test(LIB[k])) sc.crossOrigin = "anonymous";
  sc.onload = ok; sc.onerror = () => { delete LIBP[k]; sc.remove(); no(new Error("Komponen pembuat dokumen gagal dimuat. Periksa koneksi internet lalu coba lagi.")); };
  document.head.appendChild(sc);
}));
async function ovDefault(){            // template bawaan: Surat Pernyataan Overseas yang diberikan TBR
  if (!window.TPL_OVERSEAS) await loadLib("ovdef");
  const b = atob(window.TPL_OVERSEAS), u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return new Blob([u], {type:MIME.docx});
}
async function ovTemplate(){ await loadTpl(true); const t = tplOf("overseas"); return t ? getTpl(t.path) : ovDefault(); }
const tglID = iso => new Date(iso + "T00:00:00").toLocaleDateString("id-ID", {day:"numeric", month:"long", year:"numeric"});
const cabNm = s => String(s || "").toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).replace(/\b(Kc|Kcp|Kk)\b/g, m => m.toUpperCase());

// isi template Word: titik-titik yang diberi komentar Word diisi sesuai komentarnya
// (Nama Direktur, Nama Cabang, Nama Perusahaan / PT, Tempat, Tanggal Bulan Tahun); titik-titik tanpa komentar diisi nama PT.
const DOTS = /[.…]{3,}/g;
const WNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
function ovVal(lbl, v){
  if (/tempat|tanggal|tgl/i.test(lbl)) return {tt:1};
  if (/direktur|bertanda/i.test(lbl)) return v.dir;
  if (/cabang/i.test(lbl)) return v.cab;
  if (/perusahaan|\bpt\b|merchant|badan usaha/i.test(lbl)) return v.pt;
  return null;
}
function replaceIn(nodes, fn){          // ganti teks lintas beberapa w:t tanpa merusak format run
  const txt = nodes.map(n => n.textContent), orig = txt.map(t => t.length), off = [];
  let o = 0; orig.forEach(l => { off.push(o); o += l; });
  const reps = fn(txt.join("")); if (!reps.length) return;
  for (const r of reps.slice().reverse()) {
    let put = false;
    for (let i = 0; i < nodes.length; i++) {
      const ns = off[i], ne = ns + orig[i], a = Math.max(r.s, ns), b = Math.min(r.e, ne);
      if (a > b || (a === b && !(r.s === r.e && r.s >= ns && r.s <= ne))) continue;
      const v = put ? "" : r.v; put = true;
      txt[i] = txt[i].slice(0, a - ns) + v + txt[i].slice(b - ns);
    }
  }
  nodes.forEach((n, i) => { if (n.textContent !== txt[i]) { n.textContent = txt[i]; n.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve"); } });
}
async function fillDocx(src, v){
  await loadLib("jszip");
  const zip = await window.JSZip.loadAsync(src);
  const dx = zip.file("word/document.xml"); if (!dx) throw new Error("Template bukan file Word .docx yang valid.");
  const P = new DOMParser(), doc = P.parseFromString(await dx.async("string"), "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("Isi template Word tidak bisa dibaca.");
  const cm = {}, cf = zip.file("word/comments.xml");
  if (cf) { const cd = P.parseFromString(await cf.async("string"), "application/xml");
    for (const c of cd.getElementsByTagNameNS(WNS, "comment")) cm[c.getAttributeNS(WNS, "id")] = c.textContent.trim(); }
  // kelompokkan teks: per komentar, atau per potongan paragraf di luar komentar
  const groups = new Map(), act = [];
  let par = 0, seg = 0;
  for (const e of [...doc.getElementsByTagNameNS(WNS, "*")]) {
    const n = e.localName, id = e.getAttributeNS(WNS, "id");
    if (n === "commentRangeStart") { act.push(id); seg++; }
    else if (n === "commentRangeEnd") { const i = act.lastIndexOf(id); if (i >= 0) act.splice(i, 1); seg++; }
    else if (n === "p") { par++; seg++; }
    else if (n === "t") {
      const c = act[act.length - 1], key = c != null ? "c" + c : `p${par}_${seg}`;
      if (!groups.has(key)) groups.set(key, {c, nodes:[]});
      groups.get(key).nodes.push(e);
    }
  }
  for (const g of groups.values()) {
    const lbl = g.c != null ? cm[g.c] || "" : null, val = lbl == null ? v.pt : ovVal(lbl, v);
    if (val == null) continue;
    replaceIn(g.nodes, all => {
      const m = [...all.matchAll(DOTS)].map(x => ({s:x.index, e:x.index + x[0].length}));
      if (val.tt) {
        if (m.length >= 2) return [{...m[0], v:v.tempat}, {...m[m.length - 1], v:v.tgl}, ...m.slice(1, -1).map(x => ({...x, v:""}))].sort((a, b) => a.s - b.s);
        return m.length ? [{...m[0], v:`${v.tempat}, ${v.tgl}`}] : [{s:0, e:all.length, v:`${v.tempat}, ${v.tgl}`}];
      }
      if (m.length) return m.map(x => ({...x, v:val}));
      return g.c != null && all.trim() ? [{s:0, e:all.length, v:val}] : [];
    });
  }
  // hapus komentar agar dokumen bersih
  for (const n of ["commentRangeStart", "commentRangeEnd"]) [...doc.getElementsByTagNameNS(WNS, n)].forEach(e => e.remove());
  [...doc.getElementsByTagNameNS(WNS, "commentReference")].forEach(e => { const r = e.parentNode; (r && r.localName === "r" ? r : e).remove(); });
  const parts = Object.keys(zip.files).filter(f => /^word\/comments[^/]*\.xml$/i.test(f));
  parts.forEach(f => zip.remove(f));
  const rel = zip.file("word/_rels/document.xml.rels");
  if (rel) zip.file("word/_rels/document.xml.rels", (await rel.async("string")).replace(/<Relationship\b[^>]*Target="comments[^"]*"[^>]*\/>/gi, ""));
  const ct = zip.file("[Content_Types].xml");
  if (ct) zip.file("[Content_Types].xml", (await ct.async("string")).replace(/<Override\b[^>]*PartName="\/word\/comments[^"]*"[^>]*\/>/gi, ""));
  // ukuran halaman untuk PDF (twip)
  const sp = [...doc.getElementsByTagNameNS(WNS, "sectPr")].pop(), at = (el, a, d) => el ? +(el.getAttributeNS(WNS, a) || d) : d;
  const sz = sp && sp.getElementsByTagNameNS(WNS, "pgSz")[0], mg = sp && sp.getElementsByTagNameNS(WNS, "pgMar")[0];
  const page = {w:at(sz, "w", 11906), h:at(sz, "h", 16838), mt:Math.abs(at(mg, "top", 1440)), mb:Math.abs(at(mg, "bottom", 1440))};
  let xml = new XMLSerializer().serializeToString(doc);
  if (!/^<\?xml/.test(xml)) xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + xml;
  zip.file("word/document.xml", xml);
  return {blob:await zip.generateAsync({type:"blob", mimeType:MIME.docx, compression:"DEFLATE"}), page};
}
// Word -> PDF di browser: tampilkan dokumen, foto per halaman, susun menjadi PDF
async function docxToPdf(d){
  await loadLib("jszip"); await Promise.all([loadLib("docx"), loadLib("h2c"), loadLib("jspdf")]);
  const pg = d.page, wrap = document.createElement("div"), host = document.createElement("div");
  wrap.className = "ov-render"; wrap.setAttribute("aria-hidden", "true"); wrap.appendChild(host); document.body.appendChild(wrap);
  try {
    await window.docx.renderAsync(d.blob, host, null, {inWrapper:false, ignoreHeight:true, breakPages:true, renderHeaders:true, renderFooters:true, renderComments:false, experimental:true});
    await (document.fonts ? document.fonts.ready : null);
    const secs = [...host.querySelectorAll("section.docx")]; if (!secs.length) throw new Error("Dokumen kosong.");
    const W = pg.w / 20, H = pg.h / 20;
    const pdf = new window.jspdf.jsPDF({unit:"pt", format:[W, H], orientation:W > H ? "l" : "p", compress:true});
    let first = true;
    for (const sec of secs) {
      sec.style.paddingTop = sec.style.paddingBottom = "0"; sec.style.minHeight = "0"; sec.style.marginBottom = "0"; sec.style.boxShadow = "none";
      const cv = await window.html2canvas(sec, {scale:2, backgroundColor:"#ffffff", logging:false, scrollX:0, scrollY:0,
        onclone:(cd) => { const w = cd.querySelector(".ov-render"); if (w) w.style.cssText = "position:absolute;left:0;top:0;opacity:1;overflow:visible;width:auto;height:auto"; }});
      const k = cv.width / pg.w, step = Math.floor((pg.h - pg.mt - pg.mb) * k);
      const ctx = cv.getContext("2d", {willReadFrequently:true});
      const white = y => { const r = ctx.getImageData(0, y, cv.width, 1).data; for (let i = 0; i < r.length; i += 12) if (r[i] < 235 || r[i+1] < 235 || r[i+2] < 235) return false; return true; };
      let y = 0;
      while (y < cv.height) {
        let end = Math.min(cv.height, y + step);
        if (end < cv.height) { let c = end; while (c > y + step * 0.7 && !white(c)) c--; if (c > y + step * 0.7) end = c; }
        const h = end - y; if (h < 4) break;
        let blank = true; for (let r = y; r < end && blank; r += 3) blank = white(r);
        if (!blank || first) {
          const pc = document.createElement("canvas"); pc.width = cv.width; pc.height = h;
          const px = pc.getContext("2d"); px.fillStyle = "#fff"; px.fillRect(0, 0, pc.width, h); px.drawImage(cv, 0, y, cv.width, h, 0, 0, cv.width, h);
          if (!first) pdf.addPage([W, H], W > H ? "l" : "p");
          pdf.addImage(pc.toDataURL("image/jpeg", 0.9), "JPEG", 0, pg.mt / 20, W, h / k / 20); first = false;
        }
        y = end;
      }
    }
    return pdf.output("blob");
  } finally { wrap.remove(); }
}
async function openOverseas(p, edit){
  const today = new Date().toLocaleDateString("en-CA", {timeZone:"Asia/Makassar"});
  const v = Object.assign({pt:p.nama_merchant || "", dir:"", cab:"", tempat:"", tgl:today}, p.ov || {});
  if (!v.cab && p.kode_cabang) { try { const r = await sb(`/rest/v1/cabang?kode=eq.${encodeURIComponent(p.kode_cabang)}&select=nama`); if (r && r[0]) v.cab = cabNm(r[0].nama); } catch(e){} }
  const f = (id, k, lbl, attrs, hint) => `<div><label for="${id}">${lbl}</label><input id="${id}" data-ov="${k}" value="${esc(v[k] || "")}" ${attrs}>${hint ? `<small class="ob-hint">${hint}</small>` : ""}</div>`;
  T.dlgOpen("Isi Surat Pernyataan Overseas", `${kodePj(p)}, ${p.nama_merchant}`, `<form id="ovF" class="rs-form ob-form ov-form" novalidate>
    <p class="ob-hint">Isian ini menggantikan titik-titik di surat. Titik-titik tanpa keterangan diisi nama perusahaan.</p>
    ${f("ovPt", "pt", "Nama perusahaan (PT)", `required maxlength="150" autocomplete="off"`, "Tulis lengkap, mis. PT Maju Bersama Sejahtera.")}
    ${f("ovDir", "dir", "Nama direktur", `required maxlength="100" autocomplete="off"`)}
    ${f("ovCab", "cab", "Nama cabang Bank Mandiri", `required maxlength="100" autocomplete="off"`, "Cabang pada Perjanjian Kerjasama dengan perusahaan.")}
    <div class="ov-2">${f("ovTempat", "tempat", "Tempat", `required maxlength="60" autocomplete="off" placeholder="Mis. Denpasar"`)}${f("ovTgl", "tgl", "Tanggal surat", `type="date" required`)}</div>
    <p class="ob-err" id="ovErr" role="alert"></p>
    <div class="ov-acts"><button class="ob-btn pri" type="submit">Download PDF</button><button class="ob-btn" type="button" data-act="word">Download Word</button>
      ${edit ? `<button class="ob-btn" type="button" data-act="pakai">Simpan PDF ke pengajuan</button>` : ""}</div>
    <small class="ob-hint">Bila surat perlu tanda tangan direktur, download PDF atau Word, tanda tangani, lalu upload hasil scan-nya di dokumen Surat Pernyataan Overseas.</small></form>`);
  const form = $("ovF"), err = $("ovErr");
  const read = () => { const o = {}; form.querySelectorAll("[data-ov]").forEach(i => o[i.dataset.ov] = i.value.trim()); return o; };
  const go = async act => {
    const o = read(); err.className = "ob-err"; err.textContent = "";
    const miss = [["pt", "nama perusahaan"], ["dir", "nama direktur"], ["cab", "nama cabang"], ["tempat", "tempat"], ["tgl", "tanggal"]].filter(([k]) => !o[k]).map(x => x[1]);
    if (miss.length) { err.textContent = "Lengkapi " + miss.join(", ") + "."; return; }
    const bs = [...form.querySelectorAll("button")]; bs.forEach(b => b.disabled = true);
    try {
      if (edit && JSON.stringify(o) !== JSON.stringify(p.ov || {})) { await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{ov:o}}); p.ov = o; }
      err.textContent = "Menyiapkan surat…";
      const d = await fillDocx(await ovTemplate(), {pt:o.pt, dir:o.dir, cab:o.cab, tempat:o.tempat, tgl:tglID(o.tgl)});
      const nm = `Surat_Pernyataan_Overseas_${safeNm(o.pt)}`;
      if (act === "word") { saveBlob(d.blob, nm + ".docx"); logPj("buat surat", "Surat Pernyataan Overseas, Download Word", p.id); err.className = "ob-err ok"; err.textContent = "File Word sudah diunduh."; }
      else {
        err.textContent = "Membuat PDF…";
        const pdf = await docxToPdf(d);
        if (act === "pakai") {
          err.textContent = "Mengupload PDF ke pengajuan…";
          await uploadDoc(p, "overseas", 0, new File([pdf], nm + ".pdf", {type:"application/pdf"}));
          T.dlgClose(); renderOb(); return;
        }
        saveBlob(pdf, nm + ".pdf"); logPj("buat surat", "Surat Pernyataan Overseas, Download PDF", p.id); err.className = "ob-err ok"; err.textContent = "File PDF sudah diunduh.";
      }
    } catch(e){ console.error(e); err.className = "ob-err"; err.textContent = "Gagal membuat surat: " + errMsg(e); }
    bs.forEach(b => b.disabled = false);
  };
  form.onsubmit = e => { e.preventDefault(); go("pdf"); };
  form.querySelectorAll("button[data-act]").forEach(b => b.onclick = () => go(b.dataset.act));
}

/* ------------------------------------------------------------------ Surat Rekomendasi Cabang: form -> Word/PDF */
// template memakai penanda {{kunci}}; penanda yang tidak diisi dikosongkan
const TAG = /\{\{\s*(\w+)\s*\}\}/g;
async function rekDefault(){
  if (!window.TPL_REKOMENDASI) await loadLib("rekdef");
  const b = atob(window.TPL_REKOMENDASI), u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return new Blob([u], {type:MIME.docx});
}
async function hasTags(src){
  try { await loadLib("jszip"); const z = await window.JSZip.loadAsync(src), f = z.file("word/document.xml");
        return !!f && /\{\{\s*\w+\s*\}\}/.test((await f.async("string")).replace(/<[^>]+>/g, "")); }
  catch(e){ return false; }
}
async function rekTemplate(){            // template admin dipakai bila berisi penanda; selain itu template bawaan
  await loadTpl(true); const t = tplOf("rekomendasi");
  if (t && /\.docx$/i.test(t.path)) { const b = await getTpl(t.path); if (await hasTags(b)) return {b, own:true}; }
  return {b:await rekDefault(), own:false};
}
async function rekBlank(){ const d = await fillTags(await rekDefault(), null); return d.blob; }
async function fillTags(src, v){
  await loadLib("jszip");
  const zip = await window.JSZip.loadAsync(src);
  if (!zip.file("word/document.xml")) throw new Error("Template bukan file Word .docx yang valid.");
  const P = new DOMParser(), parts = Object.keys(zip.files).filter(f => /^word\/(document|header\d*|footer\d*)\.xml$/i.test(f));
  let page = null;
  for (const f of parts) {
    const doc = P.parseFromString(await zip.file(f).async("string"), "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("Isi template Word tidak bisa dibaca.");
    const groups = new Map();
    for (const t of [...doc.getElementsByTagNameNS(WNS, "t")]) {
      let p = t.parentNode; while (p && !(p.localName === "p" && p.namespaceURI === WNS)) p = p.parentNode;
      if (!groups.has(p)) groups.set(p, []); groups.get(p).push(t);
    }
    for (const nodes of groups.values())
      replaceIn(nodes, all => [...all.matchAll(TAG)].map(m => ({s:m.index, e:m.index + m[0].length,
        v: v ? String(v[m[1]] ?? "") : "………"})));
    if (/document\.xml$/i.test(f)) {
      const sp = [...doc.getElementsByTagNameNS(WNS, "sectPr")].pop(), at = (el, a, d) => el ? +(el.getAttributeNS(WNS, a) || d) : d;
      const sz = sp && sp.getElementsByTagNameNS(WNS, "pgSz")[0], mg = sp && sp.getElementsByTagNameNS(WNS, "pgMar")[0];
      page = {w:at(sz, "w", 11906), h:at(sz, "h", 16838), mt:Math.abs(at(mg, "top", 1440)), mb:Math.abs(at(mg, "bottom", 1440))};
    }
    let xml = new XMLSerializer().serializeToString(doc);
    if (!/^<\?xml/.test(xml)) xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + xml;
    zip.file(f, xml);
  }
  return {blob:await zip.generateAsync({type:"blob", mimeType:MIME.docx, compression:"DEFLATE"}), page};
}
const BULAN = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
const tglRek = iso => { const [y, m, d] = iso.split("-"); return `${d}-${BULAN[+m - 1]}-${y}`; };
const digit = s => String(s || "").replace(/\D/g, "");
const rupiah = s => { const d = digit(s).replace(/^0+(?=\d)/, ""); return d ? d.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : ""; };
const plNm = s => { const t = String(s || "").trim().replace(/\s*-\s*PL$/i, ""); return t ? t + " - PL" : ""; };
const EMAIL_UMUM = /@(gmail|googlemail|yahoo|ymail|rocketmail|hotmail|outlook|live|msn|icloud|me|mac|aol|proton|protonmail|mail|gmx|zoho|yandex)\.[a-z.]+$/i;
const REK_PG = ["Doku", "Faspay", "Midtrans", "Reddot", "Lainnya"];
async function openRekomendasi(p, edit){
  const today = new Date().toLocaleDateString("en-CA", {timeZone:"Asia/Makassar"});
  const v = Object.assign({nomor:"", tgl:today, merchant:p.nama_merchant || "", pt:"", alamat:"", web:"", rek:p.no_rek || "", pic:"", pic_hp:"", pic_email:"",
    owner:"", owner_hp:"", owner_email:"", jenis_usaha:p.jenis_usaha || "", lama_th:"", lama_bl:"", pg:PG[p.pg] || "", pg_lain:"", omset:"", barang:"",
    karyawan:"", sv:"", funding:"", mdr:"", sv_th:"", funding_th:"", bm:""}, p.rek || {});
  const rp = ["omset", "sv", "funding", "sv_th", "funding_th"];
  rp.forEach(k => v[k] = rupiah(v[k]));
  const f = (k, lbl, attrs = "", hint = "", pre = "") => `<div><label for="rk_${k}">${lbl}</label>${pre ? `<div class="rk-pre"><span>${pre}</span>` : ""}<input id="rk_${k}" data-rk="${k}" value="${esc(v[k] || "")}" autocomplete="off" ${attrs}>${pre ? "</div>" : ""}${hint ? `<small class="ob-hint">${hint}</small>` : ""}</div>`;
  const money = (k, lbl, hint) => f(k, lbl, `inputmode="numeric" data-rp="1" maxlength="22"`, hint, "Rp");
  const mail = (k, lbl) => f(k, lbl, `type="email" maxlength="120"`, "Wajib memakai email domain perusahaan, mis. nama@perusahaan.co.id. Email umum seperti Gmail atau Yahoo tidak diterima.");
  const hp = (k, lbl) => f(k, lbl, `type="tel" inputmode="tel" maxlength="20"`);
  T.dlgOpen("Isi Surat Rekomendasi Cabang", `${kodePj(p)}, ${p.nama_merchant}`, `<form id="rkF" class="rs-form ob-form ov-form rk-form" novalidate>
    <p class="ob-hint">Isian ini mengisi Surat Rekomendasi Cabang. Bagian yang tidak ada di form (Target Market, Fasilitas, Informasi Website) tetap seperti template.</p>
    <h4 class="rk-h">Surat</h4>
    ${f("nomor", "Nomor surat", `maxlength="60" placeholder="R11.BR.RNN/000/2026"`, "Contoh: R11.BR.RNN/000/2026")}
    <div class="ov-2">${f("tgl", "Tanggal surat", `type="date"`, "Tertulis di surat: dd-bulan-yyyy")}<div><label>Lampiran</label><p class="rk-fix">-</p></div></div>
    ${f("merchant", "Nama merchant", `maxlength="120"`, "Mengisi Perihal. Di Usulan MDR otomatis ditulis dengan akhiran “ - PL”.")}
    <h4 class="rk-h">1.1 Data calon merchant</h4>
    ${f("pt", "Nama perusahaan", `maxlength="150"`)}${f("alamat", "Alamat / domisili usaha", `maxlength="250"`)}
    ${f("web", "Nama website / aplikasi", `maxlength="150"`)}${f("rek", "Nomor rekening di Mandiri", `inputmode="numeric" maxlength="20"`)}
    ${f("pic", "Nama PIC merchant", `maxlength="100"`)}<div class="ov-2">${hp("pic_hp", "Telepon/HP PIC")}${mail("pic_email", "Email PIC")}</div>
    ${f("owner", "Nama owner", `maxlength="100"`)}<div class="ov-2">${hp("owner_hp", "Telepon/HP owner")}${mail("owner_email", "Email owner")}</div>
    <h4 class="rk-h">1.2 Informasi usaha</h4>
    ${f("jenis_usaha", "Jenis usaha", `maxlength="200"`, "Sesuai KBLI, mis. 47911 - Perdagangan Eceran Melalui Media Untuk Komoditi Makanan.")}
    <div class="ov-2">${f("lama_th", "Lama usaha (tahun)", `type="number" min="0" max="99" inputmode="numeric"`)}${f("lama_bl", "Lama usaha (bulan)", `type="number" min="0" max="11" inputmode="numeric"`)}</div>
    <div><label for="rk_pg">Payment Gateway</label><select id="rk_pg" data-rk="pg"><option value="">Pilih Payment Gateway</option>${REK_PG.map(n => `<option ${v.pg === n ? "selected" : ""}>${n}</option>`).join("")}</select></div>
    <div id="rkPgL" ${v.pg === "Lainnya" ? "" : "hidden"}>${f("pg_lain", "Nama Payment Gateway lainnya", `maxlength="60"`)}</div>
    ${money("omset", "Jumlah omzet per bulan", "Minimal Rp 75.000.000. Persentase cara bayar dan frekuensi transaksi tetap seperti template.")}
    ${f("barang", "Barang / jasa yang dijual", `maxlength="200"`)}
    <div class="ov-2"><div><label>Model bisnis</label><p class="rk-fix">Retail</p></div>${f("karyawan", "Jumlah karyawan (orang)", `type="number" min="1" max="99999" inputmode="numeric"`)}</div>
    <h4 class="rk-h">2. Potensi merchant</h4>
    <div class="ov-2">${money("sv", "Sales volume rata-rata per bulan")}${money("funding", "Funding per tahun")}</div>
    <h4 class="rk-h">3. Usulan MDR</h4>
    <div class="ov-2"><div><label>Nama merchant</label><p class="rk-fix" id="rkPl">${esc(plNm(v.merchant)) || "-"}</p></div>${f("mdr", "MDR usulan (%)", `inputmode="decimal" maxlength="5" placeholder="2,2"`, "Minimal 2,2%, maksimal 2,5%.")}</div>
    <h4 class="rk-h">4. Rekomendasi</h4>
    <div class="ov-2">${money("sv_th", "Sales volume per tahun", "Otomatis 12 × sales volume per bulan. Bisa diubah.")}${money("funding_th", "Funding sebesar", "Otomatis sama dengan funding. Bisa diubah.")}</div>
    <p class="ob-hint" id="rkKal"></p>
    <h4 class="rk-h">Tanda tangan</h4>
    ${f("bm", "Nama Branch Manager (BM)", `maxlength="100"`, "Ditulis di kolom Diusulkan oleh.")}
    <p class="ob-err" id="rkErr" role="alert"></p>
    <div class="ov-acts"><button class="ob-btn pri" type="submit">Download PDF</button><button class="ob-btn" type="button" data-act="word">Download Word</button>
      ${edit ? `<button class="ob-btn" type="button" data-act="pakai">Simpan PDF ke pengajuan</button>` : ""}</div>
    <small class="ob-hint">Surat perlu ditandatangani BM, ATFM, dan Area Head. Download PDF atau Word, tanda tangani, lalu upload hasil scan-nya di dokumen Surat Rekomendasi Cabang.</small></form>`);
  const form = $("rkF"), err = $("rkErr"), el = k => form.querySelector(`[data-rk="${k}"]`);
  const auto = {sv_th:!v.sv_th, funding_th:!v.funding_th};
  const kal = () => { const m = el("merchant").value, mdr = el("mdr").value.trim();
    $("rkPl").textContent = plNm(m) || "-";
    $("rkKal").textContent = mdr && m.trim() ? `Kalimat rekomendasi: "... dengan MDR ${mdr}% kepada merchant ${plNm(m)}."` : ""; };
  form.querySelectorAll("[data-rp]").forEach(i => i.addEventListener("input", () => {
    const k = i.dataset.rk, pos = i.value.length - i.selectionStart; i.value = rupiah(i.value);
    try { i.setSelectionRange(i.value.length - pos, i.value.length - pos); } catch(e){}
    if (k in auto) auto[k] = !i.value;
    if (k === "sv" && auto.sv_th) el("sv_th").value = digit(i.value) ? rupiah(String(BigInt(digit(i.value)) * 12n)) : "";
    if (k === "funding" && auto.funding_th) el("funding_th").value = i.value;
  }));
  el("pg").onchange = () => { $("rkPgL").hidden = el("pg").value !== "Lainnya"; };
  el("merchant").addEventListener("input", kal); el("mdr").addEventListener("input", kal); kal();
  const read = () => { const o = {}; form.querySelectorAll("[data-rk]").forEach(i => o[i.dataset.rk] = i.value.trim()); return o; };
  const cek = o => {
    const lbl = {nomor:"nomor surat", tgl:"tanggal", merchant:"nama merchant", pt:"nama perusahaan", alamat:"alamat", web:"website/aplikasi", rek:"nomor rekening",
      pic:"nama PIC", pic_hp:"telepon PIC", pic_email:"email PIC", owner:"nama owner", owner_hp:"telepon owner", owner_email:"email owner", jenis_usaha:"jenis usaha",
      pg:"Payment Gateway", omset:"omzet", barang:"barang/jasa", karyawan:"jumlah karyawan", sv:"sales volume per bulan", funding:"funding", mdr:"MDR",
      sv_th:"sales volume per tahun", funding_th:"funding sebesar", bm:"nama BM"};
    const miss = Object.keys(lbl).filter(k => !o[k]).map(k => lbl[k]);
    if (o.pg === "Lainnya" && !o.pg_lain) miss.push("nama Payment Gateway lainnya");
    if (!o.lama_th && !o.lama_bl) miss.push("lama usaha");
    if (miss.length) return "Lengkapi " + miss.join(", ") + ".";
    for (const [k, n] of [["pic_email", "PIC"], ["owner_email", "owner"]]) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(o[k])) return `Email ${n} tidak valid.`;
      if (EMAIL_UMUM.test(o[k])) return `Email ${n} wajib memakai email domain perusahaan, bukan email umum seperti Gmail atau Yahoo.`;
    }
    for (const [k, n] of [["pic_hp", "PIC"], ["owner_hp", "owner"]]) if (!/^\+?[\d\s-]{8,20}$/.test(o[k]) || digit(o[k]).length < 8) return `Nomor telepon ${n} tidak valid.`;
    if (!/^\d{10,16}$/.test(digit(o.rek)) || /[^\d\s.-]/.test(o.rek)) return "Nomor rekening Mandiri harus 10 sampai 16 digit angka.";
    if (+(o.lama_bl || 0) > 11) return "Lama usaha (bulan) diisi 0 sampai 11.";
    if (+digit(o.omset) < 75000000) return "Jumlah omzet minimal Rp 75.000.000 per bulan.";
    if (!(+o.karyawan >= 1)) return "Jumlah karyawan minimal 1 orang.";
    const mdr = +o.mdr.replace(",", ".");
    if (!/^\d+([.,]\d{1,2})?$/.test(o.mdr) || !(mdr >= 2.2 && mdr <= 2.5)) return "MDR usulan minimal 2,2% dan maksimal 2,5%.";
    return "";
  };
  const go = async act => {
    const o = read(); err.className = "ob-err"; err.textContent = "";
    const bad = cek(o); if (bad) { err.textContent = bad; return; }
    if (o.pg !== "Lainnya") o.pg_lain = "";
    const bs = [...form.querySelectorAll("button")]; bs.forEach(b => b.disabled = true);
    try {
      if (edit && JSON.stringify(o) !== JSON.stringify(p.rek || {})) { await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{rek:o}}); p.rek = o; }
      err.textContent = "Menyiapkan surat…";
      const mdr = (+o.mdr.replace(",", ".")).toString().replace(".", ",");
      const val = Object.assign({}, o, {tanggal:tglRek(o.tgl), merchant_pl:plNm(o.merchant), pg:o.pg === "Lainnya" ? o.pg_lain : o.pg, mdr,
        lama_th:o.lama_th || "0", lama_bl:o.lama_bl || "0", rek:digit(o.rek)});
      rp.forEach(k => val[k] = rupiah(o[k]));
      const tp = await rekTemplate(), d = await fillTags(tp.b, val);
      const nm = `Surat_Rekomendasi_Cabang_${safeNm(o.merchant)}`;
      if (act === "word") { saveBlob(d.blob, nm + ".docx"); logPj("buat surat", "Surat Rekomendasi Cabang, Download Word", p.id); err.className = "ob-err ok"; err.textContent = "File Word sudah diunduh."; }
      else {
        err.textContent = "Membuat PDF…";
        const pdf = tp.own ? await docxToPdf(d) : await rekPdf(val, tp.b);
        if (act === "pakai") {
          err.textContent = "Mengupload PDF ke pengajuan…";
          await uploadDoc(p, "rekomendasi", 0, new File([pdf], nm + ".pdf", {type:"application/pdf"}));
          T.dlgClose(); renderOb(); return;
        }
        saveBlob(pdf, nm + ".pdf"); logPj("buat surat", "Surat Rekomendasi Cabang, Download PDF", p.id); err.className = "ob-err ok"; err.textContent = "File PDF sudah diunduh.";
      }
    } catch(e){ console.error(e); err.className = "ob-err"; err.textContent = "Gagal membuat surat: " + errMsg(e); }
    bs.forEach(b => b.disabled = false);
  };
  form.onsubmit = e => { e.preventDefault(); go("pdf"); };
  form.querySelectorAll("button[data-act]").forEach(b => b.onclick = () => go(b.dataset.act));
}

// PDF Surat Rekomendasi: digambar dari tata letak HTML yang meniru template Word (2 halaman A4), bukan dari pembaca Word,
// supaya hasilnya sama dengan Word (jarak baris, garis tabel, logo di setiap halaman).
const RK_CSS = `.rk-pg{width:794px;height:1123px;box-sizing:border-box;padding:96px 96px 60px;position:relative;background:#fff;color:#000;
font:13.33px/1.31 Calibri,Carlito,"Segoe UI",Arial,sans-serif;overflow:hidden}
.rk-pg *{box-sizing:border-box}.rk-pg p{margin:0}.rk-pg b{font-weight:700}
.rk-logo{position:absolute;left:520px;top:28px;width:235px;height:68px;object-fit:contain}
.rk-pg table{border-collapse:collapse;width:100%;font-size:inherit}
.rk-pg td,.rk-pg th{padding:0 6px;border:0;white-space:normal;overflow-wrap:anywhere;position:static;background:none;color:inherit;font-size:inherit;cursor:auto;user-select:auto;vertical-align:top;font-weight:400;text-align:left}
.rk-pg .rk-bd td,.rk-pg .rk-bd th{border:1px solid #000}
.rk-num{display:flex}.rk-num>span:first-child{width:29px;padding-left:8px;flex:none;font-weight:700}
.rk-in{padding-left:29px}.rk-j{text-align:justify}
.rk-pg .rk-hd th{background:#1F3864;color:#fff;font-weight:700;text-align:center}
.rk-pg .rk-ttd th{background:#002060;color:#fff;font-weight:700;text-align:center}
.rk-pg .rk-ttd td{width:33.33%}.rk-c{text-align:center!important}`;
function rekPages(v, logo){
  const e = s => esc(s == null ? "" : String(s)), L = logo ? `<img class="rk-logo" src="${logo}" alt="">` : "";
  const row = (a, b) => `<tr><td style="width:199px">${a}</td><td>${b}</td></tr>`;
  const p1 = `<section class="rk-pg">${L}
<table style="width:auto;margin-left:-6px"><tr><td style="width:80px">Nomor</td><td>: ${e(v.nomor)}</td></tr><tr><td>Tanggal</td><td>: ${e(v.tanggal)}</td></tr><tr><td>Lampiran</td><td>: -</td></tr></table>
<div style="margin-top:18px">Kepada<br>PT Bank Mandiri (Persero) Tbk<br><b>Transaction Banking Retail Sales Group<br>Transaction Banking E-commerce<br>Menara Mandiri I Lt. 17<br>Jl. Jend Sudirman Kav 54 - 5<br>Jakarta 12190</b></div>
<p style="margin-top:18px">Perihal : <b><u>Rekomendasi <i>Merchant E-Commerce</i> ${e(v.merchant)}</u></b></p>
<p class="rk-j" style="margin-top:18px">Sehubungan dengan permohonan kerjasama <i>Merchant E-Commerce</i> Bank Mandiri, bersama ini kami rekomendasikan permohonan tersebut dengan data nasabah/calon merchant sebagai berikut:</p>
<div class="rk-num" style="margin-top:10px"><span>1.</span><b>LATAR BELAKANG INFORMASI MERCHANT</b></div>
<p class="rk-in"><b>1.1&nbsp; Data Calon <i>Merchant</i></b></p>
<div style="margin-left:32px"><table class="rk-bd">
${row("Nama Perusahaan", e(v.pt))}${row("Alamat/Domisili Usaha", e(v.alamat))}${row("Nama <i>Website</i>/Aplikasi", e(v.web))}${row("Nomor Rekening di Mandiri", e(v.rek))}
${row("Nama PIC Merchant", e(v.pic))}${row("Telepon/HP", e(v.pic_hp))}${row("Email", e(v.pic_email))}${row("Nama <i>Owner</i>", e(v.owner))}${row("Telepon/HP", e(v.owner_hp))}${row("Email", e(v.owner_email))}</table></div>
<p class="rk-in" style="margin-top:18px"><b>1.2 Informasi Usaha</b></p>
<div style="margin-left:35px"><table class="rk-bd">
${row("Jenis Usaha", e(v.jenis_usaha))}${row("Lama Usaha", `${e(v.lama_th)} Tahun ${e(v.lama_bl)} Bulan`)}${row("<i>Payment Gateway</i>", e(v.pg))}
${row("Jumlah Omset", `Rp <u>${e(v.omset)},-</u>/bulan<br>Transfer : 30% Credit Card : 60% Cash : 5% Other : 5%`)}${row("Frekuensi Transaksi", "20 /bulan")}
${row("Barang/Jasa yang dijual", e(v.barang))}${row("Model Bisnis", "Retail")}${row("Jumlah Member/ User terdaftar", "-")}${row("Jumlah Karyawan", `${e(v.karyawan)} Orang`)}
${row("Target Market", "&nbsp;☒ Indonesia (default)&nbsp;&nbsp;&nbsp;&nbsp; ☒ Internasional")}
${row("Fasilitas yang Diajukan", "□ Kartu Kredit dan Debit Reguler&nbsp;&nbsp;&nbsp; □ Cicilan&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; □ Pre Auth<br>&nbsp;☒ Kartu Kredit dan Debit Reguler payment link")}
${row("Fasilitas Khusus yang Diajukan", "&nbsp;□&nbsp; Non3DS&nbsp;&nbsp;&nbsp; □&nbsp; Recurring&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; □ Direct Debit<br>Alasannya:<br>&nbsp;")}</table></div></section>`;
  const web = ["□Terdapat Secure Socket Layer (SSL)", "□ Informasi mengenai perusahaan (Tentang Kami/About Us)",
    "□ Informasi alamat dan contact nomor telepon/email perusahaan (Kontak Kami/ Contact Us)", "□ Persyaratan teknis/kualifikasi barang/jasa yang ditawarkan",
    "□ Harga wajib dalam Rupiah", "□ Cara pembayaran barang/jasa<br>□ Transfer Bank&nbsp;&nbsp;&nbsp;&nbsp; □ Virtual Account&nbsp;&nbsp;&nbsp; X Kartu Kredit&nbsp;&nbsp;&nbsp; □ E-Wallet&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; □ Lainnya, sebutkan…….",
    "□ Cara penyerahan barang/jasa", "□ Syarat dan Ketentuan (Terms and Conditions)", "□ Return, Refund, Cancellation Policy"];
  const p2 = `<section class="rk-pg">${L}
<p class="rk-in" style="margin-top:17px"><b>1.3 Informasi <i>Website</i></b> (mohon di <i>tickmark</i> jika sudah sesuai)</p>
<div style="margin-left:32px"><table class="rk-bd">${web.map(t => `<tr><td style="font-size:14.67px;line-height:1.4">${t}</td></tr>`).join("")}</table></div>
<div class="rk-num" style="margin-top:22px"><span>2.</span><b>POTENSI MERCHANT</b></div>
<p class="rk-in"><i>Sales Volume</i> (SV) Rata-rata Rp ${e(v.sv)} per bulan. Dan <i>Funding</i> Rp ${e(v.funding)} per tahun</p>
<div class="rk-num"><span>3.</span><b>USULAN MDR</b></div>
<p class="rk-in rk-j">Berdasarkan pertimbangan tersebut diatas, dengan ini kami mengusulkan untuk dapat diberikan persetujuan penawaran MDR kepada merchant sebagai berikut:</p>
<div style="margin:12px 0 0 61px;width:480px"><table class="rk-bd rk-hd" style="font-size:14.67px"><tr><th>Nama Merchant</th><th style="width:198px">MDR Usulan</th></tr>
<tr><td>${e(v.merchant_pl)}</td><td class="rk-c">${e(v.mdr)}%</td></tr></table></div>
<div class="rk-num" style="margin-top:22px"><span>4.</span><b>REKOMENDASI</b></div>
<p class="rk-in rk-j">Berdasarkan potensi yang didapatkan baik berupa komitmen <i>Sales Volume</i> per tahun sebesar <b>Rp. ${e(v.sv_th)},-</b> dan <i>Funding</i> sebesar <b>Rp. ${e(v.funding_th)},-</b> dengan ini kami mohon diberikan persetujuan pengajuan aplikasi e-commerce dengan MDR ${e(v.mdr)}% kepada merchant ${e(v.merchant_pl)}.</p>
<p class="rk-j" style="margin-top:18px">Bersama surat ini kami meyakini merchant diatas beserta kebenaran datanya. Demikian kami sampaikan untuk dapat diberikan persetujuan atas permohonan tersebut diatas, Atas bantuan dan kerjasamanya kami ucapkan terima kasih.</p>
<table class="rk-bd rk-ttd" style="margin-top:26px;font-size:14.67px;line-height:1.55"><tr><th colspan="3">Area Denpasar</th></tr>
<tr><td>Diusulkan oleh:</td><td>Mengetahui:</td><td>Disetujui Oleh:</td></tr>
<tr><td class="rk-c"><b>BM</b></td><td class="rk-c"><b>ATFM</b></td><td class="rk-c"><b>AREA HEAD</b></td></tr>
<tr><td>Tanggal:</td><td>Tanggal:</td><td>Tanggal:</td></tr><tr><td style="height:104px"></td><td></td><td></td></tr>
<tr><td class="rk-c" style="padding:6px"><b>${e(v.bm)}</b></td><td class="rk-c" style="padding:6px"><b>Imelda</b></td><td class="rk-c" style="padding:6px"><b>Iwa Gunawan</b></td></tr>
<tr><td style="height:30px"></td><td><b>Disposisi:</b></td><td><b>Disposisi:</b></td></tr></table></section>`;
  return p1 + p2;
}
async function rekLogo(src){             // logo kop surat diambil dari gambar di template
  try { await loadLib("jszip"); const z = await window.JSZip.loadAsync(src);
        const f = Object.keys(z.files).find(n => /^word\/media\/.+\.(png|jpe?g)$/i.test(n));
        return f ? URL.createObjectURL(new Blob([await z.file(f).async("uint8array")], {type:/png$/i.test(f) ? "image/png" : "image/jpeg"})) : ""; }
  catch(e){ return ""; }
}
function rekFont(){
  if (document.getElementById("rkFont")) return;
  const l = document.createElement("link"); l.id = "rkFont"; l.rel = "stylesheet";
  l.href = "https://fonts.googleapis.com/css2?family=Carlito:ital,wght@0,400;0,700;1,400;1,700&display=swap"; document.head.appendChild(l);
}
async function rekPdf(v, src){
  await Promise.all([loadLib("h2c"), loadLib("jspdf")]); rekFont();
  const logo = await rekLogo(src), wrap = document.createElement("div");
  wrap.className = "ov-render"; wrap.setAttribute("aria-hidden", "true");
  wrap.innerHTML = `<style>${RK_CSS}</style>${rekPages(v, logo)}`; document.body.appendChild(wrap);
  try {
    try { await Promise.race([Promise.all(["400", "700", "italic 400"].map(w => document.fonts.load(`${w} 14px Carlito`))), new Promise(r => setTimeout(r, 4000))]); } catch(e){}
    await Promise.all([...wrap.querySelectorAll("img")].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
    const pdf = new window.jspdf.jsPDF({unit:"pt", format:"a4", compress:true});
    const pages = [...wrap.querySelectorAll(".rk-pg")];
    for (let i = 0; i < pages.length; i++) {
      const cv = await window.html2canvas(pages[i], {scale:2, backgroundColor:"#ffffff", logging:false, scrollX:0, scrollY:0,
        onclone:(cd) => { const w = cd.querySelector(".ov-render"); if (w) w.style.cssText = "position:absolute;left:0;top:0;opacity:1;overflow:visible;width:auto;height:auto"; }});
      if (i) pdf.addPage("a4", "p");
      pdf.addImage(cv.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 595.28, 841.89);
    }
    return pdf.output("blob");
  } finally { wrap.remove(); if (logo) URL.revokeObjectURL(logo); }
}

/* ---- admin: kelola template dokumen */
function drawTplAdm(box, L = TPL){
  if (!box) return;
  const edc = L === TPL_EDC, n = L.filter(d => tplOf(d.k, d.pg)).length;
  if ($("pjTplN")) $("pjTplN").textContent = edc ? (n ? "Form sudah tersedia untuk Outbranch" : "Form belum diupload") : `${n} dari ${L.length} template diupload`;
  box.innerHTML = `<p class="note">${edc ? "Upload form kosong di sini. Outbranch mengunduhnya dari tombol <b>Download template</b> di dokumen Formulir Aplikasi saat mengajukan EDC, mengisinya, lalu mengupload kembali sebagai PDF." : "Template di sini bisa diunduh Outbranch dari halaman pengajuan Payment Link, di dokumen yang sama."} Maksimal ${MAX_MB} MB per file. Mengganti ${edc ? "form" : "template"} tidak mengubah dokumen yang sudah diupload Outbranch.</p>
    <div class="tbl-wrap"><table class="pj-tbl pj-tpl"><thead><tr><th>Dokumen</th><th>Format</th><th>File template</th><th>Diupload</th><th><span class="sr">Aksi</span></th></tr></thead><tbody>
    ${L.map((d, i) => { const t = tplOf(d.k, d.pg);
      return `<tr><td><b>${esc(d.l)}</b>${d.k === "rekomendasi" ? `<small class="pj-sub">Diisi otomatis dari form sistem memakai template bawaan. Template yang diupload di sini diunduh Outbranch sebagai template kosong. Agar template upload juga dipakai untuk isi otomatis, tulis penanda seperti {{nomor}}, {{tanggal}}, {{merchant}}, {{pt}}, {{mdr}}, {{bm}} (daftar lengkap ada di template bawaan).</small>` : d.isi ? `<small class="pj-sub">Diisi otomatis dari sistem. Tandai isian titik-titik dengan komentar Word: Nama Direktur, Nama Cabang, Nama Perusahaan / PT, atau Tempat, Tanggal Bulan Tahun. Titik-titik tanpa komentar diisi nama PT.</small>` : ""}</td>
        <td>${esc(FMT[d.fmt].n)}</td>
        <td>${t ? `<button class="ob-link pj-tdl" data-tdl="${i}">${esc(t.nama_file || "template")}</button><small class="pj-sub">${fKB(t.ukuran)}</small>`
          : d.k === "overseas" ? `<button class="ob-link pj-tdl" data-tdl="${i}">Template bawaan sistem</button><small class="pj-sub">Surat Pernyataan Overseas dari TBR</small>`
          : d.k === "rekomendasi" ? `<button class="ob-link pj-tdl" data-tdl="${i}">Template bawaan sistem</button><small class="pj-sub">Surat Rekomendasi Cabang dengan penanda isian</small>`
          : d.k === "foto_lokasi" ? `<span class="pj-sub">Memakai format bawaan sistem</span>` : `<span class="pj-mt bad">Belum ada</span>`}</td>
        <td>${t ? `${fT(t.uploaded_at)}${t.uploaded_by ? `<small class="pj-sub">${esc(t.uploaded_by)}</small>` : ""}` : "–"}</td>
        <td class="pj-tpl-act"><button class="btn-sm ${t ? "" : "pri"}" data-tup="${i}">${t ? "Ganti" : "Upload"}</button>${t ? `<button class="btn-sm" data-tdel="${i}">Hapus</button>` : ""}<input type="file" hidden data-tin="${i}" accept="${FMT[d.fmt].acc}"></td></tr>`; }).join("")}
    </tbody></table></div><p class="ob-err" id="pjTplMsg" role="alert"></p>`;
  const msg = $("pjTplMsg"), say = (t, ok) => { msg.className = "ob-err" + (ok ? " ok" : ""); msg.textContent = t; };
  const P = $("pjTplP"); if (P) P.ontoggle = () => { AD.tplOpen = P.open; };
  box.querySelectorAll("[data-tdl]").forEach(b => b.onclick = async () => {
    const d = L[+b.dataset.tdl], t = tplOf(d.k, d.pg);
    try { if (t) saveBlob(await getTpl(t.path), t.nama_file || "template");
          else if (d.k === "rekomendasi") saveBlob(await rekDefault(), "Template_Surat_Rekomendasi_Cabang_penanda.docx");
          else saveBlob(await ovDefault(), "Template_Surat_Pernyataan_Overseas.docx"); }
    catch(e){ say("Gagal mengunduh: " + e.message); }
  });
  box.querySelectorAll("[data-tup]").forEach(b => b.onclick = () => box.querySelector(`[data-tin="${b.dataset.tup}"]`).click());
  box.querySelectorAll("[data-tin]").forEach(inp => inp.onchange = async () => {
    const file = inp.files[0]; inp.value = ""; if (!file) return;
    const d = L[+inp.dataset.tin];
    say(`Mengupload ${file.name}…`, true);
    try { await upTpl(d, file); await loadTpl(true); drawTplAdm(box, L); say(`Template ${d.l} tersimpan.`, true); }
    catch(e){ say("Gagal mengupload: " + e.message); }
  });
  box.querySelectorAll("[data-tdel]").forEach(b => b.onclick = async () => {
    const d = L[+b.dataset.tdel], t = tplOf(d.k, d.pg);
    if (!t || !confirm(`Hapus template ${d.l} (${t.nama_file})?${d.k === "overseas" || d.k === "rekomendasi" ? " Surat akan kembali memakai template bawaan sistem." : ""}`)) return;
    try { await sb(`/rest/v1/pj_template?kode=eq.${d.k}&pg=eq.${d.pg || ""}`, {method:"DELETE"}); await delTplFile(t.path);
          T.logAct("hapus template pengajuan", d.l); await loadTpl(true); drawTplAdm(box, L); say(`Template ${d.l} dihapus.`, true); }
    catch(e){ say("Gagal menghapus: " + errMsg(e)); }
  });
}
async function upTpl(d, file){
  const f = FMT[d.fmt], ext = (file.name.split(".").pop() || "").toLowerCase();
  if (!f.re.test(file.name)) throw new Error(`Template ${d.l} harus berformat ${f.n}.`);
  if (!file.size) throw new Error("File kosong.");
  if (file.size > MAX_MB * 1048576) throw new Error(`Ukuran file maksimal ${MAX_MB} MB. File ini ${fKB(file.size)}.`);
  if (d.k === "rekomendasi") {
    try { await fillTags(file, {}); } catch(e){ throw new Error("File Word tidak bisa dibaca sistem. Buka di Word lalu simpan ulang sebagai .docx."); }
  } else if (d.isi) {                  // pastikan template bisa diisi otomatis
    try { await fillDocx(file, {pt:"PT Contoh", dir:"Nama Direktur", cab:"Cabang", tempat:"Denpasar", tgl:tglID("2026-12-10")}); }
    catch(e){ throw new Error("File Word tidak bisa dibaca sistem. Buka di Word lalu simpan ulang sebagai .docx."); }
  }
  const path = `${d.k}${d.pg ? "-" + d.pg : ""}/${Date.now()}.${ext}`, old = tplOf(d.k, d.pg);
  try { await raw(tplPath(path), {method:"POST", headers:{"Content-Type":MIME[ext] || "application/octet-stream", "x-upsert":"false"}, body:file}); }
  catch(e){ throw new Error(/PDF|format/i.test(e.message) ? `Format file tidak diterima. Gunakan ${f.n}.` : e.message); }
  try { await sb("/rest/v1/pj_template?on_conflict=kode,pg", {method:"POST", headers:{Prefer:"resolution=merge-duplicates,return=minimal"},
          body:{kode:d.k, pg:d.pg || "", path, nama_file:file.name.slice(0, 200), ukuran:file.size}}); }
  catch(e){ await delTplFile(path); throw new Error(errMsg(e)); }
  if (old && old.path !== path) await delTplFile(old.path);
  T.logAct("upload template pengajuan", `${d.l}: ${file.name}`);
}

/* ================================================================== OUTBRANCH */
const OB = {view:"home", id:null, list:[], logs:[], me:null, beta:false, betaEdc:false, busy:false, draft:{}, flt:"semua"};
const OB_F = {semua:["Semua", () => true], draf:["Draf", p => p.status === 0], proses:["Diproses", p => [1,2,4,5].includes(p.status)],
  perbaikan:["Perlu perbaikan", p => p.status === 3], selesai:["MID terbit", p => p.status === 6]};
const isOb = () => { const u = T.user(); return !!u && (u.role === "outbranch" || u.role === "bm"); };     // tampilan aplikasi HP (Outbranch dan Branch Manager)
const isBm = () => { const u = T.user(); return !!u && u.role === "bm"; };
const ROLE_OB = () => isBm() ? "Branch Manager" : "Outbranch";
const buka = () => Date.now() >= BUKA.getTime() || OB.beta || !!(OB.me && OB.me.penguji);
const isBeta = () => Date.now() < BUKA.getTime() && buka();
async function loadBeta(){ try { const r = await sb("/rest/v1/pj_setting?id=eq.1&select=*"); return r && r[0] || {beta:false}; } catch(e){ return {beta:false}; } }

async function onStart(){
  const u = T.user();
  document.body.classList.toggle("ob-mode", isOb());
  $("obNav").hidden = !isOb(); $("obBar").hidden = !isOb();
  $("obNav").querySelectorAll("[data-for]").forEach(b => b.hidden = b.dataset.for !== (isBm() ? "bm" : "ob"));
  $("obBar").querySelector(".ob-bar-r").textContent = ROLE_OB();
  $("obNav").classList.toggle("bm", isBm());
  if (u && T.isPjAdm()) { AD.toast = false; adminBadge(); clearInterval(AD.poll); AD.poll = setInterval(() => { if (!document.hidden && T.user() && T.isPjAdm()) adminBadge(); }, 60000);
    if (Date.now() < BUKA.getTime() && !$("navPj").querySelector(".beta-tag")) $("navPj").insertAdjacentHTML("beforeend", `<span class="beta-tag">Beta</span>`); }
  obBrand();
  if (isOb()){
    try { const r = await sb(`/rest/v1/profiles?id=eq.${T.uid()}&select=penguji,penguji_edc,created_at`); OB.me = r && r[0] || {}; } catch(e){ OB.me = {}; }
    const st = await loadBeta(); OB.beta = !!st.beta; OB.betaEdc = !!st.beta_edc;
    if (T.tab() === "pjob") renderOb();
  }
  qnStart();
}
// nama sistem: Outbranch melihat "Transaction Banking Retail - <cabang>", peran lain tetap Transaction Banking Retail Region XI
const BRAND0 = {t:document.title, h:[...document.querySelectorAll(".wordmark:not(.lg)")].map(w => w.innerHTML)};
async function obBrand(){
  const wms = [...document.querySelectorAll(".wordmark:not(.lg)")];
  if (!isOb()) { document.title = BRAND0.t; wms.forEach((w, i) => { if (BRAND0.h[i] != null) w.innerHTML = BRAND0.h[i]; }); OB.brand = ""; return; }
  const u = T.user(); let nm = "";
  if (u.kc) {
    nm = T.drop ? T.drop.bn(u.kc) : "";
    if (!nm || nm === u.kc || nm === "-") { try { const r = await sb(`/rest/v1/cabang?kode=eq.${encodeURIComponent(u.kc)}&select=nama`); nm = r && r[0] && r[0].nama || ""; } catch(e){ nm = ""; } }
    if (nm && T.drop) nm = T.drop.title(nm);
  }
  OB.brand = nm || (u.kc ? `Cabang ${u.kc}` : "Outbranch");
  document.title = `Transaction Banking Retail - ${OB.brand}`;
  wms.forEach(w => { w.innerHTML = `<b>Transaction Banking Retail</b><span>${esc(OB.brand)}${u.kc && nm ? ` (${esc(u.kc)})` : ""}</span>`; });
}
function onLogin(){ if (isOb() && !isBm()) logPj("login"); }

function obGo(view, id=null){
  OB.view = view; OB.id = id;
  const el = $("pjOb");
  if (el) { el.classList.remove("ob-swap"); void el.offsetWidth; el.classList.add("ob-swap"); clearTimeout(OB.swapT); OB.swapT = setTimeout(() => el.classList.remove("ob-swap"), 600); }
  if (T.tab() !== "pjob") T.goTab("pjob"); else renderOb();
  window.scrollTo(0, 0);
}
document.querySelectorAll("#obNav [data-ob]").forEach(b => b.addEventListener("click", () => {
  const v = b.dataset.ob;
  if (v === "cari") { T.goTab("merchant"); navOn(); return; }
  if (v === "new") OB.draft = {};
  if (v === "drop" && OB.view === "drop") OB.dflt = OB.dflt || "belum";
  if (v === "kelola" && OB.view === "kelola") { OB.kq = ""; OB.kn = KEL_PER; }
  if (v === "mapp" && OB.view === "mapp") { OB.mq = ""; OB.mn = MAPP_PER; }
  obGo(v);
}));
function navOn(){
  const V = {detail:"pj", new:"pj", dropd:"drop", kelolad:"kelola", mappd:"mapp", ureg:"home", terbit:"home"};
  let cur = T.tab() === "merchant" ? "cari" : V[OB.view] || OB.view;
  if (!document.querySelector(`#obNav [data-ob="${cur}"]:not([hidden])`)) cur = "home";
  document.querySelectorAll("#obNav [data-ob]").forEach(b => { b.classList.toggle("on", b.dataset.ob === cur); b.setAttribute("aria-current", b.dataset.ob === cur ? "page" : "false"); });
}

async function loadObList(){                    // pengajuan + riwayat + tanda BM; true bila ada perubahan
  const kc = T.user().kc;
  const [list] = await Promise.all([loadMine(), kc ? loadAtt(kc).catch(() => {}) : null, kc ? loadAkt(kc).catch(() => {}) : null]);
  const logs = (await sb(`/rest/v1/pengajuan_log?select=*&order=at.desc&limit=300`) || []).filter(l => !["email", "email gagal", "balasan mti"].includes(l.aksi));
  const sig = JSON.stringify([list.map(p => [p.id, p.status, p.updated_at]), logs.length && logs[0].at, (ATT.rows || []).length, (AKT.rows || []).length]);
  const ch = sig !== OB.sig; OB.list = list; OB.logs = logs; OB.sig = sig; OB.listAt = Date.now(); return ch;
}
async function renderOb(){
  navOn();
  const el = $("pjOb"); if (!el) return;
  const v = OB.view;
  if (v === "akun") return drawAkun(el);
  if (v === "drop" || v === "dropd") return drawDrop(el);
  if (v === "kelola" || v === "kelolad") return drawKelola(el);
  if (v === "mapp" || v === "mappd") return drawMapp(el);
  if (v === "qris") return drawQris(el);
  if (v === "ureg") return drawUreg(el);
  if (v === "terbit") return drawTerbit(el);
  if (isBm()) { OB.view = "home"; return drawBmHome(el); }
  if (!OB.me) { el.innerHTML = obSkel(); return; }
  if (v === "new") return drawNew(el);
  const draw = () => {
    if (OB.view === "detail") { const p = OB.list.find(x => x.id === OB.id); if (p) return drawDetail(el, p); OB.view = "pj"; }
    return OB.view === "pj" ? drawPj(el) : drawHome(el);
  };
  const had = !!OB.listAt, seq = OB.seq = (OB.seq || 0) + 1;
  if (had) draw(); else el.innerHTML = OB.view === "home" ? `<div class="obx-hero obx-hero-sk"></div>${obSkel(3)}` : obSkel();     // tampil seketika dari data terakhir
  try { const ch = await loadObList();
    if (seq !== OB.seq || T.tab() !== "pjob" || !["home", "pj", "detail"].includes(OB.view)) return;
    if (!had || (ch && !el.querySelector("input:focus, textarea:focus, select:focus"))) draw();
  } catch(e){ if (had) return; el.innerHTML = `<div class="ob-card"><p class="note bad">Gagal memuat pengajuan: ${esc(e.message)}</p><button class="ob-btn" id="obRetry">Coba lagi</button></div>`; $("obRetry").onclick = renderOb; }
}

function obHead(title, sub, back){
  return `<header class="ob-head">${back ? `<button class="ob-back" data-back="${back}" aria-label="Kembali"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>` : ""}
    <div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ""}</div></header>`;
}
function wireBack(el){ el.querySelectorAll("[data-back]").forEach(b => b.onclick = () => obGo(b.dataset.back)); }
const last = aksi => { const r = OB.logs.find(l => aksi.includes(l.aksi) && l.user_id === T.uid()); return r ? r.at : null; };

function drawPj(el){
  const u = T.user(), list = OB.list;
  const lastUpd = list.reduce((m, p) => !m || p.updated_at > m ? p.updated_at : m, null);
  const tutup = !buka();
  const n = k => list.filter(OB_F[k][1]).length;
  if (!OB_F[OB.flt]) OB.flt = "semua";
  const rows = list.filter(OB_F[OB.flt][1]);
  el.innerHTML = `
    ${obHead("Pengajuan saya", `Upload terakhir ${esc(fT(last(["upload","ganti"])))}, update ${esc(fT(lastUpd))}`)}
    <div class="ob-sum">
      <button data-flt="proses"><b>${n("proses")}</b><span>Diproses</span></button>
      <button data-flt="perbaikan" class="${n("perbaikan") ? "warn" : ""}"><b>${n("perbaikan")}</b><span>Perlu perbaikan</span></button>
      <button data-flt="selesai" class="${n("selesai") ? "good" : ""}"><b>${n("selesai")}</b><span>MID terbit</span></button>
    </div>
    ${tutup ? `<div class="ob-card ob-soon"><b>${esc(FITUR)} dibuka 14 Desember 2026</b><p>Mulai tanggal itu Anda bisa mengajukan ${PRODUK_TXT} dari aplikasi ini. Sementara ini, menu Cari Merchant tetap bisa dipakai.</p></div>`
      : `<button class="ob-cta" id="obNew"><span><b>Ajukan Payment Link</b><small>Isi data merchant dan upload dokumen PDF</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
      ${edcOn() ? `<button class="ob-cta ob-cta-2" id="obNewEdc"><span><b>Ajukan EDC${edcBeta() ? ` <span class="beta-tag">Beta</span>` : ""}</b><small>Isi data merchant dan upload dokumen PDF</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`
        : `<div class="ob-cta ob-cta-off" role="note"><span><b>Pengajuan EDC</b><small>Masih ditutup, dibuka 1 Januari 2027</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>`}`}
    <div class="ob-sec-title"><h2 class="ob-h2">Daftar pengajuan <span>${list.length}</span></h2></div>
    ${list.length ? `<div class="ob-chips" role="tablist" aria-label="Saring pengajuan">${Object.entries(OB_F).map(([k, [l]]) => `<button role="tab" aria-selected="${OB.flt === k}" class="${OB.flt === k ? "on" : ""}" data-flt="${k}">${esc(l)}<span>${n(k)}</span></button>`).join("")}</div>` : ""}
    ${rows.length ? `<div class="ob-list">${rows.map(p => p.status === 0 ? `<div class="ob-pj-w">${cardPj(p)}<button class="ob-pj-del" data-del="${p.id}" aria-label="Hapus draf ${esc(kodePj(p))}" title="Hapus draf"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></div>` : cardPj(p)).join("")}</div>`
      : `<div class="ob-empty"><p>${list.length ? "Tidak ada pengajuan di kelompok ini." : `Belum ada pengajuan.${tutup ? "" : " Ketuk <b>Ajukan</b> di menu bawah untuk membuat pengajuan pertama."}`}</p></div>`}
    <h2 class="ob-h2">Aktivitas terakhir</h2>
    ${OB.logs.length ? `<ol class="ob-tl">${OB.logs.slice(0, 8).map(l => tlItem(l)).join("")}</ol>` : `<div class="ob-empty"><p>Belum ada aktivitas.</p></div>`}`;
  if ($("obNew")) $("obNew").onclick = () => { OB.draft = {produk:"plink"}; obGo("new"); };
  if ($("obNewEdc")) $("obNewEdc").onclick = () => { OB.draft = {produk:"edc"}; obGo("new"); };
  el.querySelectorAll("[data-pj]").forEach(b => b.onclick = () => obGo("detail", +b.dataset.pj));
  el.querySelectorAll("[data-del]").forEach(b => b.onclick = async e => { e.stopPropagation(); const p = list.find(x => x.id === +b.dataset.del); if (p && await hapusDraf(p)) drawPj(el); });
  el.querySelectorAll("[data-flt]").forEach(b => b.onclick = () => { OB.flt = OB.flt === b.dataset.flt && b.closest(".ob-sum") ? "semua" : b.dataset.flt; drawPj(el); });
}
/* ================================================================== BERANDA OUTBRANCH & BRANCH MANAGER
 * Angka cabang langsung dari data dashboard (tanpa menunggu file besar): MID terbit (Akuisisi EDC), UREG Livin' Merchant MTD,
 * QR siap. Grafik akuisisi bulanan, daftar yang perlu ditindak, dan halaman UREG MTD serta MID terbit dengan peringatannya. */
const ICO = {
  home:'<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  store:'<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9a2.67 2.67 0 0 0 5.33 0 2.67 2.67 0 0 0 5.34 0A2.67 2.67 0 0 0 20 9"/><path d="M5 11.5V20h14v-8.5"/><path d="M10 20v-5h4v5"/>',
  inbox:'<path d="M4 13h4l2 3h4l2-3h4"/><path d="M5.5 5h13L21 13v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z"/>',
  qr:'<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"/><path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 20h2M20 14v1.5"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1.2-4 4.4-6 8-6s6.8 2 8 6"/>',
  link:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  edc:'<rect x="6" y="2.5" width="12" height="19" rx="2"/><path d="M9 6.5h6v3H9z"/><path d="M9 13h.01M12 13h.01M15 13h.01M9 16.5h.01M12 16.5h.01M15 16.5h.01"/>',
  drop:'<path d="M3 7l6 6 4-4 8 8"/><path d="M21 12v5h-5"/>',
  search:'<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  file:'<path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5"/><path d="M9 13h7M9 17h5"/>',
  badge:'<path d="M9 12l2 2 4-4"/><path d="M12 3l2.4 1.8 3-.2.9 2.9 2.5 1.7-1 2.8 1 2.8-2.5 1.7-.9 2.9-3-.2L12 21l-2.4-1.8-3 .2-.9-2.9-2.5-1.7 1-2.8-1-2.8 2.5-1.7.9-2.9 3 .2z"/>',
  ureg:'<circle cx="9" cy="8" r="4"/><path d="M2 21c.8-3.6 3.6-6 7-6s6.2 2.4 7 6"/><path d="M19 8v6M16 11h6"/>',
  pin:'<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  alert:'<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  chart:'<path d="M4 20V11M10 20V5M16 20v-6M2 20h20"/>',
  check:'<path d="M5 12l5 5L20 7"/>',
  chev:'<path d="M9 6l6 6-6 6"/>',
  flag:'<path d="M5 21V4h11l-1.5 4L16 12H5"/>',
  team:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.2 3.3-5.5 6.5-5.5s5.8 2.3 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.7.8 2.8 2.6 3 5.2"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  coin:'<circle cx="12" cy="12" r="9"/><path d="M14.8 9.2a2.5 2.5 0 0 0-2.3-1.2h-1a2 2 0 0 0 0 4h1a2 2 0 0 1 0 4h-1a2.5 2.5 0 0 1-2.3-1.2M12 6v2M12 16v2"/>'};
const ic = (n, cls) => `<svg viewBox="0 0 24 24" class="ic${cls ? " " + cls : ""}" aria-hidden="true">${ICO[n] || ""}</svg>`;
const BLN3 = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
const salam = () => { const h = +new Date().toLocaleString("en-US", {hour:"numeric", hour12:false, timeZone:"Asia/Makassar"}) % 24;
  return h < 11 ? "Selamat pagi" : h < 15 ? "Selamat siang" : h < 18 ? "Selamat sore" : "Selamat malam"; };
const ymdIso = d => { d = String(d || ""); return d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : ""; };
const hariSejak = (iso, ref) => iso ? Math.round((Date.parse((ref || todayW()) + "T00:00:00Z") - Date.parse(iso + "T00:00:00Z")) / 864e5) : null;
const pctTxt = v => (v * 100).toLocaleString("id-ID", {maximumFractionDigits:1}) + "%";
const tglPendek = iso => iso ? new Date(iso.slice(0, 10) + "T00:00:00").toLocaleDateString("id-ID", {day:"numeric", month:"short", year:"numeric"}) : "–";

// ---- angka cabang
function akqInfo(kc){
  const Q = T.akq && T.akq(); if (!Q || !Q.cab) return null;
  const c = Q.cab.find(x => x[0] === kc), pos = String(Q.posisi || "").slice(0, 10);
  const mo = pos ? +pos.slice(5, 7) : 0, yr = pos ? +pos.slice(0, 4) : 0;
  const det = (Q.det || []).filter(d => d[0] === kc).map(d => ({kc:d[0], mid:d[1], nm:d[2] || "–", tgl:ymdIso(d[3]), sv30:d[4], fq30:d[5], sv:d[6], fq:d[7], tutup:!!d[8], ch:d[9] || ""}));
  return {pos, mo, yr, mtd:c ? c[8] : null, tgt:c ? c[9] : null, months:c ? c[4] : null, det, hasDet:Array.isArray(Q.det)};
}
function uregInfo(kc){
  const A = T.lvmAcq && T.lvmAcq(); if (!A || !A.acq) return null;
  const y = +A.asof.slice(0, 4), m = +A.asof.slice(5, 7);
  const r = A.acq.find(x => x[0] === kc && x[1] === y && x[2] === m);
  const byM = mm => { const q = A.acq.find(x => x[0] === kc && x[1] === y && x[2] === mm); return q ? q[3] : 0; };
  return {asof:A.asof, y, m, n:r ? r[3] : 0, usak:r ? r[4] : 0, act:r ? r[5] : 0, byM};
}
const terbitWarn = (x, pos) => !x.tutup && !x.fq && hariSejak(x.tgl, pos) >= 7;
function obChart(kc){
  const a = akqInfo(kc), u = uregInfo(kc);
  if (!a && !u) return "";
  const mo = a && a.mo ? a.mo : u ? u.m : 12, labels = BLN3.slice(0, mo);
  const edc = labels.map((_, i) => a && a.months ? (a.months[i + 1] || 0) : 0), lvm = labels.map((_, i) => u ? u.byM(i + 1) : 0);
  const mx = Math.max(1, ...edc, ...lvm), W = 340, H = 150, top = 16, bot = 22, gw = W / labels.length, bw = Math.min(12, gw / 3);
  const y = v => H - bot - (v / mx) * (H - top - bot);
  const bars = labels.map((l, i) => { const x0 = i * gw + gw / 2;
    return `<rect x="${(x0 - bw - 1).toFixed(1)}" y="${y(edc[i]).toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - bot - y(edc[i])).toFixed(1)}" rx="2.5" class="b1"><title>EDC ${l}: ${edc[i]}</title></rect>
      <rect x="${(x0 + 1).toFixed(1)}" y="${y(lvm[i]).toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - bot - y(lvm[i])).toFixed(1)}" rx="2.5" class="b2"><title>Livin' Merchant ${l}: ${lvm[i]}</title></rect>
      <text x="${x0.toFixed(1)}" y="${H - 6}" text-anchor="middle" class="${i === labels.length - 1 ? "on" : ""}">${l}</text>`; }).join("");
  const lastE = edc[edc.length - 1], lastL = lvm[lvm.length - 1];
  return `<section class="ob-card obx-chart"><div class="obx-sec-h"><h3>${ic("chart")}Grafik akuisisi ${a && a.yr ? a.yr : ""}</h3>
      <div class="obx-leg"><span><i class="b1"></i>MID EDC</span><span><i class="b2"></i>UREG Livin'</span></div></div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Akuisisi per bulan. ${labels[labels.length - 1]}: ${lastE} MID EDC, ${lastL} UREG Livin' Merchant">
      <line x1="0" x2="${W}" y1="${H - bot}" y2="${H - bot}" class="ax"/>${bars}</svg>
    <p class="obx-src">EDC posisi ${esc(a && a.pos ? tglPendek(a.pos) : "–")}, Livin' Merchant posisi ${esc(u ? tglPendek(u.asof) : "–")}</p></section>`;
}
function pwaCard(){
  try { if (matchMedia("(display-mode: standalone)").matches || navigator.standalone || localStorage.getItem("tbr-pwa-x")) return ""; } catch(e){ return ""; }
  return `<div class="obx-pwa" id="obxPwa">${ic("phone")}<div><b>Pasang di layar utama</b><span>Buka TBR langsung dari ikon di HP, tanpa membuka browser.</span></div>
    <button class="ob-btn pri" type="button" id="obxPwaGo">Pasang</button><button class="obx-x" type="button" id="obxPwaX" aria-label="Tutup saran">✕</button></div>`;
}
function pwaWire(){
  if ($("obxPwaGo")) $("obxPwaGo").onclick = () => window.TBR_PWA && window.TBR_PWA.ajak();
  if ($("obxPwaX")) $("obxPwaX").onclick = () => { try { localStorage.setItem("tbr-pwa-x", "1"); } catch(e){} $("obxPwa").remove(); };
}
function kpiTile(o){
  return `<button class="obx-k${o.cls ? " " + o.cls : ""}" data-go="${o.go}"><span class="obx-kl">${ic(o.ic)}${esc(o.l)}</span><b>${o.v}</b><small>${o.s}</small></button>`;
}
function homeKpis(kc){
  const a = akqInfo(kc), u = uregInfo(kc), qr = (QR.rows || []).filter(r => r.created_by === T.uid() && r.status === 1).length;
  const mnA = a && a.mo ? BLN3[a.mo - 1] : "", mnU = u ? BLN3[u.m - 1] : "";
  const warnT = a ? a.det.filter(x => terbitWarn(x, a.pos) && hariSejak(x.tgl, a.pos) <= 60).length : 0, nonU = u ? Math.max(0, u.n - u.usak) : 0;
  return {a, u, warnT, nonU, html:`<div class="obx-kpis">
    ${kpiTile({go:"terbit", ic:"badge", l:`MID terbit ${mnA}`, v:a && a.mtd != null ? fNum(a.mtd) : "–", s:a && a.tgt ? `dari target ${fNum(a.tgt)}` : a ? `posisi ${esc(tglPendek(a.pos))}` : "data belum ada", cls:warnT ? "warn" : ""})}
    ${kpiTile({go:"ureg", ic:"ureg", l:`UREG Livin' ${mnU}`, v:u ? fNum(u.n) : "–", s:u ? `${fNum(u.usak)} sudah USAK` : "data belum ada", cls:nonU ? "warn" : ""})}
    ${isBm() ? "" : kpiTile({go:"qris", ic:"qr", l:"QR siap", v:fNum(qr), s:"permintaan Anda"})}
  </div>`};
}
const TILES = () => [
  !isBm() && buka() ? {go:"new-plink", ic:"link", l:"Ajukan Payment Link", c:"t-blue"} : null,
  !isBm() && edcOn() ? {go:"new-edc", ic:"edc", l:"Ajukan EDC", c:"t-gold"} : null,
  {go:"qris", ic:"qr", l:isBm() ? "QRIS cabang" : "Minta QR", c:"t-gold"},
  {go:"ureg", ic:"ureg", l:"UREG MTD", c:"t-green"},
  {go:"terbit", ic:"badge", l:"MID terbit", c:"t-navy"},
  {go:"kelola", ic:"store", l:"Kelolaan", c:"t-teal"},
  {go:"drop", ic:"drop", l:"SV Drop", c:"t-red"},
  {go:"cari", ic:"search", l:"Cari merchant", c:"t-gray"},
  {go:"mapp", ic:"file", l:"Merchant App", c:"t-gray"}].filter(Boolean);
function wireGo(el){
  el.querySelectorAll("[data-go]").forEach(b => b.onclick = () => {
    const g = b.dataset.go;
    if (g === "new-plink") { OB.draft = {produk:"plink"}; return obGo("new"); }
    if (g === "new-edc") { OB.draft = {produk:"edc"}; return obGo("new"); }
    if (g === "cari") { T.goTab("merchant"); navOn(); return; }
    if (g === "att") { OB.kv = "att"; OB.kq = ""; OB.kn = KEL_PER; return obGo("kelola"); }
    if (g.startsWith("pj:")) return obGo("detail", +g.slice(3));
    obGo(g);
  });
}
function drawHome(el){
  const u = T.user(), list = OB.list || [], kc = u.kc;
  const K = homeKpis(kc);
  const perb = list.filter(p => p.status === 3), att = (ATT.kc === kc ? ATT.rows : []).filter(a => !attSelesai(a) && (!a.untuk || a.untuk === T.uid())).length;
  const qrBaru = qnNew().length;
  const todo = [
    ...perb.slice(0, 3).map(p => ({go:`pj:${p.id}`, ic:"file", c:"warn", t:`Perbaiki dokumen ${p.nama_merchant}`, s:`${prodLbl(p)}, dikembalikan admin`})),
    att ? {go:"att", ic:"flag", c:"bad", t:`${fNum(att)} merchant perlu dikunjungi`, s:"Ditandai Branch Manager"} : null,
    K.warnT ? {go:"terbit", ic:"edc", c:"bad", t:`${fNum(K.warnT)} MID terbit belum bertransaksi`, s:"Lebih dari 7 hari sejak terbit. Hubungi merchantnya"} : null,
    K.nonU ? {go:"ureg", ic:"ureg", c:"warn", t:`${fNum(K.nonU)} UREG bulan ini belum USAK`, s:"Dorong sampai 20 transaksi"} : null,
    qrBaru ? {go:"qris", ic:"qr", c:"ok", t:`${fNum(qrBaru)} QR baru siap diunduh`, s:"Serahkan ke merchant"} : null].filter(Boolean);
  const n = k => list.filter(OB_F[k][1]).length;
  el.innerHTML = `
    <section class="obx-hero">
      <div class="obx-hero-top">${T.avatarHtml(u.foto, u.nama, "sm")}<div><p>${salam()}${isBeta() ? ` <span class="beta-tag on-dark">Beta</span>` : ""}</p><h1>${esc(u.nama)}</h1>
        <span>${esc(OB.brand || "Outbranch")}${kc ? ` · ${esc(kc)}` : ""}</span></div></div>
    </section>
    ${K.html}
    ${pwaCard()}
    <nav class="obx-tiles" aria-label="Menu cepat">${TILES().map(t => `<button data-go="${t.go}"><span class="${t.c}">${ic(t.ic)}</span>${esc(t.l)}</button>`).join("")}</nav>
    <section class="ob-card obx-todo"><div class="obx-sec-h"><h3>${ic("alert")}Perlu tindakan</h3><span>${todo.length ? fNum(todo.length) : ""}</span></div>
      ${todo.length ? todo.map(t => `<button class="obx-t ${t.c}" data-go="${t.go}"><span class="obx-ti">${ic(t.ic)}</span><span class="obx-tt"><b>${esc(t.t)}</b><small>${esc(t.s)}</small></span>${ic("chev", "obx-chev")}</button>`).join("")
        : `<p class="obx-ok">${ic("check")}Semua beres. Tidak ada yang perlu ditindak hari ini.</p>`}
    </section>
    ${obChart(kc)}
    <section class="ob-card obx-pjs"><div class="obx-sec-h"><h3>${ic("inbox")}Pengajuan saya</h3><button class="obx-more" data-go="pj">Lihat semua${ic("chev")}</button></div>
      <div class="obx-mini"><div><b>${n("proses")}</b><span>Diproses</span></div><div class="${n("perbaikan") ? "warn" : ""}"><b>${n("perbaikan")}</b><span>Perlu perbaikan</span></div><div class="${n("selesai") ? "good" : ""}"><b>${n("selesai")}</b><span>MID terbit</span></div></div>
    </section>`;
  wireGo(el); pwaWire(); obPrefetch();
}

// ---- proyeksi USAK: Outbranch mengisi jumlah transaksi yang sudah diusahakan untuk merchant belum USAK
const PROY = {rows:null, map:new Map(), kc:"", per:"", at:0};
async function loadProy(kc, per, force){
  if (!force && PROY.rows && PROY.kc === kc && PROY.per === per && Date.now() - PROY.at < 120000) return PROY.rows;
  PROY.rows = await sb(`/rest/v1/usak_proyeksi?select=id,mkey,mid,trx_usaha,fqm_saat_isi,catatan,created_by_nama,updated_at&kode_cabang=eq.${encodeURIComponent(kc)}&periode=eq.${per}&limit=5000`) || [];
  PROY.map = new Map(PROY.rows.map(r => [r.mkey, r])); PROY.kc = kc; PROY.per = per; PROY.at = Date.now(); return PROY.rows;
}
const proyOf = x => PROY.map.get(mkeyOf(x)) || null;
const proyHit = (x, r) => { const eff = r ? Math.max(x.fqm, r.fqm_saat_isi + r.trx_usaha) : x.fqm; return {eff, sisa:Math.max(0, 20 - eff), ok:eff >= 20}; };
function proyBox(x){                             // kotak proyeksi di kartu UREG (hanya merchant belum USAK)
  const r = proyOf(x), p = proyHit(x, r), canEdit = T.user().role === "outbranch", gap = 20 - x.fqm;
  const info = r
    ? `<p class="obx-pr-st ${p.ok ? "ok" : ""}">${ic(p.ok ? "check" : "clock")}<span>${p.ok ? `<b>Proyeksi USAK</b>, ${fNum(p.eff)} dari 20 transaksi` : `<b>Proyeksi ${fNum(p.eff)} / 20</b>, masih kurang ${fNum(p.sisa)} transaksi`}</span></p>
       <p class="obx-pr-by">Diusahakan <b>+${fNum(r.trx_usaha)} transaksi</b>, diisi ${esc(tglAkt(r.updated_at))}${r.created_by_nama ? ` oleh ${esc(r.created_by_nama)}` : ""}${r.catatan ? `<br>Catatan: ${esc(r.catatan)}` : ""}</p>`
    : `<p class="obx-pr-by">Belum diisi. Gap USAK <b>${fNum(gap)} transaksi</b>.</p>`;
  const form = canEdit ? `<div class="obx-pr-f"><label><span>Transaksi diusahakan</span><input type="number" min="1" max="999" step="1" inputmode="numeric" placeholder="contoh ${fNum(gap)}" value="${r ? r.trx_usaha : ""}" data-pin="${x.i}" aria-label="Jumlah transaksi yang sudah diusahakan untuk ${esc(x.nm)}"></label>
      <button class="ob-sm obx-pr-save" data-psave="${x.i}">${r ? "Perbarui" : "Simpan"}</button></div>
      <p class="obx-pr-calc" data-pcalc="${x.i}" aria-live="polite"></p>` : "";
  return `<div class="obx-pr${r && p.ok ? " ok" : ""}"><div class="obx-pr-h">${ic("chart")}<b>Proyeksi USAK</b></div>${info}${form}</div>`;
}

// ---- halaman UREG MTD (Livin' Merchant registrasi bulan ini)
const UREG_F = {semua:"Semua", usak:"Belum USAK", sv:"SV < Rp100 rb", qr:"Belum ada QR", visit:"Belum dikunjungi"};
async function drawUreg(el){
  const u = T.user(), K = T.kelola, kc = u.kc;
  if (!kc) return drawSetCabang(el, "UREG MTD", "Daftar UREG memakai kode cabang Anda.", () => drawUreg(el));
  const head = obHead("UREG Livin' Merchant MTD", `Cabang ${esc(kc)} ${esc(T.drop.title(T.drop.bn(kc)))}`, "home");
  if (!OB.uregReady) el.innerHTML = head + obSkel(4);
  try { await Promise.all([K.load("lvm"), loadAkt(kc).catch(() => {})]); OB.uregReady = true; }
  catch(e){ el.innerHTML = head + `<div class="ob-card"><p class="note bad">Gagal memuat data Livin' Merchant: ${esc(e.message)}</p><button class="ob-btn" id="uRetry">Coba lagi</button></div>`; wireBack(el); $("uRetry").onclick = () => drawUreg(el); return; }
  if (OB.view !== "ureg") return;
  const data = K.lvm(kc); if (!data) return;
  const asof = data.asof, L = data.list.filter(x => sameMonth(x.reg, asof)), per = asof.slice(0, 7) + "-01";
  if (!PROY.rows || PROY.kc !== kc || PROY.per !== per){
    try { await loadProy(kc, per); } catch(e){ console.warn(e); }
    if (OB.view !== "ureg") return;
  }
  const qmap = qrReady(() => { if (OB.view === "ureg") drawUreg(el); });
  const hasQr = x => !!qmap && (qmap.has(qrKey(x.mid)) || (x.mid2 && qmap.has(qrKey(x.mid2))));
  const pend = new Set((QR.rows || []).filter(r => r.status === 0 && r.mid).map(r => qrKey(r.mid)));
  const st = x => ({usak:x.fqm >= 20, sv:x.svm >= 100000, qr:hasQr(x), visit:!!lastVisit("lvm", x)});
  const f = UREG_F[OB.uf] ? OB.uf : "semua";
  const cnt = k => k === "semua" ? L.length : L.filter(x => !st(x)[k]).length;
  const rows = (f === "semua" ? L : L.filter(x => !st(x)[f])).slice().sort((a, b) => a.fqm - b.fqm || a.nm.localeCompare(b.nm, "id"));
  const usakN = L.filter(x => x.fqm >= 20).length, proyN = usakN + L.filter(x => x.fqm < 20 && proyHit(x, proyOf(x)).ok).length;
  el.innerHTML = head + `
    <div class="obx-kpis k3"><div class="obx-k"><span class="obx-kl">${ic("ureg")}UREG ${BLN3[+asof.slice(5, 7) - 1]}</span><b>${fNum(L.length)}</b><small>posisi ${esc(tglPendek(asof))}</small></div>
      <div class="obx-k ${L.length - usakN ? "warn" : ""}"><span class="obx-kl">${ic("check")}Sudah 20 trx</span><b>${fNum(usakN)}</b><small>${fNum(L.length - usakN)} belum, proyeksi ${fNum(proyN)}</small></div>
      <div class="obx-k"><span class="obx-kl">${ic("coin")}SV MTD</span><b>${fRp(L.reduce((s, x) => s + x.svm, 0))}</b><small>${fNum(L.reduce((s, x) => s + x.fqm, 0))} transaksi</small></div></div>
    <div class="ob-chips" role="tablist" aria-label="Saring UREG">${Object.entries(UREG_F).map(([k, l]) => `<button role="tab" aria-selected="${f === k}" class="${f === k ? "on" : ""}" data-uf="${k}">${esc(l)}<span>${fNum(cnt(k))}</span></button>`).join("")}</div>
    ${rows.length ? `<div class="ob-list">${rows.slice(0, OB.un || 40).map(x => uregCard(x, st(x), !!qmap, pend.has(qrKey(x.mid || x.mid2)))).join("")}</div>${rows.length > (OB.un || 40) ? `<button class="ob-btn obx-moreb" id="uMore">Tampilkan lebih banyak (${fNum(rows.length - (OB.un || 40))} lagi)</button>` : ""}`
      : `<div class="ob-empty"><p>${L.length ? "Tidak ada merchant di kelompok ini." : `Belum ada UREG Livin' Merchant bulan ini untuk cabang ${esc(kc)}.`}</p></div>`}
    <p class="ob-ver">Sumber: data Livin' Merchant posisi ${esc(tglLvm(asof))}. USAK = minimal 20 transaksi dalam bulan registrasi.</p>`;
  wireBack(el);
  el.querySelectorAll("[data-uf]").forEach(b => b.onclick = () => { OB.uf = b.dataset.uf; OB.un = 40; drawUreg(el); });
  if ($("uMore")) $("uMore").onclick = () => { OB.un = (OB.un || 40) + 40; drawUreg(el); };
  el.querySelectorAll("[data-qmid]").forEach(b => b.onclick = () => qrQuick(L.find(x => x.i === +b.dataset.qi), b, kc));
  el.querySelectorAll("[data-kv]").forEach(b => b.onclick = () => { const [k, m] = b.dataset.kv.split("|"); OB.kk = k; OB.kOpen = m; OB.kq = ""; OB.kf = ""; OB.kv = ""; obGo("kelola"); });
  el.querySelectorAll("[data-pin]").forEach(inp => {
    const x = L.find(y => y.i === +inp.dataset.pin), out = el.querySelector(`[data-pcalc="${inp.dataset.pin}"]`);
    const calc = () => { const n = Math.round(+inp.value); inp.classList.remove("bad");
      if (!out) return; if (!inp.value || !(n >= 1)) { out.textContent = ""; return; }
      const eff = x.fqm + n; out.className = "obx-pr-calc" + (eff >= 20 ? " ok" : "");
      out.textContent = eff >= 20 ? `${fNum(x.fqm)} + ${fNum(n)} = ${fNum(eff)} transaksi, merchant diproyeksikan USAK.` : `${fNum(x.fqm)} + ${fNum(n)} = ${fNum(eff)} transaksi, gap USAK tersisa ${fNum(20 - eff)}.`; };
    inp.oninput = calc; inp.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); el.querySelector(`[data-psave="${inp.dataset.pin}"]`).click(); } };
  });
  el.querySelectorAll("[data-psave]").forEach(b => b.onclick = async () => {
    const x = L.find(y => y.i === +b.dataset.psave), inp = el.querySelector(`[data-pin="${b.dataset.psave}"]`), n = Math.round(+inp.value);
    if (!x || !(n >= 1 && n <= 999)) { inp.classList.add("bad"); inp.focus(); return; }
    b.disabled = true; const old = b.textContent; b.textContent = "Menyimpan…";
    try {
      await sb("/rest/v1/usak_proyeksi?on_conflict=periode,mkey", {method:"POST", headers:{Prefer:"resolution=merge-duplicates,return=minimal"},
        body:{periode:per, mkey:mkeyOf(x), mid:x.mid || x.mid2 || null, nama_merchant:String(x.nm).slice(0, 200), kode_cabang:kc, trx_usaha:n, fqm_saat_isi:x.fqm}});
      T.logAct("aktivitas outbranch", `proyeksi USAK: ${x.nm} +${n} transaksi`.slice(0, 300));
      await loadProy(kc, per, true); drawUreg(el);
    } catch(e){ b.disabled = false; b.textContent = old; alert("Gagal menyimpan proyeksi: " + errMsg(e)); }
  });
}
async function qrQuick(x, b, kc){               // Minta QR langsung dari daftar, tanpa membuka halaman QRIS
  if (!x || b.disabled) return;
  const mid = qrKey(x.mid || x.mid2);
  b.disabled = true; const old = b.innerHTML; b.textContent = "Mengirim…";
  try {
    const body = {jenis:"mid", nik:null, mid, data_status:"existing", produk:"lvm", nama_merchant:String(x.nm).slice(0, 200), catatan:null,
      info:{cabang:kc, mid:x.mid || null, mid2:x.mid2 || null, seg:x.seg || null, lob:x.lob || null, on:x.on || null, al:(x.al || "").slice(0, 300) || null}};
    const r = await sb("/rest/v1/qris_req", {method:"POST", headers:{Prefer:"return=representation"}, body});
    QR.rows = [r[0]].concat(QR.rows || []);
    T.logAct("aktivitas outbranch", `minta QR: ${x.nm}`.slice(0, 300));
    b.outerHTML = `<span class="obx-qrwait" role="status">${ic("clock")}QR diminta</span>`;
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  } catch(e){ b.disabled = false; b.innerHTML = old; alert("Gagal meminta QR: " + e.message); }
}
function uregCard(x, s, qrKnown, qrPend){
  const v = lastVisit("lvm", x), mid = x.mid || x.mid2 || "";
  const w = [];
  if (!s.usak) w.push(`<p class="obx-w warn">${ic("alert")}<span><b>Belum USAK:</b> baru ${fNum(x.fqm)} transaksi bulan ini, kurang ${fNum(20 - x.fqm)} lagi untuk USAK (minimal 20 transaksi).</span></p>`);
  if (!s.sv) w.push(`<p class="obx-w bad">${ic("phone")}<span><b>Sales volume MTD ${fRp(x.svm)}</b> masih di bawah Rp100 ribu. Segera hubungi merchant untuk bertransaksi.</span></p>`);
  const pctU = Math.min(1, x.fqm / 20);
  return `<article class="ob-pj obx-m">
    <div class="ob-pj-top"><span class="ob-kode">${esc(mid || "Tanpa MID")}</span>${s.usak ? `<span class="km-g up">${ic("check")}USAK</span>` : `<span class="km-g down">Belum USAK</span>`}</div>
    <b class="ob-pj-nm">${esc(x.nm)}</b>
    <span class="ob-pj-meta">Registrasi ${esc(tglPendek(x.reg))}${x.lob ? `, ${esc(T.drop.title(x.lob))}` : ""}</span>
    <div class="obx-perf">
      <div><span>Transaksi MTD</span><b>${fNum(x.fqm)}<small> / 20</small></b><i class="obx-bar"><i style="width:${(pctU * 100).toFixed(0)}%" class="${s.usak ? "ok" : ""}"></i></i></div>
      <div><span>Sales volume MTD</span><b class="${s.sv ? "" : "neg"}">${fRp(x.svm)}</b></div>
      <div><span>SV YTD</span><b>${fRp(x.sv)}</b></div></div>
    ${w.join("")}
    ${s.usak ? "" : proyBox(x)}
    <div class="obx-foot"><span class="obx-vis">${ic("pin")}${v ? `Terakhir dikunjungi ${esc(tglAkt(v.tgl))}` : "Belum pernah dikunjungi"}</span>
      <span class="obx-acts">${s.qr ? `<span class="obx-qrok">${ic("check")}QR ada</span>` : qrPend ? `<span class="obx-qrwait">${ic("clock")}QR diminta</span>` : qrKnown && mid ? `<button class="ob-sm obx-qrb" data-qmid="${esc(mid)}" data-qi="${x.i}" title="Kirim permintaan QR ke Admin">${ic("qr")}Minta QR</button>` : ""}
        <button class="ob-sm" data-kv="lvm|${esc(mkeyOf(x))}">${ic("pin")}Kunjungan</button></span></div>
  </article>`;
}

// ---- halaman MID terbit (akuisisi EDC cabang)
async function drawTerbit(el){
  const u = T.user(), kc = u.kc;
  if (!kc) return drawSetCabang(el, "MID terbit", "Daftar MID terbit memakai kode cabang Anda.", () => drawTerbit(el));
  const a = akqInfo(kc), head = obHead("MID terbit akuisisi EDC", `Cabang ${esc(kc)} ${esc(T.drop.title(T.drop.bn(kc)))}`, "home");
  if (!a) { el.innerHTML = head + `<div class="ob-empty"><p>Data Akuisisi EDC belum tersedia.</p></div>`; wireBack(el); return; }
  if (!a.hasDet) { el.innerHTML = head + `<div class="ob-card"><p>MID terbit ${BLN3[a.mo - 1] || ""}: <b>${a.mtd != null ? fNum(a.mtd) : "–"}</b>.</p><p class="note">Daftar per MID tampil setelah data Akuisisi EDC diperbarui berikutnya.</p></div>`; wireBack(el); return; }
  const K = T.kelola, ready = !!T.drop.box();
  if (!ready) K.load("edc").then(() => { if (OB.view === "terbit") drawTerbit(el); }).catch(() => {});
  loadAkt(kc).then(() => { if (OB.view === "terbit" && !OB.tAkt) { OB.tAkt = 1; drawTerbit(el); } }).catch(() => {});
  const per = OB.tp === "ytd" ? "ytd" : "mtd", ym = a.pos.slice(0, 7);
  const L = a.det.filter(x => per === "ytd" || x.tgl.slice(0, 7) === ym).map(x => Object.assign(x, {wk:ready ? K.wk(x.mid) : null}));
  const down = x => x.wk && x.wk.svPrev > 0 && x.wk.sv < x.wk.svPrev;
  const nihil = x => terbitWarn(x, a.pos);
  const TF = {semua:["Semua", () => true], nihil:["Belum transaksi", nihil], turun:["Performa turun", down], visit:["Belum dikunjungi", x => !lastVisit("edc", x)]};
  const f = TF[OB.tf] ? OB.tf : "semua";
  const rows = L.filter(TF[f][1]).sort((p, q) => (nihil(q) - nihil(p)) || (down(q) - down(p)) || q.tgl.localeCompare(p.tgl));
  el.innerHTML = head + `
    <div class="ob-seg" role="tablist" aria-label="Periode"><button role="tab" aria-selected="${per === "mtd"}" class="${per === "mtd" ? "on" : ""}" data-tp="mtd">Bulan ${BLN3[a.mo - 1]}</button><button role="tab" aria-selected="${per === "ytd"}" class="${per === "ytd" ? "on" : ""}" data-tp="ytd">Tahun ${a.yr}</button></div>
    <div class="obx-kpis k3"><div class="obx-k"><span class="obx-kl">${ic("badge")}MID terbit</span><b>${fNum(L.length)}</b><small>${per === "mtd" && a.mtd != null ? `angka resmi MTD ${fNum(a.mtd)}` : `posisi ${esc(tglPendek(a.pos))}`}</small></div>
      <div class="obx-k ${L.filter(nihil).length ? "warn" : ""}"><span class="obx-kl">${ic("alert")}Belum transaksi</span><b>${fNum(L.filter(nihil).length)}</b><small>lebih dari 7 hari</small></div>
      <div class="obx-k ${L.filter(down).length ? "warn" : ""}"><span class="obx-kl">${ic("drop")}Performa turun</span><b>${ready ? fNum(L.filter(down).length) : "…"}</b><small>${ready ? "minggu ini vs lalu" : "memuat data mingguan"}</small></div></div>
    <div class="ob-chips" role="tablist" aria-label="Saring MID terbit">${Object.entries(TF).map(([k, [l, fn]]) => `<button role="tab" aria-selected="${f === k}" class="${f === k ? "on" : ""}" data-tf="${k}">${esc(l)}<span>${fNum(L.filter(fn).length)}</span></button>`).join("")}</div>
    ${rows.length ? `<div class="ob-list">${rows.slice(0, OB.tn || 40).map(x => terbitCard(x, a.pos, down(x))).join("")}</div>${rows.length > (OB.tn || 40) ? `<button class="ob-btn obx-moreb" id="tMore">Tampilkan lebih banyak (${fNum(rows.length - (OB.tn || 40))} lagi)</button>` : ""}`
      : `<div class="ob-empty"><p>${L.length ? "Tidak ada MID di kelompok ini." : "Belum ada MID terbit pada periode ini."}</p></div>`}
    <p class="ob-ver">Sumber: Dashboard Akuisisi EDC posisi ${esc(tglPendek(a.pos))}${ready ? ` dan data Merchant EDC W${T.drop.box().week}` : ""}.</p>`;
  wireBack(el);
  el.querySelectorAll("[data-tp]").forEach(b => b.onclick = () => { OB.tp = b.dataset.tp; OB.tn = 40; drawTerbit(el); });
  el.querySelectorAll("[data-tf]").forEach(b => b.onclick = () => { OB.tf = b.dataset.tf; OB.tn = 40; drawTerbit(el); });
  if ($("tMore")) $("tMore").onclick = () => { OB.tn = (OB.tn || 40) + 40; drawTerbit(el); };
  el.querySelectorAll("[data-kv]").forEach(b => b.onclick = () => { const [k, m] = b.dataset.kv.split("|"); OB.kk = k; OB.kOpen = m; OB.kq = ""; OB.kf = ""; OB.kv = ""; obGo("kelola"); });
}
function terbitCard(x, pos, turun){
  const d = hariSejak(x.tgl, pos), v = lastVisit("edc", x), w = [];
  if (x.tutup) w.push(`<p class="obx-w">${ic("alert")}<span>Merchant berstatus <b>closed</b>.</span></p>`);
  else if (!x.fq && d >= 7) w.push(`<p class="obx-w bad">${ic("phone")}<span><b>Belum ada transaksi</b> ${fNum(d)} hari sejak MID terbit. Segera hubungi merchant untuk menggunakan EDC.</span></p>`);
  else if (!x.fq) w.push(`<p class="obx-w warn">${ic("clock")}<span>Minggu pertama, belum ada transaksi. Pastikan merchant sudah mencoba EDC.</span></p>`);
  if (turun) w.push(`<p class="obx-w warn">${ic("drop")}<span><b>Performa turun:</b> SV W${x.wk.week} ${fRp(x.wk.sv)}, minggu sebelumnya ${fRp(x.wk.svPrev)} (${pctTxt((x.wk.sv - x.wk.svPrev) / x.wk.svPrev)}). Kunjungi merchant untuk edukasi atau tawarkan program.</span></p>`);
  return `<article class="ob-pj obx-m">
    <div class="ob-pj-top"><span class="ob-kode">${esc(x.mid)}</span>${x.fq ? `<span class="km-g up">${ic("check")}Bertransaksi</span>` : `<span class="km-g down">Belum transaksi</span>`}</div>
    <b class="ob-pj-nm">${esc(x.nm)}</b>
    <span class="ob-pj-meta">Terbit ${esc(tglPendek(x.tgl))} (${fNum(d)} hari lalu)${x.ch ? `, ${esc(x.ch.toLowerCase())}` : ""}</span>
    <div class="obx-perf"><div><span>Transaksi YTD</span><b>${fNum(x.fq)}</b></div><div><span>SV 30 hari</span><b>${fRp(x.sv30)}</b></div><div><span>SV YTD</span><b>${fRp(x.sv)}</b></div></div>
    ${w.join("")}
    <div class="obx-foot"><span class="obx-vis">${ic("pin")}${v ? `Terakhir dikunjungi ${esc(tglAkt(v.tgl))}` : "Belum pernah dikunjungi"}</span>
      <span class="obx-acts">${x.wk ? `<button class="ob-sm" data-kv="edc|${esc(x.mid)}">${ic("pin")}Kunjungan</button>` : `<small class="obx-nw">Belum ada di data mingguan</small>`}</span></div>
  </article>`;
}
function obPrefetch(){                           // muat data merchant di latar belakang supaya UREG, MID terbit, dan Kelolaan terbuka cepat
  if (OB.pre) return; OB.pre = 1;
  try { if (navigator.connection && navigator.connection.saveData) return; } catch(e){}
  const go = () => { const K = T.kelola; if (!K) return; K.load("edc").catch(() => {}).then(() => K.load("lvm")).catch(() => {}); };
  setTimeout(() => (window.requestIdleCallback || (f => setTimeout(f, 1)))(go), 1500);
}
const obSkel = (n = 3) => `<div class="obx-skel" aria-hidden="true">${"<i></i>".repeat(n)}</div><p class="sr-only" role="status">Memuat…</p>`;

// hapus draf (belum pernah dikirim): file dokumen dulu, lalu datanya. Riwayat ikut terhapus, jadi hilang juga dari dashboard admin.
async function hapusDraf(p){
  if (p.status !== 0) { alert("Hanya draf yang belum dikirim yang bisa dihapus."); return false; }
  const nd = (p.pengajuan_dok || []).length;
  if (!confirm(`Hapus draf ${kodePj(p)}, ${p.nama_merchant}${nd ? ` beserta ${nd} dokumennya` : ""}?\n\nDraf yang dihapus tidak bisa dikembalikan.`)) return false;
  try {
    const paths = (p.pengajuan_dok || []).map(d => d.path);
    if (paths.length) await raw(`/storage/v1/object/pengajuan`, {method:"DELETE", headers:{"Content-Type":"application/json"}, body:JSON.stringify({prefixes:paths})}).catch(() => {});
    const r = await sb(`/rest/v1/pengajuan?id=eq.${p.id}&status=eq.0`, {method:"DELETE", headers:{Prefer:"return=representation"}});
    if (!r || !r.length) throw new Error("Draf tidak ditemukan atau sudah dikirim.");
    T.logAct("hapus draf pengajuan", `${kodePj(p)} ${p.nama_merchant}`);
    OB.list = (OB.list || []).filter(x => x.id !== p.id);
    return true;
  } catch(e){ alert("Gagal menghapus draf: " + errMsg(e)); return false; }
}
function cardPj(p){
  const w = wajib(p), ada = w.filter(k => docsOf(p, k).length).length;
  return `<button class="ob-pj st-${stx(p.status, p.produk, p).c}" data-pj="${p.id}">
    <div class="ob-pj-top"><span class="ob-kode">${kodePj(p)}</span>${statHtml(p.status, p.produk, p)}${p.produk === "plink" ? stageTag(p) : ""}</div>
    <b class="ob-pj-nm">${esc(p.nama_merchant)}</b>
    <span class="ob-pj-meta">${esc(prodLbl(p))}${p.kode_cabang ? ", cabang " + esc(p.kode_cabang) : ""}</span>
    ${p.mid ? `<span class="ob-mid">MID <b>${esc(p.mid)}</b>${p.wpr && p.wpr.src !== "kosong" && p.wpr.svy != null ? `<em>SV YTD ${fRp(p.wpr.svy)}</em>` : ""}</span>` : stepper(p.status)}
    <span class="ob-pj-foot"><span>${p.status === 0 ? `Dokumen wajib ${ada} dari ${w.length}` : esc(stx(p.status, p.produk, p).d)}</span><span>Update ${fD(p.updated_at)}</span></span>
  </button>`;
}
function stepper(s){
  const N = STEP_LBL.length;
  if (s === 0) return `<div class="ob-steps draft" aria-hidden="true">${STEP_LBL.map(() => `<i></i>`).join("")}</div>`;
  const pos = s === 3 ? 2 : s >= 4 ? s - 1 : s;      // 1 masuk, 2 dicek/dikembalikan, 3 selesai cek, 4 ke MTI, 5 MID terbit
  return `<div class="ob-steps${s === 3 ? " back" : ""}" role="img" aria-label="Tahap ${pos} dari ${N}">${STEP_LBL.map((_, k) => { const i = k + 1; return `<i class="${i < pos || s === 6 ? "ok" : i === pos ? "now" : ""}"></i>`; }).join("")}</div>`;
}
/* ---- performance WPR merchant (setelah MID terbit) */
const fNum = v => (+v || 0).toLocaleString("id-ID", {maximumFractionDigits:0});
const fRp = v => { v = +v || 0; const a = Math.abs(v);
  return "Rp " + (a >= 1e9 ? (v/1e9).toLocaleString("id-ID", {maximumFractionDigits:2}) + " M" : a >= 1e6 ? (v/1e6).toLocaleString("id-ID", {maximumFractionDigits:1}) + " jt" : fNum(v)); };
function perfHtml(p, compact){
  const w = p.wpr;
  if (!w) return `<div class="pf-empty"><b>Performance belum tersedia</b><p>Data transaksi merchant ini muncul otomatis setelah data WPR berikutnya diolah.</p></div>`;
  const last = w.weeks && w.weeks.length ? `W${w.weeks[w.weeks.length - 1]} ${w.year}` : "";
  if (w.src === "kosong") return `<div class="pf-empty"><b>Belum ada transaksi di WPR ${esc(last)}</b><p>MID ${esc(p.mid)} belum tercatat di data WPR. Performance muncul otomatis setelah merchant bertransaksi dan data WPR terbaru diupload.</p></div>`;
  const mx = Math.max(1, ...w.sv.map(v => +v || 0));
  return `<div class="pf">
    <div class="pf-k"><div><span>Sales volume YTD</span><b>${fRp(w.svy)}</b></div><div><span>Frekuensi YTD</span><b>${fNum(w.fqy)}</b></div><div><span>Fee based YTD</span><b>${fRp(w.fby)}</b></div></div>
    <div class="pf-wk" role="table" aria-label="Sales volume per minggu">${w.weeks.map((wk, i) => `<div role="row" class="pf-row"><span role="cell">W${wk}</span><div class="pf-bar" role="cell"><i style="width:${Math.max(1.5, (+w.sv[i] || 0) / mx * 100)}%"></i></div><b role="cell">${fRp(w.sv[i])}</b><small role="cell">${fNum(w.fq[i])} trx</small></div>`).join("")}</div>
    <p class="pf-src">Sumber WPR ${esc(last)}${w.src === "merchant" && w.nmid > 1 ? `, gabungan ${w.nmid} MID dengan nama merchant yang sama` : ""}${p.wpr_at ? `. Diperbarui ${fT(p.wpr_at)}` : ""}.</p></div>`;
}
function tlItem(l, inDetail){
  const pj = !inDetail && l.pengajuan_id && OB.list.find(p => p.id === l.pengajuan_id);
  return `<li class="tl-${esc(l.aksi.replace(/\s/g, "-"))}"><b>${esc((isOb() && AKSI_OB[l.aksi]) || AKSI[l.aksi] || l.aksi)}</b>${l.detail && !(isOb() && l.aksi === "email terkirim") ? `<span>${esc(l.detail)}</span>` : ""}${pj ? `<span class="tl-pj">${kodePj(pj)}, ${esc(pj.nama_merchant)}</span>` : ""}<time>${fT(l.at)}</time></li>`;
}

/* ---- buat pengajuan baru */
function drawNew(el){
  if (!buka()) { el.innerHTML = obHead("Ajukan", "") + `<div class="ob-card ob-soon"><b>Dibuka 14 Desember 2026</b><p>${esc(FITUR)} belum bisa dibuat sebelum tanggal tersebut.</p></div>`; return; }
  const d = OB.draft;
  const edc = edcOn();
  if (!edc && d.produk === "edc") d.produk = "";
  el.innerHTML = obHead("Ajukan EDC atau Payment Link", "Langkah 1 dari 2: pilih produk dan isi data merchant", "pj") + `
    <form class="ob-card ob-form" id="obForm" novalidate>
      <label for="obProd">Produk yang diajukan</label>
      <select id="obProd" required><option value="">Pilih produk</option><option value="edc"${edc ? "" : " disabled"}>EDC${edc ? (edcBeta() ? " (Beta)" : "") : " (dibuka 1 Januari 2027)"}</option><option value="plink">Payment Link</option></select>
      ${edc ? "" : `<small class="ob-hint">Pengajuan EDC masih ditutup dan dibuka 1 Januari 2027. Saat ini pilih Payment Link.</small>`}
      <div id="obJenisW" hidden><label for="obJenis">Jenis pemilik usaha</label>
        <select id="obJenis"><option value="">Pilih jenis</option><option value="perorangan">Perorangan</option><option value="badan">Badan Usaha</option></select></div>
      <div id="obFields"></div>
      <p class="ob-err" id="obErr" role="alert"></p>
      <button class="ob-btn pri" id="obNext" type="submit" disabled>Lanjut ke upload dokumen</button>
    </form>
    <div class="ob-card ob-docs-pre" id="obPre" hidden></div>`;
  $("obProd").value = d.produk || ""; $("obJenis").value = d.jenis || "";
  const fields = () => {
    const p = $("obProd").value, j = $("obJenis").value;
    d.produk = p; d.jenis = j;
    $("obJenisW").hidden = p !== "edc";
    const f = (id, lbl, attrs, hint) => `<label for="${id}">${lbl}</label><input id="${id}" ${attrs} value="${esc(d[id] || "")}">${hint ? `<small class="ob-hint">${hint}</small>` : ""}`;
    $("obFields").innerHTML = !p || (p === "edc" && !j) ? "" :
      f("obNama", "Nama merchant", `required maxlength="120" autocomplete="off"`) +
      (p === "plink" ? f("obRek", "No. rekening", `required inputmode="numeric" maxlength="20" autocomplete="off"`, "Hanya angka, tanpa titik atau spasi.") +
                       f("obUsaha", "Jenis usaha sesuai NIB", `required maxlength="160" autocomplete="off"`) : "") +
      f("obCab", "Kode cabang", `required inputmode="numeric" maxlength="10" autocomplete="off"`, "Kode cabang pengelola merchant.");
    $("obFields").querySelectorAll("input").forEach(i => i.oninput = () => { d[i.id] = i.value; check(); });
    const pre = $("obPre");
    if (p && (p !== "edc" || j)) {
      const sl = slots({produk:p, jenis:j || null});
      pre.hidden = false;
      pre.innerHTML = `<h3>Dokumen yang perlu disiapkan (PDF)</h3>${p === "plink" ? `<p class="ob-hint">Template Surat Rekomendasi Cabang, Formulir Aplikasi, FDS Payment Gateway, dan Foto Lokasi bisa diunduh di langkah berikutnya. Surat Pernyataan Overseas bisa diisi langsung dari sistem.</p>` : ""}<ol class="ob-prelist">${sl.map(s => `<li>${s.choice ? "Izin usaha: NIB / SKU, atau Bapum bila tidak ada izin usaha" : esc(s.l)}${s.opt ? ` <em>${esc(s.hint || "Opsional")}</em>` : ""}</li>`).join("")}</ol>`;
    } else pre.hidden = true;
    check();
  };
  const check = () => {
    const p = $("obProd").value, v = id => ($(id) && $(id).value.trim()) || "";
    const ok = p && (p !== "edc" || (edcOn() && $("obJenis").value)) && v("obNama").length >= 2 && v("obCab") && (p !== "plink" || (/^\d{6,20}$/.test(v("obRek")) && v("obUsaha")));
    $("obNext").disabled = !ok;
  };
  $("obProd").onchange = fields; $("obJenis").onchange = fields; fields();
  $("obForm").onsubmit = async e => {
    e.preventDefault(); if ($("obNext").disabled) return;
    const v = id => $(id) ? $(id).value.trim() : "", p = $("obProd").value;
    if (p === "plink" && !/^\d{6,20}$/.test(v("obRek"))) { $("obErr").textContent = "No. rekening hanya angka, 6 sampai 20 digit."; return; }
    $("obNext").disabled = true; $("obNext").textContent = "Membuat pengajuan…"; $("obErr").textContent = "";
    try {
      const body = {produk:p, jenis:p === "edc" ? $("obJenis").value : null, nama_merchant:v("obNama"), kode_cabang:v("obCab"),
        no_rek:p === "plink" ? v("obRek") : null, jenis_usaha:p === "plink" ? v("obUsaha") : null};
      const r = await sb("/rest/v1/pengajuan", {method:"POST", headers:{Prefer:"return=representation"}, body});
      const row = r[0]; OB.draft = {};
      await logPj("buat", `${prodLbl(row)}: ${row.nama_merchant}`, row.id);
      T.logAct("buat pengajuan", `${prodLbl(row)}: ${row.nama_merchant}`);
      obGo("detail", row.id);
    } catch(err){ $("obErr").textContent = "Gagal membuat pengajuan: " + errMsg(err); $("obNext").disabled = false; $("obNext").textContent = "Lanjut ke upload dokumen"; }
  };
  wireBack(el);
}

/* ---- detail pengajuan: isi dokumen, kirim, pantau status */
function drawDetail(el, p){
  const edit = p.status === 0 || p.status === 3;
  const w = wajib(p), ada = w.filter(k => docsOf(p, k).length).length;
  const noPg = p.produk === "plink" && !p.pg, siap = ada === w.length && !noPg;
  const bad = (p.pengajuan_dok || []).filter(d => d.ok === false);
  const logs = OB.logs.filter(l => l.pengajuan_id === p.id);
  const info = [["Produk", prodLbl(p)], ["Nama merchant", p.nama_merchant], p.produk === "plink" ? ["No. rekening", p.no_rek] : null,
    p.produk === "plink" ? ["Jenis usaha sesuai NIB", p.jenis_usaha] : null, ["Kode cabang", p.kode_cabang],
    p.produk === "plink" ? ["Payment Gateway", PG[p.pg] || "Belum dipilih"] : null,
    ["Dibuat", fT(p.created_at)], ["Dikirim", fT(p.submitted_at)], ["Update terakhir", fT(p.updated_at)]].filter(Boolean);
  el.innerHTML = obHead(p.nama_merchant, `${kodePj(p)}, ${esc(prodLbl(p))}`, "pj") + `
    <section class="ob-card ob-status st-${stx(p.status, p.produk, p).c}">
      <div class="ob-status-top">${statHtml(p.status, p.produk, p)}${p.produk === "plink" ? stageTag(p) : ""}<span>${p.status_at ? fT(p.status_at) : ""}</span></div>
      ${stepper(p.status)}
      <ol class="ob-steplbl">${stepLbl(p).map(x => `<li>${x}</li>`).join("")}</ol>
      <p>${esc(stx(p.status, p.produk, p).d)}</p>
      ${p.status === 3 && (p.catatan || bad.length) ? `<div class="ob-kurang"><b>Keterangan dari admin</b>${p.catatan ? `<p>${esc(p.catatan)}</p>` : ""}
        ${bad.length ? `<ul>${bad.map(d => `<li><b>${esc(docLbl(d))}</b>${d.reason ? `: ${esc(d.reason)}` : ""}${d.uploaded_at > (d.reason_at || "") ? ` <em>Sudah diganti</em>` : ""}</li>`).join("")}</ul>` : ""}</div>` : ""}
    </section>
    ${p.mid ? `<section class="ob-card ob-midcard"><div class="ob-mid-h"><span>MID</span><b>${esc(p.mid)}</b><small>Terbit ${fT(p.mid_at)}</small></div>
      <h3>Performance merchant</h3>${perfHtml(p)}</section>` : ""}
    <section class="ob-card">
      <div class="ob-sec-h"><h3>Data pengajuan</h3>${edit ? `<button class="ob-link" id="obEditData">Ubah</button>` : ""}</div>
      <dl class="ob-dl">${info.map(([a,b]) => `<div><dt>${a}</dt><dd>${esc(b || "–")}</dd></div>`).join("")}</dl>
    </section>
    <section class="ob-card">
      <div class="ob-sec-h"><h3>${edit ? "Upload dokumen anda, pastikan semua lengkap" : "Dokumen pengajuan"}</h3><span class="ob-count">${ada}/${w.length} wajib</span></div>
      <p class="ob-hint">${p.dok_hapus_at ? "File dokumen sudah dihapus dari sistem setelah MID terbit, untuk menghemat penyimpanan. Daftar dan riwayatnya tetap tersimpan." : `Format PDF, maksimal ${MAX_MB} MB per file. Formulir Aplikasi bebas ukuran.${edit ? "" : " Dokumen tidak bisa diubah selama pengajuan diproses admin."}`}</p>
      <div class="ob-docs">${slots(p).map((s, i) => docSlot(p, s, i + 1, edit)).join("")}</div>
    </section>
    ${edit ? `<div class="ob-submit"><p id="obSubMsg" class="ob-err" role="alert"></p>
      <button class="ob-btn pri" id="obSend" ${siap ? "" : "disabled"}>${p.status === 3 ? "Kirim ulang pengajuan" : "Kirim pengajuan"}</button>
      ${ada < w.length ? `<p class="ob-hint">Lengkapi ${w.length - ada} dokumen wajib lagi untuk bisa mengirim.</p>` : ""}
      ${noPg ? `<p class="ob-hint">Pilih Payment Gateway di dokumen FDS Payment Gateway.</p>` : ""}
      ${p.status === 0 ? `<button class="ob-link danger" id="obDel">Hapus draf</button>` : ""}</div>` : ""}
    <section class="ob-card"><h3>Riwayat</h3>${logs.length ? `<ol class="ob-tl">${logs.map(l => tlItem(l, true)).join("")}</ol>` : `<p class="note">Belum ada riwayat.</p>`}</section>`;
  wireBack(el);
  el.querySelectorAll("[data-view]").forEach(b => b.onclick = () => openPdf((p.pengajuan_dok || []).find(d => d.id === +b.dataset.view)));
  el.querySelectorAll("[data-tpl]").forEach(b => b.onclick = () => dlTpl(b.dataset.tpl, p, b));
  el.querySelectorAll("[data-isi]").forEach(b => b.onclick = () => b.dataset.isi === "rekomendasi" ? openRekomendasi(p, edit) : openOverseas(p, edit));
  if (!edit) return;
  el.querySelectorAll("select[data-pg]").forEach(sl => sl.onchange = async () => {
    sl.disabled = true;
    try { await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{pg:sl.value || null}});
          await logPj("ubah data", sl.value ? `Payment Gateway: ${PG[sl.value]}` : "Payment Gateway dikosongkan", p.id); renderOb(); }
    catch(e){ sl.disabled = false; alert("Gagal menyimpan: " + errMsg(e)); }
  });
  el.querySelectorAll("input[type=file][data-k]").forEach(inp => inp.onchange = async () => {
    const f = inp.files[0]; inp.value = ""; if (!f) return;
    const slot = inp.closest(".ob-doc"), msg = slot.querySelector(".ob-doc-msg");
    msg.className = "ob-doc-msg"; msg.textContent = "Mengupload…"; slot.classList.add("busy");
    try { await uploadDoc(p, inp.dataset.k, +inp.dataset.u, f); renderOb(); }
    catch(e){ slot.classList.remove("busy"); msg.className = "ob-doc-msg bad"; msg.textContent = e.message; }
  });
  el.querySelectorAll("[data-pick]").forEach(b => b.onclick = () => b.closest(".ob-doc").querySelector(`input[type=file][data-k][data-u="${b.dataset.pick}"]`).click());
  el.querySelectorAll("[data-rm]").forEach(b => b.onclick = async () => {
    const d = p.pengajuan_dok.find(x => x.id === +b.dataset.rm);
    if (!confirm(`Hapus ${docLbl(d)} (${d.nama_file})?`)) return;
    try { await sb(`/rest/v1/pengajuan_dok?id=eq.${d.id}`, {method:"DELETE"}); await delFile(d.path); await logPj("hapus dokumen", `${docLbl(d)}: ${d.nama_file}`, p.id); renderOb(); }
    catch(e){ alert("Gagal menghapus: " + errMsg(e)); }
  });
  el.querySelectorAll("input[name=obIzin]").forEach(r => r.onchange = async () => {
    try { await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{izin:r.value}});
          await logPj("ubah data", r.value === "ada" ? "Ada izin usaha (NIB / SKU)" : "Tidak ada izin usaha (Bapum)", p.id); renderOb(); }
    catch(e){ alert("Gagal menyimpan: " + errMsg(e)); }
  });
  if ($("obEditData")) $("obEditData").onclick = () => editData(p);
  if ($("obDel")) $("obDel").onclick = async () => { if (await hapusDraf(p)) obGo("pj"); };
  if ($("obSend")) $("obSend").onclick = async () => {
    const b = $("obSend"), again = p.status === 3;
    if (!confirm(again ? "Kirim ulang pengajuan ini ke admin?" : "Kirim pengajuan ini ke admin? Setelah dikirim, data dan dokumen tidak bisa diubah kecuali dikembalikan admin.")) return;
    b.disabled = true; b.textContent = "Mengirim…";
    try { await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{status:1}});
          T.logAct(again ? "kirim ulang pengajuan" : "kirim pengajuan", `${kodePj(p)} ${p.nama_merchant}`); renderOb(); }
    catch(e){ $("obSubMsg").textContent = errMsg(e); b.disabled = false; b.textContent = again ? "Kirim ulang pengajuan" : "Kirim pengajuan"; }
  };
}
const docLbl = d => (LBL[d.kode] || d.kode) + (d.kode === "ktp_pengurus" ? ` ${d.urut}` : "");
function fileRow(d, edit, u){
  const st = d.ok === true ? `<span class="ob-ds ok">Sesuai</span>` : d.ok === false ? (d.uploaded_at > (d.reason_at || "") ? `<span class="ob-ds new">Sudah diganti</span>` : `<span class="ob-ds bad">Perlu diperbaiki</span>`) : "";
  return `<div class="ob-doc-row">
    ${d.dihapus_at ? `<div class="ob-file gone">${PDF_ICO}<span><b>${esc(d.nama_file || "dokumen.pdf")}</b><small>File dihapus dari sistem ${fD(d.dihapus_at)}</small></span></div>`
      : `<button class="ob-file" data-view="${d.id}" title="Buka dokumen">${PDF_ICO}<span><b>${esc(d.nama_file || "dokumen.pdf")}</b><small>${fKB(d.ukuran)}${d.ukuran ? ", " : ""}diupload ${fT(d.uploaded_at)}</small></span></button>`}${st}
    ${d.ok === false && d.reason ? `<p class="ob-reason">${esc(d.reason)}</p>` : ""}
    ${edit ? `<div class="ob-doc-act"><button class="ob-sm" data-pick="${u}">Ganti</button><button class="ob-sm danger" data-rm="${d.id}">Hapus</button></div>` : ""}
  </div>`;
}
function docSlot(p, s, no, edit){
  const fin = (k, u) => edit ? `<input type="file" accept="application/pdf,.pdf" data-k="${k}" data-u="${u}" hidden>` : "";
  const tpl = s.tpl ? `<button class="ob-sm tpl" data-tpl="${s.k}" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"/></svg>${s.isi ? "Template kosong" : "Download template"}</button>` : "";
  const pgSel = s.pg ? `<label class="ob-pg"><span>Payment Gateway</span><select data-pg ${edit ? "" : "disabled"} aria-label="Payment Gateway"><option value="">Pilih PG</option>${Object.entries(PG).map(([k, n]) => `<option value="${k}" ${p.pg === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>` : "";
  const isi = s.isi ? `<button class="ob-sm tpl isi" data-isi="${s.k}" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>Isi surat dari sistem</button>` : "";
  const tools = s.tpl ? `<p class="ob-hint">${esc(tplHint(s))}</p><div class="ob-doc-act ob-tools">${pgSel}${isi}${tpl}</div>` : "";
  if (s.choice){
    const k = izinKode(p), ds = k ? docsOf(p, k) : [];
    return `<div class="ob-doc ${ds.length ? "has" : ""}"><div class="ob-doc-h"><span class="ob-no">${no}</span><b>Izin usaha</b><span class="ob-tag">Wajib</span></div>
      <fieldset class="ob-izin" ${edit ? "" : "disabled"}><legend class="sr">Apakah ada izin usaha?</legend>
        <label><input type="radio" name="obIzin" value="ada" ${p.izin === "ada" ? "checked" : ""}><span><b>Ada izin usaha</b><small>Upload NIB / SKU</small></span></label>
        <label><input type="radio" name="obIzin" value="tidak" ${p.izin === "tidak" ? "checked" : ""}><span><b>Tidak ada izin usaha</b><small>Upload Bapum</small></span></label></fieldset>
      ${k ? `<div class="ob-doc-sub"><b>${esc(LBL[k])}</b>${ds.length ? fileRow(ds[0], edit, 0) : (edit ? `<button class="ob-up" data-pick="0">Upload PDF ${esc(LBL[k])}</button>` : `<p class="note">Belum diupload</p>`)}${fin(k, 0)}</div>` : ""}
      <p class="ob-doc-msg"></p></div>`;
  }
  const ds = docsOf(p, s.k);
  if (s.multi){
    const next = ds.reduce((m, d) => Math.max(m, d.urut), 0) + 1;
    return `<div class="ob-doc ${ds.length ? "has" : ""}"><div class="ob-doc-h"><span class="ob-no">${no}</span><b>${esc(s.l)}</b><span class="ob-tag opt">${esc(s.hint ? "Jika ada" : "Opsional")}</span></div>
      ${s.hint ? `<p class="ob-hint">${esc(s.hint)}</p>` : ""}
      ${ds.map(d => `<div class="ob-multi"><span class="ob-mlbl">Pengurus ${d.urut}</span>${fileRow(d, edit, d.urut)}${fin(s.k, d.urut)}</div>`).join("")}
      ${edit && next <= 20 ? `<button class="ob-up add" data-pick="${next}">+ Tambah upload KTP pengurus</button>${fin(s.k, next)}` : ""}
      ${!edit && !ds.length ? `<p class="note">Tidak ada</p>` : ""}<p class="ob-doc-msg"></p></div>`;
  }
  const d = ds[0];
  return `<div class="ob-doc ${d ? "has" : ""} ${d && d.ok === false ? "bad" : ""}"><div class="ob-doc-h"><span class="ob-no">${no}</span><b>${esc(s.l)}</b><span class="ob-tag ${s.opt ? "opt" : ""}">${s.opt ? esc(s.hint || "Opsional") : "Wajib"}</span></div>
    ${tools}
    ${d ? fileRow(d, edit, 0) : `<div class="ob-doc-act">${edit ? `<button class="ob-up" data-pick="0">Upload PDF</button>` : `<p class="note">Belum diupload</p>`}</div>`}
    ${fin(s.k, 0)}<p class="ob-doc-msg"></p></div>`;
}
async function uploadDoc(p, kode, urut, file){
  if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) throw new Error("File harus berformat PDF.");
  if (!BEBAS_UKURAN.includes(kode) && file.size > MAX_MB * 1048576) throw new Error(`Ukuran file maksimal ${MAX_MB} MB. File ini ${fKB(file.size)}.`);
  if (!file.size) throw new Error("File kosong.");
  const old = docsOf(p, kode).find(d => d.urut === urut);
  const path = `${T.uid()}/${p.id}/${kode}${urut ? "-" + urut : ""}-${Date.now()}.pdf`;
  const blob = file.type === "application/pdf" ? file : new Blob([file], {type:"application/pdf"});
  await putFile(path, blob);
  const body = {path, nama_file:file.name.slice(0, 200), ukuran:file.size};
  try {
    if (old) await sb(`/rest/v1/pengajuan_dok?id=eq.${old.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body});
    else await sb("/rest/v1/pengajuan_dok", {method:"POST", headers:{Prefer:"return=minimal"}, body:Object.assign({pengajuan_id:p.id, kode, urut}, body)});
  } catch(e){ await delFile(path); throw new Error(errMsg(e)); }
  if (old) await delFile(old.path);
  const lbl = (LBL[kode] || kode) + (kode === "ktp_pengurus" ? ` ${urut}` : "");
  await logPj(old ? "ganti" : "upload", `${lbl}: ${file.name}`, p.id);
}
function editData(p){
  const f = (id, lbl, val, attrs="") => `<label for="${id}">${lbl}</label><input id="${id}" value="${esc(val || "")}" ${attrs}>`;
  T.dlgOpen("Ubah data pengajuan", `${kodePj(p)}, ${prodLbl(p)}`, `<form id="obEd" class="rs-form ob-form">
    ${p.produk === "edc" ? `<label for="edJenis">Jenis pemilik usaha</label><select id="edJenis"><option value="perorangan">Perorangan</option><option value="badan">Badan Usaha</option></select>
      <small class="ob-hint">Mengganti jenis mengubah daftar dokumen wajib. Dokumen yang sudah diupload tetap tersimpan.</small>` : ""}
    ${f("edNama", "Nama merchant", p.nama_merchant, `maxlength="120" required`)}
    ${p.produk === "plink" ? f("edRek", "No. rekening", p.no_rek, `inputmode="numeric" maxlength="20" required`) + f("edUsaha", "Jenis usaha sesuai NIB", p.jenis_usaha, `maxlength="160" required`) : ""}
    ${f("edCab", "Kode cabang", p.kode_cabang, `inputmode="numeric" maxlength="10" required`)}
    <p class="ob-err" id="edErr"></p><button class="ob-btn pri" type="submit">Simpan data</button></form>`);
  if ($("edJenis")) $("edJenis").value = p.jenis;
  $("obEd").onsubmit = async e => {
    e.preventDefault();
    const v = id => $(id) ? $(id).value.trim() : null;
    const body = {nama_merchant:v("edNama"), kode_cabang:v("edCab")};
    if (p.produk === "edc") body.jenis = v("edJenis");
    if (p.produk === "plink") { body.no_rek = v("edRek"); body.jenis_usaha = v("edUsaha");
      if (!/^\d{6,20}$/.test(body.no_rek)) { $("edErr").textContent = "No. rekening hanya angka, 6 sampai 20 digit."; return; } }
    if ((body.nama_merchant || "").length < 2) { $("edErr").textContent = "Isi nama merchant."; return; }
    try { await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body});
          const ch = Object.keys(body).filter(k => (body[k] || "") !== (p[k] || "")).map(k => ({nama_merchant:"nama merchant", kode_cabang:"kode cabang", jenis:"jenis", no_rek:"no. rekening", jenis_usaha:"jenis usaha"})[k]);
          if (ch.length) await logPj("ubah data", "Mengubah " + ch.join(", "), p.id);
          T.dlgClose(); renderOb(); }
    catch(err){ $("edErr").textContent = "Gagal menyimpan: " + errMsg(err); }
  };
}

function drawAkun(el){
  const u = T.user();
  el.innerHTML = obHead("Akun", "") + `
    <section class="ob-card ob-me">${T.avatarHtml(u.foto, u.nama, "lg")}<div><b>${esc(u.nama)}</b><span>${esc(u.username)}</span><span>${ROLE_OB()}${u.unit ? ", " + esc(u.unit) : ""}</span></div></section>
    <section class="ob-card ob-menu">
      <button id="obFoto"><span><b>Foto profil</b><small>${u.foto ? "Ganti atau hapus foto profil" : "Tambah foto profil"}</small></span></button>
      <button id="obPw"><span><b>Ubah password</b><small>Ganti password akun Anda</small></span></button>
      <a href="https://wa.me/6281339800335?text=${encodeURIComponent("Halo, saya butuh bantuan terkait " + FITUR)}" target="_blank" rel="noopener"><span><b>Hubungi Developer</b><small>WhatsApp 0813 3980 0335</small></span></a>
      ${!$("xmasBtn").hidden ? `<button id="obXmas"><span><b>${esc($("xmasBtn").textContent)}</b><small>Tampilan khusus Natal dan Tahun Baru</small></span></button>` : ""}
      <button id="obOut" class="danger"><span><b>Keluar</b><small>Akhiri sesi di perangkat ini</small></span></button>
    </section>
    <p class="ob-ver">Transaction Banking Retail - ${esc(OB.brand || ROLE_OB())}${isBm() ? "" : `<br>${esc(FITUR)}${isBeta() ? ", Versi Beta" : Date.now() < BUKA.getTime() ? ", dibuka 14 Desember 2026" : ""}`}</p>`;
  $("obPw").onclick = () => $("pwBtn").click();
  $("obFoto").onclick = () => T.editFoto(() => drawAkun(el));
  const av = el.querySelector(".ob-me .avatar"); if (av) { av.setAttribute("role", "button"); av.tabIndex = 0; av.title = "Ubah foto profil"; av.onclick = () => T.editFoto(() => drawAkun(el)); }
  $("obOut").onclick = () => $("logoutBtn").click();
  if ($("obXmas")) $("obXmas").onclick = () => { $("xmasBtn").click(); drawAkun(el); };
}

/* ================================================================== ADD QRIS
 * Outbranch & Branch Manager meminta QR (cari No. KTP atau MID: data baru / existing).
 * Super Admin mengupload atau menempel gambar QR (JPG/PNG) di Aktivitas Outbranch > Permintaan QR.
 * QR yang sudah diupload muncul di detail merchant Kelolaan dan bisa diunduh, otomatis di dalam frame. */
const QR_BUCKET = "qris", QR_FRAME = "frame/qris-frame";
const QR_BOX = {x:99/1126, y:250/1600, w:927/1126, h:1309/1600};     // kotak QR pada frame
const QR_MAX = 5 * 1048576;
const QR_ST = {0:{n:"Menunggu QR", c:"wait"}, 1:{n:"QR siap", c:"ok"}, 2:{n:"Ditolak", c:"bad"}};
const QR = {rows:null, at:0, err:"", frame:undefined, url:new Map()};
const qrKey = v => String(v == null ? "" : v).replace(/[^0-9A-Za-z]/g, "").toUpperCase();
const qrStat = s => `<span class="qr-st qr-${QR_ST[s].c}">${QR_ST[s].n}</span>`;
const qrNik = s => String(s || "").replace(/\D/g, "");
const qrMask = s => s ? s.slice(0, 6) + "••••••" + s.slice(-4) : "–";
async function qrRaw(path, opt){
  try { return await raw(path, opt); }
  catch(e){ const m = e.message || "";
    throw new Error(/PDF/.test(m) ? "File harus berformat JPG atau PNG." : /MB/.test(m) ? "Ukuran gambar maksimal 5 MB." : /akses/.test(m) ? "Tidak punya akses ke gambar QR ini." : m); }
}
const qrGet = path => qrRaw(`/storage/v1/object/authenticated/${QR_BUCKET}/${enc(path)}`).then(r => r.blob());
const qrPut = (path, file, up) => qrRaw(`/storage/v1/object/${QR_BUCKET}/${enc(path)}`, {method:"POST", headers:{"Content-Type":file.type, "x-upsert":up ? "true" : "false"}, body:file});
const qrDel = path => raw(`/storage/v1/object/${QR_BUCKET}`, {method:"DELETE", headers:{"Content-Type":"application/json"}, body:JSON.stringify({prefixes:[path]})}).catch(() => {});
async function loadQr(force){
  if (!force && QR.rows && Date.now() - QR.at < 60000) return QR.rows;
  try { const all = [];                          // dibaca per 1000 baris (batas server), QR Admin bisa ribuan
        for (let off = 0; off < 50000; off += 1000) { const r = await sb(`/rest/v1/qris_req?select=*&order=id.desc&limit=1000&offset=${off}`) || []; all.push(...r); if (r.length < 1000) break; }
        QR.rows = all; QR.err = ""; QR.at = Date.now(); }
  catch(e){ QR.err = /relation|does not exist|42P01/.test(e.message) ? "Tabel permintaan QR belum dibuat di server." : e.message; QR.rows = QR.rows || []; }
  return QR.rows;
}
async function qrUrl(path){                      // gambar QR -> object URL (cache)
  if (!QR.url.has(path)) QR.url.set(path, qrGet(path).then(b => URL.createObjectURL(b)).catch(e => { QR.url.delete(path); throw e; }));
  return QR.url.get(path);
}
function qrImgs(root){ (root || document).querySelectorAll("img[data-qrimg]").forEach(i => qrUrl(i.dataset.qrimg).then(u => { i.src = u; }).catch(() => { i.alt = "Gambar QR tidak bisa dimuat"; })); }
async function qrFrame(force){
  if (!force && QR.frame !== undefined) return QR.frame;
  try { QR.frame = await qrGet(QR_FRAME); } catch(e){ QR.frame = null; }
  return QR.frame;
}
const blobImg = b => new Promise((ok, no) => { const u = URL.createObjectURL(b), i = new Image(); i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 1000); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error("Gambar tidak bisa dibaca")); }; i.src = u; });
function qrCard(img){                            // stiker QRIS lengkap (latar kuning)? ambil kartu putihnya saja
  const w = img.naturalWidth, h = img.naturalHeight, c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", {willReadFrequently:true}); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, h).data;
  const Y = (x, y) => { const i = (y * w + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2]; return r > 215 && gg > 140 && gg < 215 && b < 90; };
  if ([[3, 3], [w - 4, 3], [3, h - 4], [w - 4, h - 4]].filter(([x, y]) => Y(x, y)).length < 3) return null;
  const cx = w >> 1, runs = [];
  for (let y = 0; y < h;) { if (Y(cx, y)) { y++; continue; } const s0 = y; while (y < h && !Y(cx, y)) y++; runs.push([s0, y]); }
  if (!runs.length) return null;
  const [t, b] = runs.reduce((m, r) => r[1] - r[0] > m[1] - m[0] ? r : m);
  let l = 0, r = w;
  for (const k of [6, 12, 20]) { const yy = Math.min(h - 1, t + k); let a = cx, z = cx;
    while (a > 0 && !Y(a - 1, yy)) a--; while (z < w - 1 && !Y(z + 1, yy)) z++; l = Math.max(l, a); r = Math.min(r, z + 1); }
  return r - l > w * 0.5 && b - t > h * 0.5 ? {x:l, y:t, w:r - l, h:b - t} : null;
}
async function qrFramed(blob){                   // QR di dalam frame; tanpa frame bila Admin belum mengupload frame
  const fb = await qrFrame(), img = await blobImg(blob);
  if (!fb) return {blob, framed:false};
  const fr = await blobImg(fb), c = document.createElement("canvas"); c.width = fr.naturalWidth; c.height = fr.naturalHeight;
  const g = c.getContext("2d"); g.drawImage(fr, 0, 0);
  const bx = QR_BOX.x * c.width, by = QR_BOX.y * c.height, bw = QR_BOX.w * c.width, bh = QR_BOX.h * c.height;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  const k = qrCard(img);
  if (k) {                                       // kartu putih stiker: penuhi kotak frame (sedikit terpotong di tepi bila rasio beda)
    const s = Math.max(bw / k.w, bh / k.h), sw = bw / s, sh = bh / s;
    g.drawImage(img, k.x + (k.w - sw) / 2, k.y + (k.h - sh) / 2, sw, sh, bx, by, bw, bh);
  } else {                                       // gambar QR biasa: sebesar mungkin di dalam kotak, latar putih
    const s = Math.min(bw / img.naturalWidth, bh / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s;
    g.fillStyle = "#fff"; g.fillRect(bx, by, bw, bh);
    g.drawImage(img, bx + (bw - w) / 2, by + (bh - h) / 2, w, h);
  }
  return {blob:await new Promise(r => c.toBlob(r, "image/jpeg", 0.95)), framed:true};
}
const qrName = (r, framed) => `QRIS_${safeNm(r.nama_merchant)}${r.mid ? "_" + r.mid : ""}.${framed ? "jpg" : /png$/i.test(r.qr_path) ? "png" : "jpg"}`;
const QV = new Map();                            // id -> hasil QR berframe (dipakai ulang untuk lihat dan unduh)
const qrMake = r => { if (!QV.has(r.id)) QV.set(r.id, qrGet(r.qr_path).then(qrFramed).catch(e => { QV.delete(r.id); throw e; })); return QV.get(r.id); };
async function qrDownload(r, btn){
  const t = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = "Menyiapkan…"; }
  try {
    const d = await qrMake(r);
    saveBlob(d.blob, qrName(r, d.framed));
    T.logAct("aktivitas outbranch", `unduh QR: ${r.nama_merchant}`.slice(0, 300));
    if (!d.framed && btn && !btn.nextElementSibling?.classList.contains("ob-hint")) btn.insertAdjacentHTML("afterend", `<small class="ob-hint">Frame QR belum diatur Admin, QR diunduh tanpa frame.</small>`);
  } catch(e){ alert("QR tidak bisa diunduh: " + e.message); }
  if (btn) { btn.disabled = false; btn.textContent = t; }
}
function qrView(r){                               // lihat QR berframe layar penuh, tanpa mengunduh
  if (!r) return;
  document.querySelector(".qv")?.remove();
  const ov = document.createElement("div"); ov.className = "qv"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "QRIS " + (r.nama_merchant || ""));
  ov.innerHTML = `<div class="qv-box"><div class="qv-head"><div><b>${esc(r.nama_merchant)}</b><span>${r.mid ? "MID " + esc(r.mid) : ""}</span></div>
      <button class="qv-x" type="button" aria-label="Tutup">&times;</button></div>
    <div class="qv-img"><div class="ob-load"><div class="spin"></div></div></div>
    <div class="qv-acts"><button class="ob-btn pri" type="button" data-qvdl disabled>Download QR</button><button class="ob-btn" type="button" data-qvx>Tutup</button></div></div>`;
  document.body.appendChild(ov); document.body.classList.add("qv-on");
  let url = null, pushed = false;
  const close = (fromPop) => { if (!ov.isConnected) return; ov.remove(); document.body.classList.remove("qv-on"); if (url) URL.revokeObjectURL(url);
    removeEventListener("popstate", onPop); removeEventListener("keydown", onKey); if (pushed && !fromPop) history.back(); };
  const onPop = () => close(true), onKey = e => { if (e.key === "Escape") close(); };
  try { history.pushState({qv:1}, ""); pushed = true; } catch(e){}
  addEventListener("popstate", onPop); addEventListener("keydown", onKey);
  ov.onclick = e => { if (e.target === ov) close(); };
  ov.querySelector(".qv-x").onclick = () => close(); ov.querySelector("[data-qvx]").onclick = () => close();
  const dl = ov.querySelector("[data-qvdl]"); dl.onclick = () => qrDownload(r, dl);
  ov.querySelector(".qv-x").focus();
  qrMake(r).then(d => { if (!ov.isConnected) return; url = URL.createObjectURL(d.blob);
      ov.querySelector(".qv-img").innerHTML = `<img src="${url}" alt="QRIS ${esc(r.nama_merchant)}">${d.framed ? "" : `<p class="ob-hint">Frame QR belum diatur Admin, QR ditampilkan tanpa frame.</p>`}`;
      dl.disabled = false; T.logAct("aktivitas outbranch", `lihat QR: ${r.nama_merchant}`.slice(0, 300)); })
    .catch(e => { if (ov.isConnected) ov.querySelector(".qv-img").innerHTML = `<p class="ob-err">QR tidak bisa ditampilkan: ${esc(e.message)}</p>`; });
}
function qrBind(root, rows){                      // tombol Lihat QR + Download QR, thumbnail bisa diketuk
  root.querySelectorAll("[data-qrdl]").forEach(b => {
    const r = rows.find(x => x.id === +b.dataset.qrdl); if (!r) return;
    b.onclick = () => qrDownload(r, b);
    const v = document.createElement("button"); v.type = "button"; v.className = "ob-sm pri"; v.textContent = "Lihat QR"; v.onclick = () => qrView(r);
    b.before(v);
    const th = b.closest("li")?.querySelector("img.qr-th");
    if (th) { th.classList.add("qr-tap"); th.tabIndex = 0; th.setAttribute("role", "button"); th.title = "Lihat QR";
      th.onclick = () => qrView(r); th.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); qrView(r); } }; }
  });
}
function qrInfoHtml(x){                          // ringkasan merchant existing
  const r = [["Jenis", KEL[x.k].l], ["Cabang", `${x.kc} ${T.drop.title(T.drop.bn(x.kc))}`], ["MID", x.k === "lvm" ? [x.mid, x.mid2].filter(Boolean).join(" / ") : x.mid],
    [x.k === "edc" ? "Segment" : "LOB", x.k === "edc" ? x.seg : x.lob], x.k === "edc" ? ["Official name", x.on] : ["Status transaksi", stLvm(x.st)],
    ["SV YTD", fRp(x.sv)], ["Alamat", x.al || (x.kab ? x.kab : "")]].filter(a => a[1]);
  return `<dl class="ob-dl">${r.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(String(b))}</dd></div>`).join("")}</dl>`;
}
async function drawQris(el){
  const u = T.user();
  if (!u.kc) return drawSetCabang(el, "Add QRIS", "Permintaan QR dicatat atas kode cabang Anda.", () => drawQris(el));
  const pre = OB.qPre || {}; OB.qPre = null;
  el.innerHTML = obHead("Add QRIS", `Minta QR untuk merchant, cabang ${esc(u.kc)}`) + `
    <section class="ob-card qr-form">
      <h3>Cari data merchant</h3>
      <div class="ob-seg qr-jenis" role="radiogroup" aria-label="Cari berdasarkan">
        <button type="button" role="radio" data-qj="ktp">No. KTP</button><button type="button" role="radio" data-qj="mid">MID</button></div>
      <form id="qrCek" class="ob-form" novalidate>
        <label for="qrVal" id="qrValL">Nomor</label>
        <div class="qr-row"><input id="qrVal" autocomplete="off" required><button class="ob-btn pri" type="submit" id="qrCekBtn">Cek data</button></div>
        <small class="ob-hint" id="qrValH"></small>
      </form>
      <div id="qrRes"></div>
    </section>
    <section class="ob-card"><h3>Permintaan QR cabang ${esc(u.kc)}</h3><div id="qrMine"><div class="ob-load"><div class="spin"></div></div></div></section>`;
  let jenis = pre.jenis || OB.qj || "mid";
  const setJ = j => { jenis = OB.qj = j;
    el.querySelectorAll("[data-qj]").forEach(b => { const on = b.dataset.qj === j; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); });
    const v = $("qrVal"); v.inputMode = "numeric"; v.maxLength = j === "ktp" ? 16 : 30;
    $("qrValL").textContent = j === "ktp" ? "No. KTP (NIK) pemilik usaha" : "MID merchant";
    v.placeholder = j === "ktp" ? "16 digit NIK" : "MID e-Channel atau Livin' Merchant";
    $("qrValH").textContent = j === "ktp" ? "Cek apakah KTP ini sudah pernah diajukan QR." : "Cek MID di data e-Channel dan Livin' Merchant semua cabang.";
    $("qrRes").innerHTML = ""; };
  el.querySelectorAll("[data-qj]").forEach(b => b.onclick = () => { setJ(b.dataset.qj); $("qrVal").value = ""; $("qrVal").focus(); });
  setJ(jenis);
  if (pre.nilai) $("qrVal").value = pre.nilai;
  $("qrCek").onsubmit = e => { e.preventDefault(); qrCek(jenis, $("qrVal").value); };
  drawQrMine();
  if (pre.nilai) qrCek(jenis, pre.nilai);
}
async function qrCek(jenis, val){
  const res = $("qrRes"), btn = $("qrCekBtn");
  const nilai = jenis === "ktp" ? qrNik(val) : qrKey(val);
  if (jenis === "ktp" && nilai.length !== 16) { res.innerHTML = `<p class="ob-err">No. KTP (NIK) harus 16 digit angka.</p>`; return; }
  if (jenis === "mid" && !/^[0-9A-Z]{5,30}$/.test(nilai)) { res.innerHTML = `<p class="ob-err">Isi MID dengan benar (huruf dan angka, 5 sampai 30 karakter).</p>`; return; }
  btn.disabled = true; res.innerHTML = `<div class="ob-load"><div class="spin"></div></div>`;
  let found = [], prior = [];
  try {
    const tasks = [sb("/rest/v1/rpc/qris_cek", {method:"POST", body:{p_jenis:jenis, p_nilai:nilai}}).then(r => { prior = r || []; })];
    if (jenis === "mid") tasks.push(Promise.all([T.kelola.load("edc"), T.kelola.load("lvm")]).then(() => { found = T.kelola.find(nilai) || []; }));
    await Promise.all(tasks);
  } catch(e){ btn.disabled = false; res.innerHTML = `<p class="note bad">Gagal mengecek data: ${esc(e.message)}</p>`; return; }
  btn.disabled = false;
  const existing = found.length > 0 || prior.length > 0;
  const priorHtml = prior.length ? `<h4 class="km-h4">Pernah diminta QR</h4><ul class="km-hist">${prior.slice(0, 5).map(p => `<li><div><b>${esc(p.nama_merchant)}</b>
      <span>${p.mid ? "MID " + esc(p.mid) + ", " : ""}cabang ${esc(p.kode_cabang || "–")}, ${esc(fD(p.created_at))}</span></div>${qrStat(p.status)}</li>`).join("")}</ul>` : "";
  const nm0 = found[0] ? found[0].nm : prior[0] ? prior[0].nama_merchant : "";
  res.innerHTML = `
    <div class="qr-tag ${existing ? "ex" : "new"}">${existing ? "Data existing" : "Data baru"}</div>
    <p class="km-last">${existing
      ? (found.length ? `${jenis === "mid" ? "MID" : "KTP"} ${esc(nilai)} sudah terdaftar sebagai merchant ${found.map(x => esc(KEL[x.k].l)).join(" dan ")}.` : `${jenis === "ktp" ? "KTP" : "MID"} ini sudah pernah diajukan QR sebelumnya.`)
      : jenis === "ktp" ? `KTP ${esc(qrMask(nilai))} belum pernah diajukan QR. Ini data baru.` : `MID ${esc(nilai)} belum ada di data e-Channel maupun Livin' Merchant. Ini data baru.`}</p>
    ${found.length ? `<div class="qr-found">${found.map((x, i) => `<label class="qr-opt">${found.length > 1 ? `<input type="radio" name="qrPick" value="${i}" ${i ? "" : "checked"}>` : ""}
        <div><b>${esc(x.nm)}</b>${qrInfoHtml(x)}</div></label>`).join("")}</div>` : ""}
    ${priorHtml}
    <form id="qrMinta" class="ob-form" novalidate>
      <label for="qrNm">Nama merchant</label><input id="qrNm" maxlength="200" value="${esc(nm0)}" ${found.length ? "readonly" : ""} required>
      <label for="qrNote">Catatan untuk Admin <small>(opsional)</small></label><textarea id="qrNote" rows="2" maxlength="500" placeholder="Misalnya: QR untuk kasir kedua"></textarea>
      <p class="ob-err" id="qrErr" role="alert"></p>
      <button class="ob-btn pri" type="submit">Minta QR</button>
    </form>`;
  const pick = () => { const r = res.querySelector('input[name="qrPick"]:checked'); return found[r ? +r.value : 0]; };
  res.querySelectorAll('input[name="qrPick"]').forEach(r => r.onchange = () => { $("qrNm").value = pick().nm; });
  $("qrMinta").onsubmit = async e => {
    e.preventDefault();
    const err = $("qrErr"), b = e.submitter || $("qrMinta").querySelector("button"), nm = $("qrNm").value.trim(), x = pick();
    err.className = "ob-err"; err.textContent = "";
    if (nm.length < 2) { err.textContent = "Isi nama merchant."; return; }
    const body = {jenis, nik:jenis === "ktp" ? nilai : null, mid:jenis === "mid" ? nilai : null, data_status:existing ? "existing" : "baru",
      produk:x ? x.k : null, nama_merchant:nm.slice(0, 200), catatan:$("qrNote").value.trim().slice(0, 500) || null,
      info:x ? {cabang:x.kc, mid:x.mid || null, mid2:x.mid2 || null, seg:x.seg || null, lob:x.lob || null, on:x.on || null, al:(x.al || "").slice(0, 300) || null} : null};
    b.disabled = true; b.textContent = "Mengirim…";
    try {
      const r = await sb("/rest/v1/qris_req", {method:"POST", headers:{Prefer:"return=representation"}, body});
      QR.rows = [r[0]].concat(QR.rows || []);
      T.logAct("aktivitas outbranch", `minta QR: ${nm}`.slice(0, 300));
      res.innerHTML = `<p class="ob-err ok">Permintaan QR untuk ${esc(nm)} sudah dikirim ke Admin. QR akan muncul di daftar di bawah${body.mid ? " dan di detail merchant Kelolaan" : ""} setelah diupload.</p>`;
      $("qrVal").value = ""; drawQrMine();
      if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    } catch(e2){ b.disabled = false; b.textContent = "Minta QR"; err.textContent = "Gagal mengirim: " + e2.message; }
  };
}
/* ---- notifikasi: QR yang diminta sudah diupload Admin */
const QN = {poll:null, shown:new Set(), seen0:""};
const qnKey = () => `tbr_qr_seen_${T.uid()}`;
const qnSeen = () => { try { return localStorage.getItem(qnKey()) || ""; } catch(e){ return ""; } };
const qnMine = r => r.created_by === T.uid() && r.status === 1 && !!r.done_at;
function qnNew(){ const seen = qnSeen(); return (QR.rows || []).filter(r => qnMine(r) && r.done_at > seen); }
function qnMark(){                                // pengaju sudah melihat daftar QR: semua yang siap dianggap terbaca
  const m = (QR.rows || []).filter(qnMine).reduce((a, r) => r.done_at > a ? r.done_at : a, qnSeen());
  try { if (m) localStorage.setItem(qnKey(), m); } catch(e){}
  qnShow([]);
}
function qnShow(baru){
  const nb = document.querySelector('#obNav [data-ob="qris"]');
  if (nb) { let d = nb.querySelector(".ob-dot"); if (!d) { d = document.createElement("b"); d.className = "ob-dot"; nb.appendChild(d); }
    d.hidden = !baru.length; d.textContent = baru.length; nb.setAttribute("aria-label", baru.length ? `Add QRIS, ${baru.length} QR baru siap` : "Add QRIS"); }
  let t = $("qrNotif");
  if (!baru.length) { if (t) t.hidden = true; return; }
  if (!t) { t = document.createElement("div"); t.id = "qrNotif"; t.className = "qr-notif"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  const r0 = baru[0];
  t.innerHTML = `<button class="qr-notif-go" type="button"><b>${baru.length > 1 ? `${baru.length} QR sudah siap` : "QR sudah siap"}</b>
      <span>${baru.length > 1 ? `${esc(r0.nama_merchant)} dan ${baru.length - 1} lainnya.` : `${esc(r0.nama_merchant)}${r0.mid ? ", MID " + esc(r0.mid) : ""}.`} Ketuk untuk melihat dan download.</span></button>
    <button class="qr-notif-x" type="button" aria-label="Tutup">&times;</button>`;
  t.hidden = false;
  t.querySelector(".qr-notif-go").onclick = () => { t.hidden = true; obGo("qris"); };
  t.querySelector(".qr-notif-x").onclick = () => { t.hidden = true; };
}
async function qnSys(rows){                       // notifikasi sistem HP/PC bila izin notifikasi sudah diberikan
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  for (const r of rows) {
    if (QN.shown.has(r.id)) continue; QN.shown.add(r.id);
    const o = {body:`${r.nama_merchant}${r.mid ? ", MID " + r.mid : ""}. Buka menu Add QRIS untuk melihat dan download.`, icon:"assets/icon-192.png", badge:"assets/icon-192.png", tag:`qris-${r.id}`, data:{url:location.href.split("#")[0]}};
    try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg) await reg.showNotification("QR sudah siap", o); else new Notification("QR sudah siap", o); } catch(e){}
  }
}
async function qrNotif(){
  if (!isOb() || !T.uid() || !T.user()) return;
  await loadQr(true); if (QR.err) return;
  if (!qnSeen()) {                                // pertama kali: QR yang siap 3 hari terakhir tetap diberitahukan
    try { localStorage.setItem(qnKey(), new Date(Date.now() - 3 * 864e5).toISOString()); } catch(e){}
  }
  const baru = qnNew();
  if (baru.length && T.tab() === "pjob" && OB.view === "qris" && !document.hidden) { drawQrMine(); return; }
  qnShow(baru);
  if (baru.length && document.hidden) qnSys(baru);
  else baru.forEach(r => QN.shown.add(r.id));
}
function qnStart(){
  clearInterval(QN.poll); QN.shown.clear();
  if (!isOb()) { qnShow([]); return; }
  qrNotif();
  QN.poll = setInterval(() => { if (T.user() && isOb()) qrNotif(); }, 60000);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && T.user() && isOb()) qrNotif(); });

async function drawQrMine(){
  const box = $("qrMine"); if (!box) return;
  const rows = await loadQr(true);
  if (!$("qrMine")) return;
  if (QR.err) { box.innerHTML = `<p class="note bad">${esc(QR.err)}</p>`; return; }
  if (!rows.length) { box.innerHTML = `<p class="km-last">Belum ada permintaan QR dari cabang ini.</p>`; return; }
  const baru = new Set(qnNew().map(r => r.id));
  box.innerHTML = `<ul class="qr-list">${rows.slice(0, 100).map(r => `<li${baru.has(r.id) ? ` class="qr-new"` : ""}>
      ${r.status === 1 ? `<img class="qr-th" data-qrimg="${esc(r.qr_path)}" alt="QR ${esc(r.nama_merchant)}">` : `<span class="qr-th qr-ph" aria-hidden="true"></span>`}
      <div><b>${esc(r.nama_merchant)}</b>
        <span>${r.mid ? "MID " + esc(r.mid) : "KTP " + esc(qrMask(r.nik))}, ${r.data_status === "baru" ? "data baru" : "existing"}</span>
        <span>Diminta ${esc(fT(r.created_at))} oleh ${esc(r.created_by_nama || "–")}</span>
        ${r.status === 2 && r.alasan ? `<span class="bad">Alasan: ${esc(r.alasan)}</span>` : ""}
        <div class="qr-acts">${qrStat(r.status)}${baru.has(r.id) ? `<span class="qr-baru">Baru</span>` : ""}
          ${r.status === 1 ? `<button class="ob-sm" data-qrdl="${r.id}">Download QR</button>` : ""}
          ${r.status === 0 && r.created_by === T.uid() ? `<button class="km-del" data-qrbatal="${r.id}">Batalkan</button>` : ""}</div></div></li>`).join("")}</ul>`;
  qrImgs(box);
  qrBind(box, rows);
  qnMark();
  box.querySelectorAll("[data-qrbatal]").forEach(b => b.onclick = async () => {
    if (!confirm("Batalkan permintaan QR ini?")) return;
    try { await sb(`/rest/v1/qris_req?id=eq.${b.dataset.qrbatal}`, {method:"DELETE"}); QR.rows = QR.rows.filter(r => r.id !== +b.dataset.qrbatal); drawQrMine(); }
    catch(e){ alert("Gagal membatalkan: " + e.message); }
  });
}
async function drawQrMerchant(k, x){             // bagian QRIS di detail merchant Kelolaan
  const box = $("kQr"); if (!box) return;
  const keys = [x.mid, x.mid2].map(qrKey).filter(Boolean);
  const rows = (await loadQr()).filter(r => keys.includes(qrKey(r.mid)));
  if (!$("kQr")) return;
  const ok = rows.filter(r => r.status === 1), wait = rows.filter(r => r.status === 0), lvm = k === "lvm";
  if (!lvm && !ok.length) { box.hidden = true; return; }     // e-Channel: tanpa Minta QR, panel hanya bila QR sudah ada
  box.hidden = false;
  box.innerHTML = `<h3>QRIS merchant</h3>
    ${ok.length ? `<ul class="qr-list">${ok.map(r => `<li><img class="qr-th" data-qrimg="${esc(r.qr_path)}" alt="QR ${esc(r.nama_merchant)}">
        <div><b>MID ${esc(r.mid)}</b><span>Diupload ${esc(fT(r.done_at))}</span><div class="qr-acts"><button class="ob-sm" data-qrdl="${r.id}">Download QR</button></div></div></li>`).join("")}</ul>`
      : `<p class="km-last">${wait.length ? "Permintaan QR sedang diproses Admin." : "Belum ada QR untuk merchant ini."}</p>`}
    ${lvm && keys.length && !wait.length ? `<button class="ob-btn" id="kQrMinta">${ok.length ? "Minta QR lagi" : "Minta QR"}</button>` : ""}`;
  qrImgs(box);
  qrBind(box, ok);
  if ($("kQrMinta")) $("kQrMinta").onclick = () => { OB.qPre = {jenis:"mid", nilai:keys[0]}; obGo("qris"); };
}

/* ---- Pencarian Livin' Merchant: tanda "QR ada" dan unduh QR */
function qrReady(cb){                             // Map MID -> jumlah QR siap; null bila belum dimuat
  if ((!QR.rows || Date.now() - QR.at > 60000) && !QR.busy){
    QR.busy = true;
    loadQr(true).then(() => { QR.busy = false; QR.at = Date.now(); if (cb) cb(); });
  }
  if (!QR.rows) return null;
  const m = new Map();
  for (const r of QR.rows) if (r.status === 1 && r.mid) { const k = qrKey(r.mid); m.set(k, (m.get(k) || 0) + 1); }
  return m;
}
async function qrSection(host, mids){            // panel QRIS di detail hasil pencarian
  if (!host) return;
  const keys = mids.map(qrKey).filter(Boolean);
  const rows = (await loadQr()).filter(r => r.status === 1 && keys.includes(qrKey(r.mid)));
  if (!host.isConnected) return;
  host.hidden = !rows.length;
  if (!rows.length) { host.innerHTML = ""; return; }
  host.innerHTML = `<div class="panel-head"><h3>QRIS merchant</h3><p>QR yang sudah diupload Admin. Hasil unduhan otomatis masuk ke frame.</p></div>
    <ul class="qr-list">${rows.map(r => `<li><img class="qr-th" data-qrimg="${esc(r.qr_path)}" alt="QR ${esc(r.nama_merchant)}">
      <div><b>MID ${esc(r.mid)}</b><span>${esc(r.nama_merchant)}</span><span>Diupload ${esc(fT(r.done_at))}${r.done_by_nama ? " oleh " + esc(r.done_by_nama) : ""}</span>
      <div class="qr-acts">${qrStat(1)}<button class="ob-sm" data-qrdl="${r.id}">Download QR</button></div></div></li>`).join("")}</ul>`;
  qrImgs(host);
  qrBind(host, rows);
}

/* ---- Super Admin: Aktivitas Outbranch > Permintaan QR */
const QA = {flt:"0", q:""};
function qrCount(){ const n = (QR.rows || []).filter(r => r.status === 0).length;
  document.querySelectorAll("[data-qrcnt]").forEach(s => { s.hidden = !n; s.textContent = n; }); }
async function renderQris(){
  const el = $("qrAdm"); if (!el) return;
  if (!QR.rows) el.innerHTML = `<p class="note">Memuat permintaan QR…</p>`;
  const [rows] = await Promise.all([loadQr(true), qrFrame(true), loadNmid()]);
  qrCount();
  if (QR.err) { el.innerHTML = `<p class="note bad">${esc(QR.err)}</p>`; return; }
  const n = s => rows.filter(r => r.status === s).length;
  el.innerHTML = `
    <div class="kpis">${[["Menunggu QR", n(0), "permintaan belum diupload QR"], ["QR siap", n(1), "sudah bisa diunduh Outbranch"], ["Ditolak", n(2), "permintaan ditolak"]]
      .map(([l, v, c]) => `<div class="kpi"><div class="lbl">${l}</div><div class="val">${fNum(v)}</div><div class="cmp">${c}</div></div>`).join("")}</div>
    <div class="grid g21">
      <div class="panel"><div class="panel-head qa-head"><div><h3>Permintaan QR</h3><p>Dari menu Add QRIS Outbranch dan Branch Manager. Klik baris untuk upload atau tempel gambar QR. Isi NMID lalu pakai Upload bulk untuk banyak QR sekaligus.</p></div>
          <button class="ob-btn pri" type="button" id="qaBulkBtn">Upload bulk QR (NMID)</button></div>
        <div class="filters"><label>Status <select id="qaFlt"><option value="0">Menunggu QR</option><option value="1">QR siap</option><option value="2">Ditolak</option><option value="">Semua</option></select></label>
          <label>Cari <input id="qaQ" type="search" placeholder="Nama merchant, MID, cabang" value="${esc(QA.q)}"></label></div>
        <div id="qaList"></div></div>
      <div class="panel"><div class="panel-head"><h3>Frame QR</h3><p>Gambar QR yang diunduh Outbranch otomatis ditempatkan di dalam kotak frame ini. Format JPG atau PNG.</p></div>
        <div class="qa-frame">${QR.frame ? `<img id="qaFrameImg" alt="Frame QR">` : `<p class="note">Frame belum diupload. QR akan diunduh tanpa frame.</p>`}
          <button class="btn-sm pri" id="qaFrameBtn">${QR.frame ? "Ganti frame" : "Upload frame"}</button><input type="file" id="qaFrameFile" accept="image/png,image/jpeg" hidden><p class="note" id="qaFrameMsg"></p></div></div>
    </div>`;
  if (QR.frame) $("qaFrameImg").src = URL.createObjectURL(QR.frame);
  $("qaFlt").value = QA.flt;
  $("qaBulkBtn").onclick = async () => { const b = $("qaBulkBtn"); b.disabled = true; await loadNmid(); b.disabled = false; qaBulk(); };   // NMID terbaru dari server
  $("qaFlt").onchange = () => { QA.flt = $("qaFlt").value; qaList(); };
  $("qaQ").oninput = () => { QA.q = $("qaQ").value; qaList(); };
  $("qaFrameBtn").onclick = () => $("qaFrameFile").click();
  $("qaFrameFile").onchange = async () => {
    const f = $("qaFrameFile").files[0]; $("qaFrameFile").value = ""; if (!f) return;
    const m = $("qaFrameMsg");
    if (!/^image\/(png|jpeg)$/.test(f.type)) { m.className = "note bad"; m.textContent = "Frame harus berformat JPG atau PNG."; return; }
    if (f.size > QR_MAX) { m.className = "note bad"; m.textContent = "Ukuran frame maksimal 5 MB."; return; }
    m.className = "note"; m.textContent = "Mengupload frame…";
    try { await qrPut(QR_FRAME, f, true); T.logAct("aktivitas outbranch", "ganti frame QR"); renderQris(); }
    catch(e){ m.className = "note bad"; m.textContent = "Gagal mengupload frame: " + e.message; }
  };
  qaList();
}
function qaList(){
  const box = $("qaList"); if (!box) return;
  const q = QA.q.trim().toLowerCase();
  const L = (QR.rows || []).filter(r => (QA.flt === "" || r.status === +QA.flt)
    && (!q || [r.nama_merchant, r.mid, QR.nmid.get(r.id), r.kode_cabang, r.created_by_nama, T.drop.bn(r.kode_cabang || "")].some(v => String(v || "").toLowerCase().includes(q))));
  box.innerHTML = !L.length ? `<p class="note">Tidak ada permintaan${QA.flt === "0" ? " yang menunggu QR" : ""}.</p>` : `<div class="tbl-wrap full"><table class="qa-tbl"><thead><tr><th>Diminta</th><th>Cabang</th><th>Pengaju</th><th>Cari</th><th>Merchant</th><th>Data</th><th>NMID</th><th>Status</th></tr></thead><tbody>
    ${L.map(r => `<tr class="clk" data-qa="${r.id}" tabindex="0"><td>${esc(fT(r.created_at))}</td><td>${esc(r.kode_cabang || "–")} ${esc(T.drop.title(T.drop.bn(r.kode_cabang || "")))}</td>
      <td>${esc(r.created_by_nama || "–")}</td><td>${r.jenis === "ktp" ? "KTP " + esc(r.nik) : "MID " + esc(r.mid)}</td>
      <td>${esc(r.nama_merchant)}${r.catatan ? `<br><small>${esc(r.catatan)}</small>` : ""}</td><td>${r.data_status === "baru" ? "Baru" : "Existing" + (r.produk ? ", " + esc(KEL[r.produk].l) : "")}</td>
      <td class="qa-nm"><input data-nmid="${r.id}" value="${esc(QR.nmid.get(r.id) || "")}" placeholder="ID…" maxlength="30" aria-label="NMID ${esc(r.nama_merchant)}" autocomplete="off"></td>
      <td>${qrStat(r.status)}</td></tr>`).join("")}</tbody></table></div>`;
  box.querySelectorAll("[data-nmid]").forEach(inp => {           // NMID diisi langsung di tabel, tersimpan saat pindah kolom / Enter
    inp.onclick = e => e.stopPropagation();
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") inp.blur(); };
    inp.onchange = async () => {
      inp.classList.remove("ok", "bad");
      try { inp.value = await saveNmid(+inp.dataset.nmid, inp.value); inp.classList.add("ok"); }
      catch(e){ inp.classList.add("bad"); inp.title = e.message; alert(e.message); }
    };
  });
  box.querySelectorAll("[data-qa]").forEach(t => { const go = () => qaOpen((QR.rows || []).find(r => r.id === +t.dataset.qa)); t.onclick = go; t.onkeydown = e => { if (e.key === "Enter") go(); }; });
}
function qaOpen(r){
  if (!r) return;
  let file = null;
  const inf = r.info || {};
  T.dlgOpen("Upload QR", `${r.nama_merchant}, cabang ${r.kode_cabang || "–"}`, `<form id="qaF" class="rs-form ob-form qa-form" novalidate>
    <dl class="ob-dl"><div><dt>Diminta</dt><dd>${esc(fT(r.created_at))} oleh ${esc(r.created_by_nama || "–")}</dd></div>
      <div><dt>Cari dengan</dt><dd>${r.jenis === "ktp" ? "No. KTP " + esc(r.nik) : "MID " + esc(r.mid)}</dd></div>
      <div><dt>Data</dt><dd>${r.data_status === "baru" ? "Data baru" : "Existing" + (r.produk ? ", " + esc(KEL[r.produk].l) : "")}</dd></div>
      ${inf.cabang ? `<div><dt>Cabang merchant</dt><dd>${esc(inf.cabang)}</dd></div>` : ""}${inf.on ? `<div><dt>Official name</dt><dd>${esc(inf.on)}</dd></div>` : ""}
      ${inf.al ? `<div><dt>Alamat</dt><dd>${esc(inf.al)}</dd></div>` : ""}${r.catatan ? `<div><dt>Catatan</dt><dd>${esc(r.catatan)}</dd></div>` : ""}
      ${r.status ? `<div><dt>Status</dt><dd>${qrStat(r.status)} ${esc(fT(r.done_at))}${r.done_by_nama ? " oleh " + esc(r.done_by_nama) : ""}</dd></div>` : ""}</dl>
    <label>Gambar QR <small>(JPG atau PNG, maksimal 5 MB)</small></label>
    <div class="qa-drop" id="qaDrop" tabindex="0" role="button" aria-label="Pilih, seret, atau tempel gambar QR">
      ${r.status === 1 ? `<img id="qaPrev" data-qrimg="${esc(r.qr_path)}" alt="QR saat ini">` : `<img id="qaPrev" alt="" hidden>`}
      <span id="qaDropT">Klik untuk memilih gambar, seret ke sini, atau tempel (Ctrl+V)</span></div>
    <input type="file" id="qaFile" accept="image/png,image/jpeg" hidden>
    <label for="qaMid">MID merchant <small>${r.jenis === "ktp" ? "(isi agar QR muncul di detail merchant Kelolaan)" : ""}</small></label>
    <input id="qaMid" maxlength="30" autocomplete="off" value="${esc(r.mid || "")}">
    <label for="qaNmid">NMID <small>(khusus Super Admin, mis. ID1026614412652)</small></label>
    <input id="qaNmid" maxlength="30" autocomplete="off" placeholder="ID…" value="${esc(QR.nmid.get(r.id) || "")}">
    <label for="qaAlasan">Alasan bila ditolak <small>(opsional)</small></label><textarea id="qaAlasan" rows="2" maxlength="500">${esc(r.alasan || "")}</textarea>
    <p class="ob-err" id="qaErr" role="alert"></p>
    <div class="ov-acts"><button class="ob-btn pri" type="submit">${r.status === 1 ? "Simpan perubahan" : "Simpan QR"}</button>
      ${r.status !== 2 ? `<button class="ob-btn" type="button" id="qaTolak">Tolak permintaan</button>` : ""}
      ${r.status === 1 ? `<button class="ob-btn" type="button" id="qaDl">Download dengan frame</button>` : ""}</div></form>`);
  qrImgs($("qaF"));
  const drop = $("qaDrop"), prev = $("qaPrev"), err = $("qaErr");
  const take = f => {
    err.className = "ob-err"; err.textContent = "";
    if (!f) return;
    if (!/^image\/(png|jpeg)$/.test(f.type)) { err.textContent = "Gambar harus berformat JPG atau PNG."; return; }
    if (f.size > QR_MAX) { err.textContent = "Ukuran gambar maksimal 5 MB."; return; }
    file = f; prev.hidden = false; prev.removeAttribute("data-qrimg"); prev.src = URL.createObjectURL(f); prev.alt = "Pratinjau QR";
    $("qaDropT").textContent = `${f.name || "Gambar tempelan"} (${fKB(f.size)}). Klik, seret, atau tempel untuk mengganti.`;
  };
  QR.paste = take;
  drop.onclick = () => $("qaFile").click();
  drop.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("qaFile").click(); } };
  $("qaFile").onchange = () => { take($("qaFile").files[0]); $("qaFile").value = ""; };
  drop.ondragover = e => { e.preventDefault(); drop.classList.add("on"); };
  drop.ondragleave = () => drop.classList.remove("on");
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove("on"); take([...e.dataTransfer.files].find(f => /^image\//.test(f.type)) || e.dataTransfer.files[0]); };
  drop.focus();
  if ($("qaDl")) $("qaDl").onclick = () => qrDownload(r, $("qaDl"));
  const save = async (status) => {
    const mid = qrKey($("qaMid").value), alasan = $("qaAlasan").value.trim().slice(0, 500) || null;
    err.className = "ob-err"; err.textContent = "";
    if (mid && !/^[0-9A-Z]{5,30}$/.test(mid)) { err.textContent = "MID hanya huruf dan angka, 5 sampai 30 karakter."; return; }
    const nm = nmKey($("qaNmid").value);
    if (nm && !NMID_RE.test(nm)) { err.textContent = "NMID hanya huruf dan angka, 8 sampai 30 karakter."; return; }
    if (status === 1 && !file && !r.qr_path && nm !== (QR.nmid.get(r.id) || "")) {    // hanya simpan NMID, QR menyusul lewat upload bulk
      try { await saveNmid(r.id, nm); T.dlgClose(); QR.paste = null; qaList(); } catch(e){ err.textContent = "Gagal menyimpan NMID: " + e.message; }
      return; }
    if (status === 1 && !file && !r.qr_path) { err.textContent = "Pilih, seret, atau tempel gambar QR dulu."; return; }
    if (status === 2 && !confirm("Tolak permintaan QR ini?")) return;
    const bs = [...$("qaF").querySelectorAll("button")]; bs.forEach(b => b.disabled = true);
    let path = null; const old = r.qr_path;
    try {
      if (status === 1 && file) { path = `${r.id}/${Date.now()}.${file.type === "image/png" ? "png" : "jpg"}`; err.textContent = "Mengupload QR…"; await qrPut(path, file, false); }
      const body = {status, mid:mid || null, alasan:status === 2 ? alasan : null};
      if (path) body.qr_path = path;
      if (status === 2) body.qr_path = null;
      const up = await sb(`/rest/v1/qris_req?id=eq.${r.id}`, {method:"PATCH", headers:{Prefer:"return=representation"}, body});
      if ((path || status === 2) && old && old !== path) qrDel(old);
      Object.assign(r, up[0]);
      if (nm !== (QR.nmid.get(r.id) || "")) await saveNmid(r.id, nm).catch(() => {});
      T.logAct("aktivitas outbranch", `${status === 1 ? "upload QR" : "tolak QR"}: ${r.nama_merchant}`.slice(0, 300));
      T.dlgClose(); QR.paste = null; renderQris();
    } catch(e){ if (path) qrDel(path); bs.forEach(b => b.disabled = false); err.textContent = "Gagal menyimpan: " + e.message; }
  };
  $("qaF").onsubmit = e => { e.preventDefault(); save(1); };
  if ($("qaTolak")) $("qaTolak").onclick = () => save(2);
}
/* ---- NMID (khusus Super Admin, tabel qris_nmid) + upload bulk QR dengan nama file = NMID */
const NMID_RE = /^[A-Z0-9]{8,30}$/;
// NMID inti = "ID" + angka. Akhiran nama file (_A01, A01, .png, (1)) dibuang, jadi NMID boleh ditempel dari nama file.
const nmKey = v => { const k = String(v || "").toUpperCase().replace(/\.(PNG|JPE?G)$/, "").replace(/[^A-Z0-9]/g, ""); const m = k.match(/^ID\d{8,20}/); return m ? m[0] : k; };
const nmFromFile = n => { const b = String(n || "").toUpperCase(); const m = b.match(/ID\d{8,20}/); return m ? m[0] : nmKey(b.replace(/\.[^.]+$/, "").split(/[_ (-]/)[0]); };
QR.nmid = new Map();
async function loadNmid(){
  try { const L = await sb("/rest/v1/qris_nmid?select=req_id,nmid&limit=50000") || []; QR.nmid = new Map(L.map(x => [x.req_id, nmKey(x.nmid)])); }
  catch(e){ QR.nmid = new Map(); }
}
async function saveNmid(id, v){
  const nm = nmKey(v);
  if (nm && !NMID_RE.test(nm)) throw new Error("NMID hanya huruf dan angka, 8 sampai 30 karakter.");
  if (!nm) { await sb(`/rest/v1/qris_nmid?req_id=eq.${id}`, {method:"DELETE"}); QR.nmid.delete(id); return ""; }
  await sb("/rest/v1/qris_nmid?on_conflict=req_id", {method:"POST", headers:{Prefer:"resolution=merge-duplicates,return=minimal"}, body:{req_id:id, nmid:nm}});
  QR.nmid.set(id, nm); return nm;
}
function qaBulk(){
  const wait = () => (QR.rows || []).filter(r => r.status === 0);
  let items = [];                                   // {f, nm, id, st, msg}
  const pick = nm => { const L = wait().filter(r => nmKey(QR.nmid.get(r.id)) === nm); return L.length === 1 ? L[0].id : L.length ? L[0].id : ""; };
  const opts = sel => `<option value="">Pilih permintaan…</option>` + wait().map(r => `<option value="${r.id}"${r.id === +sel ? " selected" : ""}>${esc(r.nama_merchant)} · ${r.jenis === "ktp" ? "KTP" : "MID " + esc(r.mid)} · ${esc(r.kode_cabang || "–")}</option>`).join("");
  T.dlgOpen("Upload bulk QR", "Nama file berawalan NMID, mis. ID1026614412652_A01.png. QR dicocokkan ke permintaan Menunggu QR yang NMID-nya sama.", `<div class="qa-bulk">
    <div class="qa-drop" id="qbDrop" tabindex="0" role="button" aria-label="Pilih atau seret banyak gambar QR"><span>Klik untuk memilih banyak gambar QR sekaligus, atau seret semuanya ke sini</span></div>
    <input type="file" id="qbFile" accept="image/png,image/jpeg" multiple hidden>
    <div id="qbList"></div><p class="ob-err" id="qbErr" role="alert"></p>
    <div class="ov-acts"><button class="ob-btn pri" type="button" id="qbSave" disabled>Simpan QR</button><button class="ob-btn" type="button" id="qbClose">Tutup</button></div></div>`);
  const draw = () => {
    const ok = items.filter(x => x.id && x.st !== "done" && !x.bad).length, done = items.filter(x => x.st === "done").length;
    $("qbList").innerHTML = !items.length ? "" : `<div class="tbl-wrap full"><table class="qa-tbl qb-tbl"><thead><tr><th>File</th><th>NMID</th><th>Permintaan QR</th><th>Hasil</th></tr></thead><tbody>
      ${items.map((x, i) => `<tr><td>${esc(x.f.name)}<br><small>${fKB(x.f.size)}</small></td><td>${esc(x.nm || "–")}</td>
        <td>${x.st === "done" ? esc(x.nama || "") : `<select data-qb="${i}"${x.bad ? " disabled" : ""}>${opts(x.id)}</select>`}</td>
        <td>${x.st === "done" ? `<span class="qb-ok">Tersimpan</span>` : x.bad ? `<span class="qb-bad">${esc(x.bad)}</span>` : x.st === "err" ? `<span class="qb-bad">${esc(x.msg)}</span>` : x.st === "run" ? "Mengupload…" : x.id ? (x.auto ? "Cocok NMID" : "Dipilih manual") : `<span class="qb-bad">NMID belum cocok, pilih permintaan</span>`}</td></tr>`).join("")}</tbody></table></div>
      <p class="note">${fNum(items.length)} file, ${fNum(ok)} siap disimpan${done ? `, ${fNum(done)} tersimpan` : ""}.</p>`;
    $("qbSave").disabled = !ok; $("qbSave").textContent = ok ? `Simpan ${fNum(ok)} QR` : "Simpan QR";
    $("qbList").querySelectorAll("[data-qb]").forEach(s => s.onchange = () => { const x = items[+s.dataset.qb]; x.id = +s.value || ""; x.auto = false; x.st = ""; draw(); });
  };
  const add = files => {
    for (const f of files) {
      const nm = nmFromFile(f.name);
      const bad = !/^image\/(png|jpeg)$/.test(f.type) ? "Bukan JPG/PNG" : f.size > QR_MAX ? "Lebih dari 5 MB" : "";
      const id = bad ? "" : pick(nm);
      items.push({f, nm, id, auto:!!id, bad, st:""});
    }
    draw();
  };
  const drop = $("qbDrop");
  drop.onclick = () => $("qbFile").click();
  drop.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("qbFile").click(); } };
  $("qbFile").onchange = () => { add([...$("qbFile").files]); $("qbFile").value = ""; };
  drop.ondragover = e => { e.preventDefault(); drop.classList.add("on"); };
  drop.ondragleave = () => drop.classList.remove("on");
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove("on"); add([...e.dataTransfer.files]); };
  $("qbClose").onclick = () => { T.dlgClose(); renderQris(); };
  $("qbSave").onclick = async () => {
    const err = $("qbErr"); err.textContent = "";
    const todo = items.filter(x => x.id && x.st !== "done" && !x.bad);
    const ids = todo.map(x => x.id);
    if (new Set(ids).size !== ids.length) { err.textContent = "Ada dua file untuk permintaan yang sama. Ubah salah satunya dulu."; return; }
    $("qbSave").disabled = true; $("qbClose").disabled = true;
    let n = 0;
    for (const x of todo) {
      const r = (QR.rows || []).find(q => q.id === x.id); if (!r) { x.st = "err"; x.msg = "Permintaan tidak ditemukan"; continue; }
      x.st = "run"; draw();
      let path = null;
      try {
        path = `${r.id}/${Date.now()}.${x.f.type === "image/png" ? "png" : "jpg"}`;
        await qrPut(path, x.f, false);
        const up = await sb(`/rest/v1/qris_req?id=eq.${r.id}`, {method:"PATCH", headers:{Prefer:"return=representation"}, body:{status:1, qr_path:path, alasan:null}});
        Object.assign(r, up[0]);
        if (x.nm && NMID_RE.test(x.nm) && QR.nmid.get(r.id) !== x.nm) await saveNmid(r.id, x.nm).catch(() => {});
        x.st = "done"; x.nama = r.nama_merchant; n++;
      } catch(e){ if (path) qrDel(path); x.st = "err"; x.msg = e.message; }
      draw();
    }
    if (n) T.logAct("aktivitas outbranch", `upload bulk QR: ${n} permintaan`);
    $("qbClose").disabled = false; draw();
  };
  draw();
}
document.addEventListener("paste", e => {        // tempel gambar QR dari clipboard ke dialog Upload QR
  if (!QR.paste || !$("qaDrop")) return;
  const it = [...(e.clipboardData || {}).items || []].find(i => i.kind === "file" && /^image\/(png|jpeg)$/.test(i.type));
  if (!it) return;
  e.preventDefault();
  const f = it.getAsFile();
  QR.paste(new File([f], `qr-tempel.${it.type === "image/png" ? "png" : "jpg"}`, {type:it.type}));
});

/* ================================================================== ADD QRIS ADMIN RAJA
 * Semua Livin' Merchant (ikut filter Area di atas). Super Admin mengupload / menempel QR per merchant; QR disimpan per MID
 * dan langsung tampil untuk Outbranch di Kelolaan dan Pencarian Livin' Merchant. Permintaan QR yang menunggu untuk MID sama ikut terpenuhi. */
const QM = {st:"belum", q:"", kc:"", n:50};
const QM_ST = {belum:"Belum ada QR", sudah:"Sudah ada QR", "":"Semua merchant"};
function qmIndex(){                                // MID -> baris QR siap terbaru
  const m = new Map();
  for (const r of QR.rows || []) if (r.status === 1 && r.mid && r.qr_path) { const k = qrKey(r.mid); const o = m.get(k); if (!o || (r.sumber === "admin" && o.sumber !== "admin") || (r.sumber === o.sumber && r.id > o.id)) m.set(k, r); }
  return m;
}
const qmQr = (x, ix) => ix.get(qrKey(x.mid)) || (x.mid2 ? ix.get(qrKey(x.mid2)) : null) || null;
async function renderQrisAdd(){
  const el = $("qmAdm"); if (!el) return;
  const K = T.kelola;
  if (!K || !K.all) { el.innerHTML = `<p class="note bad">Data merchant belum tersedia. Muat ulang halaman.</p>`; return; }
  if (!QM.data) el.innerHTML = `<div class="ob-load"><div class="spin"></div></div><p class="note" style="text-align:center">Memuat daftar Livin' Merchant dan QR…</p>`;
  try { await Promise.all([K.load("lvm"), loadQr(true), qrFrame()]); }
  catch(e){ el.innerHTML = `<p class="note bad">Gagal memuat data: ${esc(e.message)}</p><button class="btn-sm" id="qmRetry">Coba lagi</button>`; $("qmRetry").onclick = renderQrisAdd; return; }
  QM.data = K.all();
  if (!QM.data) { el.innerHTML = `<p class="note">Data Livin' Merchant belum diupload.</p>`; return; }
  qrCount();
  qmDraw();
}
function qmDraw(){
  const el = $("qmAdm"); if (!el || !QM.data) return;
  const area = T.area(), ix = qmIndex();
  const L = QM.data.list.filter(x => !area || x.area === area);
  const cabs = [...L.reduce((m, x) => m.set(x.kc, (m.get(x.kc) || 0) + 1), new Map())].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  if (QM.kc && !cabs.some(([c]) => c === QM.kc)) QM.kc = "";
  const inCab = QM.kc ? L.filter(x => x.kc === QM.kc) : L;
  const sudah = inCab.filter(x => qmQr(x, ix)).length;
  const wilayah = area ? T.drop.title(area) : "Region XI";
  el.innerHTML = `
    <div class="kpis qm-kpis">
      <button class="kpi ${QM.st === "" ? "on" : ""}" data-st=""><div class="lbl">Livin' Merchant</div><div class="val">${fNum(inCab.length)}</div><div class="cmp">${esc(QM.kc ? `cabang ${QM.kc}` : wilayah)}</div></button>
      <button class="kpi qm-k-belum ${QM.st === "belum" ? "on" : ""}" data-st="belum"><div class="lbl">Belum ada QR</div><div class="val">${fNum(inCab.length - sudah)}</div><div class="cmp">perlu diupload</div></button>
      <button class="kpi qm-k-sudah ${QM.st === "sudah" ? "on" : ""}" data-st="sudah"><div class="lbl">Sudah ada QR</div><div class="val">${fNum(sudah)}</div><div class="cmp">${inCab.length ? Math.round(sudah / inCab.length * 100) : 0}% merchant</div></button>
    </div>
    <div class="panel"><div class="panel-head"><h3>${QM.st === "belum" ? "Merchant yang belum ada QR" : QM.st === "sudah" ? "Merchant yang sudah ada QR" : "Semua Livin' Merchant"}</h3><p>Klik merchant untuk upload atau tempel gambar QR. QR tersimpan sesuai MID dan langsung tampil di Livin' Merchant Outbranch. Gunakan filter Area di kanan atas untuk memilih wilayah.</p></div>
      <div class="filters"><label>Cabang <select id="qmKc"><option value="">Semua cabang (${fNum(L.length)})</option>${cabs.map(([c, n]) => `<option value="${esc(c)}" ${QM.kc === c ? "selected" : ""}>${esc(c)} ${esc(T.drop.title(T.drop.bn(c)))} (${fNum(n)})</option>`).join("")}</select></label>
        <label>Status QR <select id="qmSt">${Object.entries(QM_ST).map(([v, l]) => `<option value="${v}" ${QM.st === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>Cari <input id="qmQ" type="search" placeholder="Nama merchant atau MID" value="${esc(QM.q)}" autocomplete="off"></label></div>
      <p class="ob-err" id="qmMsg" role="status"></p>
      <div id="qmList"></div></div>
    <p class="note">Sumber: data Livin' Merchant posisi ${esc(tglLvm(QM.data.asof))}.</p>`;
  el.querySelectorAll("[data-st]").forEach(b => b.onclick = () => { QM.st = b.dataset.st; QM.n = 50; qmDraw(); });
  $("qmKc").onchange = () => { QM.kc = $("qmKc").value; QM.n = 50; qmDraw(); };
  $("qmSt").onchange = () => { QM.st = $("qmSt").value; QM.n = 50; qmDraw(); };
  $("qmQ").oninput = () => { QM.q = $("qmQ").value; QM.n = 50; qmList(inCab, ix); };
  qmList(inCab, ix);
}
function qmList(L, ix){
  const box = $("qmList"); if (!box) return;
  const q = QM.q.trim().toLowerCase(), qk = qrKey(QM.q);
  const rows = L.filter(x => { const has = !!qmQr(x, ix); return (QM.st === "" || (QM.st === "sudah") === has)
    && (!q || x.nm.toLowerCase().includes(q) || (qk && (qrKey(x.mid).includes(qk) || qrKey(x.mid2).includes(qk)))); })
    .sort((a, b) => String(a.kc).localeCompare(String(b.kc)) || b.sv - a.sv);
  const shown = rows.slice(0, QM.n);
  box.innerHTML = !rows.length ? `<p class="note">${QM.st === "belum" && !q ? "Semua merchant di filter ini sudah punya QR." : "Tidak ada merchant yang cocok."}</p>`
    : `<p class="km-count">${fNum(rows.length)} merchant</p><div class="tbl-wrap full"><table class="qa-tbl qm-tbl"><thead><tr><th>Cabang</th><th>Merchant</th><th>MID</th><th>LOB</th><th>QR</th></tr></thead><tbody>
      ${shown.map(x => { const r = qmQr(x, ix); return `<tr class="clk" data-qm="${x.i}" tabindex="0"><td>${esc(x.kc || "–")} <small class="pj-sub">${esc(T.drop.title(T.drop.bn(x.kc || "")))}</small></td>
        <td><b>${esc(x.nm)}</b>${x.al || x.kab ? `<small class="pj-sub">${esc([x.al, x.kab].filter(Boolean).join(", ").slice(0, 90))}</small>` : ""}</td>
        <td>${esc(x.mid || "–")}${x.mid2 ? `<small class="pj-sub">${esc(x.mid2)}</small>` : ""}</td><td>${esc(x.lob ? T.drop.title(x.lob) : "–")}</td>
        <td>${r ? `<span class="qm-has"><img class="qr-th sm" data-qrimg="${esc(r.qr_path)}" alt="">${qrStat(1)}</span>` : `<span class="qr-st qr-wait">Belum ada QR</span>`}</td></tr>`; }).join("")}</tbody></table></div>
      ${rows.length > shown.length ? `<button class="btn-sm" id="qmMore">Tampilkan ${fNum(Math.min(50, rows.length - shown.length))} lagi <small>(${fNum(rows.length - shown.length)} tersisa)</small></button>` : ""}`;
  qrImgs(box);
  box.querySelectorAll("[data-qm]").forEach(t => { const go = () => qmOpen(QM.data.list.find(x => x.i === +t.dataset.qm)); t.onclick = go; t.onkeydown = e => { if (e.key === "Enter") go(); }; });
  if ($("qmMore")) $("qmMore").onclick = () => { QM.n += 50; qmList(L, ix); };
}
function qmOpen(x){
  if (!x) return;
  const r = qmQr(x, qmIndex());
  let file = null;
  T.dlgOpen(r ? "Ganti QR" : "Upload QR", `${x.nm}, cabang ${x.kc || "–"}`, `<form id="qaF" class="rs-form ob-form qa-form" novalidate>
    <dl class="ob-dl"><div><dt>Cabang</dt><dd>${esc(x.kc || "–")} ${esc(T.drop.title(T.drop.bn(x.kc || "")))}</dd></div>
      ${x.area ? `<div><dt>Area</dt><dd>${esc(T.drop.title(x.area))}</dd></div>` : ""}
      ${x.al || x.kab ? `<div><dt>Alamat</dt><dd>${esc([x.al, x.kab].filter(Boolean).join(", "))}</dd></div>` : ""}
      ${x.lob ? `<div><dt>LOB</dt><dd>${esc(T.drop.title(x.lob))}</dd></div>` : ""}
      ${r ? `<div><dt>QR saat ini</dt><dd>${qrStat(1)} ${esc(fT(r.done_at))}${r.done_by_nama ? " oleh " + esc(r.done_by_nama) : ""}</dd></div>` : ""}</dl>
    <label>Gambar QR <small>(JPG atau PNG, maksimal 5 MB)</small></label>
    <div class="qa-drop" id="qaDrop" tabindex="0" role="button" aria-label="Pilih, seret, atau tempel gambar QR">
      ${r ? `<img id="qaPrev" data-qrimg="${esc(r.qr_path)}" alt="QR saat ini">` : `<img id="qaPrev" alt="" hidden>`}
      <span id="qaDropT">Klik untuk memilih gambar, seret ke sini, atau tempel (Ctrl+V)</span></div>
    <input type="file" id="qaFile" accept="image/png,image/jpeg" hidden>
    <dl class="ob-dl qm-mid"><div><dt>MID merchant</dt><dd><b>${esc(x.mid || x.mid2 || "–")}</b>${x.mid && x.mid2 && qrKey(x.mid2) !== qrKey(x.mid) ? `<small class="pj-sub">MID kedua ${esc(x.mid2)}</small>` : ""}</dd></div></dl>
    <p class="ob-err" id="qaErr" role="alert"></p>
    <div class="ov-acts"><button class="ob-btn pri" type="submit">${r ? "Simpan QR baru" : "Simpan QR"}</button>
      ${r ? `<button class="ob-btn" type="button" id="qaDl">Download dengan frame</button>` : ""}</div></form>`);
  qrImgs($("qaF"));
  const drop = $("qaDrop"), prev = $("qaPrev"), err = $("qaErr");
  const take = f => {
    err.className = "ob-err"; err.textContent = "";
    if (!f) return;
    if (!/^image\/(png|jpeg)$/.test(f.type)) { err.textContent = "Gambar harus berformat JPG atau PNG."; return; }
    if (f.size > QR_MAX) { err.textContent = "Ukuran gambar maksimal 5 MB."; return; }
    file = f; prev.hidden = false; prev.removeAttribute("data-qrimg"); prev.src = URL.createObjectURL(f); prev.alt = "Pratinjau QR";
    $("qaDropT").textContent = `${f.name || "Gambar tempelan"} (${fKB(f.size)}). Klik, seret, atau tempel untuk mengganti.`;
  };
  QR.paste = take;
  drop.onclick = () => $("qaFile").click();
  drop.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("qaFile").click(); } };
  $("qaFile").onchange = () => { take($("qaFile").files[0]); $("qaFile").value = ""; };
  drop.ondragover = e => { e.preventDefault(); drop.classList.add("on"); };
  drop.ondragleave = () => drop.classList.remove("on");
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove("on"); take([...e.dataTransfer.files].find(f => /^image\//.test(f.type)) || e.dataTransfer.files[0]); };
  drop.focus();
  if ($("qaDl")) $("qaDl").onclick = () => qrDownload(r, $("qaDl"));
  $("qaF").onsubmit = async e => {
    e.preventDefault();
    const mid = qrKey(x.mid) || qrKey(x.mid2);
    err.className = "ob-err"; err.textContent = "";
    if (!/^[0-9A-Z]{5,30}$/.test(mid)) { err.textContent = "Merchant ini belum punya MID yang valid di data Livin' Merchant."; return; }
    if (!file) { err.textContent = "Pilih, seret, atau tempel gambar QR dulu."; return; }
    const bs = [...$("qaF").querySelectorAll("button")]; bs.forEach(b => b.disabled = true);
    const path = `m/${mid}/${Date.now()}.${file.type === "image/png" ? "png" : "jpg"}`;
    try {
      err.textContent = "Mengupload QR…";
      await qrPut(path, file, false);
      const other = [x.mid, x.mid2].map(qrKey).find(k => k && k !== mid) || null;
      let res;
      try { res = await sb("/rest/v1/rpc/qris_admin_simpan", {method:"POST", body:{p_mid:mid, p_mid2:other, p_nama:x.nm, p_kode_cabang:x.kc || null, p_path:path,
              p_info:{on:x.on || "", al:x.al || "", cabang:x.kc || "", sumber:"Add QRIS Admin"}}}); }
      catch(e2){ qrDel(path); throw e2; }
      (res && res.hapus || []).forEach(qrDel);
      QV.clear();
      T.logAct("add QRIS admin", `${x.nm}, MID ${mid}${res && res.terpenuhi ? `, ${res.terpenuhi} permintaan ikut terpenuhi` : ""}`.slice(0, 300));
      T.dlgClose(); QR.paste = null;
      await loadQr(true); qrCount(); qmDraw();
      const m = $("qmMsg"); if (m) { m.className = "ob-err ok"; m.textContent = `QR ${x.nm} (MID ${mid}) tersimpan dan sudah tampil di Livin' Merchant Outbranch.${res && res.terpenuhi ? ` ${res.terpenuhi} permintaan QR yang menunggu ikut terpenuhi.` : ""}`; }
    } catch(e3){ bs.forEach(b => b.disabled = false); err.className = "ob-err"; err.textContent = "Gagal menyimpan: " + e3.message; }
  };
}

/* ================================================================== MERCHANT KELOLAAN (Outbranch)
 * Semua merchant milik kode cabang akun, dipisah per sub-halaman: e-Channel (MID EDC & e-commerce) dan Livin' Merchant. */
const KEL = {edc:{l:"e-Channel", d:"MID merchant EDC & e-commerce"}, lvm:{l:"Livin' Merchant", d:"Merchant QRIS Livin'"}};
const KEL_SORT = {sv:"Sales volume terbesar", turun:"Penurunan SV terbesar", nm:"Nama A–Z"};
const KEL_PER = 30;
const grw = (a, b) => b ? (a - b) / Math.abs(b) : null;
const grTag = v => v == null ? `<span class="km-g">Baru</span>` : `<span class="km-g ${v >= 0 ? "up" : "down"}">${v >= 0 ? "▲" : "▼"} ${Math.abs(v * 100).toLocaleString("id-ID", {maximumFractionDigits:1})}%</span>`;
function kelTabs(cnt){
  return `<div class="ob-seg" role="tablist" aria-label="Jenis merchant">${Object.entries(KEL).map(([k, x]) => `<button role="tab" aria-selected="${OB.kk === k}" class="${OB.kk === k ? "on" : ""}" data-kk="${k}">${esc(x.l)}${cnt && cnt[k] != null ? `<span>${fNum(cnt[k])}</span>` : ""}</button>`).join("")}</div>`;
}
async function drawKelola(el){
  const u = T.user(), K = T.kelola;
  if (!K) { el.innerHTML = `<p class="note">Menu Kelolaan belum tersedia. Muat ulang halaman.</p>`; return; }
  if (!u.kc) return drawSetCabang(el, "Merchant kelolaan", "Menu Kelolaan menampilkan semua merchant cabang Anda.", () => drawKelola(el));
  const k = OB.kk = KEL[OB.kk] ? OB.kk : "edc";
  OB.kcnt = OB.kcnt || {};
  const sub = `Cabang ${esc(u.kc)} ${esc(T.drop.title(T.drop.bn(u.kc)))}`;
  const wire = () => el.querySelectorAll("[data-kk]").forEach(b => b.onclick = () => { if (OB.kk === b.dataset.kk) return; OB.kk = b.dataset.kk; OB.kq = ""; OB.kf = ""; OB.kn = KEL_PER; OB.view = "kelola"; drawKelola(el); });
  if (!OB.kReady || !OB.kReady[k]) { el.innerHTML = obHead("Merchant kelolaan", sub) + kelTabs(OB.kcnt) + `<div class="ob-load"><div class="spin"></div></div>`; wire(); }
  try { await Promise.all([K.load(k), loadAkt(u.kc).catch(e => { AKT.err = e.message; AKT.rows = AKT.rows || []; }), loadAtt(u.kc)]); OB.kReady = Object.assign(OB.kReady || {}, {[k]:true}); }
  catch(e){ el.innerHTML = obHead("Merchant kelolaan", sub) + kelTabs(OB.kcnt) + `<div class="ob-card"><p class="note bad">Gagal memuat data ${esc(KEL[k].l)}: ${esc(e.message)}</p><button class="ob-btn" id="kRetry">Coba lagi</button></div>`;
    wire(); $("kRetry").onclick = () => drawKelola(el); return; }
  const data = K[k](u.kc);
  if (!data) { el.innerHTML = obHead("Merchant kelolaan", sub) + kelTabs(OB.kcnt) + `<div class="ob-empty"><p>Data ${esc(KEL[k].l)} belum tersedia.</p></div>`; wire(); return; }
  OB.kcnt[k] = data.list.length;
  if (OB.kOpen) { const ko = OB.kOpen; OB.kOpen = null; const x0 = data.list.find(r => mkeyOf(r) === ko); if (x0) { OB.ki = x0.i; OB.view = "kelolad"; } }
  if (OB.view === "kelolad") { const x = data.list.find(r => r.i === OB.ki); if (x) return drawKelDetail(el, k, x, data); OB.view = "kelola"; }
  const L = data.list, src = k === "edc" ? `data Merchant EDC W${data.week} ${data.year}` : `data Livin' Merchant posisi ${tglLvm(data.asof)}`;
  const fKey = x => (k === "edc" ? x.seg : x.lob) || "", fLbl = k === "edc" ? "segmen" : "LOB";
  const fOpts = [...L.reduce((m, x) => m.set(fKey(x), (m.get(fKey(x)) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "id"));
  if (OB.kf && !fOpts.some(([v]) => v === OB.kf)) OB.kf = "";
  const fName = v => v ? T.drop.title(v) : `Tanpa ${fLbl}`;
  const visNote = L => { if (!AKT.rows || AKT.err) return ""; const v = L.filter(x => sameMonth((lastVisit(k, x) || {}).tgl)).length, pn = L.filter(x => lastPin(k, x)).length;
    return `<p class="km-note km-vis">${fNum(v)} dari ${fNum(L.length)} merchant sudah dikunjungi ${esc(blnIni())}, ${fNum(pn)} sudah punya Pin Point.</p>`; };
  const sumOf = L => visNote(L) + sumOf0(L);
  const sumOf0 = L => { const sv = L.reduce((a, x) => a + x.sv, 0); return k === "edc"
    ? (() => { const svp = L.reduce((a, x) => a + x.svp, 0), aktif = L.filter(x => x.edc > 0).length, edc = L.reduce((a, x) => a + x.edc, 0);
        return `<div class="pf-k"><div><span>Jumlah MID</span><b>${fNum(L.length)}</b></div><div><span>SV YTD W${data.week}</span><b>${fRp(sv)}</b></div><div><span>Dibanding ${data.year - 1}</span><b>${grTag(grw(sv, svp))}</b></div></div>
          <p class="km-note">${fNum(aktif)} MID dengan EDC aktif, total ${fNum(edc)} EDC terpasang.</p>`; })()
    : (() => { const fb = L.reduce((a, x) => a + x.fb, 0), fq = L.reduce((a, x) => a + x.fq, 0), trx = L.filter(x => /^active$/i.test(x.st)).length;
        return `<div class="pf-k"><div><span>Jumlah merchant</span><b>${fNum(L.length)}</b></div><div><span>SV YTD</span><b>${fRp(sv)}</b></div><div><span>Fee based YTD</span><b>${fRp(fb)}</b></div></div>
          <p class="km-note">Frekuensi YTD ${fNum(fq)} transaksi${trx ? `, ${fNum(trx)} merchant berstatus transaksi` : ""}.</p>`; })(); };
  if (!KEL_SORT[OB.ks]) OB.ks = "sv";
  OB.kn = OB.kn || KEL_PER;
  el.innerHTML = obHead("Merchant kelolaan", sub) + kelTabs(OB.kcnt) + `
    <section class="ob-card km-sum"><h3>${esc(KEL[k].l)} <small id="kSumSub">${esc(KEL[k].d)}</small></h3><div id="kSum"></div></section>
    <div class="km-tools"><input type="search" id="kQ" placeholder="Cari nama merchant atau MID" value="${esc(OB.kq || "")}" aria-label="Cari merchant kelolaan" autocomplete="off">
      <select id="kSort" aria-label="Urutkan">${Object.entries(KEL_SORT).map(([s, l]) => `<option value="${s}" ${OB.ks === s ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
      <select id="kVis" class="km-seg" aria-label="Filter kunjungan">${Object.entries(KEL_VIS).map(([v, l]) => `<option value="${v}" ${(OB.kv || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
      ${fOpts.length > 1 ? `<select id="kSeg" class="km-seg" aria-label="Filter ${fLbl}"><option value="">Semua ${fLbl} (${fNum(L.length)})</option>${fOpts.map(([v, n]) => `<option value="${esc(v)}" ${OB.kf === v ? "selected" : ""}>${esc(fName(v))} (${fNum(n)})</option>`).join("")}</select>` : ""}</div>
    <div id="kList"></div>
    <p class="ob-ver">Sumber: ${esc(src)}. Ketuk merchant untuk melihat rinciannya.</p>`;
  wire();
  const list = () => {
    const q = (OB.kq || "").trim().toLowerCase();
    const F = L.filter(x => (!OB.kf || fKey(x) === OB.kf) && visOk(k, x, OB.kv));
    $("kSum").innerHTML = sumOf(F); $("kSumSub").textContent = OB.kf ? `${fLbl === "LOB" ? "LOB" : "Segmen"} ${fName(OB.kf)}` : KEL[k].d;
    let rows = q ? F.filter(x => (x.nm + " " + x.mid + " " + (x.mid2 || "") + " " + (x.on || "")).toLowerCase().includes(q)) : F.slice();
    rows.sort(OB.ks === "nm" ? (a, b) => a.nm.localeCompare(b.nm, "id") : OB.ks === "turun" ? (a, b) => (a.sv - (a.svp || 0)) - (b.sv - (b.svp || 0)) : (a, b) => b.sv - a.sv);
    const box = $("kList"), shown = rows.slice(0, OB.kn);
    box.innerHTML = !L.length ? `<div class="ob-empty"><p>Belum ada merchant ${esc(KEL[k].l)} dengan kode cabang ${esc(u.kc)}.</p></div>`
      : !rows.length ? `<div class="ob-empty"><p>Tidak ada merchant${OB.kq ? ` yang cocok dengan "${esc(OB.kq)}"` : ""}${OB.kf ? ` di ${fLbl} ${esc(fName(OB.kf))}` : ""}${OB.kv ? `, ${esc(KEL_VIS[OB.kv].toLowerCase())}` : ""}.</p></div>`
      : `<p class="km-count">${q || OB.kf || OB.kv ? `${fNum(rows.length)} dari ${fNum(L.length)} merchant${OB.kf ? `, ${fLbl} ${esc(fName(OB.kf))}` : ""}` : `${fNum(L.length)} merchant`}</p>
        <div class="ob-list">${shown.map(x => k === "edc" ? cardKelEdc(x, data) : cardKelLvm(x)).join("")}</div>
        ${rows.length > shown.length ? `<button class="ob-btn" id="kMore">Tampilkan ${fNum(Math.min(KEL_PER, rows.length - shown.length))} lagi <small>(${fNum(rows.length - shown.length)} tersisa)</small></button>` : ""}`;
    box.querySelectorAll("[data-ki]").forEach(b => b.onclick = () => { OB.ki = +b.dataset.ki; OB.view = "kelolad"; OB.kscroll = window.scrollY; drawKelola(el); navOn(); window.scrollTo(0, 0); });
    if ($("kMore")) $("kMore").onclick = () => { OB.kn += KEL_PER; list(); };
  };
  let tm; $("kQ").oninput = e => { clearTimeout(tm); tm = setTimeout(() => { OB.kq = e.target.value; OB.kn = KEL_PER; list(); }, 180); };
  $("kSort").onchange = e => { OB.ks = e.target.value; OB.kn = KEL_PER; list(); };
  if ($("kSeg")) $("kSeg").onchange = e => { OB.kf = e.target.value; OB.kn = KEL_PER; list(); };
  $("kVis").onchange = e => { OB.kv = e.target.value; OB.kn = KEL_PER; list(); };
  list();
  if (OB.kscroll) { window.scrollTo(0, OB.kscroll); OB.kscroll = 0; }
}
/* ---- Aktivitas kelolaan: kunjungan dan Pin Point (tabel ob_aktivitas) */
const AKT = {rows:null, kc:null, at:0, err:""};
const KEL_VIS = {"":"Semua status kunjungan", att:"Ditandai Branch Manager", belum:"Belum dikunjungi bulan ini", sudah:"Sudah dikunjungi bulan ini", nopin:"Belum ada Pin Point"};
const todayW = () => new Date().toLocaleDateString("sv-SE", {timeZone:"Asia/Makassar"});
const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const blnIni = () => "bulan " + new Date().toLocaleDateString("id-ID", {month:"long", year:"numeric", timeZone:"Asia/Makassar"});
const sameMonth = (d, ref) => !!d && d.slice(0, 7) === (ref || todayW()).slice(0, 7);
const tglAkt = s => s ? new Date(s.slice(0, 10) + "T00:00:00").toLocaleDateString("id-ID", {day:"numeric", month:"long", year:"numeric"}) : "–";
const mkeyOf = x => String(x.mid || x.mid2 || ("nm:" + String(x.nm || "").trim().toUpperCase())).slice(0, 200);
const aktOf = (k, x) => { const m = mkeyOf(x); return (AKT.rows || []).filter(r => r.jenis === k && r.mkey === m); };
const lastVisit = (k, x) => aktOf(k, x).find(r => r.tipe === "kunjungan");
const lastPin = (k, x) => aktOf(k, x).find(r => r.tipe === "pin");
const visOk = (k, x, f) => !f || (f === "att" ? attAktif(k, x).length > 0 : f === "nopin" ? !lastPin(k, x) : (f === "sudah") === sameMonth((lastVisit(k, x) || {}).tgl));
/* ---- Attention: merchant yang ditandai Branch Manager untuk dikunjungi (tabel ob_attention).
 * Tanda selesai sendiri saat ada kunjungan tercatat sesudah tanggal ditandai. */
const ATT = {rows:[], kc:null, at:0, err:""};
async function loadAtt(kc, force){
  if (!force && ATT.kc === kc && !ATT.err && Date.now() - ATT.at < 120000) return ATT.rows;
  try { ATT.rows = await sb(`/rest/v1/ob_attention?select=*&kode_cabang=eq.${encodeURIComponent(kc)}&order=created_at.desc&limit=2000`) || []; ATT.err = ""; }
  catch(e){ ATT.rows = []; ATT.err = e.message; }
  ATT.kc = kc; ATT.at = Date.now(); return ATT.rows;
}
const attSelesai = a => (AKT.rows || []).find(r => r.tipe === "kunjungan" && r.jenis === a.jenis && r.mkey === a.mkey && r.created_at >= a.created_at);
const attOf = (k, x) => { const m = mkeyOf(x); return ATT.rows.filter(a => a.jenis === k && a.mkey === m); };
const attAktif = (k, x) => attOf(k, x).filter(a => !attSelesai(a));
const mapUrl = r => `https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}`;
const koord = r => `${(+r.lat).toFixed(6)}, ${(+r.lng).toFixed(6)}`;
async function loadAkt(kc, force){
  if (!force && AKT.rows && AKT.kc === kc && !AKT.err && Date.now() - AKT.at < 120000) return AKT.rows;
  AKT.err = "";
  AKT.rows = await sb(`/rest/v1/ob_aktivitas?select=id,tipe,jenis,mkey,mid,tgl,catatan,lat,lng,akurasi,created_by,created_by_nama,created_at&kode_cabang=eq.${encodeURIComponent(kc)}&tgl=gte.${addDays(todayW(), -400)}&order=tgl.desc,created_at.desc&limit=10000`) || [];
  AKT.kc = kc; AKT.at = Date.now(); return AKT.rows;
}
function aktBadge(k, x){
  if (!AKT.rows || AKT.err) return "";
  const v = lastVisit(k, x), p = lastPin(k, x), ini = v && sameMonth(v.tgl);
  const at = attAktif(k, x).length;
  return `<span class="km-akt">${at ? `<span class="km-att">${ATT_SVG}Perlu dikunjungi</span>` : ""}<span class="km-v ${ini ? "on" : ""}">${v ? `${ini ? "Dikunjungi" : "Terakhir dikunjungi"} ${esc(tglAkt(v.tgl))}` : "Belum pernah dikunjungi"}</span>${p ? `<span class="km-pin">${PIN_SVG}Pin Point</span>` : ""}</span>`;
}
const ATT_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4h11l-1.5 4L16 12H5"/></svg>`;
const PIN_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>`;
const stLvm = s => ({ACTIVE:"Aktif bertransaksi", INACTIVE:"Tidak aktif"})[String(s || "").toUpperCase()] || s || "";
const tglLvm = s => s ? new Date(s + "T00:00:00").toLocaleDateString("id-ID", {day:"numeric", month:"long", year:"numeric"}) : "–";
function cardKelEdc(x, data){
  return `<button class="ob-pj km-card" data-ki="${x.i}">
    <div class="ob-pj-top"><span class="ob-kode">${esc(x.mid || "Tanpa MID")}</span>${grTag(grw(x.sv, x.svp))}</div>
    <b class="ob-pj-nm">${esc(x.nm)}</b>
    <span class="ob-pj-meta">${esc([x.on && x.on.toUpperCase() !== x.nm.toUpperCase() ? x.on : "", x.seg].filter(Boolean).join(", ") || "–")}</span>
    ${aktBadge("edc", x)}
    <span class="ob-pj-foot"><span>SV YTD W${data.week} <b>${fRp(x.sv)}</b></span><span>${x.edc > 0 ? `${fNum(x.edc)} EDC` : "EDC tidak aktif"}</span></span>
  </button>`;
}
function cardKelLvm(x){
  return `<button class="ob-pj km-card lv" data-ki="${x.i}">
    <div class="ob-pj-top"><span class="ob-kode">${esc(x.mid || x.mid2 || "Tanpa MID")}</span>${x.g ? `<span class="km-gr">${esc(x.g)}</span>` : ""}</div>
    <b class="ob-pj-nm">${esc(x.nm)}</b>
    <span class="ob-pj-meta">${esc([stLvm(x.st), x.kab].filter(Boolean).join(", ") || "–")}</span>
    ${aktBadge("lvm", x)}
    <span class="ob-pj-foot"><span>SV YTD <b>${fRp(x.sv)}</b></span><span>${fNum(x.fq)} trx YTD</span></span>
  </button>`;
}
function drawKelDetail(el, k, x, data){
  const dl = rows => `<dl class="ob-dl">${rows.filter(r => r[1] != null && r[1] !== "").map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${b}</dd></div>`).join("")}</dl>`;
  const body = k === "edc"
    ? `<div class="pf-k"><div><span>SV YTD W${data.week} ${data.year}</span><b>${fRp(x.sv)}</b></div><div><span>Frekuensi YTD</span><b>${fNum(x.tx)}</b></div><div><span>MDFG YTD</span><b>${fRp(x.md)}</b></div></div>
       <p class="km-note">SV YTD ${data.year - 1}: ${fRp(x.svp)}, ${grTag(grw(x.sv, x.svp))}. MDR blended ${x.sv ? (x.md / x.sv * 100).toLocaleString("id-ID", {minimumFractionDigits:2, maximumFractionDigits:2}) + "%" : "–"}.</p>
       ${dl([["MID", esc(x.mid || "–")], ["Official name", esc(x.on || "–")], ["Segment", esc(x.seg || "–")], ["LOB", esc(x.lob || "–")],
            ["Jumlah EDC", x.edc > 0 ? fNum(x.edc) : "Tidak aktif"], ["No. rekening", esc(x.rek || "–")], ["Alamat", esc(x.al || "–")]])}`
    : `<div class="pf-k"><div><span>SV YTD</span><b>${fRp(x.sv)}</b></div><div><span>Frekuensi YTD</span><b>${fNum(x.fq)}</b></div><div><span>Fee based YTD</span><b>${fRp(x.fb)}</b></div></div>
       <p class="km-note">Bulan berjalan: SV ${fRp(x.svm)}, ${fNum(x.fqm)} transaksi. Posisi ${esc(tglLvm(data.asof))}.</p>
       ${dl([["MID static", esc(x.mid || "–")], ["MID dynamic", esc(x.mid2 || "–")], ["Grading", esc(x.g || "–")], ["Status transaksi", esc(stLvm(x.st) || "–")],
            ["LOB", esc(x.lob || "–")], ["USAK", x.usak ? "Ya" : "Tidak"], ["Tanggal registrasi", x.reg ? esc(x.reg.split("-").reverse().join("-")) : "–"],
            ["Kabupaten/kota", esc(x.kab || "–")], ["Alamat", esc(x.al || "–")]])}`;
  el.innerHTML = obHead(x.nm, `${esc(KEL[k].l)}, cabang ${esc(T.user().kc)}`, "kelola") + `
    <section class="ob-card km-det">${body}</section>
    <section class="ob-card km-attc" id="kAtt" hidden></section>
    <section class="ob-card km-visit" id="kVisit"></section>
    <section class="ob-card km-pinc" id="kPinBox"></section>
    <section class="ob-card km-qr" id="kQr"><h3>QRIS merchant</h3><div class="ob-load"><div class="spin"></div></div></section>
    <button class="ob-btn pri" id="kFull">Lihat performance lengkap</button>
    <p class="ob-ver">Grafik per tahun dan per minggu ada di menu Cari Merchant.</p>`;
  wireBack(el);
  $("kFull").onclick = () => T.kelola.open(k, x.i);
  drawAtt(k, x); drawVisit(k, x); drawPin(k, x); drawQrMerchant(k, x);
}
function drawAtt(k, x){
  const box = $("kAtt"); if (!box) return;
  const all = attOf(k, x), aktif = all.filter(a => !attSelesai(a));
  const item = a => { const s = attSelesai(a); return `<li class="${s ? "done" : ""}"><div><b>${s ? `Sudah dikunjungi ${esc(tglAkt(s.tgl))} oleh ${esc(s.created_by_nama || "–")}` : "Menunggu kunjungan"}</b>
      <span>Ditandai ${esc(tglAkt(a.created_at))} oleh ${esc(a.created_by_nama || "Branch Manager")}${a.untuk_nama ? `, untuk ${esc(a.untuk_nama)}` : ", untuk semua Outbranch"}</span>${a.catatan ? `<p>${esc(a.catatan)}</p>` : ""}</div>
      ${isBm() && !s ? `<button class="km-del" data-attdel="${a.id}">Batalkan</button>` : ""}</li>`; };
  if (!isBm()) {
    if (!aktif.length) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `<h3>${ATT_SVG}Diminta Branch Manager</h3><p class="km-last">Merchant ini ditandai untuk dikunjungi. Tanda ini selesai sendiri setelah Anda mencatat kunjungan.</p><ul class="km-hist km-atth">${aktif.map(item).join("")}</ul>`;
    return;
  }
  box.hidden = false;
  box.innerHTML = `<h3>${ATT_SVG}Tandai untuk dikunjungi</h3>
    <p class="km-last">Outbranch akan melihat tanda <b>Perlu dikunjungi</b> di merchant ini. Tanda selesai sendiri setelah ada kunjungan tercatat.</p>
    ${ATT.err ? `<p class="note bad">Tanda belum bisa dimuat: ${esc(ATT.err)}</p>` : ""}
    <div class="ob-form km-vf">
      <label for="attUntuk">Untuk</label><select id="attUntuk"><option value="">Semua Outbranch cabang ini</option></select>
      <label for="attNote">Pesan untuk Outbranch <small>(opsional)</small></label><textarea id="attNote" rows="2" maxlength="500" placeholder="Misalnya: SV turun 3 bulan, cek kondisi EDC dan tawarkan program"></textarea>
    </div>
    <button class="ob-btn pri" id="attSave">${aktif.length ? "Tandai lagi" : "Tandai untuk dikunjungi"}</button>
    <p class="ob-err" id="attMsg"></p>
    ${all.length ? `<h4 class="km-h4">Riwayat tanda</h4><ul class="km-hist km-atth">${all.slice(0, 10).map(item).join("")}</ul>` : ""}`;
  bmTim().then(L => { const s = $("attUntuk"); if (s && L.length) s.insertAdjacentHTML("beforeend", L.map(o => `<option value="${esc(o.id)}">${esc(o.nama)}</option>`).join("")); });
  $("attSave").onclick = async () => {
    const b = $("attSave"), m = $("attMsg"); b.disabled = true; b.textContent = "Menyimpan…"; m.className = "ob-err"; m.textContent = "";
    try {
      const r = await sb("/rest/v1/ob_attention", {method:"POST", headers:{Prefer:"return=representation"}, body:{jenis:k, mkey:mkeyOf(x), mid:(x.mid || x.mid2 || "").slice(0, 80) || null,
        nama_merchant:String(x.nm || "–").slice(0, 200), kode_cabang:T.user().kc, catatan:$("attNote").value.trim().slice(0, 500) || null, untuk:$("attUntuk").value || null}});
      ATT.rows.unshift(r[0]); T.logAct("aktivitas outbranch", `tandai kunjungan: ${x.nm}`.slice(0, 300));
      drawAtt(k, x); const n = $("attMsg"); n.className = "ob-err ok"; n.textContent = "Merchant ditandai. Outbranch akan melihatnya di menu Kelolaan.";
    } catch(e){ b.disabled = false; b.textContent = "Tandai untuk dikunjungi"; m.textContent = "Gagal menyimpan: " + e.message; }
  };
  box.querySelectorAll("[data-attdel]").forEach(bt => bt.onclick = async () => {
    if (!confirm("Batalkan tanda kunjungan merchant ini?")) return;
    try { await sb(`/rest/v1/ob_attention?id=eq.${bt.dataset.attdel}`, {method:"DELETE"}); ATT.rows = ATT.rows.filter(a => a.id !== +bt.dataset.attdel); drawAtt(k, x); }
    catch(e){ alert("Gagal membatalkan: " + e.message); }
  });
}
let BM_TIM = null;
async function bmTim(force){
  if (!isBm()) return [];
  if (!force && BM_TIM) return BM_TIM;
  try { BM_TIM = await sb("/rest/v1/rpc/bm_outbranch", {method:"POST", body:{}}) || []; } catch(e){ BM_TIM = null; return []; }
  return BM_TIM;
}
function aktRow(k, x, extra){
  return Object.assign({jenis:k, mkey:mkeyOf(x), mid:(x.mid || x.mid2 || "").slice(0, 80) || null, nama_merchant:String(x.nm || "–").slice(0, 200), kode_cabang:T.user().kc}, extra);
}
async function aktDel(r, redraw){
  if (!confirm(`Hapus ${r.tipe === "pin" ? "Pin Point" : "kunjungan"} tanggal ${tglAkt(r.tgl)}?`)) return;
  try { await sb(`/rest/v1/ob_aktivitas?id=eq.${r.id}`, {method:"DELETE"}); AKT.rows = AKT.rows.filter(a => a.id !== r.id); T.logAct("aktivitas outbranch", `hapus ${r.tipe}: ${r.mkey}`); redraw(); }
  catch(e){ alert("Gagal menghapus: " + e.message); }
}
function drawVisit(k, x){
  const box = $("kVisit"); if (!box) return;
  if (AKT.err) { box.innerHTML = `<h3>Kunjungan</h3><p class="note bad">Riwayat kunjungan belum bisa dimuat: ${esc(AKT.err)}</p>`; return; }
  const all = aktOf(k, x).filter(r => r.tipe === "kunjungan"), v = all[0], t = todayW(), me = T.uid();
  if (isBm()) {
    box.innerHTML = `<h3>Kunjungan</h3><p class="km-last">${v ? `Terakhir dikunjungi <b>${esc(tglAkt(v.tgl))}</b> oleh ${esc(v.created_by_nama || "–")}.` : "Belum ada kunjungan yang dicatat Outbranch."}</p>
      ${all.length ? `<ul class="km-hist">${all.slice(0, 12).map(r => `<li><div><b>${esc(tglAkt(r.tgl))}</b><span>${esc(r.created_by_nama || "–")}${r.catatan ? `: ${esc(r.catatan)}` : ""}</span></div></li>`).join("")}</ul>` : ""}`;
    return;
  }
  box.innerHTML = `<h3>Kunjungan</h3>
    <p class="km-last">${v ? `Terakhir dikunjungi <b>${esc(tglAkt(v.tgl))}</b> oleh ${esc(v.created_by_nama || "–")}.` : "Belum ada kunjungan yang dicatat."}</p>
    <div class="km-warn" id="kvWarn" hidden></div>
    <div class="ob-form km-vf">
      <label for="kvTgl">Tanggal kunjungan</label><input type="date" id="kvTgl" value="${t}" max="${t}" min="${addDays(t, -45)}">
      <label for="kvNote">Catatan <small>(opsional)</small></label><textarea id="kvNote" rows="2" maxlength="500" placeholder="Hasil kunjungan, misalnya: EDC aktif, pemilik minta kertas struk"></textarea>
    </div>
    <button class="ob-btn pri" id="kvSave">Catat kunjungan</button>
    <p class="ob-err" id="kvMsg"></p>
    ${all.length ? `<h4 class="km-h4">Riwayat kunjungan</h4><ul class="km-hist">${all.slice(0, 12).map(r => `<li><div><b>${esc(tglAkt(r.tgl))}</b><span>${esc(r.created_by_nama || "–")}${r.catatan ? `: ${esc(r.catatan)}` : ""}</span></div>${r.created_by === me ? `<button class="km-del" data-del="${r.id}" aria-label="Hapus kunjungan ${esc(tglAkt(r.tgl))}">Hapus</button>` : ""}</li>`).join("")}</ul>` : ""}`;
  let ok2 = false;
  const warn = () => { const d = $("kvTgl").value, dup = all.filter(r => sameMonth(r.tgl, d || t)), w = $("kvWarn");
    ok2 = false; $("kvSave").textContent = "Catat kunjungan";
    if (!dup.length) { w.hidden = true; return; }
    w.hidden = false; w.innerHTML = `<b>Merchant ini sudah dikunjungi ${esc(new Date((d || t) + "T00:00:00").toLocaleDateString("id-ID", {month:"long", year:"numeric"}))}</b> pada ${dup.map(r => esc(tglAkt(r.tgl))).join(", ")}. Satu merchant cukup dikunjungi sekali dalam sebulan; kunjungi merchant lain yang belum dikunjungi.`; };
  warn(); $("kvTgl").onchange = warn;
  $("kvSave").onclick = async () => {
    const d = $("kvTgl").value, m = $("kvMsg"); m.className = "ob-err"; m.textContent = "";
    if (!d || d > t || d < addDays(t, -45)) { m.textContent = "Pilih tanggal kunjungan antara 45 hari terakhir dan hari ini."; return; }
    if (all.some(r => sameMonth(r.tgl, d)) && !ok2) { ok2 = true; $("kvSave").textContent = "Tetap catat kunjungan"; m.textContent = "Tekan sekali lagi jika kunjungan ini memang perlu dicatat."; return; }
    const b = $("kvSave"); b.disabled = true; b.textContent = "Menyimpan…";
    try {
      const r = await sb("/rest/v1/ob_aktivitas", {method:"POST", headers:{Prefer:"return=representation"}, body:aktRow(k, x, {tipe:"kunjungan", tgl:d, catatan:$("kvNote").value.trim().slice(0, 500) || null})});
      AKT.rows.unshift(r[0]); AKT.rows.sort((a, b) => b.tgl.localeCompare(a.tgl) || b.created_at.localeCompare(a.created_at));
      T.logAct("aktivitas outbranch", `kunjungan ${d}: ${x.nm}`.slice(0, 300));
      drawVisit(k, x); drawAtt(k, x); const n = $("kvMsg"); n.className = "ob-err ok"; n.textContent = `Kunjungan ${tglAkt(d)} tersimpan.`;
    } catch(e){ b.disabled = false; b.textContent = "Catat kunjungan"; m.textContent = "Gagal menyimpan: " + e.message; }
  };
  box.querySelectorAll("[data-del]").forEach(bt => bt.onclick = () => aktDel(all.find(r => r.id === +bt.dataset.del), () => drawVisit(k, x)));
}
function drawPin(k, x){
  const box = $("kPinBox"); if (!box || AKT.err) { if (box) box.hidden = true; return; }
  const p = lastPin(k, x), me = T.uid();
  if (isBm()) {
    box.innerHTML = `<h3>Pin Point lokasi merchant</h3>${p ? `<div class="km-pinr"><div><span>Titik tersimpan, ${esc(tglAkt(p.tgl))} oleh ${esc(p.created_by_nama || "–")}</span><b>${esc(koord(p))}</b>${p.akurasi != null ? `<small>Akurasi sekitar ${fNum(Math.round(p.akurasi))} m</small>` : ""}</div>
      <a href="${mapUrl(p)}" target="_blank" rel="noopener">Buka di Maps</a></div>` : `<p class="km-last">Merchant ini belum punya Pin Point.</p>`}`;
    return;
  }
  box.innerHTML = `<h3>Pin Point lokasi merchant</h3>
    <p class="km-pin-note"><b>Tekan tombol Pin Point hanya saat Anda berada di lokasi merchant.</b> Sistem mengambil titik koordinat (latitude dan longitude) dari GPS HP Anda, lalu titiknya bisa dilihat Super Admin di Dashboard Aktivitas Outbranch.</p>
    ${p ? `<div class="km-pinr"><div><span>Titik tersimpan, ${esc(tglAkt(p.tgl))} oleh ${esc(p.created_by_nama || "–")}</span><b>${esc(koord(p))}</b>${p.akurasi != null ? `<small>Akurasi sekitar ${fNum(Math.round(p.akurasi))} m</small>` : ""}</div>
      <a href="${mapUrl(p)}" target="_blank" rel="noopener">Buka di Maps</a></div>` : `<p class="km-last">Merchant ini belum punya Pin Point.</p>`}
    <div id="kPinNew"></div>
    <button class="ob-btn km-pinbtn" id="kPin">${PIN_SVG}${p ? "Pin Point ulang" : "Pin Point"}</button>
    <p class="ob-err" id="kPinMsg"></p>
    ${p && p.created_by === me ? `<button class="km-del km-del-pin" data-delpin="${p.id}">Hapus Pin Point terakhir</button>` : ""}`;
  const msg = (t, ok) => { const m = $("kPinMsg"); m.className = "ob-err" + (ok ? " ok" : ""); m.textContent = t; };
  $("kPin").onclick = () => {
    if (!navigator.geolocation || !window.isSecureContext) { msg("HP atau browser ini tidak mendukung pengambilan lokasi. Buka dashboard lewat Chrome atau Safari."); return; }
    const b = $("kPin"); b.disabled = true; b.lastChild.textContent = "Mengambil lokasi…"; msg("");
    navigator.geolocation.getCurrentPosition(pos => {
      b.disabled = false; b.lastChild.textContent = p ? "Pin Point ulang" : "Pin Point";
      const c = pos.coords, r = {lat:+c.latitude.toFixed(7), lng:+c.longitude.toFixed(7), akurasi:Math.round(c.accuracy || 0)};
      $("kPinNew").innerHTML = `<div class="km-pinr new"><div><span>Lokasi Anda sekarang</span><b>${esc(koord(r))}</b><small>Akurasi sekitar ${fNum(r.akurasi)} m${r.akurasi > 100 ? ". Akurasi rendah: pindah ke area terbuka atau dekat pintu, lalu ambil ulang." : ""}</small></div>
        <a href="${mapUrl(r)}" target="_blank" rel="noopener">Cek di Maps</a></div>
        <button class="ob-btn pri" id="kPinSave">Simpan titik ini${p ? " (ganti titik lama)" : ""}</button>`;
      $("kPinSave").onclick = async () => {
        const s = $("kPinSave"); s.disabled = true; s.textContent = "Menyimpan…";
        try {
          const res = await sb("/rest/v1/ob_aktivitas", {method:"POST", headers:{Prefer:"return=representation"}, body:aktRow(k, x, Object.assign({tipe:"pin"}, r))});
          AKT.rows.unshift(res[0]); T.logAct("aktivitas outbranch", `pin point: ${x.nm}`.slice(0, 300));
          drawPin(k, x); msg("Pin Point tersimpan.", true);
        } catch(e){ s.disabled = false; s.textContent = "Simpan titik ini"; msg("Gagal menyimpan: " + e.message); }
      };
    }, err => {
      b.disabled = false; b.lastChild.textContent = p ? "Pin Point ulang" : "Pin Point";
      msg(err.code === 1 ? "Izin lokasi ditolak. Aktifkan izin Lokasi untuk browser ini di pengaturan HP, lalu coba lagi."
        : err.code === 3 ? "Lokasi belum didapat (waktu habis). Pastikan GPS aktif, lalu coba lagi." : "Lokasi tidak bisa diambil. Pastikan GPS aktif, lalu coba lagi.");
    }, {enableHighAccuracy:true, timeout:20000, maximumAge:0});
  };
  const dp = box.querySelector("[data-delpin]"); if (dp) dp.onclick = () => aktDel(p, () => drawPin(k, x));
}

/* ================================================================== BRANCH MANAGER: kinerja Outbranch satu cabang
 * Tanpa menu pengajuan. Melihat kunjungan, Pin Point, dan tanda kunjungan Outbranch di cabangnya. */
const BLN_ID = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
const ymLbl = ym => { const [y, m] = ym.split("-"); return `${BLN_ID[+m - 1]} ${y}`; };
async function drawBmHome(el){
  const u = T.user();
  if (!u.kc) return drawSetCabang(el, "Kinerja Outbranch", "Beranda Branch Manager menampilkan Outbranch di cabang Anda.", () => drawBmHome(el));
  if (!OB.bmReady) el.innerHTML = `<div class="obx-hero obx-hero-sk"></div>${obSkel(3)}`;
  const seq = OB.bmSeq = (OB.bmSeq || 0) + 1;
  if (OB.bmReady && OB.bmTim) bmRender(el, OB.bmTim);                // tampil seketika dari data terakhir, lalu diperbarui
  let tim;
  try { [tim] = await Promise.all([bmTim(true), loadAkt(u.kc, true), loadAtt(u.kc, true)]); OB.bmReady = true; }
  catch(e){ if (OB.bmTim) return; el.innerHTML = obHead("Kinerja Outbranch", "") + `<div class="ob-card"><p class="note bad">Gagal memuat: ${esc(e.message)}</p><button class="ob-btn" id="bmRetry">Coba lagi</button></div>`; $("bmRetry").onclick = () => drawBmHome(el); return; }
  if (seq !== OB.bmSeq || OB.view !== "home" || T.tab() !== "pjob") return;
  const sig = JSON.stringify([(tim || []).length, (AKT.rows || []).length, (ATT.rows || []).length, (AKT.rows || [])[0] && AKT.rows[0].created_at]);
  if (OB.bmTim && sig === OB.bmSig && el.querySelector(".obx-kpis")) { OB.bmTim = tim; return; }
  OB.bmTim = tim; OB.bmSig = sig; bmRender(el, tim);
}
function bmRender(el, tim){
  const u = T.user();
  const t = todayW(), months = []; { let [y, m] = t.split("-").map(Number); for (let i = 0; i < 6; i++) { months.push(`${y}-${String(m).padStart(2, "0")}`); if (--m < 1) { m = 12; y--; } } }
  if (!months.includes(OB.bmYm)) OB.bmYm = months[0];
  const ym = OB.bmYm, A = AKT.rows || [], inM = r => r.tgl.slice(0, 7) === ym;
  const vis = A.filter(r => r.tipe === "kunjungan" && inM(r)), pins = A.filter(r => r.tipe === "pin" && inM(r));
  const cnt = new Map(); vis.forEach(r => { const kk = r.jenis + "|" + r.mkey; cnt.set(kk, (cnt.get(kk) || 0) + 1); });
  const aktif = ATT.rows.filter(a => !attSelesai(a)), selesai = ATT.rows.filter(a => attSelesai(a));
  const per = id => { const V = vis.filter(r => r.created_by === id), P = pins.filter(r => r.created_by === id), all = A.filter(r => r.created_by === id);
    const mc = new Map(); V.forEach(r => { const kk = r.jenis + "|" + r.mkey; mc.set(kk, (mc.get(kk) || 0) + 1); });
    return {v:V.length, m:mc.size, p:P.length, g:[...mc.values()].filter(n => n > 1).length, last:all.reduce((mx, r) => r.created_at > mx ? r.created_at : mx, ""), rows:all.slice(0, 8),
      att:aktif.filter(a => !a.untuk || a.untuk === id).length}; };
  const L = (tim || []).map(o => Object.assign({}, o, per(o.id))).sort((a, b) => b.v - a.v || a.nama.localeCompare(b.nama, "id"));
  const jn = j => j === "lvm" ? "Livin' Merchant" : "e-Channel";
  const K = homeKpis(u.kc), mx = Math.max(1, ...L.map(o => o.v)), medal = i => i < 3 ? ` m${i + 1}` : "";
  const warn = [
    K.warnT ? {go:"terbit", ic:"edc", c:"bad", t:`${fNum(K.warnT)} MID terbit belum bertransaksi`, s:"Lebih dari 7 hari sejak terbit"} : null,
    K.nonU ? {go:"ureg", ic:"ureg", c:"warn", t:`${fNum(K.nonU)} UREG bulan ini belum USAK`, s:"Belum mencapai 20 transaksi"} : null,
    aktif.length ? {go:"att", ic:"flag", c:"warn", t:`${fNum(aktif.length)} merchant menunggu kunjungan`, s:"Sudah Anda tandai"} : null,
    ...L.filter(o => !o.v).slice(0, 3).map(o => ({go:"", ic:"user", c:"", t:`${o.nama} belum ada kunjungan`, s:ymLbl(ym)}))].filter(Boolean);
  el.innerHTML = `
    <section class="obx-hero bm">
      <div class="obx-hero-top">${T.avatarHtml(u.foto, u.nama, "sm")}<div><p>${salam()}</p><h1>${esc(u.nama)}</h1><span>Branch Manager · ${esc(OB.brand || u.kc || "")}</span></div></div>
      <label class="obx-bln">Bulan <select id="bmYm">${months.map(m => `<option value="${m}" ${m === ym ? "selected" : ""}>${ymLbl(m)}</option>`).join("")}</select></label>
    </section>
    <div class="obx-kpis k4">
      ${kpiTile({go:"terbit", ic:"badge", l:`MID terbit ${K.a && K.a.mo ? BLN3[K.a.mo - 1] : ""}`, v:K.a && K.a.mtd != null ? fNum(K.a.mtd) : "–", s:K.a && K.a.tgt ? `target ${fNum(K.a.tgt)} (${pctTxt(K.a.mtd / K.a.tgt)})` : "akuisisi EDC cabang", cls:K.warnT ? "warn" : ""})}
      ${kpiTile({go:"ureg", ic:"ureg", l:`UREG Livin' ${K.u ? BLN3[K.u.m - 1] : ""}`, v:K.u ? fNum(K.u.n) : "–", s:K.u ? `${fNum(K.u.usak)} sudah USAK` : "Livin' Merchant", cls:K.nonU ? "warn" : ""})}
      ${kpiTile({go:"kelola", ic:"pin", l:"Kunjungan", v:fNum(vis.length), s:`${fNum(cnt.size)} merchant, ${fNum(pins.length)} pin point`})}
      ${kpiTile({go:"att", ic:"flag", l:"Perlu dikunjungi", v:fNum(aktif.length), s:"merchant ditandai", cls:aktif.length ? "warn" : ""})}
    </div>
    <div class="obx-2">
      <section class="ob-card obx-rank"><div class="obx-sec-h"><h3>${ic("team")}Peringkat Outbranch</h3><span>kunjungan ${esc(ymLbl(ym))}</span></div>
        ${L.length ? L.map((o, i) => `<div class="obx-r${OB.bmOpen === o.id ? " open" : ""}">
          <button class="obx-rh" data-bo="${esc(o.id)}" aria-expanded="${OB.bmOpen === o.id}"><span class="obx-rk${medal(i)}">${i + 1}</span>${T.avatarHtml(o.foto, o.nama, "sm")}
            <span class="obx-rn"><b>${esc(o.nama)}</b><small>${fNum(o.m)} merchant, ${fNum(o.p)} pin${o.g ? `, ${fNum(o.g)} ganda` : ""}${o.att ? `, ${fNum(o.att)} ditandai` : ""}</small><i class="obx-bar"><i style="width:${(o.v / mx * 100).toFixed(0)}%"></i></i></span>
            <b class="obx-rv">${fNum(o.v)}</b>${ic("chev", "obx-chev")}</button>
          ${OB.bmOpen === o.id ? `<ul class="km-hist">${o.rows.length ? o.rows.map(r => `<li><div><b>${esc(r.nama_merchant || r.mkey)}</b><span>${r.tipe === "pin" ? "Pin Point" : "Kunjungan"} ${esc(tglAkt(r.tgl))}, ${esc(jn(r.jenis))}${r.catatan ? `: ${esc(r.catatan)}` : ""}</span></div></li>`).join("") : `<li><div><span>Belum ada aktivitas.</span></div></li>`}</ul><p class="obx-last">Terakhir aktif ${o.last ? esc(fT(o.last)) : "belum ada"}</p>` : ""}
        </div>`).join("") : `<p class="obx-ok">Belum ada akun Outbranch aktif di cabang ${esc(u.kc)}.</p>`}
      </section>
      <section class="ob-card obx-todo"><div class="obx-sec-h"><h3>${ic("alert")}Perlu perhatian</h3><span>${warn.length ? fNum(warn.length) : ""}</span></div>
        ${warn.length ? warn.map(t => t.go ? `<button class="obx-t ${t.c}" data-go="${t.go}"><span class="obx-ti">${ic(t.ic)}</span><span class="obx-tt"><b>${esc(t.t)}</b><small>${esc(t.s)}</small></span>${ic("chev", "obx-chev")}</button>`
          : `<div class="obx-t"><span class="obx-ti">${ic(t.ic)}</span><span class="obx-tt"><b>${esc(t.t)}</b><small>${esc(t.s)}</small></span></div>`).join("") : `<p class="obx-ok">${ic("check")}Tidak ada yang perlu perhatian.</p>`}
      </section>
    </div>
    ${obChart(u.kc)}
    ${pwaCard()}
    <section class="ob-card"><div class="obx-sec-h"><h3>${ic("flag")}Merchant ditandai</h3><span>${fNum(aktif.length)} menunggu</span></div>
    ${ATT.rows.length ? `<div class="ob-list">${[...aktif, ...selesai.slice(0, 10)].map(a => { const s = attSelesai(a); return `<button class="ob-pj bm-att-c ${s ? "done" : ""}" data-am="${esc(a.jenis + "|" + a.mkey)}">
        <div class="ob-pj-top"><span class="ob-kode">${esc(jn(a.jenis))}</span><span class="dp-st ${s ? "ok" : "todo"}">${s ? "Sudah dikunjungi" : "Menunggu kunjungan"}</span></div>
        <b class="ob-pj-nm">${esc(a.nama_merchant)}</b>
        <span class="ob-pj-meta">${a.mid ? `MID ${esc(a.mid)}, ` : ""}ditandai ${esc(tglAkt(a.created_at))}${a.untuk_nama ? `, untuk ${esc(a.untuk_nama)}` : ""}</span>
        ${s ? `<span class="ob-pj-foot"><span>Dikunjungi ${esc(tglAkt(s.tgl))} oleh ${esc(s.created_by_nama || "–")}</span></span>` : a.catatan ? `<span class="ob-pj-foot"><span>${esc(a.catatan)}</span></span>` : ""}
      </button>`; }).join("")}</div>`
      : `<p class="obx-ok">Belum ada merchant yang ditandai. Buka <b>Kelolaan</b>, pilih merchant, lalu tekan <b>Tandai untuk dikunjungi</b>.</p>`}
    </section>`;
  wireGo(el); pwaWire(); obPrefetch();
  $("bmYm").onchange = e => { OB.bmYm = e.target.value; bmRender(el, tim); };
  el.querySelectorAll("[data-bo]").forEach(b => b.onclick = () => { OB.bmOpen = OB.bmOpen === b.dataset.bo ? null : b.dataset.bo; bmRender(el, tim); });
  el.querySelectorAll("[data-am]").forEach(b => b.onclick = () => { const [j, ...m] = b.dataset.am.split("|"); OB.kk = j; OB.kOpen = m.join("|"); OB.kq = ""; OB.kf = ""; OB.kv = ""; obGo("kelola"); });
}

/* ================================================================== MERCHANT APPLICATION (Outbranch & Branch Manager)
 * Staging daftar aplikasi merchant dari file yang diupload admin (tabel merchant_app). */
const MAPP = {rows:null, at:0, err:""};
const MAPP_PER = 30;
const MAPP_STEP = [[10, "Registrasi"], [15, "QAM"], [20, "Entri"], [40, "Cek aplikasi"], [50, "Analyst"], [61, "Approval"], [70, "Selesai"]];
const mCode = r => parseInt(r.status, 10) || 0;
const mRet = r => parseInt((r.d || {})["Return Count"], 10) || 0;
const mGrp = r => /^9/.test(r.approval || "") ? "tolak" : mCode(r) >= 70 ? "setuju" : mCode(r) === 11 || mRet(r) > 0 ? "balik" : "proses";
const MAPP_F = {semua:["Semua", () => true], proses:["Dalam proses", r => mGrp(r) === "proses"], balik:["Dikembalikan", r => mGrp(r) === "balik"], setuju:["Disetujui", r => mGrp(r) === "setuju"], tolak:["Ditolak", r => mGrp(r) === "tolak"]};
const MAPP_TAG = {proses:["mid", "Dalam proses"], balik:["warn", "Dikembalikan"], setuju:["ok", "Disetujui"], tolak:["bad", "Ditolak"]};
const tglJam = v => { if (!v) return "–"; const d = new Date(v); return isNaN(d) ? String(v) : d.toLocaleString("id-ID", {timeZone:"Asia/Makassar", day:"numeric", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit"}); };
const tglMapp = v => { if (!v) return "–"; const d = new Date(v); return isNaN(d) ? String(v) : d.toLocaleDateString("id-ID", {timeZone:"Asia/Makassar", day:"numeric", month:"short", year:"numeric"}); };
const stLbl = s => String(s || "–").replace(/^\d+\s*-\s*/, "").replace("Apprval", "Approval");
const orang = s => String(s || "").replace(/^\d+\s*-\s*/, "") || String(s || "–");
async function loadMapp(force){
  if (!force && MAPP.rows && Date.now() - MAPP.at < 300000) return MAPP.rows;
  const out = [];
  for (let off = 0; off < 20000; off += 1000) {
    const part = await sb(`/rest/v1/merchant_app?select=seq,nama,mid,status,approval,segment,channel,register_at,d,uploaded_at&order=register_at.desc.nullslast,seq.desc&limit=1000&offset=${off}`) || [];
    out.push(...part); if (part.length < 1000) break;
  }
  MAPP.rows = out; MAPP.at = Date.now(); MAPP.err = ""; return out;
}
function mStepper(r){
  const c = mCode(r), g = mGrp(r);
  const pos = c >= 70 ? MAPP_STEP.length : Math.max(1, MAPP_STEP.filter(([k]) => k <= (c === 11 ? 10 : c)).length);
  return `<div class="ob-steps ma-steps${g === "balik" || g === "tolak" ? " back" : ""}" role="img" aria-label="Tahap ${pos} dari ${MAPP_STEP.length}">${MAPP_STEP.map((_, k) => { const i = k + 1; return `<i class="${i < pos || (c >= 70 && g !== "tolak") ? "ok" : i === pos ? "now" : ""}"></i>`; }).join("")}</div>`;
}
async function drawMapp(el){
  if (!MAPP.rows) el.innerHTML = obHead("Merchant Application", "") + `<div class="ob-load"><div class="spin"></div></div>`;
  try { await loadMapp(false); }
  catch(e){ el.innerHTML = obHead("Merchant Application", "") + `<div class="ob-card"><p class="note bad">${/merchant_app|42P01|PGRST205|does not exist/.test(e.message + (e.code || "")) ? "Data Merchant Application belum tersedia." : "Gagal memuat: " + esc(e.message)}</p><button class="ob-btn" id="maRetry">Coba lagi</button></div>`; $("maRetry").onclick = () => { MAPP.rows = null; drawMapp(el); }; return; }
  const R = MAPP.rows;
  if (OB.view === "mappd") { const r = R.find(x => String(x.seq) === String(OB.mseq)); if (r) return drawMappDetail(el, r); OB.view = "mapp"; }
  const up = R.reduce((m, r) => r.uploaded_at > m ? r.uploaded_at : m, "");
  if (!MAPP_F[OB.mf]) OB.mf = "semua"; OB.mn = OB.mn || MAPP_PER;
  const n = k => R.filter(MAPP_F[k][1]).length;
  el.innerHTML = obHead("Merchant Application", R.length ? `${R.length} aplikasi, data per ${esc(tglJam(up))} WITA` : "") + (R.length ? `
    <div class="ob-sum ma-sum">${["proses","balik","setuju","tolak"].map(k => `<button data-mf="${k}" class="${OB.mf === k ? "sel " : ""}${k === "balik" && n(k) ? "warn" : k === "setuju" ? "good" : k === "tolak" && n(k) ? "bad" : ""}"><b>${n(k)}</b><span>${esc(MAPP_F[k][0])}</span></button>`).join("")}</div>
    <div class="km-tools"><input id="maQ" type="search" placeholder="Cari nama merchant, No. aplikasi, MID, atau SR" value="${esc(OB.mq || "")}" aria-label="Cari aplikasi"></div>
    <div class="ob-chips" role="tablist" aria-label="Saring aplikasi">${Object.entries(MAPP_F).map(([k, [l]]) => `<button role="tab" aria-selected="${OB.mf === k}" class="${OB.mf === k ? "on" : ""}" data-mf="${k}">${esc(l)}<span>${n(k)}</span></button>`).join("")}</div>
    <div id="maList"></div>` : `<div class="ob-empty"><p>Belum ada data Merchant Application. Admin akan mengupload datanya.</p></div>`);
  if (!R.length) return;
  const list = () => {
    const q = (OB.mq || "").trim().toLowerCase();
    const rows = R.filter(MAPP_F[OB.mf][1]).filter(r => !q || `${r.nama} ${r.seq} ${r.mid || ""} ${(r.d || {}).SR || ""}`.toLowerCase().includes(q));
    const show = rows.slice(0, OB.mn);
    $("maList").innerHTML = rows.length ? `<p class="km-count">${rows.length === R.length ? `${rows.length} aplikasi` : `${rows.length} dari ${R.length} aplikasi`}</p><div class="ob-list">${show.map(cardMapp).join("")}</div>
      ${rows.length > show.length ? `<button class="ob-btn" id="maMore">Tampilkan ${Math.min(MAPP_PER, rows.length - show.length)} lagi</button>` : ""}`
      : `<div class="ob-empty"><p>Tidak ada aplikasi${q ? ` yang cocok dengan "${esc(OB.mq)}"` : " di kelompok ini"}.</p></div>`;
    $("maList").querySelectorAll("[data-ma]").forEach(b => b.onclick = () => { OB.mseq = b.dataset.ma; OB.mscroll = window.scrollY; OB.view = "mappd"; drawMapp(el); navOn(); window.scrollTo(0, 0); });
    if ($("maMore")) $("maMore").onclick = () => { OB.mn += MAPP_PER; list(); };
  };
  list();
  if (OB.mscroll) { const y = OB.mscroll; OB.mscroll = 0; requestAnimationFrame(() => window.scrollTo(0, y)); }
  let tm; $("maQ").oninput = e => { clearTimeout(tm); tm = setTimeout(() => { OB.mq = e.target.value; OB.mn = MAPP_PER; list(); }, 200); };
  el.querySelectorAll("[data-mf]").forEach(b => b.onclick = () => { OB.mf = OB.mf === b.dataset.mf && b.closest(".ma-sum") ? "semua" : b.dataset.mf; OB.mn = MAPP_PER; drawMapp(el); });
}
function cardMapp(r){
  const g = mGrp(r), d = r.d || {}, ret = mRet(r);
  return `<button class="ob-pj ma-card ma-${g}" data-ma="${esc(String(r.seq))}">
    <div class="ob-pj-top"><span class="ob-kode">No. ${esc(String(r.seq))}</span><span class="ma-tag ${MAPP_TAG[g][0]}">${MAPP_TAG[g][1]}</span></div>
    <b class="ob-pj-nm">${esc(r.nama)}</b>
    <span class="ob-pj-meta">${esc(stLbl(r.status))}${r.segment ? `, ${esc(stLbl(r.segment))}` : ""}${r.channel ? `, ${esc(stLbl(r.channel))}` : ""}</span>
    ${r.mid ? `<span class="ob-mid">MID <b>${esc(r.mid)}</b></span>` : mStepper(r)}
    <span class="ob-pj-foot"><span>SR ${esc(orang(d.SR))}</span><span>${esc(tglMapp(r.register_at))}${ret ? `, dikembalikan ${ret}x` : ""}</span></span>
  </button>`;
}
function drawMappDetail(el, r){
  const d = r.d || {}, g = mGrp(r), v = k => d[k];
  const dl = rows => `<dl class="ob-dl">${rows.filter(([, b]) => b != null && b !== "").map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${b}</dd></div>`).join("")}</dl>`;
  const P = (k, l) => [l || k, v(k) ? esc(orang(v(k))) : ""];
  const W = (k, l) => [l || k, v(k) ? esc(tglJam(v(k))) : ""];
  const T1 = (k, l) => [l || k, v(k) ? esc(v(k)) : ""];
  el.innerHTML = obHead(r.nama, `No. aplikasi ${esc(String(r.seq))}`, "mapp") + `
    <section class="ob-card"><div class="ob-pj-top"><span class="ma-tag ${MAPP_TAG[g][0]}">${MAPP_TAG[g][1]}</span><span class="ob-kode">${esc(stLbl(r.status))}</span></div>
      ${mStepper(r)}<div class="ma-steplbl">${MAPP_STEP.map(([, l]) => `<span>${esc(l)}</span>`).join("")}</div>
      ${dl([["Approval Status", v("Approval Status") ? esc(stLbl(v("Approval Status"))) : ""], T1("Approved Department"), ["Return Count", v("Return Count") != null ? esc(v("Return Count")) : ""], T1("Alasan Pengembalian")])}
      ${v("Catatan") ? `<p class="ma-note"><b>Catatan</b>${esc(v("Catatan"))}</p>` : ""}
      ${v("Memo Contents") ? `<p class="ma-note"><b>Memo</b>${esc(v("Memo Contents"))}</p>` : ""}</section>
    <section class="ob-card"><h3>Data aplikasi</h3>${dl([T1("Apply Sequence No.", "Apply Sequence No."), T1("Nama Merchant"), T1("MID"), ["Segment", v("Segment") ? esc(stLbl(v("Segment"))) : ""], ["Acquisition Channel", v("Acquisition Channel") ? esc(stLbl(v("Acquisition Channel"))) : ""],
      T1("Wilayah"), T1("Area"), ["Member Bank", v("Member Bank") ? esc(stLbl(v("Member Bank"))) : ""], W("Event Start Date", "Event mulai"), W("Event End Date", "Event selesai"), T1("List Change")])}</section>
    <section class="ob-card"><h3>Petugas</h3>${dl([P("SR"), P("Dokumen Registrasi"), P("QAM"), P("Entri"), P("Pemeriksa"), P("Analyst"), P("Approval 1"), P("Approval 2")])}</section>
    <section class="ob-card"><h3>Riwayat tanggal</h3>${dl([W("Register Date"), W("Tgl Submit Dokumen Registrasi"), W("Tgl Submit QAM"), W("Merchant Submit Date"), W("Merchant Checked Date"), W("Merchant Analyst date", "Merchant Analyst Date"), W("Member Bank 1 Date"), W("Member Bank 2 Date"), W("Deploy Date")])}</section>
    <p class="ob-ver">Data per ${esc(tglJam(r.uploaded_at))} WITA.</p>`;
  wireBack(el);
}

/* ================================================================== SV DROP (Outbranch)
 * Merchant cabang sendiri (kode cabang akun) yang Sales Volume YTD-nya turun dibanding tahun lalu.
 * Top 20 penurunan terbesar = sama dengan target Reason SV Drop di dashboard admin. Reason disimpan ke merchant_reasons. */
const DROP_F = {belum:"Belum ada reason", sudah:"Sudah ada reason", semua:"Semua yang turun"};
const dropKey = x => x.mid ? "mid:" + x.mid : "nm:" + x.nm;
let DROP_HOOKED = false;
async function drawDrop(el){
  const u = T.user(), D = T.drop;
  if (!D) { el.innerHTML = `<p class="note">Menu SV Drop belum tersedia. Muat ulang halaman.</p>`; return; }
  if (!DROP_HOOKED) { DROP_HOOKED = true; D.hook(() => { if (T.tab() === "pjob" && (OB.view === "drop" || OB.view === "dropd")) drawDrop($("pjOb")); }); }
  if (!u.kc) return drawSetCabang(el);
  if (!OB.dropReady) el.innerHTML = obHead("SV Drop", `Cabang ${esc(u.kc)}`) + `<div class="ob-load"><div class="spin"></div></div>`;
  try { await D.load(!OB.dropReady); OB.dropReady = true; }
  catch(e){ el.innerHTML = obHead("SV Drop", "") + `<div class="ob-card"><p class="note bad">Gagal memuat data merchant: ${esc(e.message)}</p><button class="ob-btn" id="dpRetry">Coba lagi</button></div>`; $("dpRetry").onclick = () => drawDrop(el); return; }
  const m = D.box();
  if (!m) { el.innerHTML = obHead("SV Drop", "") + `<div class="ob-empty"><p>Data merchant belum tersedia.</p></div>`; return; }
  const all = D.targets(u.kc, true).list, top = all.filter(x => x.rk <= 20);
  const has = x => D.reasonsFor(x.mid, x.nm).length > 0;
  if (OB.view === "dropd") { const x = all.find(t => dropKey(t) === OB.dk); if (x) return drawDropDetail(el, x); OB.view = "drop"; }
  if (!DROP_F[OB.dflt]) OB.dflt = "belum";
  const sets = {belum:top.filter(x => !has(x)), sudah:top.filter(has), semua:all};
  const rows = sets[OB.dflt], wk = m.labels[m.labels.length - 1];
  const sudah = sets.sudah.length, pct = top.length ? Math.round(sudah / top.length * 100) : 0;
  el.innerHTML = obHead("SV Drop", `Cabang ${esc(u.kc)} ${esc(D.bn(u.kc))}, data ${esc(wk)}`) + `
    <section class="ob-card dp-prog">
      <div><b>${sudah} dari ${top.length}</b><span>merchant Top 20 SV drop sudah ada reason</span></div>
      <div class="dp-bar" role="img" aria-label="${pct}% sudah ada reason"><i style="width:${pct}%"></i></div>
      <p>Penurunan SV YTD Top 20: <b>${D.fRp(-top.reduce((a, x) => a + x.d, 0))}</b>. Ketuk merchant untuk melihat rincian${isBm() ? " dan reason dari Outbranch" : " dan mengisi reason"}.</p>
    </section>
    <div class="ob-chips" role="tablist" aria-label="Saring merchant">${Object.entries(DROP_F).map(([k, l]) => `<button role="tab" aria-selected="${OB.dflt === k}" class="${OB.dflt === k ? "on" : ""}" data-dflt="${k}">${esc(l)}<span>${sets[k].length}</span></button>`).join("")}</div>
    ${rows.length ? `<div class="ob-list">${rows.map(x => cardDrop(x, has(x))).join("")}</div>`
      : `<div class="ob-empty"><p>${OB.dflt === "belum" && top.length ? "Semua merchant Top 20 SV drop cabang Anda sudah ada reason." : all.length ? "Tidak ada merchant di kelompok ini." : "Tidak ada merchant cabang Anda yang Sales Volume YTD-nya turun."}</p></div>`}
    <p class="ob-ver">Sumber: data Merchant EDC ${esc(wk)}. SV YTD tahun ini dibanding periode yang sama tahun lalu.</p>`;
  el.querySelectorAll("[data-dflt]").forEach(b => b.onclick = () => { OB.dflt = b.dataset.dflt; drawDrop(el); });
  el.querySelectorAll("[data-dk]").forEach(b => b.onclick = () => { OB.dk = b.dataset.dk; OB.view = "dropd"; drawDrop(el); navOn(); window.scrollTo(0, 0); });
}
function cardDrop(x, ok){
  const D = T.drop, r = D.reasonsFor(x.mid, x.nm)[0];
  return `<button class="ob-pj dp-card ${ok ? "ok" : "todo"}" data-dk="${esc(dropKey(x))}">
    <div class="ob-pj-top"><span class="ob-kode">${x.rk <= 20 ? `#${x.rk}` : `Urutan ${x.rk}`}</span><span class="dp-st ${ok ? "ok" : "todo"}">${ok ? "Sudah ada reason" : "Belum ada reason"}</span></div>
    <b class="ob-pj-nm">${esc(x.nm)}</b>
    <span class="ob-pj-meta">${x.mid ? `MID ${esc(x.mid)}, ` : ""}${esc(D.title(x.seg || "–"))} ${D.edcTag(x.edc)}</span>
    <span class="dp-nums"><span><small>YTD lalu</small><b>${D.fRp(x.prev)}</b></span><span><small>YTD kini</small><b>${D.fRp(x.cur)}</b></span><span class="bad"><small>Turun</small><b>${D.fRp(-x.d)}</b></span><span class="bad"><small>YoY</small><b>${x.g == null ? "–" : D.fP(x.g)}</b></span></span>
    ${r ? `<span class="ob-pj-foot"><span>${r.kategori ? esc(r.kategori) + ": " : ""}${esc(r.alasan.length > 80 ? r.alasan.slice(0, 80) + "…" : r.alasan)}</span><span>${esc(D.rsDate(r.tgl_kontak))}</span></span>` : ""}
  </button>`;
}
function drawDropDetail(el, x){
  const D = T.drop, m = D.box(), L = m.labels.length, i = x.i, rs = D.reasonsFor(x.mid, x.nm), uid = T.uid();
  const v = (k, j) => (m[k] && m[k][j] ? +m[k][j][i] || 0 : null);
  const yrs = m.labels.slice(0, L - 4).map((l, j) => [l, v("sv", j)]).filter(a => a[1] != null).slice(-2);
  el.innerHTML = obHead(x.nm, `${x.mid ? "MID " + esc(x.mid) + ", " : ""}cabang ${esc(x.c)}`, "drop") + `
    <section class="ob-card"><h3>Penurunan sales volume</h3>
      <div class="pf-k"><div><span>${esc(m.labels[L - 4])}</span><b>${D.fRp(x.prev)}</b></div><div><span>${esc(m.labels[L - 3])}</span><b>${D.fRp(x.cur)}</b></div><div><span>Turun</span><b class="bad">${D.fRp(-x.d)} (${x.g == null ? "–" : D.fP(x.g)})</b></div></div>
      <dl class="ob-dl">
        <div><dt>Transaksi YTD</dt><dd>${D.fN(v("tx", L - 4))} → ${D.fN(v("tx", L - 3))}</dd></div>
        <div><dt>SV ${esc(m.labels[L - 2])}</dt><dd>${D.fRp(v("sv", L - 2))}</dd></div>
        <div><dt>SV ${esc(m.labels[L - 1])}</dt><dd>${D.fRp(v("sv", L - 1))}</dd></div>
        ${yrs.map(([l, a]) => `<div><dt>SV setahun ${esc(l)}</dt><dd>${D.fRp(a)}</dd></div>`).join("")}
      </dl></section>
    <section class="ob-card"><h3>Data merchant</h3><dl class="ob-dl">
      <div><dt>Nama</dt><dd>${esc(x.nm)}</dd></div>
      ${x.on && x.on !== x.nm ? `<div><dt>Nama resmi</dt><dd>${esc(x.on)}</dd></div>` : ""}
      <div><dt>MID</dt><dd>${esc(x.mid || "–")}</dd></div>
      <div><dt>Segmen</dt><dd>${esc(D.title(x.seg || "–"))}</dd></div>
      <div><dt>Status EDC</dt><dd>${D.edcTag(x.edc, true)}</dd></div>
      ${m.al && m.al[i] ? `<div><dt>Alamat</dt><dd>${esc(m.al[i])}</dd></div>` : ""}
      <div><dt>Peringkat drop di cabang</dt><dd>${x.rk}${x.rk <= 20 ? " (Top 20)" : ""}</dd></div>
    </dl></section>
    <section class="ob-card"><h3>Reason ${rs.length ? `<small class="muted">${rs.length} tersimpan</small>` : ""}</h3>
      ${rs.length ? `<ol class="dp-rs">${rs.map(r => `<li><div><b>${esc(D.rsDate(r.tgl_kontak))}</b>, ${esc(r.cara_kontak || "")}${r.kategori ? ` <span class="dp-kat">${esc(r.kategori)}</span>` : ""}</div><p>${esc(r.alasan)}</p>
        <small>${esc(r.created_by_nama || "–")}${r.created_by_unit ? `, ${esc(r.created_by_unit)}` : ""}, ${esc(D.rsTime(r.created_at))}</small>
        ${r.created_by === uid && !isBm() ? `<button class="dp-edit" data-rid="${r.id}">Ubah</button>` : ""}</li>`).join("")}</ol>`
        : `<p class="note">Belum ada reason. Hubungi atau kunjungi merchant, lalu catat alasan penurunan transaksinya.</p>`}
      ${isBm() ? "" : `<button class="ob-btn pri" id="dpAdd">${rs.length ? "Tambah reason" : "Isi reason"}</button>`}
    </section>`;
  wireBack(el);
  const info = {...x, _back:() => T.dlgClose()};
  if ($("dpAdd")) $("dpAdd").onclick = () => D.form(info);
  el.querySelectorAll("[data-rid]").forEach(b => b.onclick = () => D.form(info, rs.find(r => String(r.id) === b.dataset.rid)));
}
async function drawSetCabang(el, judul = "SV Drop", ket = "Menu SV Drop menampilkan merchant di cabang Anda.", next = null){
  const D = T.drop;
  el.innerHTML = obHead(judul, "") + `<section class="ob-card"><h3>Pilih kode cabang Anda</h3>
    <p class="note">${esc(ket)} Akun ini belum punya kode cabang, pilih sekali di sini. Untuk mengubahnya nanti, hubungi admin.</p>
    <label class="dp-lbl" for="dpCab">Kode cabang</label><select id="dpCab" class="dp-sel"><option value="">Memuat…</option></select>
    <p class="note bad" id="dpErr" role="alert"></p><button class="ob-btn pri" id="dpSave">Simpan kode cabang</button></section>`;
  try { $("dpCab").innerHTML = D.cabangOptions(await D.cabang()); } catch(e){ $("dpErr").textContent = "Daftar cabang gagal dimuat: " + e.message; }
  $("dpSave").onclick = async () => {
    const k = $("dpCab").value; if (!k) { $("dpErr").textContent = "Pilih kode cabang dulu."; return; }
    $("dpSave").disabled = true; $("dpSave").textContent = "Menyimpan…";
    try { const unit = await sb("/rest/v1/rpc/set_kode_cabang", {method:"POST", body:{k}}); const u = T.user(); u.kc = k; u.unit = unit || u.unit; T.logAct("kode cabang", k); obBrand(); (next || (() => drawDrop(el)))(); }
    catch(e){ $("dpErr").textContent = e.message; $("dpSave").disabled = false; $("dpSave").textContent = "Simpan kode cabang"; }
  };
}

/* ================================================================== ADMIN PENGAJUAN (Admin TBR, Ratu, Raja) */
const AD = {list:[], f:"aktif", prod:"plink", q:"", id:null, cur:null, edits:{}, ob:[], prev:null, set:{beta:false}, mti:[], tm:null, toast:false};
const isAdmPj = () => !!T.isPjAdm && T.isPjAdm();
const isRaRa = () => { const u = T.user(); return !!u && (u.role === "raja" || u.role === "ratu"); };
const isRj = () => { const u = T.user(); return !!u && u.role === "raja"; };
async function adminBadge(){
  try {
    const [r, m] = await Promise.all([sb("/rest/v1/pengajuan?status=eq.1&select=id"), sb("/rest/v1/pengajuan_mti?dibaca=eq.false&select=id").catch(() => [])]);
    const n = (r || []).length, nm = (m || []).length, b = $("pjBadge");
    b.hidden = !(n + nm); b.textContent = n + nm;
    b.title = `${n} aplikasi masuk${nm ? `, ${nm} balasan MTI belum dibaca` : ""}`;
    const t = $("pjNotif");
    if (t && (n || nm) && !AD.toast && T.tab() !== "pengajuan") {
      AD.toast = true;
      t.innerHTML = `<button class="pj-notif-go"><b>${n ? `${n} aplikasi masuk` : ""}${n && nm ? " dan " : ""}${nm ? `${nm} balasan MTI` : ""}</b><span>${n ? "Menunggu dicek Tim Pengecekan." : "Belum dibaca."} Buka Pengajuan</span></button><button class="pj-notif-x" aria-label="Tutup">&times;</button>`;
      t.hidden = false;
      t.querySelector(".pj-notif-go").onclick = () => { t.hidden = true; T.goTab("pengajuan"); };
      t.querySelector(".pj-notif-x").onclick = () => { t.hidden = true; };
    }
    if (t && !(n || nm)) t.hidden = true;
  } catch(e){}
}
async function renderAdm(){
  const el = $("pjAdm");
  const nt = $("pjNotif"); if (nt) nt.hidden = true;
  if (!isAdmPj()) { el.innerHTML = `<p class="note">Menu ini khusus Admin TBR, Admin Ratu, dan Super Admin.</p>`; return; }
  if (AD.id) return drawAdmDetail(el);
  el.innerHTML = `<p class="note">Memuat pengajuan…</p>`;
  try {
    [AD.list, AD.mti, AD.set] = await Promise.all([
      sb(`/rest/v1/pengajuan?select=*,pengajuan_dok(id,kode,urut,ok,uploaded_at,reason_at,dihapus_at),profiles(nama,unit_kerja,username)&order=updated_at.desc`).then(r => r || []),
      sb(`/rest/v1/pengajuan_mti?select=id,pengajuan_id,dibaca,at&order=at.desc&limit=500`).then(r => r || []),
      loadBeta(), loadTpl(true)]);
    AD.ob = isRaRa() ? await sb(`/rest/v1/profiles?role=eq.outbranch&select=id,username,nama,unit_kerja,status,penguji,penguji_edc&order=nama.asc`) || [] : [];
  } catch(e){ el.innerHTML = `<div class="panel"><p class="note bad">Gagal memuat: ${esc(e.message)}</p></div>`; return; }
  drawAdmList(el); adminBadge();
}
const PRODS = [["plink", "Pengajuan Payment Link"], ["edc", "Pengajuan EDC"]];
function admRows(){                               // baris sesuai produk, filter status dan pencarian yang sedang aktif
  const q = AD.q.toLowerCase(), L = AD.list.filter(p => p.produk === AD.prod);
  const unread = pid => AD.mti.filter(m => m.pengajuan_id === pid && !m.dibaca).length;
  let rows = L.filter(p => AD.f === "aktif" ? [1,2,4,5].includes(p.status) || unread(p.id) : AD.f === "semua" ? p.status > 0 : p.status === +AD.f);
  if (q) rows = rows.filter(p => [kodePj(p), p.nama_merchant, p.kode_cabang, p.no_rek, p.mid, p.pemeriksa, p.profiles && p.profiles.nama, p.profiles && p.profiles.unit_kerja].some(x => String(x || "").toLowerCase().includes(q)));
  return {L, rows, unread};
}
function admExcel(btn){                           // unduh daftar pengajuan produk aktif (sesuai filter) sebagai Excel
  const {rows} = admRows(), X = T.xz, edc = AD.prod === "edc";
  if (!X) { alert("Fitur unduh belum siap. Muat ulang halaman."); return; }
  if (!rows.length) { alert("Tidak ada pengajuan untuk diunduh dengan filter ini."); return; }
  const F = {aktif:"Perlu ditangani", semua:"Semua yang dikirim"};
  const head = ["Kode", "Produk", ...(edc ? ["Jenis pemilik"] : []), "Nama merchant", "Kode cabang", ...(edc ? ["Izin usaha"] : ["No. rekening", "Jenis usaha sesuai NIB", "Payment Gateway"]),
    "Pengaju", "Username", "Unit kerja", "Status", "Tim Pengecekan", edc ? "Ke MTI" : "Staging MTI", "MID", "Dibuat", "Dikirim", "Status diubah", "Diubah oleh", "Update terakhir", "Catatan admin"];
  const t = v => v ? fT(v) : "";
  const data = rows.map(p => { const pr = p.profiles || {};
    return [kodePj(p), prodLbl(p), ...(edc ? [JENIS[p.jenis] || ""] : []), p.nama_merchant, p.kode_cabang || "",
      ...(edc ? [p.izin === "ada" ? "Ada (NIB / SKU)" : p.izin === "tidak" ? "Tidak ada (Bapum)" : ""] : [p.no_rek || "", p.jenis_usaha || "", PG[p.pg] || ""]),
      pr.nama || "", pr.username || "", pr.unit_kerja || "", stx(p.status, p.produk, p).n, p.pemeriksa || "",
      edc ? (p.yokke_at ? `Dikirim ${fD(p.yokke_at)}${p.yokke_oleh ? " oleh " + p.yokke_oleh : ""}${p.sqm_at ? ", dicek SQM MTI " + fD(p.sqm_at) : ""}` : "") : stageLbl(p.mti_stage),
      p.mid || "", t(p.created_at), t(p.submitted_at), t(p.status_at), p.reviewer_nama || "", t(p.updated_at), p.catatan || ""]; });
  const nm = PRODS.find(x => x[0] === AD.prod)[1];
  const ket = `Filter: ${F[AD.f] || stx(+AD.f, AD.prod).n}${AD.q ? `, cari "${AD.q}"` : ""}. Diunduh ${fT(new Date().toISOString())}, ${rows.length} pengajuan.`;
  const u8 = X.xlsx([{name:nm, freeze:3, widths:head.map((h, i) => i === 0 ? 14 : /merchant|Pengaju|Unit|Catatan|Jenis usaha/.test(h) ? 30 : 18),
    rows:[[{v:nm + " - Transaction Banking Retail Region XI", s:1}], [{v:ket, s:5}], head.map(h => ({v:h, s:2})), ...data.map(r => r.map(v => ({v:String(v ?? ""), s:0})))]}]);
  const d = new Date(), tg = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  X.save(u8, `${nm.replace(/\s+/g, "_")}_${tg}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
function drawAdmList(el){
  if (!PRODS.some(x => x[0] === AD.prod)) AD.prod = "plink";
  const edcSeg = AD.prod === "edc";
  const cnt = s => AD.list.filter(p => p.produk === AD.prod && p.status === s).length;
  const F = {aktif:"Perlu ditangani", semua:"Semua yang dikirim", 1:STAT[1].n, 2:STAT[2].n, 3:STAT[3].n, 4:STAT[4].n, 5:stx(5, AD.prod).n, 6:STAT[6].n, 0:"Draf (belum dikirim)"};
  const {L, rows, unread} = admRows();
  const queue = L.filter(p => p.status === 1).sort((a,b) => (a.status_at || "").localeCompare(b.status_at || ""));
  rows.sort((a,b) => (b.status === 1) - (a.status === 1) || (unread(b.id) > 0) - (unread(a.id) > 0) || (a.status === 1 ? (a.status_at || "").localeCompare(b.status_at || "") : b.updated_at.localeCompare(a.updated_at)));
  const sebelum = edcSeg ? !edcResmi() : Date.now() < BUKA.getTime(), nPeng = AD.ob.filter(x => edcSeg ? x.penguji_edc : x.penguji).length;
  const ids = new Set(L.map(p => p.id));
  const nMasuk = cnt(1), nMti = AD.mti.filter(m => !m.dibaca && ids.has(m.pengajuan_id)).length, nGagal = 0;
  const st = AD.set || {}, betaOn = edcSeg ? !!st.beta_edc : !!st.beta;
  const segN = k => AD.list.filter(p => p.produk === k && ([1,2,4,5].includes(p.status) || unread(p.id))).length;
  el.innerHTML = `
    <div class="seg pj-seg" role="tablist" aria-label="Jenis pengajuan">${PRODS.map(([k, l]) => `<button role="tab" data-prod="${k}" class="${AD.prod === k ? "on" : ""}" aria-selected="${AD.prod === k}">${l}${k === "edc" && !edcResmi() ? ` <span class="beta-tag">${st.beta_edc || AD.ob.some(o => o.penguji_edc) ? "Beta" : "Belum dibuka"}</span>` : ""}${segN(k) ? `<span class="qr-cnt">${segN(k)}</span>` : ""}</button>`).join("")}</div>
    ${nMasuk || nMti || nGagal ? `<div class="pj-alert">${nMasuk ? `<button data-f="1"><b>${nMasuk}</b> aplikasi masuk menunggu dicek</button>` : ""}${nMti ? `<button data-f="aktif"><b>${nMti}</b> balasan MTI belum dibaca</button>` : ""}</div>` : ""}
    ${edcSeg ? EDC_GUIDE : ""}
    <div class="kpis pj-kpis">${[1,2,3,4,5,6].map(s => `<button class="kpi pj-k st-${stx(s, AD.prod).c} ${String(AD.f) === String(s) ? "on" : ""}" data-f="${s}"><div class="lbl">${esc(stx(s, AD.prod).n)}</div><div class="val">${cnt(s)}</div><div class="cmp">${s === 1 ? "antrian, terlama di atas" : s === 3 ? "menunggu perbaikan pengaju" : s === 4 ? (edcSeg ? "siap diteruskan ke MTI" : "siap download ZIP ke MTI") : s === 5 ? (edcSeg ? "menunggu MID" : "pantau staging MTI") : "&nbsp;"}</div></button>`).join("")}</div>
    <div class="filters">
      <label>Status <select id="pjF">${Object.entries(F).map(([v,l]) => `<option value="${v}" ${String(AD.f) === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label>Cari <input type="search" id="pjQ" placeholder="Kode, merchant, MID, pengaju, cabang" value="${esc(AD.q)}"></label>
      <button class="btn-sm" id="pjReload">Muat ulang</button>
      <button class="btn-sm pri" id="pjXls" title="Unduh daftar pengajuan sesuai filter sebagai file Excel">Download Excel</button>
    </div>
    <div class="panel"><div class="panel-head"><h3>Waiting list ${edcSeg ? "pengajuan EDC" : "pengajuan Payment Link"}</h3><p>${edcSeg ? `Pilih pengecek aplikasi di setiap baris, buka pengajuan untuk memeriksa dokumen, lalu ${isRj() ? "tekan <b>Dokumen sudah ke MTI</b>" : "Super Admin menekan <b>Dokumen sudah ke MTI</b>"} bila dokumen sudah lengkap dan benar.` : "Setelah dokumen selesai di cek, tekan <b>Download ZIP</b>: dokumen terunduh rapi dan status otomatis menjadi Dokumen sudah ke MTI. Lalu pilih Staging MTI sesuai progres di MTI."} Pengajuan berstatus Aplikasi Masuk otomatis menjadi Aplikasi sedang di Cek saat dibuka.</p></div>
    <p class="ob-err" id="pjListMsg" role="status"></p>
    ${rows.length && edcSeg ? edcTbl(rows, queue, unread) : rows.length ? `<div class="tbl-wrap full"><table class="pj-tbl pj-edc"><thead><tr><th>Antrian</th><th>Kode</th><th>Pengaju</th><th>Merchant</th><th>Tim Pengecekan</th><th>Status</th><th>Staging MTI</th><th>MID</th><th>Update terakhir</th><th><span class="sr">Aksi</span></th></tr></thead><tbody>
      ${rows.map(p => { const qi = queue.indexOf(p), un = unread(p.id);
        const re = p.status === 1 && (p.pengajuan_dok || []).some(d => d.reason_at);
        return `<tr data-id="${p.id}" tabindex="0"><td>${qi >= 0 ? `<b class="pj-q">${qi + 1}</b>` : "–"}</td><td><b>${kodePj(p)}</b><small class="pj-sub">${fT(p.submitted_at)}</small></td>
          <td><b>${esc(p.profiles ? p.profiles.nama : "–")}</b><small class="pj-sub">${esc(p.profiles ? p.profiles.unit_kerja || "" : "")}</small></td>
          <td><b>${esc(p.nama_merchant)}</b><small class="pj-sub">${PG[p.pg] ? esc(PG[p.pg]) + ", " : ""}cabang ${esc(p.kode_cabang || "–")}</small></td>
          <td>${esc(p.pemeriksa || "–")}</td>
          <td>${statHtml(p.status, p.produk, p)}${re ? `<small class="pj-sub">kiriman ulang</small>` : ""}${un ? `<small class="pj-sub new">${un} balasan baru</small>` : ""}</td>
          <td>${stageSel(p)}</td>
          <td>${p.mid ? `<b>${esc(p.mid)}</b>` : "–"}</td>
          <td>${fT(p.updated_at)}</td>
          <td class="pj-act"><div class="pj-act-g">${p.status >= 4 && !p.dok_hapus_at ? `<button class="btn-sm ${p.status === 4 ? "pri pj-zip-go" : ""}" data-zip="${p.id}" title="${p.status === 4 ? "Unduh semua dokumen dan ubah status menjadi Dokumen sudah ke MTI" : "Unduh ulang semua dokumen"}">Download ZIP</button>` : ""}</div></td></tr>`; }).join("")}</tbody></table></div>`
      : `<p class="note">Tidak ada pengajuan dengan filter ini.</p>`}</div>
    ${edcSeg ? `<details class="panel pj-peng pj-upform" id="pjTplP" ${AD.tplOpen || !tplOf("formulir", "edc") ? "open" : ""}><summary><b>Upload Form Aplikasi EDC</b><span id="pjTplN"></span></summary><div id="pjTpl"></div></details>`
      : `<details class="panel pj-peng" id="pjTplP" ${AD.tplOpen ? "open" : ""}><summary><b>Template dokumen untuk Outbranch</b><span id="pjTplN">${TPL.filter(d => tplOf(d.k, d.pg)).length} dari ${TPL.length} template diupload</span></summary><div id="pjTpl"></div></details>`}
    ${isRaRa() ? `<details class="panel pj-peng"><summary><b>Versi Beta ${edcSeg ? "Pengajuan EDC" : "Pengajuan Payment Link"} untuk Outbranch</b><span>${sebelum ? (betaOn ? `Beta dibuka untuk ${AD.ob.filter(o => o.status === "aktif").length} akun Outbranch aktif` : `Beta ditutup, ${nPeng} akun penguji`) : "Fitur sudah resmi dibuka untuk semua Outbranch"}</span></summary>
      ${sebelum ? `<label class="pj-beta"><input type="checkbox" id="pjBeta" ${betaOn ? "checked" : ""}><span><b>Buka Versi Beta ${edcSeg ? "EDC " : ""}untuk semua Outbranch terdaftar</b><small>Semua akun Outbranch yang aktif bisa mengajukan ${edcSeg ? "EDC sebelum 1 Januari 2027" : `${PRODUK_TXT} sebelum 14 Desember 2026`}. Akun baru ikut bisa setelah disetujui di Kelola pengguna.${edcSeg ? (st.beta_edc_by ? ` Terakhir diubah ${esc(st.beta_edc_by)}, ${fT(st.beta_edc_at)}.` : "") : st.updated_by ? ` Terakhir diubah ${esc(st.updated_by)}, ${fT(st.updated_at)}.` : ""}</small></span></label>
      <p class="note">${betaOn ? "Centang penguji di bawah hanya berlaku bila beta ditutup." : "Beta ditutup: hanya akun yang dicentang sebagai penguji yang bisa mengajukan."}</p>` : ""}
      ${AD.ob.length ? `<div class="pj-peng-list">${AD.ob.map(o => { const n = L.filter(p => p.user_id === o.id && p.status > 0).length, pg = edcSeg ? o.penguji_edc : o.penguji;
        return `<label class="${o.status !== "aktif" ? "off" : ""}"><input type="checkbox" data-peng="${o.id}" ${pg ? "checked" : ""} ${sebelum ? "" : "disabled"}><span><b>${esc(o.nama)}</b><small>${esc(o.username)}${o.unit_kerja ? ", " + esc(o.unit_kerja) : ""}${o.status !== "aktif" ? `, ${esc(o.status)}` : ""}, ${n} pengajuan dikirim${pg ? ", penguji" : ""}</small></span></label>`; }).join("")}</div>` : `<p class="note">Belum ada akun berperan Outbranch.</p>`}
    </details>` : ""}`;
  el.querySelectorAll(".pj-k, .pj-alert [data-f], .pj-guide [data-f]").forEach(b => b.onclick = () => { AD.f = b.classList.contains("pj-k") && String(AD.f) === b.dataset.f ? "aktif" : b.dataset.f; drawAdmList(el); });
  $("pjF").onchange = e => { AD.f = e.target.value; drawAdmList(el); };
  el.querySelectorAll("[data-prod]").forEach(b => b.onclick = () => { if (AD.prod !== b.dataset.prod) { AD.prod = b.dataset.prod; AD.f = "aktif"; drawAdmList(el); } });
  $("pjXls").onclick = () => admExcel($("pjXls"));
  drawTplAdm($("pjTpl"), edcSeg ? TPL_EDC : TPL);
  let t; $("pjQ").oninput = e => { clearTimeout(t); t = setTimeout(() => { AD.q = e.target.value; drawAdmList(el); const i = $("pjQ"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
  $("pjReload").onclick = renderAdm;
  el.querySelectorAll("tr[data-id]").forEach(tr => { const go = () => { AD.id = +tr.dataset.id; AD.edits = {}; renderAdm(); window.scrollTo(0, 0); };
    tr.onclick = e => { if (!e.target.closest("button, select, a, input, label")) go(); };
    tr.onkeydown = e => { if (e.key === "Enter" && e.target === tr) go(); }; });
  if (edcSeg) bindEdc(el); else bindPlink(el);
  if ($("pjMail")) $("pjMail").onsubmit = async e => {
    e.preventDefault(); const m = $("pjMailMsg"); m.className = "ob-err"; m.textContent = "Menyimpan…";
    try { await sb("/rest/v1/rpc/pj_set_email", {method:"POST", body:{ke:$("pjMailTo").value, cc:$("pjMailCc").value}});
          T.logAct("atur email MTI", $("pjMailTo").value); AD.set = await loadBeta(); m.className = "ob-err ok"; m.textContent = "Tersimpan.";
          $("pjMailSum").textContent = `Dikirim ke ${AD.set.email_mti}${AD.set.email_cc ? `, cc ${AD.set.email_cc}` : ""}`; }
    catch(err){ m.textContent = "Gagal menyimpan: " + errMsg(err); }
  };
  if ($("pjBeta")) $("pjBeta").onchange = async e => {
    const c = e.target, val = c.checked;
    if (!confirm(edcSeg ? (val ? "Buka Versi Beta Pengajuan EDC untuk semua akun Outbranch yang aktif?" : "Tutup Versi Beta EDC? Outbranch yang bukan penguji EDC tidak bisa membuat pengajuan EDC baru sampai 1 Januari 2027.")
      : (val ? "Buka Versi Beta untuk semua akun Outbranch yang aktif?" : "Tutup Versi Beta? Outbranch yang bukan penguji tidak bisa membuat atau mengubah pengajuan sampai 14 Desember 2026."))) { c.checked = !val; return; }
    c.disabled = true;
    try { await sb(edcSeg ? "/rest/v1/rpc/raja_set_beta_edc" : "/rest/v1/rpc/raja_set_beta", {method:"POST", body:{val}}); T.logAct(edcSeg ? "atur beta pengajuan EDC" : "atur beta pengajuan", val ? "dibuka" : "ditutup"); renderAdm(); }
    catch(err){ alert("Gagal menyimpan: " + err.message); c.checked = !val; c.disabled = false; }
  };
  el.querySelectorAll("[data-peng]").forEach(c => c.onchange = async () => {
    c.disabled = true;
    try { await sb(edcSeg ? "/rest/v1/rpc/raja_set_penguji_edc" : "/rest/v1/rpc/raja_set_penguji", {method:"POST", body:{uid:c.dataset.peng, val:c.checked}});
          const o = AD.ob.find(x => x.id === c.dataset.peng); o[edcSeg ? "penguji_edc" : "penguji"] = c.checked; T.logAct(edcSeg ? "atur penguji pengajuan EDC" : "atur penguji pengajuan", `${o.username}: ${c.checked ? "ya" : "tidak"}`); }
    catch(e){ alert("Gagal menyimpan: " + e.message); c.checked = !c.checked; }
    c.disabled = false;
    drawAdmList(el);
  });
}
/* ---- Pengajuan EDC: waiting list dengan CRUD dan kirim ke Dashboard Yokke */
const EDC_GUIDE = `<div class="pj-guide" aria-label="Alur pengajuan EDC"><ol>
  <li><button data-f="1"><i>1</i><span><b>Outbranch mengirim</b><small>Aplikasi masuk ke antrian</small></span></button></li>
  <li><button data-f="2"><i>2</i><span><b>Admin mengecek</b><small>Kelengkapan dan penulisan dokumen</small></span></button></li>
  <li><button data-f="4"><i>3</i><span><b>Selesai di cek</b><small>Dokumen lengkap dan benar</small></span></button></li>
  <li><button data-f="5"><i>4</i><span><b>Dokumen sudah ke MTI</b><small>Oleh Super Admin lewat Dashboard Yokke, lalu dicek SQM MTI</small></span></button></li></ol></div>`;
const ykTag = p => p.sqm_at && p.status >= 5 ? `<span class="pj-mt ok">Dicek SQM MTI</span><small class="pj-sub">${fD(p.sqm_at)}${p.sqm_oleh ? `, ${esc(p.sqm_oleh)}` : ""}</small>`
  : p.yokke_at && p.status >= 5 ? `<span class="pj-mt ok">Sudah ke MTI</span><small class="pj-sub">${fD(p.yokke_at)}${p.yokke_oleh ? `, ${esc(p.yokke_oleh)}` : ""}</small>`
  : p.status === 4 ? `<span class="pj-mt wait">Siap diteruskan</span>` : `<span class="pj-sub">Belum</span>`;
function edcTbl(rows, queue, unread){
  const rj = isRj();
  return `<div class="tbl-wrap full"><table class="pj-tbl pj-edc"><thead><tr><th>Antrian</th><th>Kode</th><th>Pengaju</th><th>Merchant</th><th>Pengecek aplikasi</th><th>Status</th><th>MTI</th><th><span class="sr">Aksi</span></th></tr></thead><tbody>
    ${rows.map(p => { const qi = queue.indexOf(p), pr = p.profiles || {};
      const re = p.status === 1 && (p.pengajuan_dok || []).some(d => d.reason_at);
      const kirimOk = rj && [4,5].includes(p.status);
      const kirimTip = !rj ? "Khusus Super Admin" : p.status < 4 ? "Aktif setelah status Dokumen selesai di cek" : p.status === 6 ? "MID sudah terbit" : p.status === 5 ? "Kirim ulang data terbaru ke MTI (Dashboard Yokke)" : "Teruskan ke MTI lewat Pengajuan Aplikasi EDC TBR di Dashboard Yokke";
      return `<tr data-id="${p.id}" tabindex="0" class="${p.status === 4 ? "siap" : ""}"><td>${qi >= 0 ? `<b class="pj-q">${qi + 1}</b>` : "–"}</td>
        <td><b>${kodePj(p)}</b><small class="pj-sub">${p.submitted_at ? fT(p.submitted_at) : "Belum dikirim"}</small></td>
        <td><b>${esc(pr.nama || "–")}</b><small class="pj-sub">${esc(pr.unit_kerja || "")}</small></td>
        <td><b>${esc(p.nama_merchant)}</b><small class="pj-sub">${esc(JENIS[p.jenis] || "")}${p.kode_cabang ? `, cabang ${esc(p.kode_cabang)}` : ""}</small></td>
        <td><select class="pj-cek${p.pemeriksa ? "" : " kosong"}" data-cek="${p.id}" aria-label="Pengecek aplikasi ${esc(p.nama_merchant)}" ${p.status === 0 || p.status >= 5 ? "disabled" : ""}><option value="">Pilih pengecek</option>${TIM.map(n => `<option ${p.pemeriksa === n ? "selected" : ""}>${n}</option>`).join("")}</select></td>
        <td>${statHtml(p.status, "edc", p)}${re ? `<small class="pj-sub">kiriman ulang</small>` : ""}${p.mid ? `<small class="pj-sub">MID <b>${esc(p.mid)}</b></small>` : ""}${unread(p.id) ? `<small class="pj-sub new">${unread(p.id)} balasan baru</small>` : ""}</td>
        <td>${ykTag(p)}</td>
        <td class="pj-act"><div class="pj-act-g">
          <button class="btn-sm" data-open="${p.id}">Buka</button>
          ${rj ? `<button class="btn-sm" data-edit="${p.id}" ${p.status === 0 ? `disabled title="Masih draf pengaju"` : ""}>Edit</button><button class="btn-sm danger" data-del="${p.id}">Hapus</button>` : ""}
          ${p.status === 6 ? "" : `<button class="btn-sm ${p.status === 4 && rj ? "pri" : ""} pj-kirim" data-kirim="${p.id}" ${kirimOk ? "" : "disabled"} title="${kirimTip}">${p.status === 5 ? "Kirim ulang" : "Dokumen sudah ke MTI"}</button>`}
        </div></td></tr>`; }).join("")}</tbody></table></div>`;
}
function bindEdc(el){
  const find = id => AD.list.find(x => x.id === +id);
  const say = (t, ok) => { const m = $("pjListMsg"); if (m) { m.className = "ob-err" + (ok ? " ok" : ""); m.textContent = t; } };
  el.querySelectorAll("[data-open]").forEach(b => b.onclick = () => { AD.id = +b.dataset.open; AD.edits = {}; renderAdm(); window.scrollTo(0, 0); });
  el.querySelectorAll("[data-cek]").forEach(c => c.onchange = async () => {
    const p = find(c.dataset.cek), v = c.value || null; c.disabled = true;
    try { await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{pemeriksa:v}});
          p.pemeriksa = v; c.classList.toggle("kosong", !v); T.logAct("pengecek aplikasi EDC", `${kodePj(p)} ${p.nama_merchant}: ${v || "dikosongkan"}`);
          say(v ? `Pengecek ${kodePj(p)}: ${v}.` : `Pengecek ${kodePj(p)} dikosongkan.`, true); }
    catch(e){ c.value = p.pemeriksa || ""; say("Gagal menyimpan pengecek: " + errMsg(e)); }
    c.disabled = false;
  });
  el.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => edcEdit(find(b.dataset.edit)));
  el.querySelectorAll("[data-del]").forEach(b => b.onclick = () => edcHapus(find(b.dataset.del), b, say));
  el.querySelectorAll("[data-kirim]").forEach(b => b.onclick = () => kirimYokke(find(b.dataset.kirim), b, say));
}
function edcEdit(p){
  if (!p || !isRj()) return;
  const pr = p.profiles || {};
  T.dlgOpen("Edit pengajuan EDC", `${kodePj(p)}, diajukan ${pr.nama || "Outbranch"}`, `<form id="aeF" class="rs-form ob-form" novalidate>
    <label for="aeNama">Nama merchant</label><input id="aeNama" maxlength="120" required value="${esc(p.nama_merchant || "")}">
    <label for="aeCab">Kode cabang</label><input id="aeCab" maxlength="20" inputmode="numeric" value="${esc(p.kode_cabang || "")}">
    <label for="aeJenis">Jenis pemilik usaha</label><select id="aeJenis"><option value="perorangan">Perorangan</option><option value="badan">Badan Usaha</option></select>
    <div id="aeIzinW"><label for="aeIzin">Izin usaha</label><select id="aeIzin"><option value="">Pilih</option><option value="ada">Ada (NIB / SKU)</option><option value="tidak">Tidak ada (Bapum)</option></select></div>
    <label for="aePem">Pengecek aplikasi</label><select id="aePem" ${p.status >= 5 ? "disabled" : ""}><option value="">Belum dipilih</option>${TIM.map(n => `<option>${n}</option>`).join("")}</select>
    <label for="aeCat">Catatan untuk pengaju</label><textarea id="aeCat" rows="3" maxlength="1000" placeholder="Opsional">${esc(p.catatan || "")}</textarea>
    <small class="ob-hint">Perubahan tercatat di riwayat pengajuan dan terlihat oleh pengaju. Mengganti jenis pemilik atau izin usaha mengubah daftar dokumen wajib.${p.yokke_at ? " Pengajuan ini sudah diteruskan ke MTI: tekan Kirim ulang agar data di Dashboard Yokke ikut diperbarui." : ""}</small>
    <p class="ob-err" id="aeErr" role="alert"></p><button class="ob-btn pri" type="submit">Simpan perubahan</button></form>`);
  $("aeJenis").value = p.jenis || "perorangan"; $("aeIzin").value = p.izin || ""; $("aePem").value = p.pemeriksa || "";
  const izinW = () => { $("aeIzinW").hidden = $("aeJenis").value !== "perorangan"; };
  izinW(); $("aeJenis").onchange = izinW;
  $("aeF").onsubmit = async e => {
    e.preventDefault();
    const err = $("aeErr"), nama = $("aeNama").value.trim(), jenis = $("aeJenis").value, izin = jenis === "perorangan" ? $("aeIzin").value : "";
    err.className = "ob-err"; err.textContent = "";
    if (nama.length < 2) { err.textContent = "Isi nama merchant, minimal 2 karakter."; $("aeNama").focus(); return; }
    if (jenis === "perorangan" && !izin) { err.textContent = "Pilih ada atau tidak ada izin usaha."; $("aeIzin").focus(); return; }
    const btn = $("aeF").querySelector("button[type=submit]"); btn.disabled = true; btn.textContent = "Menyimpan…";
    try { await sb("/rest/v1/rpc/pj_ubah_edc", {method:"POST", body:{pid:p.id, p_nama:nama, p_cabang:$("aeCab").value.trim(), p_jenis:jenis, p_izin:izin || null,
            p_pemeriksa:$("aePem").value || (p.status >= 5 ? p.pemeriksa || "" : ""), p_catatan:$("aeCat").value.trim()}});
          T.logAct("edit pengajuan EDC", `${kodePj(p)} ${nama}`); T.dlgClose(); renderAdm(); }
    catch(x){ err.textContent = "Gagal menyimpan: " + errMsg(x); btn.disabled = false; btn.textContent = "Simpan perubahan"; }
  };
}
async function edcHapus(p, btn, say){
  if (!p || !isRj()) return;
  if (!confirm(`Hapus pengajuan ${kodePj(p)}, ${p.nama_merchant}?\n\nSemua dokumen PDF dan riwayatnya ikut terhapus dan tidak bisa dikembalikan.${p.yokke_at ? "\n\nData yang sudah diteruskan ke MTI (Dashboard Yokke) tidak ikut terhapus." : ""}`)) return;
  btn.disabled = true; btn.textContent = "Menghapus…";
  try {
    const ds = await sb(`/rest/v1/pengajuan_dok?pengajuan_id=eq.${p.id}&select=path`) || [];
    const paths = ds.map(d => d.path).filter(Boolean);
    if (paths.length) await raw(`/storage/v1/object/pengajuan`, {method:"DELETE", headers:{"Content-Type":"application/json"}, body:JSON.stringify({prefixes:paths})}).catch(() => {});
    await sb("/rest/v1/rpc/pj_hapus_edc", {method:"POST", body:{pid:p.id}});
    T.logAct("hapus pengajuan EDC", `${kodePj(p)} ${p.nama_merchant}`);
    await renderAdm(); const m = $("pjListMsg"); if (m) { m.className = "ob-err ok"; m.textContent = `Pengajuan ${kodePj(p)} dihapus.`; }
  } catch(e){ say("Gagal menghapus: " + errMsg(e)); btn.disabled = false; btn.textContent = "Hapus"; }
}
async function kirimYokke(p, btn, say){
  if (!p || !isRj()) return;
  if (!p.pemeriksa) { say("Pilih pengecek aplikasi dulu sebelum meneruskan ke MTI."); const c = document.querySelector(`[data-cek="${p.id}"]`); if (c) c.focus(); return; }
  const ulang = p.status === 5;
  if (!confirm(ulang ? `Kirim ulang ${kodePj(p)}, ${p.nama_merchant} ke MTI?\n\nData di Pengajuan Aplikasi EDC TBR (Dashboard Yokke) akan diperbarui dengan data terbaru.`
    : `Tandai ${kodePj(p)}, ${p.nama_merchant} sebagai Dokumen sudah ke MTI?\n\nPengecek aplikasi: ${p.pemeriksa}.\nPengajuan diteruskan ke Pengajuan Aplikasi EDC TBR di Dashboard Yokke. Begitu Admin MTI membukanya, status otomatis menjadi Dokumen sedang di cek SQM MTI. Hasil pemeriksaan dokumen akan dikunci.`)) return;
  const old = btn.textContent; btn.disabled = true; btn.textContent = "Meneruskan…";
  try {
    await sb("/rest/v1/rpc/pj_kirim_yokke", {method:"POST", body:{pid:p.id}});
    T.logAct(ulang ? "kirim ulang EDC ke MTI" : "dokumen EDC sudah ke MTI", `${kodePj(p)} ${p.nama_merchant}`);
    await renderAdm();
    const m = $("pjListMsg") || $("pjYkMsg"); if (m) { m.className = "ob-err ok"; m.textContent = `${kodePj(p)} ${ulang ? "dikirim ulang ke MTI" : "sudah ke MTI"}. Status berubah menjadi Dokumen sedang di cek SQM MTI saat Admin MTI membukanya di Dashboard Yokke.`; }
  } catch(e){ say("Gagal mengirim: " + errMsg(e)); btn.disabled = false; btn.textContent = old; }
}
/* ---- Pengajuan Payment Link: Download ZIP ke MTI dan Staging MTI */
const namaZip = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Merchant";
const zipNama = p => `${kodePj(p)} - ${namaZip(p.nama_merchant)} - Payment Link.zip`;
function stageSel(p, id){
  const on = p.produk === "plink" && p.status >= 5;
  return `<select class="pj-cek pj-stsel${p.mti_stage ? "" : on ? " kosong" : ""}" ${id ? `id="${id}"` : `data-stage="${p.id}"`} aria-label="Staging MTI ${esc(p.nama_merchant)}" ${on ? "" : `disabled title="Aktif setelah Dokumen sudah ke MTI"`}>
    <option value="">${on ? "Pilih staging" : "–"}</option>${STAGE.map(([v, n]) => `<option value="${v}" ${+p.mti_stage === v ? "selected" : ""}>${v} - ${esc(n)}</option>`).join("")}</select>`;
}
async function simpanStage(p, sel, say){
  const v = sel.value ? +sel.value : null, old = p.mti_stage || null;
  if (v === old) return;
  sel.disabled = true;
  try { await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{mti_stage:v}});
        p.mti_stage = v; sel.classList.toggle("kosong", !v); T.logAct("staging MTI pengajuan", `${kodePj(p)} ${p.nama_merchant}: ${v ? stageLbl(v) : "dikosongkan"}`);
        say(v ? `Staging ${kodePj(p)}: ${stageLbl(v)}.` : `Staging ${kodePj(p)} dikosongkan.`, true); }
  catch(e){ sel.value = old || ""; say("Gagal menyimpan staging: " + errMsg(e)); }
  sel.disabled = false;
}
async function zipKeMti(p0, btn, say){
  const old = btn.textContent; btn.disabled = true; btn.textContent = "Menyiapkan ZIP…"; say("");
  try {
    const p = await loadOne(p0.id);
    if (!p) throw new Error("Pengajuan tidak ditemukan.");
    const docs = (p.pengajuan_dok || []).filter(d => !d.dihapus_at && d.path);
    if (!docs.length) throw new Error("Tidak ada file dokumen untuk diunduh.");
    await loadLib("jszip");
    const urut = slots(p).flatMap(s => s.choice ? [izinKode(p)].filter(Boolean) : [s.k]);
    const pos = k => { const i = urut.indexOf(k); return i < 0 ? 99 : i; };
    docs.sort((a, b) => pos(a.kode) - pos(b.kode) || a.urut - b.urut);
    const zip = new JSZip(), dir = zip.folder(`${kodePj(p)} - ${namaZip(p.nama_merchant)}`), dipakai = new Set();
    let no = 0, prevKode = null;
    for (const d of docs) {
      if (d.kode !== prevKode) { no++; prevKode = d.kode; }
      btn.textContent = `Mengunduh ${docs.indexOf(d) + 1}/${docs.length}…`;
      const ext = ((d.nama_file || d.path).split(".").pop() || "pdf").toLowerCase().replace(/[^a-z0-9]/g, "") || "pdf";
      const banyak = docs.filter(x => x.kode === d.kode).length > 1;
      let lbl = (LBL[d.kode] || d.kode) + (d.kode === "fds_pg" && p.pg ? ` ${PG[p.pg]}` : "") + (banyak ? ` ${d.urut}` : "");
      let nm = `${String(no).padStart(2, "0")} ${namaZip(lbl).replace(/ \/ /g, " - ")} - ${namaZip(p.nama_merchant)}.${ext}`;
      while (dipakai.has(nm)) nm = nm.replace(/(\.\w+)$/, " (2)$1");
      dipakai.add(nm);
      dir.file(nm, await getFile(d.path));
    }
    btn.textContent = "Membuat ZIP…";
    saveBlob(await zip.generateAsync({type:"blob", compression:"STORE"}), zipNama(p));
    sb("/rest/v1/rpc/pj_log_zip", {method:"POST", body:{pid:p.id}}).catch(() => {});
    T.logAct("download ZIP pengajuan", `${kodePj(p)} ${p.nama_merchant}`);
    if (p.status === 4) {
      btn.textContent = "Mengubah status…";
      await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{status:5, mti_stage:10}});
      adminBadge();
      await renderAdm();
      const m = $("pjListMsg") || $("pjZipMsg"); if (m) { m.className = "ob-err ok"; m.textContent = `ZIP ${kodePj(p)} terunduh. Status menjadi Dokumen sudah ke MTI dengan staging 10 - Doc Reg.`; }
      return;
    }
    say(`ZIP ${kodePj(p)} terunduh (${docs.length} dokumen).`, true);
  } catch(e){ say("Gagal membuat ZIP: " + errMsg(e)); }
  btn.disabled = false; btn.textContent = old;
}
function bindPlink(el){
  const find = id => AD.list.find(x => x.id === +id);
  const say = (t, ok) => { const m = $("pjListMsg"); if (m) { m.className = "ob-err" + (ok ? " ok" : ""); m.textContent = t; } };
  el.querySelectorAll("[data-stage]").forEach(s => s.onchange = () => simpanStage(find(s.dataset.stage), s, say));
  el.querySelectorAll("[data-zip]").forEach(b => b.onclick = () => zipKeMti(find(b.dataset.zip), b, say));
}
const emailTag = p => p.email_status === "terkirim" ? `<span class="pj-mt ok">Terkirim</span><small class="pj-sub">${fD(p.email_at)}</small>`
  : p.email_status === "antri" ? `<span class="pj-mt wait">Dalam antrian</span>` : p.email_status === "gagal" ? `<span class="pj-mt bad">Gagal</span>` : "–";

async function wprSnap(mid){                 // performance WPR dari data dashboard admin (per nama merchant yang memuat MID ini)
  try {
    const W = await T.wpr(), m = String(mid).replace(/^0+/, "");
    const i = (W.mids || []).findIndex(x => String(x).split(" ").includes(m));
    if (i < 0) return {src:"kosong", year:W.year, weeks:W.weeks};
    return {src:"merchant", nmid:W.nmid[i], nm:W.nm[i], c:W.c[i], year:W.year, weeks:W.weeks,
      sv:W.sv.map(a => a[i]), fq:W.fq.map(a => a[i]), fb:W.fb.map(a => a[i]), svy:W.svy[i], fqy:W.fqy[i], fby:W.fby[i]};
  } catch(e){ console.warn(e); return null; }
}

async function drawAdmDetail(el){
  clearTimeout(AD.tm);
  if (!el.querySelector(".pj-hd")) el.innerHTML = `<p class="note">Membuka pengajuan…</p>`;
  let p;
  try {
    p = await loadOne(AD.id);
    if (!p) throw new Error("Pengajuan tidak ditemukan.");
    if (p.status === 1) {                              // dibuka admin: masuk tahap pengecekan
      await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{status:2}});
      p = await loadOne(AD.id); adminBadge();
    }
    const [logs, lg, mti] = await Promise.all([
      sb(`/rest/v1/pengajuan_log?pengajuan_id=eq.${p.id}&select=*&order=at.desc&limit=200`),
      sb(`/rest/v1/pengajuan_log?user_id=eq.${p.user_id}&aksi=eq.login&select=at&order=at.desc&limit=1`),
      sb(`/rest/v1/pengajuan_mti?pengajuan_id=eq.${p.id}&select=*&order=at.desc`)]);
    p._logs = logs || []; p._login = lg && lg[0] ? lg[0].at : null; p._mti = mti || [];
    if (!AD.set || !("email_mti" in AD.set)) AD.set = await loadBeta();
    if (p._mti.some(m => !m.dibaca)) { sb(`/rest/v1/pengajuan_mti?pengajuan_id=eq.${p.id}&dibaca=eq.false`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{dibaca:true}}).then(adminBadge).catch(() => {}); }
  } catch(e){ el.innerHTML = `<button class="head-btn back" id="pjBack">Kembali ke daftar</button><p class="note bad">Gagal membuka: ${esc(e.message)}</p>`; $("pjBack").onclick = () => { AD.id = null; renderAdm(); }; return; }
  AD.cur = p;
  const pr = p.profiles || {}, ed = AD.edits;
  const sl = slots(p), docs = p.pengajuan_dok || [];
  const rows = [];
  sl.forEach((s, i) => {
    if (s.choice) { const k = izinKode(p); rows.push({no:i + 1, l:`Izin usaha: ${k ? LBL[k] : "belum dipilih"}`, d:k && docsOf(p, k)[0], req:1, k, u:0}); return; }
    const ds = docsOf(p, s.k);
    if (s.multi) { if (!ds.length) rows.push({no:i + 1, l:s.l, d:null, req:0, none:1, k:s.k, u:1}); ds.forEach(d => rows.push({no:i + 1, l:`${s.l} ${d.urut}`, d, req:0, k:s.k, u:d.urut})); return; }
    rows.push({no:i + 1, l:s.k === "fds_pg" && p.pg ? `${s.l} (${PG[p.pg]})` : s.l, d:ds[0], req:!s.opt, none:s.opt && !ds[0], k:s.k, u:0});
  });
  const val = d => d.id in ed ? ed[d.id] : {ok:d.ok, reason:d.reason || ""};
  const info = [["Pengaju", `${pr.nama || "–"}${pr.username ? ` (${pr.username})` : ""}`], ["Unit kerja", pr.unit_kerja], ["Login terakhir pengaju", fT(p._login)],
    ["Produk", prodLbl(p)], ["Nama merchant", p.nama_merchant], p.produk === "plink" ? ["No. rekening", p.no_rek] : null,
    p.produk === "plink" ? ["Jenis usaha sesuai NIB", p.jenis_usaha] : null, ["Kode cabang", p.kode_cabang],
    p.produk === "plink" ? ["Payment Gateway", PG[p.pg] || "–"] : null,
    p.produk === "edc" && p.jenis === "perorangan" ? ["Izin usaha", p.izin === "ada" ? "Ada (NIB / SKU)" : p.izin === "tidak" ? "Tidak ada (Bapum)" : "–"] : null,
    ["Dikirim pertama", fT(p.submitted_at)], ["Update terakhir", fT(p.updated_at)], ["Status diubah", `${fT(p.status_at)}${p.reviewer_nama ? ` oleh ${p.reviewer_nama}` : ""}`]].filter(Boolean);
  const locked = p.status === 0 || p.status >= 5;       // setelah dikirim ke MTI, hasil pemeriksaan dikunci
  const tim = "pemeriksa" in ed ? ed.pemeriksa : p.pemeriksa || "";
  const st = AD.set || {};
  el.innerHTML = `
    <div class="pj-top"><button class="head-btn back" id="pjBack">Kembali ke daftar</button></div>
    <div class="panel pj-hd">
      <div class="pj-hd-t"><div><span class="pj-kode">${kodePj(p)}</span><h2>${esc(p.nama_merchant)}</h2><p>${esc(prodLbl(p))}${p.mid ? `, MID <b>${esc(p.mid)}</b>` : ""}</p></div>${statHtml(p.status, p.produk, p)}</div>
      <div class="pj-steps">${stepper(p.status)}<ol class="ob-steplbl">${stepLbl(p).map(x => `<li>${x}</li>`).join("")}</ol></div>
      <dl class="pj-info">${info.map(([a,b]) => `<div><dt>${a}</dt><dd>${esc(b || "–")}</dd></div>`).join("")}</dl>
    </div>
    ${p.status >= 4 ? `<div class="pj-flow${p.produk === "edc" ? " edc" : ""}">
      ${p.produk === "edc" ? `<div class="panel pj-send pj-yk"><div class="panel-head"><h3>Dokumen ke MTI</h3><p>Setelah kelengkapan dan penulisan dokumen sudah dicek, Super Admin menandai Dokumen sudah ke MTI. Pengajuan diteruskan ke Pengajuan Aplikasi EDC TBR di Dashboard Yokke, dan statusnya berubah otomatis saat Admin MTI membukanya.</p></div>
        <dl class="pj-info sm"><div><dt>Pengecek aplikasi</dt><dd>${esc(p.pemeriksa || "Belum dipilih")}</dd></div>
          <div><dt>Ke MTI</dt><dd>${p.yokke_at ? `${fT(p.yokke_at)}${p.yokke_oleh ? `, oleh ${esc(p.yokke_oleh)}` : ""}${p.yokke_n > 1 ? `<small class="pj-sub">Dikirim ${p.yokke_n} kali</small>` : ""}` : "Belum"}</dd></div>
          <div><dt>Cek SQM MTI</dt><dd>${p.sqm_at ? `Dibuka ${fT(p.sqm_at)}${p.sqm_oleh ? `, oleh ${esc(p.sqm_oleh)}` : ""}` : p.status === 5 ? "Menunggu Admin MTI membuka pengajuan" : "–"}</dd></div></dl>
        ${p.status === 6 ? "" : isRj() ? `<button class="btn-sm pri" id="pjYokke">${p.status === 5 ? "Kirim ulang ke MTI" : "Dokumen sudah ke MTI"}</button>` : `<p class="note">Penerusan ke MTI dilakukan Super Admin.</p>`}
        <p class="ob-err" id="pjYkMsg" role="alert"></p>
      </div>` : `<div class="panel pj-send pj-zipp"><div class="panel-head"><h3>Dokumen ke MTI</h3><p>Unduh semua dokumen dalam satu file ZIP dengan nama file yang rapi. Saat pertama diunduh, status otomatis menjadi <b>Dokumen sudah ke MTI</b>.</p></div>
        <dl class="pj-info sm"><div><dt>Isi ZIP</dt><dd>${(p.pengajuan_dok || []).filter(d => !d.dihapus_at).length} dokumen<small class="pj-sub">${esc(zipNama(p))}</small></dd></div>
          <div><dt>Status</dt><dd>${p.status >= 5 ? "Dokumen sudah ke MTI" : "Siap diunduh"}</dd></div></dl>
        ${p.dok_hapus_at ? `<p class="note">File dokumen sudah dihapus setelah MID terbit.</p>` : `<button class="btn-sm pri" id="pjZip">Download ZIP</button>`}
        <p class="ob-err" id="pjZipMsg" role="alert"></p>
      </div>
      <div class="panel pj-stagep"><div class="panel-head"><h3>Staging MTI</h3><p>Pilih tahap pengajuan di MTI. Outbranch melihat tahap ini di aplikasinya.</p></div>
        ${p.status >= 5 ? `<label class="pj-tim"><b>Tahap</b>${stageSel(p, "pjStage")}</label>${p.mti_stage_at ? `<p class="note">Diubah ${esc(p.mti_stage_oleh || "")}, ${fT(p.mti_stage_at)}.</p>` : ""}`
          : `<p class="note">Aktif setelah dokumen diunduh dan status menjadi Dokumen sudah ke MTI.</p>`}
        <p class="ob-err" id="pjStageMsg" role="alert"></p>
      </div>
      <div hidden><div><h3>Kirim dokumen ke MTI</h3><p>Semua dokumen PDF dilampirkan dan dikirim dari tbr.areadenpasar145@gmail.com. Subjek memuat kode ${kodePj(p)} agar balasan MTI tercatat di sini.</p></div>
        <dl class="pj-info sm"><div><dt>Kepada</dt><dd>${esc(st.email_mti || "Belum diatur")}${st.email_cc ? `<small class="pj-sub">cc ${esc(st.email_cc)}</small>` : ""}</dd></div>
          <div><dt>Status email</dt><dd>${p.email_status === "terkirim" ? `Terkirim ${fT(p.email_at)}${p.email_oleh ? `, diminta ${esc(p.email_oleh)}` : ""}${p.email_pesan ? `<small class="pj-sub">${esc(p.email_pesan)}</small>` : ""}`
            : p.email_status === "antri" ? `Dalam antrian pengiriman${p.email_oleh ? ` (diminta ${esc(p.email_oleh)})` : ""}<small class="pj-sub">Biasanya terkirim dalam 1 sampai 2 menit. Halaman ini memperbarui sendiri.</small>`
            : p.email_status === "gagal" ? `<span class="bad">Gagal</span><small class="pj-sub">${esc(p.email_pesan || "")}</small>` : "Belum dikirim"}</dd></div></dl>
        ${!st.email_mti ? `<p class="note">Atur alamat email MTI dulu di daftar pengajuan, bagian <b>Pengaturan email ke MTI</b>.</p>` : ""}
        ${p.dok_hapus_at ? `<p class="note">File dokumen sudah dihapus setelah MID terbit, jadi email tidak bisa dikirim ulang.</p>`
          : `<button class="btn-sm pri" id="pjEmail" ${!st.email_mti || p.email_status === "antri" ? "disabled" : ""}>${p.email_status === "terkirim" ? "Kirim ulang email ke MTI" : p.email_status === "gagal" ? "Coba kirim lagi" : "Kirim dokumen ke MTI via email"}</button>`}
        <p class="ob-err" id="pjEmailMsg" role="alert"></p>
      </div>
      ${p._mti.length ? `<div class="panel pj-mti"><div class="panel-head"><h3>Balasan MTI ${p._mti.length ? `<span class="pj-cnt">${p._mti.length}</span>` : ""}</h3><p>Balasan email dari MTI untuk pengajuan ini, terbaru di atas.</p></div>
        ${p._mti.length ? `<ol class="pj-mti-list">${p._mti.map(m => `<li class="${m.dibaca ? "" : "new"}"><div><b>${esc(m.dari || "MTI")}</b><time>${fT(m.at)}</time></div><p>${esc(m.isi || "")}</p></li>`).join("")}</ol>`
          : ""}
      </div>` : ""}`}
      <div class="panel pj-midp"><div class="panel-head"><h3>MID merchant</h3><p>${p.mid ? `Diisi ${esc(p.mid_oleh || "")}, ${fT(p.mid_at)}.` : "Isi MID setelah merchant aktif. File dokumen akan dihapus dari sistem untuk menghemat penyimpanan; daftar dokumen dan riwayatnya tetap ada."}</p></div>
        <form id="pjMidF" class="pj-midf"><label>MID <input id="pjMid" inputmode="numeric" maxlength="20" autocomplete="off" value="${esc(p.mid || "")}" placeholder="Contoh 71000123456" required pattern="[0-9A-Za-z]{4,20}"></label>
          <button class="btn-sm pri" type="submit">${p.mid ? "Perbarui MID" : "Simpan MID"}</button></form>
        <p class="ob-err" id="pjMidMsg" role="alert"></p>
        ${p.mid ? `<h4 class="pj-h4">Performance WPR (tampil juga di aplikasi Outbranch)</h4>${perfHtml(p)}` : ""}
      </div></div>` : ""}
    <div class="pj-rev${p.dok_hapus_at ? " no-prev" : ""}">
      <div class="panel pj-docs"><div class="panel-head"><h3>Pemeriksaan dokumen</h3><p>${p.dok_hapus_at ? "File dokumen sudah dihapus dari sistem setelah MID terbit. Hasil pemeriksaan tetap tersimpan." : "Pilih Tim Pengecekan, lalu tandai Sesuai atau Kurang untuk setiap dokumen. Bila kurang, tulis keterangannya agar pengaju tahu apa yang harus diperbaiki."}</p></div>
        <label class="pj-tim"><b>Tim Pengecekan</b><select id="pjTim" ${locked ? "disabled" : ""}><option value="">Pilih petugas</option>${TIM.map(n => `<option ${tim === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        ${rows.map((r, ri) => { const d = r.d, v = d ? val(d) : null, rj = d && d.diganti_at && d.uploaded_at <= d.diganti_at, gnt = !rj && d && d.reason_at && d.uploaded_at > d.reason_at;
          const bisaGanti = isRj() && r.k && p.status !== 0 && !p.dok_hapus_at;
          return `<div class="pj-doc ${!d ? "none" : v.ok === true ? "ok" : v.ok === false ? "bad" : ""}" ${d ? `data-d="${d.id}"` : ""}>
            <div class="pj-doc-h"><span class="ob-no">${r.no}</span><b>${esc(r.l)}</b>${r.req ? "" : `<span class="ob-tag opt">Opsional</span>`}${gnt ? `<span class="ob-ds new">Diganti pengaju</span>` : ""}${rj ? `<span class="ob-ds rj" title="${esc(fT(d.diganti_at))}">Dikoreksi ${esc(d.diganti_oleh || "Super Admin")}</span>` : ""}
              ${bisaGanti ? `<button class="btn-sm pj-ganti" data-ganti="${ri}" title="Upload PDF dari Super Admin untuk menggantikan file pengaju">${d ? "Ganti file" : "Upload file"}</button><input type="file" accept="application/pdf,.pdf" hidden data-gin="${ri}">` : ""}</div>
            ${d ? (d.dihapus_at ? `<div class="pj-file gone">${PDF_ICO}<span><b>${esc(d.nama_file || "dokumen.pdf")}</b><small>File dihapus ${fT(d.dihapus_at)}</small></span></div>`
                : `<button class="pj-file" data-prev="${d.id}">${PDF_ICO}<span><b>${esc(d.nama_file || "dokumen.pdf")}</b><small>${fKB(d.ukuran)}, diupload ${fT(d.uploaded_at)}</small></span></button>`)
              + `<div class="pj-ok" role="group" aria-label="Hasil pemeriksaan ${esc(r.l)}">
                <button data-ok="1" class="${v.ok === true ? "on" : ""}" ${locked ? "disabled" : ""}>Sesuai</button><button data-ok="0" class="${v.ok === false ? "on" : ""}" ${locked ? "disabled" : ""}>Kurang</button></div>
              ${locked && !v.reason ? "" : `<textarea rows="2" maxlength="500" placeholder="Keterangan kekurangan dokumen ini" ${locked ? "disabled" : ""}>${esc(v.reason)}</textarea>`}`
            : `<p class="note">${r.none ? "Tidak dilampirkan" : "Belum diupload"}</p>`}
          </div>`; }).join("")}
        <label class="pj-cat"><b>Catatan umum untuk pengaju</b><textarea id="pjCat" rows="3" maxlength="1000" placeholder="Opsional. Mis. dokumen asli dibawa saat verifikasi" ${locked ? "disabled" : ""}>${esc("catatan" in ed ? ed.catatan : p.catatan || "")}</textarea></label>
        <p class="ob-err" id="pjMsg" role="alert"></p>
        ${p.status === 0 ? `<p class="note">Pengajuan ini masih draf dan belum dikirim pengaju.</p>` : locked ? "" : `<div class="pj-acts">
          <button class="btn-sm" id="pjSave">Simpan pemeriksaan</button>
          ${[1,2,4].includes(p.status) ? `<button class="btn-sm warn" data-to="3">Kembalikan ke pengaju</button>` : ""}
          ${[1,2,3].includes(p.status) ? `<button class="btn-sm pri" data-to="4">Dokumen selesai di cek</button>` : ""}
          ${[3,4].includes(p.status) ? `<button class="btn-sm" data-to="2">Ubah ke Aplikasi sedang di Cek</button>` : ""}</div>`}
      </div>
      <div class="panel pj-prev"><div class="pj-prev-h"><b id="pjPrevT">Pratinjau dokumen</b><button class="btn-sm" id="pjPrevTab" disabled>Buka di tab baru</button></div>
        <div class="pj-prev-box"><iframe id="pjFrame" title="Pratinjau dokumen PDF"></iframe><p class="note" id="pjPrevN">${p.dok_hapus_at ? "File dokumen sudah dihapus dari sistem." : "Klik nama file di kiri untuk melihat dokumennya di sini."}</p></div></div>
    </div>
    <div class="panel"><div class="panel-head"><h3>Riwayat pengajuan</h3><p>Waktu dalam WITA.</p></div>
      ${p._logs.length ? `<ol class="ob-tl pj-tl">${p._logs.map(l => `<li class="tl-${esc(l.aksi.replace(/\s/g, "-"))}"><b>${esc(AKSI[l.aksi] || l.aksi)}</b>${l.detail ? `<span>${esc(l.detail)}</span>` : ""}<span class="tl-pj">${esc(l.nama || "")}</span><time>${fT(l.at)}</time></li>`).join("")}</ol>` : `<p class="note">Belum ada riwayat.</p>`}</div>`;
  $("pjBack").onclick = () => { if (dirty() && !confirm("Perubahan pemeriksaan belum disimpan. Tetap kembali?")) return; clearTimeout(AD.tm); AD.id = null; AD.edits = {}; renderAdm(); };
  let prevDoc = null, prevUrl = null;
  el.querySelectorAll("[data-prev]").forEach(b => b.onclick = async () => {
    const d = docs.find(x => x.id === +b.dataset.prev); prevDoc = d;
    el.querySelectorAll(".pj-doc").forEach(x => x.classList.toggle("sel", x.dataset.d === String(d.id)));
    $("pjPrevT").textContent = docRowLbl(rows, d); $("pjPrevN").textContent = "Memuat dokumen…"; $("pjPrevN").hidden = false;
    if (prevUrl) URL.revokeObjectURL(prevUrl);
    prevUrl = await openPdf(d, $("pjFrame")); $("pjPrevN").hidden = !!prevUrl; $("pjPrevTab").disabled = !prevUrl;
    if (matchMedia("(max-width: 1100px)").matches) el.querySelector(".pj-prev").scrollIntoView({behavior:"smooth"});
  });
  $("pjPrevTab").onclick = () => { if (prevUrl) window.open(prevUrl, "_blank"); else if (prevDoc) openPdf(prevDoc); };
  el.querySelectorAll(".pj-doc[data-d]").forEach(box => {
    const id = +box.dataset.d, d = docs.find(x => x.id === id), cur = () => ed[id] || (ed[id] = {ok:d.ok, reason:d.reason || ""});
    box.querySelectorAll("[data-ok]").forEach(b => b.onclick = () => {
      const c = cur(), v = b.dataset.ok === "1"; c.ok = c.ok === v ? null : v;
      box.querySelectorAll("[data-ok]").forEach(x => x.classList.toggle("on", c.ok === (x.dataset.ok === "1")));
      box.classList.toggle("ok", c.ok === true); box.classList.toggle("bad", c.ok === false);
      if (c.ok === false && box.querySelector("textarea")) box.querySelector("textarea").focus();
    });
    const ta = box.querySelector("textarea"); if (ta) ta.oninput = () => { cur().reason = ta.value; };
  });
  $("pjTim").onchange = e => { ed.pemeriksa = e.target.value; };
  el.querySelectorAll("[data-ganti]").forEach(b => b.onclick = () => {
    if (dirty() && !confirm("Ada hasil pemeriksaan yang belum disimpan dan akan hilang setelah file diganti. Lanjutkan?")) return;
    el.querySelector(`[data-gin="${b.dataset.ganti}"]`).click();
  });
  el.querySelectorAll("[data-gin]").forEach(inp => inp.onchange = async () => {
    const r = rows[+inp.dataset.gin], file = inp.files[0]; inp.value = "";
    if (!file) return;
    const m = $("pjMsg"), b = el.querySelector(`[data-ganti="${inp.dataset.gin}"]`);
    const say = (t, ok) => { m.className = "ob-err" + (ok ? " ok" : ""); m.textContent = t; };
    if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) { say("File harus berformat PDF."); return; }
    if (!file.size) { say("File kosong."); return; }
    if (!confirm(`${r.d ? "Ganti" : "Upload"} ${r.l} untuk ${kodePj(p)} dengan file "${file.name}" (${fKB(file.size)})?${r.d ? "\n\nFile dari pengaju akan digantikan dan dokumen ditandai Sesuai." : ""}`)) return;
    b.disabled = true; b.textContent = "Mengupload…"; say("");
    const path = `${p.user_id}/${p.id}/${r.k}${r.u ? "-" + r.u : ""}-raja-${Date.now()}.pdf`;
    try {
      await putFile(path, file.type === "application/pdf" ? file : new Blob([file], {type:"application/pdf"}));
      let lama;
      try { lama = await sb("/rest/v1/rpc/pj_raja_ganti_dok", {method:"POST", body:{pid:p.id, p_kode:r.k, p_urut:r.u, p_path:path, p_nama:file.name, p_ukuran:file.size}}); }
      catch(e){ await delFile(path); throw e; }
      if (lama && typeof lama === "string") await delFile(lama);
      T.logAct("koreksi dokumen pengajuan", `${kodePj(p)} ${r.l}: ${file.name}`);
      AD.edits = {}; await drawAdmDetail(el);
      const m2 = $("pjMsg"); if (m2) { m2.className = "ob-err ok"; m2.textContent = `${r.l} berhasil ${r.d ? "diganti" : "diupload"} oleh Super Admin.`; }
    } catch(e){ say("Gagal mengupload: " + errMsg(e)); b.disabled = false; b.textContent = r.d ? "Ganti file" : "Upload file"; }
  });
  if ($("pjZip")) $("pjZip").onclick = () => zipKeMti(p, $("pjZip"), (t, ok) => { const m = $("pjZipMsg"); if (m) { m.className = "ob-err" + (ok ? " ok" : ""); m.textContent = t; } });
  if ($("pjStage")) $("pjStage").onchange = e => simpanStage(p, e.target, (t, ok) => { const m = $("pjStageMsg"); if (m) { m.className = "ob-err" + (ok ? " ok" : ""); m.textContent = t; } });
  if ($("pjYokke")) $("pjYokke").onclick = () => {
    if (dirty()) { const m = $("pjYkMsg"); m.className = "ob-err"; m.textContent = "Simpan pemeriksaan dokumen dulu, lalu kirim."; return; }
    kirimYokke(p, $("pjYokke"), t => { const m = $("pjYkMsg"); if (m) { m.className = "ob-err"; m.textContent = t; } });
  };
  if ($("pjCat")) $("pjCat").oninput = e => { ed.catatan = e.target.value; };
  if ($("pjSave")) $("pjSave").onclick = () => saveReview(p, null);
  el.querySelectorAll("[data-to]").forEach(b => b.onclick = () => saveReview(p, +b.dataset.to));
  if ($("pjEmail")) $("pjEmail").onclick = async () => {
    const b = $("pjEmail"), m = $("pjEmailMsg");
    const n = docs.filter(d => !d.dihapus_at).length;
    if (!confirm(`Kirim ${n} dokumen PDF pengajuan ${kodePj(p)} ke ${st.email_mti}${st.email_cc ? ` (cc ${st.email_cc})` : ""}?`)) return;
    b.disabled = true; b.textContent = "Mengantrikan…"; m.className = "ob-err"; m.textContent = "";
    try { await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{email_status:"antri"}});
          T.logAct("kirim email MTI", `${kodePj(p)} ${p.nama_merchant}`); await drawAdmDetail(el); }
    catch(e){ m.textContent = "Gagal: " + errMsg(e); b.disabled = false; b.textContent = "Kirim dokumen ke MTI via email"; }
  };
  if ($("pjMidF")) $("pjMidF").onsubmit = async e => {
    e.preventDefault();
    const m = $("pjMidMsg"), mid = $("pjMid").value.trim().toUpperCase(), btn = $("pjMidF").querySelector("button");
    m.className = "ob-err"; m.textContent = "";
    if (!/^[0-9A-Z]{4,20}$/.test(mid)) { m.textContent = "MID hanya huruf dan angka, 4 sampai 20 karakter."; return; }
    if (mid === (p.mid || "")) { m.textContent = "MID tidak berubah."; return; }
    if (!(tim || p.pemeriksa)) { m.textContent = "Pilih Tim Pengecekan dulu di bagian Pemeriksaan dokumen."; $("pjTim").focus(); return; }
    const sisa = docs.filter(d => !d.dihapus_at).length;
    if (!confirm(`Simpan MID ${mid} untuk ${p.nama_merchant}?${sisa ? `\n\n${sisa} file dokumen akan dihapus dari sistem. Daftar dokumen dan riwayat pengajuan tetap tersimpan.` : ""}${p.status < 5 ? "\n\nCatatan: pengajuan ini belum berstatus Dokumen sudah ke MTI." : ""}`)) return;
    btn.disabled = true; btn.textContent = "Menyimpan…";
    try {
      const body = {mid};
      if (!p.pemeriksa && tim) body.pemeriksa = tim;
      const snap = await wprSnap(mid); if (snap) { body.wpr = snap; body.wpr_at = new Date().toISOString(); }
      await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body});
      T.logAct("isi MID pengajuan", `${kodePj(p)} ${p.nama_merchant}: ${mid}`);
      const paths = docs.filter(d => !d.dihapus_at).map(d => d.path);
      if (paths.length) {
        btn.textContent = "Menghapus file dokumen…";
        await raw(`/storage/v1/object/pengajuan`, {method:"DELETE", headers:{"Content-Type":"application/json"}, body:JSON.stringify({prefixes:paths})}).catch(() => {});
        await sb("/rest/v1/rpc/pj_tandai_dihapus", {method:"POST", body:{pid:p.id}}).catch(() => {});
      }
      AD.edits = {}; await drawAdmDetail(el);
      const mm = $("pjMidMsg"); if (mm) { mm.className = "ob-err ok"; mm.textContent = `MID ${mid} tersimpan. Pengajuan selesai.`; }
    } catch(err){ m.textContent = "Gagal menyimpan MID: " + errMsg(err); btn.disabled = false; btn.textContent = p.mid ? "Perbarui MID" : "Simpan MID"; }
  };
  if (p.email_status === "antri") AD.tm = setTimeout(() => { if (AD.id === p.id && T.tab() === "pengajuan" && !dirty()) drawAdmDetail(el); }, 15000);
}
const docRowLbl = (rows, d) => { const r = rows.find(x => x.d && x.d.id === d.id); return r ? `${r.no}. ${r.l}` : d.nama_file; };
function dirty(){
  const p = AD.cur; if (!p) return false;
  return Object.entries(AD.edits).some(([k, v]) => k === "catatan" ? (v || "") !== (p.catatan || "") : k === "pemeriksa" ? (v || "") !== (p.pemeriksa || "")
    : (() => { const d = (p.pengajuan_dok || []).find(x => x.id === +k); return d && (v.ok !== d.ok || (v.reason || "") !== (d.reason || "")); })());
}
async function saveReview(p, to){
  const msg = $("pjMsg"); msg.textContent = ""; msg.className = "ob-err";
  const docs = p.pengajuan_dok || [], ed = AD.edits;
  const fin = d => d.id in ed ? ed[d.id] : {ok:d.ok, reason:d.reason || ""};
  const tim = "pemeriksa" in ed ? ed.pemeriksa : p.pemeriksa || "";
  if (to && to !== 2 && !tim) { msg.textContent = "Pilih Tim Pengecekan dulu."; $("pjTim").focus(); return; }
  const nobr = docs.filter(d => fin(d).ok === false && !fin(d).reason.trim());
  if (nobr.length) { msg.textContent = `Tulis keterangan untuk dokumen yang ditandai Kurang (${nobr.length} dokumen).`; return; }
  const cat = ("catatan" in ed ? ed.catatan : p.catatan || "").trim();
  if (to === 3 && !docs.some(d => fin(d).ok === false) && !cat) { msg.textContent = "Tandai dokumen yang Kurang atau isi catatan umum sebelum mengembalikan pengajuan."; return; }
  if (to === 4) {
    const w = wajib(p), belum = w.filter(k => { const d = docsOf(p, k)[0]; return !d || fin(d).ok !== true; });
    const opsKurang = docs.filter(d => !w.includes(d.kode) && fin(d).ok === false);
    if (belum.length) { msg.textContent = "Semua dokumen wajib harus ditandai Sesuai dulu. Belum: " + belum.map(k => LBL[k] || k).join(", ") + "."; return; }
    if (opsKurang.length) { msg.textContent = "Ada dokumen opsional yang ditandai Kurang. Ubah tandanya atau kembalikan ke pengaju."; return; }
  }
  if (to && !confirm(`Ubah status menjadi "${stx(to, p.produk).n}"?`)) return;
  const btns = document.querySelectorAll("#pjAdm .pj-acts button"); btns.forEach(b => b.disabled = true);
  try {
    let nOk = 0, nKr = 0;
    for (const d of docs) {
      const v = fin(d);
      if (v.ok !== d.ok || (v.reason || "") !== (d.reason || "")) {
        await sb(`/rest/v1/pengajuan_dok?id=eq.${d.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body:{ok:v.ok, reason:v.reason.trim() || null}});
        if (v.ok === true) nOk++; else if (v.ok === false) nKr++;
      }
    }
    const body = {};
    if (cat !== (p.catatan || "")) body.catatan = cat || null;
    if (tim !== (p.pemeriksa || "")) body.pemeriksa = tim || null;
    if (to) body.status = to;
    if (Object.keys(body).length) await sb(`/rest/v1/pengajuan?id=eq.${p.id}`, {method:"PATCH", headers:{Prefer:"return=minimal"}, body});
    if (nOk || nKr) await logPj("periksa", `${nOk} sesuai, ${nKr} kurang${tim ? `, Tim Pengecekan ${tim}` : ""}`, p.id);
    T.logAct(to ? "ubah status pengajuan" : "periksa pengajuan", `${kodePj(p)} ${p.nama_merchant}${to ? ": " + STAT[to].n : ""}`);
    AD.edits = {};
    await drawAdmDetail($("pjAdm"));
    const m = $("pjMsg"); if (m) { m.className = "ob-err ok"; m.textContent = to ? `Status diubah menjadi ${STAT[to].n}.` : "Pemeriksaan tersimpan."; }
    adminBadge();
  } catch(e){ msg.textContent = "Gagal menyimpan: " + errMsg(e); btns.forEach(b => b.disabled = false); }
}

window.PJ = {onStart, onLogin, renderOb, renderAdm, renderQris, renderQrisAdd, qrReady, qrSection, qrKey};
})();
