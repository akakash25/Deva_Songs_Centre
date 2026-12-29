/* Deva's Favorite Song Center — Service Worker (PWA + Offline Audio Vault) */

const SHELL_CACHE = 'deva-songs-shell-v9';
const AUDIO_CACHE = 'deva-songs-offline-audio-v1';

const SHELL_ASSETS = [
  './',
  './index.html',
  './css/styles.css?v=9',
  './js/tanglish.js?v=9',
  './js/songs.js?v=9',
  './js/app.js?v=9',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== SHELL_CACHE && k !== AUDIO_CACHE)
          .map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

async function serveCachedAudioWithRange(request, cachedResponse) {
  const rangeHeader = request.headers.get('range');
  if (!rangeHeader) return cachedResponse;

  const buf = await cachedResponse.arrayBuffer();
  const total = buf.byteLength;
  const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
  if (!match) return cachedResponse;

  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
  if (start >= total || start > end) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${total}` }
    });
  }

  return new Response(buf.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': cachedResponse.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes'
    }
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Audio files: serve from Offline Audio Vault if downloaded (with Range support!)
  if (url.pathname.includes('/music/') && /\.(mp3|mpeg|m4a|wav|ogg)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const audioCache = await caches.open(AUDIO_CACHE);
      const cached = await audioCache.match(url.href) || await audioCache.match(url.pathname);
      if (cached) {
        return serveCachedAudioWithRange(req, cached);
      }
      return fetch(req);
    })());
    return;
  }

  // App shell (same-origin): network-first so updates arrive immediately, cache fallback when offline
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.ok) {
          const shellCache = await caches.open(SHELL_CACHE);
          shellCache.put(req, netRes.clone());
        }
        return netRes;
      } catch {
        const shellCache = await caches.open(SHELL_CACHE);
        return (await shellCache.match(req)) || (await shellCache.match('./index.html'));
      }
    })());
  }
});
