// Aplikasi Android (PWA) khusus Outbranch & Branch Manager.
// Di browser biasa tidak ada yang berubah. Pembatasan peran hanya berlaku
// saat dashboard dibuka sebagai aplikasi yang terpasang.
(function(){
  if ("serviceWorker" in navigator) {
    addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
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
