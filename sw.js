const SHELL_CACHE = 'quran-shell-v1';
const FONT_CACHE = 'quran-fonts-v1';
const LIB_CACHE = 'quran-library-v1';
const AUDIO_CACHE = 'quran-audio-v1';

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './pwa-bridge.js',
  './icon.svg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(c => c.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  const keep = new Set([SHELL_CACHE, FONT_CACHE, LIB_CACHE, AUDIO_CACHE]);
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => !keep.has(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && (res.status === 200 || res.type === 'opaque')) {
    cache.put(req, res.clone()).catch(() => {});
  }
  return res;
}

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res && res.status === 200) cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    const hit = await cache.match(req);
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  if (url.hostname.includes('script.google.com') || url.hostname.includes('script.googleusercontent.com')) {
    return;
  }

  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
    event.respondWith(cacheFirst(req, FONT_CACHE));
    return;
  }

  if (url.hostname.includes('cdn.jsdelivr.net') || url.hostname.includes('api.alquran.cloud')) {
    event.respondWith(cacheFirst(req, LIB_CACHE));
    return;
  }

  if (url.hostname.includes('everyayah.com')) {
    if (req.headers.has('range')) return;
    event.respondWith(cacheFirst(req, AUDIO_CACHE));
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(req, SHELL_CACHE));
  }
});
