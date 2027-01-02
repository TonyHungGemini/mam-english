const CACHE = 'mam-v13';
const KEEP = new Set([CACHE, 'mam-tts-v1', 'mam-piper-v1']);
const VENDOR_DIR = new URL('./tts/piper/', self.location.href).pathname;
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './js/text.js',
  './js/content.js',
  './js/talks.data.js',
  './js/store.js',
  './js/ai.js',
  './js/speech.js',
  './js/tts.js',
  './js/azure.js',
  './js/edgeclips.data.js',
  './js/reminder.js',
  './js/piper-voices.js',
  './js/piper.js',
  './js/piper.worker.js',
  './js/icons.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Clip Edge TTS đóng gói sẵn: app tự lưu vào cache giọng đọc (mam-tts-v1) nên không cache thêm ở đây.
  if (url.pathname.includes('/audio/edge/')) return;

  // Engine giọng miễn phí (wasm, dữ liệu espeak): cache-first để mở tức thì và dùng offline.
  if (url.pathname.startsWith(VENDOR_DIR)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return res;
          })
      )
    );
    return;
  }

  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))
      )
  );
});
