// Service worker aplikasi TBR (PWA).
// Tidak menyimpan cache apa pun: semua permintaan diteruskan ke jaringan apa adanya,
// jadi web dan data tetap selalu versi terbaru. Hanya saat membuka halaman tanpa
// koneksi internet, ditampilkan pesan offline sederhana.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
const OFFLINE = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tidak ada koneksi</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0F2138;color:#F4F6F9;font-family:system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box">
<div><p style="font-size:22px;font-weight:800;margin:0 0 8px">Tidak ada koneksi internet</p>
<p style="margin:0 0 20px;color:#C9D3DF">Periksa data seluler atau Wi-Fi, lalu coba lagi.</p>
<button onclick="location.reload()" style="font:inherit;font-weight:700;border:0;border-radius:12px;padding:12px 22px;background:#F5B800;color:#0F2138">Coba lagi</button></div></body></html>`;
self.addEventListener("fetch", e => {
  if (e.request.mode !== "navigate") return;            // aset & data: tidak disentuh
  e.respondWith(fetch(e.request).catch(() =>
    new Response(OFFLINE, {headers: {"Content-Type": "text/html; charset=utf-8"}})));
});
// ketuk notifikasi "QR sudah siap": buka atau fokus aplikasi
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({type: "window", includeUncontrolled: true}).then(cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    return c ? c.focus() : self.clients.openWindow(url);
  }));
});
