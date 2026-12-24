// まなびのテラスの入口のサービスワーカー（2026-10-17）。通知を受けて出すだけ。
//  画面（入口と app.html）は端末にしまい、開いた瞬間に出す（2026-12-24）。出しながら裏で新しいものを確かめ、
//  変わっていたら次に開いたとき（10分以上離れて戻ったときも）に入れ替わる。⚠ 課題・点数はここにはしまわない。
//  ⚠ おかしな画面が残ったときは V を上げて push する（しまったものを全部捨てる。sw.js 自身はブラウザが毎回確かめる）。
//  ⚠ ここは公開リポジトリに載る。秘密も個人情報も書かない。
//  届く中身（push-worker が暗号化して送る）：{ title, body, go?, tag?, who?, at?, actions? }
//    go … 開くタブ（week / minna / quiz / kakomon / inbox …）。入口が中の画面へ渡す。
//    who … 講師へ：どの生徒の知らせか（ログインID）。at … 画面のどこへ飛ぶか（短い JSON の文字）。
//    actions … 講師へ：通知に「👀 くわしく」「💬 ひとこと」のボタンを出す（Android・PC。iPhone は出ない＝押すと知らせの画面）。
'use strict';

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.map(function (k) { return k.indexOf('manabi-') === 0 && k !== V ? caches.delete(k) : null; }));
  }).then(function () { return self.clients.claim(); }));
});

var V = 'manabi-1';
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url), base = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || u.origin !== base.origin) return;
  var name = u.pathname.slice(base.pathname.length);
  if (u.pathname.indexOf(base.pathname) !== 0 || ['', 'index.html', 'app.html'].indexOf(name) < 0) return;
  if (u.searchParams.get('r')) return;           // 「もう一度読み込む」は、しまったものを使わない
  var key = base.href + (name || 'index.html');
  e.respondWith(caches.open(V).then(function (c) {
    return c.match(key).then(function (hit) {
      var fresh = fetch(key, { cache: 'no-cache' }).then(function (r) {
        if (!r.ok || r.redirected) return r;
        var tag = function (x) { return x && (x.headers.get('etag') || x.headers.get('last-modified')); };
        var changed = hit && tag(hit) !== tag(r);
        return c.put(key, r.clone()).then(function () {
          if (changed) self.clients.matchAll({ type: 'window' }).then(function (l) { l.forEach(function (w) { w.postMessage({ mt: 'newer' }); }); });
          return r;
        });
      });
      if (!hit) return fresh;
      e.waitUntil(fresh.catch(function () {}));
      return hit;
    });
  }));
});

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  var title = String(d.title || 'まなびのテラス').slice(0, 80);
  var who = /^[A-Za-z0-9._-]{1,40}$/.test(d.who || '') ? d.who : '';
  var opt = {
    body: String(d.body || '').slice(0, 600),
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: d.tag ? String(d.tag).slice(0, 40) : undefined,
    renotify: !!d.tag,
    data: { go: /^[A-Za-z]{1,20}$/.test(d.go || '') ? d.go : '', who: who,
            at: typeof d.at === 'string' ? d.at.slice(0, 300) : '' },
  };
  if (d.actions && who) opt.actions = [{ action: 'see', title: '👀 くわしく' }, { action: 'reply', title: '💬 ひとこと' }];
  e.waitUntil(self.registration.showNotification(title, opt));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var nd = e.notification.data || {};
  // ボタン：くわしく＝その子の画面のその課題へ／ひとこと＝知らせの画面でひとことの欄を開く
  var m = { mt: 'go', go: nd.go || '', who: nd.who || '', at: nd.at || '' };
  if (e.action === 'see') m.go = 'see';
  else if (e.action === 'reply') { m.go = 'inbox'; m.reply = 1; }
  var q = m.go ? 'go=' + m.go + (m.who ? '&who=' + encodeURIComponent(m.who) : '') +
                 (m.at ? '&at=' + encodeURIComponent(m.at) : '') + (m.reply ? '&reply=1' : '') : '';
  var url = new URL('./' + (q ? '#' + q : ''), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(self.registration.scope) === 0 && 'focus' in c) {
        if (m.go) c.postMessage(m);
        return c.focus();
      }
    }
    return self.clients.openWindow(url);
  }));
});
