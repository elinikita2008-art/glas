/* ============================================================
   charts.js — графики на чистом SVG (без внешних библиотек):
   bar — вертикальные, hbar — горизонтальные, line — динамика,
   donut — структура, spark — миниатюра, heat — календарь активности.
   Все функции возвращают строку SVG, легко печатать.
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  var PALETTE = ['#0b3a5b', '#0f5a80', '#1178a6', '#0f9d76', '#4fb58c', '#c47f17', '#c0392b', '#5b3aa8', '#2b6cb0', '#8298a8'];
  var C = {};
  C.color = function (i) { return PALETTE[(i || 0) % PALETTE.length]; };

  function svgWrap(w, h, inner, cls) {
    /* width:100% + height:auto: график масштабируется, но никогда не распирает узкий экран */
    return '<svg class="chart ' + (cls || '') + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid meet"' +
      ' style="width:100%;height:auto;max-width:100%;display:block;overflow:hidden" role="img">' + inner + '</svg>';
  }
  function txt(x, y, s, o) {
    o = o || {};
    return '<text x="' + x + '" y="' + y + '" font-size="' + (o.size || 11) + '" fill="' + (o.fill || '#4a5f70') +
      '" text-anchor="' + (o.anchor || 'middle') + '"' + (o.weight ? ' font-weight="' + o.weight + '"' : '') + '>' + U.esc(s) + '</text>';
  }

  /** столбчатая: data = [{label, value, color?}] */
  C.bar = function (data, o) {
    o = o || {};
    var W = o.width || 560, H = o.height || 190, pad = 26, bottom = 34;
    var max = Math.max(1, Math.max.apply(null, data.map(function (d) { return d.value; })));
    var bw = (W - pad) / Math.max(1, data.length);
    var inner = '';
    for (var g = 0; g <= 4; g++) {
      var y = bottom + (H - bottom - 14) * (g / 4), v = Math.round(max * (1 - g / 4));
      inner += '<line x1="' + pad * 0.4 + '" y1="' + y + '" x2="' + W + '" y2="' + y + '" stroke="#e6edf2"/>' +
        (g % 2 ? '' : txt(pad * 0.1, y + 3, v, { anchor: 'start', size: 9 }));
    }
    data.forEach(function (d, i) {
      var h = (H - bottom - 14) * (d.value / max), x = pad * 0.4 + i * bw + bw * 0.13, y = H - bottom + (bottom - 14) - h;
      inner += '<rect x="' + x + '" y="' + y + '" width="' + (bw * 0.74) + '" height="' + Math.max(1, h) + '" rx="4" fill="' + (d.color || C.color(i)) + '"><title>' + U.esc(d.label) + ': ' + d.value + '</title></rect>';
      inner += txt(x + bw * 0.37, y - 4, d.value, { size: 10, weight: 600, fill: '#0d1b26' });
      var lab = String(d.label).length > 11 ? String(d.label).slice(0, 10) + '…' : d.label;
      inner += '<text x="' + (x + bw * 0.37) + '" y="' + (H - 8) + '" font-size="9.5" fill="#4a5f70" text-anchor="end" transform="rotate(-25 ' + (x + bw * 0.37) + ' ' + (H - 8) + ')">' + U.esc(lab) + '</text>';
    });
    return svgWrap(W, H, inner);
  };

  /** горизонтальные полосы (рейтинги подразделений/тем) */
  C.hbar = function (data, o) {
    o = o || {};
    var W = o.width || 560, rowH = o.rowH || 26, padL = o.labelWidth || 150;
    var H = rowH * data.length + 10;
    var max = Math.max(1, Math.max.apply(null, data.map(function (d) { return d.value; })));
    var inner = '';
    data.forEach(function (d, i) {
      var y = 6 + i * rowH, w = (W - padL - 54) * (d.value / max);
      inner += txt(6, y + 15, String(d.label).length > 26 ? String(d.label).slice(0, 25) + '…' : d.label, { anchor: 'start', size: 11 });
      inner += '<rect x="' + padL + '" y="' + (y + 4) + '" width="' + (W - padL - 54) + '" height="16" rx="8" fill="#eef3f7"/>';
      inner += '<rect x="' + padL + '" y="' + (y + 4) + '" width="' + Math.max(4, w) + '" height="16" rx="8" fill="' + (d.color || C.color(i)) + '"><title>' + U.esc(d.label) + ': ' + d.value + '</title></rect>';
      inner += txt(W - 46, y + 16, d.text !== undefined ? d.text : d.value, { anchor: 'start', size: 11, weight: 700, fill: '#0d1b26' });
    });
    return svgWrap(W, H, inner);
  };

  /** линия/площадь: data = [{label, value}] */
  C.line = function (data, o) {
    o = o || {};
    var W = o.width || 560, H = o.height || 200, pad = 30, bottom = 28;
    var max = Math.max(1, Math.max.apply(null, data.map(function (d) { return d.value; })));
    var stepX = data.length > 1 ? (W - pad - 10) / (data.length - 1) : 0;
    var pts = data.map(function (d, i) { return [pad + i * stepX, H - bottom - (H - bottom - 16) * (d.value / max)]; });
    var path = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    var area = path + ' L' + pts[pts.length - 1][0] + ' ' + (H - bottom) + ' L' + pts[0][0] + ' ' + (H - bottom) + ' Z';
    var inner = '';
    for (var g = 0; g <= 3; g++) {
      var y = H - bottom - (H - bottom - 16) * (g / 3);
      inner += '<line x1="' + pad + '" y1="' + y + '" x2="' + (W - 6) + '" y2="' + y + '" stroke="#e6edf2"/>' + txt(4, y + 3, Math.round(max * g / 3), { anchor: 'start', size: 9 });
    }
    inner += '<path d="' + area + '" fill="' + (o.color || '#0f5a80') + '" opacity=".10"/>';
    inner += '<path d="' + path + '" fill="none" stroke="' + (o.color || '#0f5a80') + '" stroke-width="2.5" stroke-linejoin="round"/>';
    pts.forEach(function (p, i) {
      inner += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.4" fill="#fff" stroke="' + (o.color || '#0f5a80') + '" stroke-width="2"><title>' + U.esc(data[i].label) + ': ' + data[i].value + '</title></circle>';
      inner += txt(p[0], p[1] - 8, data[i].value, { size: 9.5, weight: 600, fill: '#0d1b26' });
      inner += txt(p[0], H - 10, data[i].label, { size: 9 });
    });
    return svgWrap(W, H, inner);
  };

  /** donut: data=[{label,value}] */
  C.donut = function (data, o) {
    o = o || {};
    var W = o.width || 300, H = o.height || 200, r = 62, cx = H / 2 + 16, cy = H / 2, sw = 26;
    var total = data.reduce(function (s, d) { return s + d.value; }, 0) || 1;
    var acc = 0, inner = '';
    var circ = 2 * Math.PI * r;
    inner += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#eef3f7" stroke-width="' + sw + '"/>';
    data.forEach(function (d, i) {
      var frac = d.value / total, dash = frac * circ;
      inner += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + (d.color || C.color(i)) +
        '" stroke-width="' + sw + '" stroke-dasharray="' + dash.toFixed(2) + ' ' + (circ - dash).toFixed(2) +
        '" stroke-dashoffset="' + (-acc * circ).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"><title>' + U.esc(d.label) + ': ' + d.value + '</title></circle>';
      acc += frac;
    });
    inner += txt(cx, cy - 2, total, { size: 22, weight: 800, fill: '#0d1b26' }) + txt(cx, cy + 14, o.cap || 'всего', { size: 10 });
    var lx = cx + r + 26, ly = 24;
    data.slice(0, o.legend || 8).forEach(function (d, i) {
      inner += '<rect x="' + lx + '" y="' + (ly - 8) + '" width="9" height="9" rx="2" fill="' + (d.color || C.color(i)) + '"/>' +
        txt(lx + 14, ly, d.label.length > 22 ? d.label.slice(0, 21) + '…' : d.label, { anchor: 'start', size: 10.5 }) +
        txt(W - 4, ly, d.value + ' (' + Math.round(100 * d.value / total) + '%)', { anchor: 'end', size: 10, fill: '#0d1b26', weight: 600 });
      ly += 17;
    });
    return svgWrap(W, Math.max(H, ly + 6), inner);
  };

  /** миниатюра в строке таблицы */
  C.spark = function (values, o) {
    o = o || {};
    var W = o.width || 90, H = o.height || 26, max = Math.max.apply(null, values.concat([1]));
    var stepX = values.length > 1 ? W / (values.length - 1) : W;
    var path = values.map(function (v, i) { return (i ? 'L' : 'M') + (i * stepX).toFixed(1) + ' ' + (H - 2 - (H - 4) * (v / max)).toFixed(1); }).join(' ');
    return '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '"><path d="' + path + '" fill="none" stroke="' + (o.color || '#0f9d76') + '" stroke-width="1.8"/></svg>';
  };

  /** тепловая сетка: дни недели x недели (активность обращений) */
  C.heat = function (cells, o) {
    o = o || {};
    var cols = o.cols || 7, cell = o.cell || 15, gap = 3;
    var max = Math.max(1, Math.max.apply(null, cells.map(function (c) { return c.value; }).concat([1])));
    var rows = Math.ceil(cells.length / cols);
    var inner = '';
    cells.forEach(function (c, i) {
      var x = (i % cols) * (cell + gap), y = Math.floor(i / cols) * (cell + gap);
      var a = c.value ? 0.12 + 0.88 * (c.value / max) : 0.05;
      inner += '<rect x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '" rx="3" fill="' + (c.value ? 'rgba(15,157,118,' + a.toFixed(2) + ')' : '#eef3f7') + '"><title>' + U.esc(c.label) + ': ' + c.value + '</title></rect>';
    });
    return '<svg width="' + (cols * (cell + gap)) + '" height="' + (rows * (cell + gap)) + '" viewBox="0 0 ' + (cols * (cell + gap)) + ' ' + (rows * (cell + gap)) + '">' + inner + '</svg>';
  };

  /** кольцевой индикатор срока (HTML + SVG, используется в списках) */
  C.ring = function (ratio, stateKey, label) {
    var r = 16, circ = 2 * Math.PI * r, dash = circ * U.clamp(ratio, 0, 1);
    var col = stateKey === 'over' || stateKey === 'today' ? 'var(--danger)' : stateKey === 'soon' ? 'var(--warn)' : stateKey === 'done' ? 'var(--accent)' : 'var(--brand-2)';
    return '<span class="ring ' + (stateKey === 'over' || stateKey === 'today' ? 'over' : stateKey === 'soon' ? 'soon' : 'ok') + '" title="Осталось: ' + U.esc(label) + '">' +
      '<svg width="40" height="40" viewBox="0 0 40 40"><circle class="bg" cx="20" cy="20" r="' + r + '"/>' +
      '<circle cx="20" cy="20" r="' + r + '" stroke="' + col + '" stroke-dasharray="' + dash.toFixed(1) + ' ' + (circ - dash).toFixed(1) + '" stroke-linecap="round"/></svg>' +
      '<i>' + U.esc(String(label === null || label === undefined ? '' : label).replace(' дн.', '')) + '</i></span>';
  };

  U.Chart = C;
})(window.G);
