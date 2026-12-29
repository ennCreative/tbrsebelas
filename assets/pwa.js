// Aplikasi Android (PWA) khusus Outbranch & Branch Manager.
// Di browser biasa tidak ada yang berubah. Pembatasan peran hanya berlaku
// saat dashboard dibuka sebagai aplikasi yang terpasang.
(function(){
  if ("serviceWorker" in navigator) {
    addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
  // Saran "pasang di layar utama": tombol Pasang (Android/Chrome) atau petunjuk singkat (iPhone/iPad dan browser lain)
  let bip = null;
  const standalone = () => { try { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; } catch(e){ return false; } };
  const iOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const tutup = () => { try { return !!localStorage.getItem("tbr-pwa-x"); } catch(e){ return false; } };
  const PETUNJUK = iOS ? "Di Safari, ketuk tombol Bagikan (kotak dengan panah ke atas), lalu pilih Tambah ke Layar Utama."
    : "Buka menu browser (titik tiga), lalu pilih Tambahkan ke layar utama atau Instal aplikasi.";
  function hint(){
    const h = document.getElementById("pwaHint"); if (!h) return;
    h.hidden = standalone() || tutup();
    const go = document.getElementById("pwaHintGo"), x = document.getElementById("pwaHintX");
    if (go && !go._w) { go._w = 1; go.onclick = () => ajak(document.getElementById("pwaHintT")); }
    if (x && !x._w) { x._w = 1; x.onclick = () => { try { localStorage.setItem("tbr-pwa-x", "1"); } catch(e){} h.hidden = true; }; }
  }
  function ajak(txt){
    if (bip) { const e = bip; bip = null; e.prompt(); (e.userChoice || Promise.resolve()).then(c => { if (c && c.outcome === "accepted") { try { localStorage.setItem("tbr-pwa-x", "1"); } catch(_){} hint(); } }); return; }
    const t = txt || document.querySelector("#obxPwa span");
    if (t) t.textContent = PETUNJUK; else alert(PETUNJUK);
  }
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); bip = e; hint(); });
  addEventListener("appinstalled", () => { try { localStorage.setItem("tbr-pwa-x", "1"); } catch(e){} hint(); const c = document.getElementById("obxPwa"); if (c) c.remove(); });
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", hint); else hint();
  window.TBR_PWA = {ajak, hint};
  let app = false;
  try {
    app = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true
      || new URLSearchParams(location.search).get("app") === "ob";
  } catch(e){}
  if (!app) return;
  document.documentElement.classList.add("pwa-app");
  const BOLEH = ["outbranch", "bm"];
  function tolak(){
    if (document.getElementById("pwaGate")) return;
    const d = document.createElement("div");
    d.id = "pwaGate";
    d.setAttribute("role", "alertdialog");
    d.setAttribute("aria-labelledby", "pwaGateT");
    d.style.cssText = "position:fixed;inset:0;z-index:99999;background:#0F2138;color:#F4F6F9;display:flex;align-items:center;justify-content:center;padding:28px;box-sizing:border-box;text-align:center;font-family:'Plus Jakarta Sans',system-ui,sans-serif";
    d.innerHTML = '<div style="max-width:360px"><p id="pwaGateT" style="font-size:22px;font-weight:800;margin:0 0 10px">Aplikasi ini khusus Outbranch &amp; Branch Manager</p>'
      + '<p style="margin:0 0 22px;line-height:1.5;color:#C9D3DF">Akun Anda tetap bisa dipakai lewat browser di <b style="color:#F5B800">enncreative.github.io/tbrsebelas</b>.</p>'
      + '<button type="button" id="pwaGateOut" style="font:inherit;font-weight:700;border:0;border-radius:12px;padding:12px 24px;min-height:44px;background:#F5B800;color:#0F2138">Keluar</button></div>';
    document.body.appendChild(d);
    document.getElementById("pwaGateOut").onclick = () => {
      const b = document.getElementById("logoutBtn");
      if (b) b.click();
      d.remove();
    };
  }
  function pasang(){
    const PJ = window.PJ;
    if (!PJ || PJ._pwa) return !!PJ;
    const asli = PJ.onStart;
    PJ.onStart = function(){
      const r = asli && asli.apply(this, arguments);
      try { const u = window.TBR && window.TBR.user(); if (u && !BOLEH.includes(u.role)) tolak(); } catch(e){}
      return r;
    };
    PJ._pwa = 1;
    return true;
  }
  if (!pasang()) addEventListener("DOMContentLoaded", pasang);
})();
