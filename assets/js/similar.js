/* ============================================================
   similar.js — поиск похожих обращений: выявление дублей,
   коллективных и «горячих точек» (один адрес/тема — много сигналов).
   Метод: нормализация -> символьные шинглы (n=4) + жаккар,
   плюс токен-жейкард; итог — средневзвешенная близость.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  var C = {};

  C.norm = function (t) { return U.NLP.normalize(t).replace(/\s+/g, ''); };
  C.shingles = function (t, n) {
    n = n || 4;
    var s = C.norm(t), set = {};
    if (s.length <= n) { set[s] = 1; return set; }
    for (var i = 0; i + n <= s.length; i++) set[s.slice(i, i + n)] = 1;
    return set;
  };
  C.keys = function (o) { return Object.keys(o); };
  C.jaccard = function (a, b) {
    var ka = C.keys(a), kb = C.keys(b);
    if (!ka.length || !kb.length) return 0;
    var inter = 0;
    (ka.length < kb.length ? ka : kb).forEach(function (k) { if (a[k] && b[k]) inter++; });
    return inter / (ka.length + kb.length - inter);
  };
  C.tokenJaccard = function (a, b) {
    var A = {}, B = {};
    U.NLP.tokens(a).forEach(function (w) { A[w] = 1; });
    U.NLP.tokens(b).forEach(function (w) { B[w] = 1; });
    return C.jaccard(A, B);
  };

  /** близость двух текстов 0..1 */
  C.score = function (t1, t2) {
    var j = C.jaccard(C.shingles(t1), C.shingles(t2));
    var tj = C.tokenJaccard(t1, t2);
    return Math.round((j * 0.6 + tj * 0.4) * 1000) / 1000;
  };

  /** топ похожих обращений к тексту (кроме самого себя) */
  C.find = function (text, excludeId, limit) {
    var all = U.Model.appeals();
    var sh = C.shingles(text);
    var out = [];
    all.forEach(function (a) {
      if (a.id === excludeId) return;
      var j = C.jaccard(sh, C.shingles(a.text || ''));
      var t = C.tokenJaccard(text, a.text || '');
      var s = Math.round((j * 0.6 + t * 0.4) * 1000) / 1000;
      if (s > 0.18) out.push({ id: a.id, regNo: a.regNo, score: s, name: a.fullName, topic: M.categoryName(a.category), date: a.incomingDate });
    });
    return out.sort(function (x, y) { return y.score - x.score; }).slice(0, limit || 5);
  };
  function M_categoryName(id) { return U.Model.category(id).name; }
  var M = { categoryName: M_categoryName };

  /** объединённые группы (коллективные обращения), группа = id + состав */
  C.clusters = function (threshold) {
    threshold = threshold || U.Model.state.settings.dupThreshold;
    var all = U.Model.appeals(), parent = {};
    all.forEach(function (a) { parent[a.id] = a.id; });
    function find(x) { while (parent[x] !== x) x = parent[x]; return x; }
    function union(a1, b1) { parent[find(a1)] = find(b1); }
    var cache = all.map(function (a) { return { a: a, sh: C.shingles(a.text || '') }; });
    for (var i = 0; i < cache.length; i++) {
      for (var j = i + 1; j < cache.length; j++) {
        if (cache[i].a.category !== cache[j].a.category) continue;
        var sp = C.jaccard(cache[i].sh, cache[j].sh), st = C.tokenJaccard(cache[i].a.text, cache[j].a.text);
        if ((sp * 0.6 + st * 0.4) >= threshold) union(cache[i].a.id, cache[j].a.id);
      }
    }
    var groups = {};
    cache.forEach(function (c) { var root = find(c.a.id); (groups[root] = groups[root] || []).push(c.a); });
    return Object.keys(groups).filter(function (k) { return groups[k].length > 1; })
      .map(function (k) {
        var g = groups[k];
        return { root: k, size: g.length, ids: g.map(function (a) { return a.id; }),
                 reg: g.map(function (a) { return a.regNo; }), category: g[0].category,
                 address: g[0].address, dates: g.map(function (a) { return a.incomingDate; }).sort() };
      }).sort(function (a, b) { return b.size - a.size; });
  };

  /** горячие точки: addresses x category */
  C.hotspots = function (top) {
    var map = {};
    U.Model.appeals().forEach(function (a) {
      var key = (a.settlement || a.address || '—').toLowerCase().replace(/[^0-9a-zа-я]+/gi, ' ').trim().split(' ')[0];
      if (!key || key.length < 3) key = 'не указан';
      var k = key + '|' + a.category;
      map[k] = map[k] || { place: key.toUpperCase ? key.charAt(0).toUpperCase() + key.slice(1) : key, category: a.category, n: 0, ids: [] };
      map[k].n++; map[k].ids.push(a.id);
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.n - a.n; }).slice(0, top || 6);
  };

  U.Sim = C;
})(window.G);
