/* ============================================================
   classifier.js — автоматическая обработка текста обращения:
   • NLP.normalize / tokenize — нормализация (без внешних библиотек)
   • stemming-lite (подстрока-ствол) + вес ключевых слов + биграммы-фразы
   • IDF-взвешивание: редкие темы весят больше общих слов
   • NLP.classify(text) -> топ тем с уверенностью
   • NLP.priority(text, meta) -> приоритет по信号ам риска
   • NLP.extract(text)    -> ФИО, телефон, email, адрес, дата, тип заявителя
   • NLP.digest(text)     -> краткое содержание (2 предложения)
   ============================================================ */
window.G = window.G || {};
(function (U) {
  'use strict';
  var N = {};
  var STOP = ('и в во не что он на я с со как а все она это ему теперь туда здесь где ещё ' +
    'для мы к у ли бы которые их мне нас как вас своих его или быть если так когда ' +
    'прошу очень же вот вы у меня мне над об под без до при от всего далее').split(/\s+/);

  N.normalize = function (text) {
    return String(text || '').toLowerCase().replace(/ё/g, 'е')
      .replace(/[\u0401]/g, 'е')
      .replace(/[^a-zа-я0-9%]+/gi, ' ').replace(/\s+/g, ' ').trim();
  };
  N.tokens = function (text) { return N.normalize(text).split(' ').filter(function (t) { return t.length > 1 && STOP.indexOf(t) < 0; }); };

  /* индекс: ствол -> список тем (для idf) */
  var DF = {};
  (function buildDf() {
    U.DICT.CATEGORIES.forEach(function (c) {
      var seen = {};
      c.kw.forEach(function (k) { if (!seen[k]) { seen[k] = 1; DF[k] = (DF[k] || 0) + 1; } });
    });
  })();
  function idf(k) {
    var n = U.DICT.CATEGORIES.length, df = DF[k] || 1;
    return Math.log((n + 1) / (df + 1)) + 1;
  }

  /** главная тема + топ-3 с уверенностью */
  N.classify = function (text, opts) {
    opts = opts || {};
    var norm = N.normalize(text);
    var tokens = norm.split(' ').filter(Boolean);
    var bigrams = [];
    for (var i = 0; i < tokens.length - 1; i++) bigrams.push(tokens[i] + ' ' + tokens[i + 1]);
    var joined = ' ' + norm + ' ';

    var results = U.DICT.CATEGORIES.map(function (c) {
      var score = 0, hits = [];
      c.kw.forEach(function (k) {
        var stem = normKey(k), found = 0;
        if (!stem) return;
        /* \b неприменим к кириллице: ищем ствол как подстроку слова */
        if (stem.length >= 3) {
          var re = new RegExp(esc(stem), 'g');
          found = (norm.match(re) || []).length;
        } else {
          found = tokens.filter(function (t) { return t === stem || t.indexOf(stem) === 0; }).length;
        }
        if (found) {
          score += (1 + Math.log(Math.min(found, 6))) * idf(stem) * (c.w || 1);
          hits.push({ kw: stem, n: found });
        }
      });
      (c.ph || []).forEach(function (p) {
        if (joined.indexOf(' ' + normKey(p)) >= 0) { score += 3.4 * (c.w || 1); hits.push({ kw: p, phrase: true }); }
      });
      return { id: c.id, name: c.name, dept: c.dept, score: score, hits: hits };
    }).sort(function (a, b) { return b.score - a.score; });

    var sum = results.reduce(function (s, r) { return s + r.score; }, 0);
    var real = results.filter(function (r) { return r.id !== 'other'; });
    var realMax = real.length ? real[0].score : 0;
    results.forEach(function (r) { r.confidence = sum > 0 ? r.score / sum : 0; });
    var top = results[0];
    var other = results.filter(function (r) { return r.id === 'other'; })[0];
    /* если ни одна содержательная тема не набрала веса — считаем обращение неопределённым
       и сознательно занижаем достоверность: оператор должен выбрать тему вручную */
    var unclear = realMax < 1.2;
    if (unclear) {
      top = { id: 'other', name: 'Требует ручной проверки', dept: 'office', score: realMax, confidence: 0.12, hits: [] };
    } else if (top.id === 'other' && other && top.score < 0.9) {
      top = other;
    }
    return {
      main: { id: top.id, name: top.name, dept: top.dept, confidence: Math.round(top.confidence * 100) / 100 },
      top3: results.slice(0, 3).map(function (r) { return { id: r.id, name: r.name, confidence: Math.round(top.confidence > 0 ? (r.score / (results[0].score || 1)) * top.confidence * 100 : 0) / 100 }; }),
      words: top.hits ? top.hits.slice(0, 8).map(function (h) { return h.kw; }) : [],
      alt: results.slice(0, 5).map(function (r) { return { id: r.id, name: r.name, score: Math.round(r.score * 10) / 10 }; }),
      score: Math.round(top.score * 10) / 10,
      unclear: unclear,
      confident: !unclear && top.score > (opts.minScore || 0.9) && top.confidence >= (opts.minConf || (U.Model && U.Model.state && U.Model.state.settings ? U.Model.state.settings.classifyThreshold : 0.18))
    };
  }

  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  /** базовая нормализация ключа словаря: нижний регистр, ё→е, только буквы/цифры */
  function normKey(s) {
    return String(s || '').toLowerCase().replace(/\u0401/g, 'е').replace(/[^0-9a-zа-я]+/gi, ' ').replace(/\s+/g, ' ').trim();
  }

  /** приоритет: сигналы социального риска + тон обращения + повторяемость */
  N.priority = function (text, meta) {
    meta = meta || {};
    var norm = N.normalize(text);
    var score = 0, reasons = [];
    U.DICT.TRIGGERS.forEach(function (t) {
      if (norm.indexOf(t[0].toLowerCase()) >= 0) { score += t[1]; reasons.push(t[0]); }
    });
    var bangs = (String(text).match(/!{2,}|\?{2,}/g) || []).length;
    if (bangs) { score += Math.min(8, bangs * 4); reasons.push('эмоциональный тон'); }
    var caps = (String(text).match(/\b[А-ЯЁ]{4,}\b/g) || []).length;
    if (caps >= 2) { score += 6; reasons.push('акцентное написание'); }
    if (meta.repeatCount > 1) { score += Math.min(25, meta.repeatCount * 8); reasons.push('повторных: ' + meta.repeatCount); }
    if (meta.collective) { score += 18; reasons.push('коллективное'); }
    if (meta.elected || /депутат|прокурор|губернатор|обращение главы/i.test(String(text))) { score += 20; reasons.push('контроль надзорных органов'); }
    if (meta.urgent || /срочно|немедленно|незамедлительно/i.test(String(text))) { score += 12; reasons.push('требует срочности'); }
    var label = score >= 42 ? 'Критический' : score >= 24 ? 'Высокий' : score >= 12 ? 'Обычный' : 'Низкий';
    return { label: label, score: score, reasons: uniq(reasons).slice(0, 6) };
  };

  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  /** извлечение реквизитов из свободного текста */
  N.extract = function (text) {
    var s = String(text || '');
    var out = {};
    var fio = s.match(/[А-ЯЁ][а-яё]{2,25}(?:\s+[А-ЯЁ][а-яё]{1,25}){1,2}/);
    if (fio && !/^(ООО|ОАО|АО|ЗАО|ПАО|МУП|ГБУ|МБОУ|ИП)$/.test(fio[0].split(' ')[0])) out.fullName = U.fixFio(fio[0]);
    var ph = s.match(/(?:\+?[78]|[78][\s(-])?\d[\d\s()-]{8,15}\d/);
    if (ph) {
      var digits = ph[0].replace(/\D/g, '');
      if (digits.length >= 10) out.phone = U.maskPhone(digits.slice(-11));
    }
    var em = s.match(/[\w.+-]+@[\w-]+\.[a-zA-Zа-яА-Я]{2,}/);
    if (em) out.email = em[0];
    var addr = s.match(/(?:г\.|ст-?ца|ст\.|х\.|п\.|пос\.)?\s?[А-ЯЁ][а-яё]{2,20}\s*(?:,|в)?\s*(?:ул\.?|переул\.?|пер\.?|пр-кт|б-р|шоссе|наб\.?)\s?[А-ЯЁ][а-яё0-9-]{1,30}(?:\s?[№,]?\s?\d{1,4}[а-яё]?)?/);
    if (!addr) addr = s.match(/(?:ул\.?|переул\.?|пер\.?|б-р|шоссе)\s?[А-ЯЁ][а-яё0-9-]{1,30}(?:\s?\d{1,4}[а-яё]?)/);
    if (addr) out.address = addr[0].replace(/\s+/g, ' ').trim();
    var town = U.DICT.SETTLEMENTS.filter(function (t) { return s.toLowerCase().indexOf(String(t).toLowerCase().slice(0, 5)) >= 0; });
    if (town.length) out.settlement = town[0];
    var dt = s.match(/\b\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}\b/);
    if (dt) out.dateMention = dt[0];
    if (/(ООО|ОАО|ПАО|ЗАО|\bАО\b|ИП|товарищество|МУП|МУНИЦИПАЛЬН|ГБУ|МБОУ|ООО\s*«)/i.test(s)) {
      out.personType = 'legal';
      out.org = (s.match(/(ООО|ОАО|ПАО|ЗАО|ИП|МУП|МБОУ|ГБУ)\s*[«"']?[^»"'\n]{2,40}/i) || [''])[0].trim();
    }
    else out.personType = 'fiz';
    if (/коллектив|жители|подписантов|жильцов|собрание|от имени/i.test(s)) out.collective = true;
    if (/ранее обращ|уже писал|повторно|второй раз|i уже обра|не получал ответ/i.test(s)) out.repeat = true;
    if (/аноним|без подписи|не указываю/i.test(s) && !out.fullName) out.anonymous = true;
    var nPeople = s.match(/(\d{2,4})\s*(?:жител|человек|подпис|сотрудник)/i);
    if (nPeople) out.peopleCount = parseInt(nPeople[1], 10);
    return out;
  };

  /** краткое содержание: 2 самых «весомых» предложения */
  N.digest = function (text, maxSentences) {
    var sents = String(text || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter(function (x) { return x.length > 25; });
    if (!sents.length) return String(text || '').slice(0, 180);
    var words = {};
    N.tokens(text).forEach(function (w) { words[w] = (words[w] || 0) + 1; });
    var scored = sents.map(function (s, i) {
      var t = N.tokens(s);
      var v = t.reduce(function (a, w) { return a + (words[w] || 0); }, 0) / Math.max(4, t.length);
      return { s: s, v: v + (i === 0 ? 0.4 : 0) - i * 0.02, i: i };
    }).sort(function (a, b) { return b.v - a.v; });
    var take = scored.slice(0, maxSentences || 2).sort(function (a, b) { return a.i - b.i; }).map(function (x) { return x.s.trim(); });
    return take.join(' ');
  };

  /** тональность: тревожно/возмущённо/нейтрально (для аналитики соцнапряжённости) */
  N.tone = function (text) {
    var t = String(text || '');
    var neg = (t.match(/не могу|не получ|игнор|без толку|наглост|терпение|возмущ|прошу вмешаться|скандал|обман/gi) || []).length;
    var alarm = (t.match(/боюсь|страшно|угроз|авар|обвал|опасн/gi) || []).length;
    var polite = (t.match(/прошу|будьте добры|заранее благодар|уважаем/gi) || []).length;
    if (alarm >= 2) return { id: 'alarm', name: 'Тревожное', idx: 2 };
    if (neg >= 2) return { id: 'angry', name: 'Возмущённое', idx: 2 };
    if (polite >= 1 && neg + alarm === 0) return { id: 'calm', name: 'Деловое', idx: 0 };
    return { id: 'neutral', name: 'Нейтральное', idx: 1 };
  };

  U.NLP = N;
})(window.G);
