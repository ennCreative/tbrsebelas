/* Motion — angka berjalan (count-up) untuk angka besar di kartu/KPI di semua menu.
 * Grafik dianimasikan di charts.js dan style.css. Mati otomatis bila perangkat meminta "reduce motion". */
(function(){
"use strict";
const calm = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
const DUR = 1250, MIN_PX = 17;
// awalan opsional (Rp, +, -, ▲, ▼), angka format Indonesia (1.234.567,89), akhiran pendek tanpa angka (%, M, Jt, rb, T, MID, merchant ...)
const RX = /^(\s*(?:Rp\.?\s?|[+\-−▲▼]\s?)?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(\s*(?:%|[A-Za-z]{1,9}\.?(?:\s[A-Za-z]{1,9})?)?\s*)$/;
const MONTH = /^\s*(jan|feb|mar|apr|mei|jun|jul|agu|agt|sep|okt|nov|des|dec|w)\b/i;
const busy = new WeakSet(), seen = new Map();
const ease = k => 1 - Math.pow(1 - k, 3);

function keyOf(el){
  const host = el.closest("[id]"), cls = el.className && typeof el.className === "string" ? el.className : el.tagName;
  let ord = 0;
  if (host) { const list = host.getElementsByClassName(String(cls).split(/\s+/)[0] || "_"); for (let i = 0; i < list.length; i++) if (list[i] === el) { ord = i; break; } }
  return (host ? host.id : "") + "|" + cls + "|" + ord;
}
function fmt(v, dec, grp){
  return v.toLocaleString("id-ID", {minimumFractionDigits:dec, maximumFractionDigits:dec, useGrouping:grp});
}
function run(el){
  if (busy.has(el) || el.children.length || el.closest("#scPodium,[data-nomv],input,textarea,select,option,table,.mc-tip,script,style")) return;
  const txt = el.textContent; if (!txt || txt.length > 26) return;
  const m = RX.exec(txt); if (!m) return;
  if (m[4] && MONTH.test(m[4])) return;
  const fs = parseFloat(getComputedStyle(el).fontSize) || 0; if (fs < MIN_PX) return;
  const grp = m[2].includes("."), dec = m[3] ? m[3].length : 0;
  const end = parseFloat(m[2].replace(/\./g, "") + (dec ? "." + m[3] : ""));
  if (!isFinite(end)) return;
  const key = keyOf(el), prev = seen.get(key), now = performance.now();
  seen.set(key, {v:end, t:now});
  let from = 0;
  if (prev){ if (prev.v === end && now - prev.t < 60000) return; if (prev.v !== end) from = prev.v; }
  if (from === end || end === 0 && !prev) return;
  const pre = m[1], suf = m[4] || "";
  busy.add(el);
  const w = el.getBoundingClientRect().width; el.style.minWidth = el.style.minWidth || (w ? w + "px" : "");   // lebar tetap, tidak goyang
  el.style.fontVariantNumeric = "tabular-nums";
  const dur = DUR * (from ? .75 : 1);
  let t0 = null;
  const step = t => {
    if (!el.isConnected) { busy.delete(el); return; }
    t0 ??= t; const k = Math.min(1, (t - t0) / dur), v = from + (end - from) * ease(k);
    el.textContent = pre + fmt(k < 1 ? (dec ? v : Math.round(v)) : end, dec, grp) + suf;
    if (k < 1) requestAnimationFrame(step);
    else { el.textContent = txt; setTimeout(() => { busy.delete(el); el.style.minWidth = ""; }, 0); }
  };
  el.textContent = pre + fmt(from, dec, grp) + suf;
  requestAnimationFrame(step);
}
function scan(root){
  if (root.nodeType === 3) { root.parentElement && run(root.parentElement); return; }
  if (root.nodeType !== 1) return;
  if (!root.children.length) { run(root); return; }
  const it = root.querySelectorAll("b,strong,span,div,p,h1,h2,h3,h4,em,i,output,dd");
  for (let i = 0; i < it.length && i < 4000; i++) if (!it[i].children.length) run(it[i]);
}
let q = new Set(), raf = 0;
function flush(){ raf = 0; const list = [...q]; q.clear(); if (calm()) return; for (const n of list) if (n.isConnected !== false) scan(n); }
const mo = new MutationObserver(recs => {
  for (const r of recs){
    if (r.type === "characterData") { r.target.parentElement && !busy.has(r.target.parentElement) && q.add(r.target.parentElement); continue; }
    if (busy.has(r.target)) continue;
    for (const n of r.addedNodes) q.add(n);
  }
  if (q.size && !raf) raf = requestAnimationFrame(flush);
});
/* respons klik untuk semua tombol: memantul + riak cahaya dari titik sentuh */
const PRESS = "button,.btn,[role=button],a.btn-sm,.lv-pill,summary";
document.addEventListener("pointerdown", e => {
  if (calm() || e.button > 0) return;
  const b = e.target.closest && e.target.closest(PRESS); if (!b || b.disabled || b.closest(".wc-hit,.mc-tip")) return;
  b.classList.remove("mv-press"); void b.offsetWidth; b.classList.add("mv-press");
  b.addEventListener("animationend", function f(ev){ if (ev.target === b && ev.animationName === "mvPress"){ b.classList.remove("mv-press"); b.removeEventListener("animationend", f); } });
  const cs = getComputedStyle(b), r = b.getBoundingClientRect();
  if (r.width < 24 || r.height < 18 || cs.display === "inline") return;
  const restore = [];
  if (cs.position === "static"){ b.style.position = "relative"; restore.push("position"); }
  if (cs.overflow === "visible"){ b.style.overflow = "hidden"; restore.push("overflow"); }
  const d = Math.hypot(r.width, r.height) * 2, s = document.createElement("span");
  s.className = "mv-ripple"; s.setAttribute("aria-hidden", "true");
  s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left}px;top:${e.clientY - r.top}px`;
  b.appendChild(s);
  setTimeout(() => { s.remove(); restore.forEach(k => b.style[k] = ""); }, 620);
}, {passive:true});
function start(){ mo.observe(document.body, {childList:true, subtree:true, characterData:true}); if (!calm()) scan(document.body); }
document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
