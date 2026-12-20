/* ============================================================
   storage.js — слой хранения. IndexedDB как основной движок,
   localStorage как резервный. Синхронный доступ к состоянию
   даёт модуль model.js, сюда обращаемся только при загрузке/сохранении.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  var DB_NAME = 'glas_db', STORE = 'state', KEY = 'snapshot', LS_KEY = 'glas:state:v1';

  var S = { engine: 'localStorage', available: false };

  function idb() { return window.indexedDB ? true : false; }

  S.init = function () {
    if (!idb()) { S.engine = 'localStorage (резерв)'; return Promise.resolve(S); }
    return new Promise(function (resolve) {
      try {
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function () {
          if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
        };
        req.onsuccess = function () { S.db = req.result; S.engine = 'IndexedDB'; S.available = true; resolve(S); };
        req.onerror = function () { S.engine = 'localStorage (резерв)'; resolve(S); };
        setTimeout(function () { if (!S.available) { S.engine = 'localStorage (резерв)'; resolve(S); } }, 1500);
      } catch (e) { S.engine = 'localStorage (резерв)'; resolve(S); }
    });
  };

  S.load = function () {
    if (S.db) {
      return new Promise(function (resolve) {
        try {
          var tx = S.db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
          tx.onsuccess = function () {
            if (tx.result) { U.ls.set(LS_KEY + ':mirror', { savedAt: tx.result.savedAt }); resolve(tx.result.data); }
            else resolve(null);
          };
          tx.onerror = function () { resolve(U.ls.get(LS_KEY, null)); };
        } catch (e) { resolve(null); }
      });
    }
    return Promise.resolve(U.ls.get(LS_KEY, null));
  };

  S.save = function (data) {
    var stamp = new Date().toISOString();
    U.ls.set(LS_KEY, data);
    if (!S.db) return Promise.resolve(false);
    return new Promise(function (resolve) {
      try {
        var tx = S.db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put({ key: KEY, savedAt: stamp, data: data }, KEY);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      } catch (e) { resolve(false); }
    });
  };

  S.wipe = function () {
    U.ls.del(LS_KEY);
    if (S.db) { try { S.db.transaction(STORE, 'readwrite').objectStore(STORE).delete(KEY); } catch (e) {} }
    return Promise.resolve(true);
  };

  U.Store = S;
})(window.G);
