// 電波がないときも画面を開けるようにする仕組み
// ・最初に開いた時点で画面（index.html）を端末に保存する
// ・電波があれば最新の画面を取りに行き、なければ保存した画面を出す
const CACHE = 'timing-v3';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', './index.html'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(self.clients.claim());   // 開いているページをすぐにこの仕組みの管理下に入れる
});

self.addEventListener('fetch', e => {
  if (new URL(e.request.url).origin !== location.origin) return;   // GASへの通信は対象外
  e.respondWith(
    fetch(e.request)
      .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
