/* 파크골프 채점표 — 서비스 워커 (v4)
 * 전략: 네트워크 우선(network-first). 온라인이면 항상 새 파일을 받아 쓰고,
 *       성공한 응답만 캐시에 복사해 둔다. 네트워크가 끊겼을 때만 캐시로 응답한다.
 * v2: HTML·앱 파일은 HTTP 캐시까지 건너뛰고(cache: 'no-store') 받아 늘 최신 배포를 쓴다.
 *     캐시 이름을 올려 예전 캐시(pg-scorecard-sw-v1)는 활성화 때 지운다.
 *     (v1 도 network-first 였지만, 회선이 불안정하면 옛 캐시로 폴백될 수 있어 no-store 로 보강했다.)
 * v3: v61 배포에 맞춰 캐시 이름을 올려 예전 v2 캐시를 활성화 때 지운다(전략 동일).
 * v4: v62 배포(2026-12-30 대회 일정·스크린 매장 갱신)에 맞춰 캐시 이름을 올려 예전 v3 캐시를 활성화 때 지운다(전략 동일). */
const CACHE = 'pg-scorecard-sw-v4';
const FRESH_NAMES = ['index.html', 'sw.js', 'manifest.json', 'privacy.html'];

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    try { self.skipWaiting(); } catch (e) {}
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE && k.startsWith('pg-scorecard-sw-')).map((k) => caches.delete(k)));
    } catch (e) {}
    try { await self.clients.claim(); } catch (e) {}
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 범위 요청(range)은 캐시하지 않고 그대로 통과시켜 소리 재생이 끊기지 않게 한다.
  if (req.headers.has('range')) return;

  // 파일 이름으로 요청된 html·sw·manifest 는 HTTP 캐시까지 건너뛰고 새로 받는다.
  const isFresh = req.mode === 'navigate' || FRESH_NAMES.some((n) => url.pathname.endsWith('/' + n));

  event.respondWith((async () => {
    try {
      const res = isFresh && !url.search
        ? await fetch(req.url, { cache: 'no-store', credentials: 'same-origin' })
        : await fetch(req);
      try {
        if (res && res.ok && res.type === 'basic') {
          const cache = await caches.open(CACHE);
          cache.put(req, res.clone()).catch(() => {});
        }
      } catch (e) {}
      return res;
    } catch (e) {
      try {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const shell = await caches.match(new URL('./index.html', self.registration.scope).href);
          if (shell) return shell;
        }
      } catch (e2) {}
      throw e;
    }
  })());
});
