/* 計測アプリ v2 共通部分（スタート・ゴール両方で使う） */
(function () {
  var CFG = window.APP_CONFIG;
  var K = { REC: 'ski_v2_records', LIST: 'ski_v2_list', TIMER: 'ski_v2_timer', KEY: 'ski_v2_key' };

  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var App = {
    run: 1, list: [], listTime: null, onUpdate: null, syncing: false,

    init: function (onUpdate) {
      App.onUpdate = onUpdate;
      var cached = load(K.LIST, null);
      if (cached) { App.run = cached.run; App.list = cached.list; App.listTime = cached.time; }
      // URLの ?timer=2 があれば端末に記憶
      var m = location.search.match(/timer=([123])/);
      if (m) save(K.TIMER, Number(m[1]));
      window.addEventListener('online', function () { App.refresh(); App.sync(); App.render(); });
      window.addEventListener('offline', App.render);
      App.render();
      App.refresh();
      App.sync();
      setInterval(function () { if (navigator.onLine) { App.sync(); App.refresh(); } }, 20000);
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
    },

    timer: function () { return load(K.TIMER, 1); },
    setTimer: function (t) { save(K.TIMER, Number(t)); App.render(); },

    key: function () {
      var k = load(K.KEY, '');
      if (!k) { k = prompt('合言葉を入力してください（主務から聞いてください）') || ''; if (k) save(K.KEY, k); }
      return k;
    },
    resetKey: function () { save(K.KEY, ''); },

    records: function () { return load(K.REC, []); },
    saveRecords: function (r) { save(K.REC, r); },

    now: function () {
      var d = new Date(), p = function (n, w) { return String(n).padStart(w || 2, '0'); };
      return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + '.' + p(d.getMilliseconds(), 3);
    },

    /** 記録を端末に保存して送信。type: start|goal|status */
    add: function (type, bib, value) {
      var recs = App.records();
      var rec = { id: Date.now() + '_' + Math.random().toString(36).slice(2, 7), run: App.run, type: type,
                  timer: App.timer(), bib: String(bib), value: value, ts: new Date().toISOString(), synced: false, error: '' };
      recs.push(rec);
      App.saveRecords(recs);
      App.render();
      App.sync();
      return rec;
    },

    /** この端末の記録で、選手リストの値を上書きした「見え方」を返す */
    view: function () {
      var map = {};
      App.list.forEach(function (p) { map[p.bib] = JSON.parse(JSON.stringify(p)); });
      App.records().forEach(function (r) {
        if (r.run !== App.run || !map[r.bib]) return;
        var p = map[r.bib];
        if (r.type === 'status') p.status = r.value;
        else if (r.type === 'start') p.s[r.timer - 1] = r.value;
        else p.g[r.timer - 1] = r.value;
      });
      return App.list.map(function (p) { return map[p.bib]; });
    },

    refresh: function () {
      if (!navigator.onLine) return;
      fetch(CFG.API_URL + '?action=list&key=' + encodeURIComponent(App.key()))
        .then(function (r) { return r.json(); })
        .then(App.applyServer)
        .catch(function () {});
    },

    applyServer: function (res) {
      if (!res) return;
      if (res.auth === false) { App.resetKey(); App.error('合言葉が違います。ページを開き直して入力し直してください。'); return; }
      if (!res.ok) { App.error('サーバー：' + res.message); return; }
      var changed = App.listTime && res.run !== App.run;
      App.run = res.run; App.list = res.list; App.listTime = Date.now();
      save(K.LIST, { run: App.run, list: App.list, time: App.listTime });
      if (changed) alert('計測中の本目が「' + App.run + '本目」に切り替わりました。');
      App.render();
    },

    sync: function () {
      if (App.syncing || !navigator.onLine) return;
      var recs = App.records().filter(function (r) { return !r.synced; });
      if (!recs.length) return;
      App.syncing = true; App.render();
      fetch(CFG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ key: App.key(), records: recs.map(function (r) {
          return { id: r.id, run: r.run, type: r.type, timer: r.timer, bib: r.bib, value: r.value }; }) })
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res.auth === false) { App.applyServer(res); return; }
          if (!res.ok) { App.error('送信できませんでした：' + res.message); return; }
          var all = App.records();
          res.results.forEach(function (x) {
            all.forEach(function (r) {
              if (r.id !== x.id) return;
              if (x.ok) { r.synced = true; r.error = ''; } else { r.error = x.message; }
            });
          });
          // エラーになった記録は、もう一度送っても同じなので送信待ちから外す（画面に赤で残す）
          all.forEach(function (r) { if (r.error) r.synced = true; });
          App.saveRecords(all);
          App.applyServer(res);
        })
        .catch(function () {})
        .finally(function () { App.syncing = false; App.render(); });
    },

    error: function (msg) {
      var el = document.getElementById('alert');
      if (el) { el.className = 'alert err'; el.textContent = msg; }
    },

    exportCSV: function () {
      var recs = App.records();
      if (!recs.length) { alert('この端末に記録はありません。'); return; }
      var csv = '﻿記録ID,本目,種別,タイマー,Bib,値,記録日時,送信,エラー\n' + recs.map(function (r) {
        return [r.id, r.run, r.type, r.timer, r.bib, r.value, r.ts, r.synced && !r.error ? '済' : '未', r.error].join(',');
      }).join('\n');
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = 'timing_backup_' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '') + '.csv';
      document.body.appendChild(a); a.click(); a.remove();
    },

    render: function () {
      var recs = App.records();
      var pending = recs.filter(function (r) { return !r.synced; }).length;
      var errs = recs.filter(function (r) { return r.error && r.run === App.run; });
      var set = function (id, f) { var el = document.getElementById(id); if (el) f(el); };
      set('net', function (el) { el.className = navigator.onLine ? 'on' : 'off'; el.textContent = navigator.onLine ? '● オンライン' : '● オフライン'; });
      set('pending', function (el) { el.textContent = App.syncing ? '送信中…' : '未送信 ' + pending + '件'; });
      set('runBadge', function (el) { el.textContent = App.run + '本目'; el.className = 'run' + (App.run === 2 ? ' r2' : ''); });
      set('timerSel', function (el) { el.value = String(App.timer()); });
      set('alert', function (el) {
        if (el.dataset.locked) return;
        if (errs.length) {
          el.className = 'alert err';
          el.textContent = '送信できなかった記録 ' + errs.length + '件：' + errs.slice(-3).map(function (r) {
            return 'Bib ' + r.bib + '（' + r.error + '）'; }).join('、') + '　→ 主務に連絡してください';
        } else if (!App.list.length) {
          el.className = 'alert warn';
          el.textContent = '選手リストがまだ読み込まれていません。電波のある場所で開いてください。';
        } else { el.className = 'alert'; el.textContent = ''; }
      });
      if (App.onUpdate) App.onUpdate();
    }
  };

  /* 確認ダイアログ */
  App.confirm = function (title, text, onOk) {
    var m = document.getElementById('modal');
    document.getElementById('mTitle').textContent = title;
    document.getElementById('mText').textContent = text;
    m.style.display = 'flex';
    document.getElementById('mOk').onclick = function () { m.style.display = 'none'; onOk(); };
    document.getElementById('mCancel').onclick = function () { m.style.display = 'none'; };
  };

  App.label = function (p, k) {
    if (p.status) return p.status;
    return k === 's' ? (p.s[App.timer() - 1] || '未') : (p.g[App.timer() - 1] || '未');
  };

  window.App = App;
})();
