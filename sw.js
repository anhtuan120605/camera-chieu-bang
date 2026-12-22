// Service Worker cho "Camera chiếu bảng".
// Cho phép mở app offline sau lần tải đầu tiên.
// Chiến lược: stale-while-revalidate — trả bản đã lưu ngay (nhanh, chạy được khi mất mạng),
// đồng thời tải ngầm bản mới về để lần mở sau tự cập nhật.
const CACHE = 'teachcam-v1';
const ASSETS = ['./', 'index.html', 'huongdan.html', 'manifest.json'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(cache =>
      cache.match(req).then(cached => {
        const network = fetch(req).then(res => {
          if (res && res.status === 200) cache.put(req, res.clone());
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    )
  );
});
