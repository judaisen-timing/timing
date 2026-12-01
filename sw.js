// 電波がないときも画面を開けるようにする仕組み
// 電波があれば最新の画面を取りに行き、なければ前回保存した画面を出す
self.addEventListener('fetch', e => {
  if (new URL(e.request.url).origin !== location.origin) return;   // GASへの通信は対象外
  e.respondWith(
    fetch(e.request)
      .then(res => { const copy = res.clone(); caches.open('timing').then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
