/* 파크골프 채점표 — 가벼운 오프라인 대비 서비스 워커
 * 전략: 네트워크 우선(network-first). 온라인이면 항상 새 파일을 받아 쓰고
 *       (그래서 업데이트가 바로 반영됨), 성공한 응답만 캐시에 복사해 둔다.
 *       네트워크가 끊겼을 때만 캐시로 응답한다.
 * 앱의 화면·버튼·저장 로직과는 무관하게 HTTP 응답에만 관여한다. */
const CACHE = 'pg-scorecard-sw-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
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

  event.respondWith((async () => {
    try {
      const res = await fetch(req);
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
