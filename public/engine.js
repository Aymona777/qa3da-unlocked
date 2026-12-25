/* قعدة — game engine. Pure logic, no DOM, no network.
 * Browser: window.Q3Engine   Node: require('./engine.js')
 * Adds: difficulty levels (1 easy / 2 medium / 3 hard) with point values 100/200/300,
 * prebuilt options, true/false questions, emoji questions, per-category adaptive capacity.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Q3Engine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var BASE_POINTS = 100;
  var POINTS = { 1: 100, 2: 200, 3: 300 };
  var LEVELS = { 1: { ar: 'سهل', en: 'Easy' }, 2: { ar: 'متوسط', en: 'Medium' }, 3: { ar: 'صعب', en: 'Hard' } };

  var POWERUPS = {
    double: { id: 'double', name: 'دابل',   icon: '×2', timing: 'pre',  desc: 'ضعف نقط السؤال لو جاوبت صح' },
    rayeh:  { id: 'rayeh',  name: 'ريّح',   icon: '🙅', timing: 'pre',  desc: 'امنع الفريق التاني يسرق سؤالك' },
    harami: { id: 'harami', name: 'حرامي',  icon: '🥷', timing: 'post', desc: 'اسرق سؤال خصمك — لو غلطت النقط تروح ليه' },
    etdal3: { id: 'etdal3', name: 'أتدلع',  icon: '✌️', timing: 'post', desc: 'إجابتين بدل إجابة' },
    ranna:  { id: 'ranna',  name: 'رنة',    icon: '📞', timing: 'post', desc: 'كلم صاحبك 30 ثانية زيادة' },
    bomb:   { id: 'bomb',   name: 'بومب',   icon: '💣', timing: 'post', desc: 'ارمي السؤال للفريق التاني — لو غلط ينقص' }
  };
  var POWERUP_IDS = Object.keys(POWERUPS);
  var TEAM_COLORS = ['#25bcec', '#ff8a5c', '#8bd17c', '#c792ea'];
  var TEAM_NAMES_DEFAULT = ['الفريق الأزرق', 'الفريق الأحمر', 'الفريق الأخضر', 'الفريق البنفسجي'];

  /* Difficulty bands per category. Unlisted categories default to medium. */
  var EASY_BAND = { general: 1, geography: 1, disney: 1, cartoon: 1, 'emoji-rebus': 1, akel: 1, lahgat: 1, masr: 1, 'kora-masr': 1, 'aflam-masr': 1, 'aghani-masr': 1, sports: 1, friends: 1, 'squid-game': 1, 'money-heist': 1, 'the-office': 1, vikings: 1, turkish: 1 };
  var HARD_BAND = { history: 3, science: 3, tech: 3, riddles: 3, cars: 3, dark: 3, arcane: 3, sherlock: 3, 'prison-break': 3, 'breaking-bad': 3, 'death-note': 3, aot: 3, 'star-wars': 3, got: 3, 'peaky-blinders': 3, 'stranger-things': 3 };

  function hashStr(s) {
    var h = 2166136261;
    s = String(s);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function rngFrom(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rnd) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function isNumericAnswer(q) {
    if (!q) return false;
    if (q.y) return true;
    return /^[\d\u0660-\u0669.,\s]+$/.test(String(q.a).trim());
  }

  /* Difficulty level 1..3 for a question: explicit q.d wins, years are hard,
   * otherwise a deterministic spread inside the category's band. */
  function difficulty(cat, q) {
    q = q || {};
    if (q.d === 1 || q.d === 2 || q.d === 3) return q.d;
    if (q.y) return 3;
    var band = EASY_BAND[cat && cat.id] ? 1 : HARD_BAND[cat && cat.id] ? 3 : 2;
    var h = hashStr((cat ? cat.id : '') + '|' + q.q) % 100;
    if (band === 1) return h < 55 ? 1 : (h < 90 ? 2 : 3);
    if (band === 3) return h < 15 ? 1 : (h < 50 ? 2 : 3);
    return h < 25 ? 1 : (h < 75 ? 2 : 3);
  }

  function pointsFor(level) { return POINTS[level] || BASE_POINTS; }

  /* 4 options for the multiple-choice room mode. Deterministic per question.
   * Handles: type 'tf' (true/false), prebuilt `opts`, and generated distractors. */
  function buildOptions(q, cat, allCats) {
    var rnd = rngFrom(hashStr(cat.id + '|' + q.q + '|' + (q.emoji || '')));
    if (q.type === 'tf') {
      var isTrue = String(q.a).trim() === 'صح' || q.v === true || q.v === 'true';
      return { options: ['__true', '__false'], correctIdx: isTrue ? 0 : 1 };
    }
    if (Array.isArray(q.opts) && q.opts.length >= 2) {
      var correct = String(q.a).trim();
      var hasCorrect = q.opts.some(function (o) { return String(o).trim() === correct; });
      if (hasCorrect) {
        var list = shuffle(q.opts.map(function (o) { return String(o).trim(); }), rnd);
        return { options: list, correctIdx: list.indexOf(correct) };
      }
    }
    var want = isNumericAnswer(q);
    var seen = {}; seen[String(q.a)] = true;
    var picks = [];

    function take(list, onlyType) {
      if (!list || picks.length >= 3) return;
      var cand = shuffle(list.slice(), rnd);
      for (var i = 0; i < cand.length && picks.length < 3; i++) {
        var a = String(cand[i].a);
        if (seen[a]) continue;
        if (onlyType && isNumericAnswer(cand[i]) !== want) continue;
        seen[a] = true; picks.push(a);
      }
    }

    take(cat.qs, true);
    if (picks.length < 3) take(cat.qs, false);
    if (picks.length < 3 && allCats) {
      var i, cc;
      for (i = 0; i < allCats.length && picks.length < 3; i++) { cc = allCats[i]; if (cc && cc.id !== cat.id) take(cc.qs, true); }
      for (i = 0; i < allCats.length && picks.length < 3; i++) { cc = allCats[i]; if (cc && cc.id !== cat.id) take(cc.qs, false); }
    }
    var filler = 1;
    while (picks.length < 3) picks.push('اختيار ' + (filler++));

    var options = shuffle([String(q.a)].concat(picks.slice(0, 3)), rnd);
    return { options: options, correctIdx: options.indexOf(String(q.a)) };
  }

  /* opts: { names:[], categories:[{id,name,icon,color,qsCount}], perTeam, perCategory?, powerups:'all'|'random3'|Array<Array<id>>, seed } */
  function createMatch(opts) {
    opts = opts || {};
    var names = (opts.names && opts.names.length ? opts.names : TEAM_NAMES_DEFAULT.slice(0, 2)).map(function (n, i) {
      return String(n || '').trim() || TEAM_NAMES_DEFAULT[i % TEAM_NAMES_DEFAULT.length];
    });
    var perTeam = Math.max(1, parseInt(opts.perTeam, 10) || 4);
    var cats = (opts.categories || []).map(function (c) {
      return { id: c.id, name: c.name, icon: c.icon || '❓', color: c.color || '#25bcec', qsCount: Math.max(1, parseInt(c.qsCount, 10) || 0) || 999 };
    });
    var perCategory = parseInt(opts.perCategory, 10) || 0;
    if (!perCategory) perCategory = Math.max(3, Math.ceil((perTeam * names.length) / Math.max(1, cats.length)));
    var rnd = rngFrom(hashStr(String(opts.seed || Date.now()) + '|' + names.join('|')));
    var mode = opts.powerups || 'all';

    function powerupsFor(i) {
      var o = {};
      if (mode === 'all') {
        POWERUP_IDS.forEach(function (p) { o[p] = 1; });
      } else if (mode === 'random3') {
        shuffle(POWERUP_IDS.slice(), rnd).slice(0, 3).forEach(function (p) { o[p] = 1; });
      } else if (Array.isArray(mode) && Array.isArray(mode[i])) {
        mode[i].forEach(function (p) { if (POWERUPS[p]) o[p] = 1; });
      }
      return o;
    }

    return {
      v: 2,
      phase: 'board',
      teams: names.map(function (n, i) {
        return { name: n, color: TEAM_COLORS[i % TEAM_COLORS.length], score: 0, powerups: powerupsFor(i) };
      }),
      board: cats.map(function (c) {
        var cap = Math.max(1, Math.min(perCategory, c.qsCount));
        return { id: c.id, name: c.name, icon: c.icon, color: c.color, left: cap, total: cap };
      }),
      turn: 0,
      perTeam: perTeam,
      perCategory: perCategory,
      asked: names.map(function () { return 0; }),
      used: {},
      pending: { double: false, block: false },
      current: null,
      result: null,
      round: 1,
      log: []
    };
  }

  function otherTeam(state, idx) { return (idx + 1) % state.teams.length; }

  /* Pick the active tile's next question. catData = full category with qs; allCats = full bank. */
  function pickQuestion(state, catId, catData, allCats) {
    if (state.phase !== 'board') return { ok: false, err: 'مش وقت اختيار فئة' };
    var tile = null;
    for (var i = 0; i < state.board.length; i++) if (state.board[i].id === catId) tile = state.board[i];
    if (!tile) return { ok: false, err: 'الفئة مش على اللوحة' };
    if (tile.left <= 0) return { ok: false, err: 'الفئة دي خلصت' };
    if (!catData || !catData.qs || !catData.qs.length) return { ok: false, err: 'مفيش أسئلة في الفئة دي' };

    function keyOf(q) { return catId + '|' + q.q + '|' + (q.emoji || ''); }
    var fresh = catData.qs.filter(function (q) { return !state.used[keyOf(q)]; });
    if (!fresh.length) return { ok: false, err: 'مفيش أسئلة جديدة في الفئة دي' };

    var rnd = rngFrom(hashStr(catId + '#' + Object.keys(state.used).length + '#' + state.turn + '#' + state.asked.join(',')));
    var pick = shuffle(fresh.slice(), rnd)[0];
    var key = keyOf(pick);
    state.used[key] = 1;

    var built = buildOptions(pick, catData, allCats);
    var d = difficulty(catData, pick);
    state.current = {
      id: key,
      catId: catId,
      catName: catData.name,
      catIcon: catData.icon || '❓',
      catColor: catData.color || '#25bcec',
      q: pick.q,
      a: String(pick.a),
      alts: pick.alts || [],
      en: pick.en || null,
      emoji: pick.emoji || null,
      type: pick.type || 'open',
      d: d,
      points: pointsFor(d),
      y: !!pick.y,
      options: built.options,
      correctIdx: built.correctIdx,
      owner: state.turn,
      original: state.turn,
      reason: null,
      double: !!state.pending.double,
      stealBlocked: !!state.pending.block,
      attempts: 1,
      attemptsLeft: 1,
      eliminated: [],
      ranna: false
    };
    state.pending = { double: false, block: false };
    tile.left -= 1;
    state.asked[state.turn] += 1;
    state.phase = 'question';
    return { ok: true };
  }

  function usePowerup(state, teamIdx, pid) {
    var p = POWERUPS[pid];
    var t = state.teams[teamIdx];
    if (!p || !t) return { ok: false, err: 'وسيلة غير معروفة' };
    if (!t.powerups[pid]) return { ok: false, err: 'الوسيلة دي خلصت' };
    var c = state.current;

    if (p.timing === 'pre') {
      if (state.phase !== 'board') return { ok: false, err: 'الوسيلة دي بتستخدم قبل السؤال بس' };
      if (teamIdx !== state.turn) return { ok: false, err: 'دور الفريق التاني' };
      if (pid === 'double') {
        if (state.pending.double) return { ok: false, err: 'الدابل متفعلة بالفعل' };
        state.pending.double = true;
      } else if (pid === 'rayeh') {
        if (state.pending.block) return { ok: false, err: 'ريّح متفعلة بالفعل' };
        state.pending.block = true;
      }
      t.powerups[pid] = 0;
      return { ok: true };
    }

    if (state.phase !== 'question' || !c) return { ok: false, err: 'الوسيلة دي بتستخدم بعد ظهور السؤال' };

    switch (pid) {
      case 'etdal3':
        if (teamIdx !== c.owner) return { ok: false, err: 'مش دورك' };
        if (c.attempts >= 2) return { ok: false, err: 'أتدلع متفعلة بالفعل' };
        c.attempts = 2; c.attemptsLeft = 2;
        break;
      case 'ranna':
        if (teamIdx !== c.owner) return { ok: false, err: 'مش دورك' };
        if (c.ranna) return { ok: false, err: 'استخدمت رنة' };
        c.ranna = true;
        break;
      case 'bomb':
        if (teamIdx !== c.original || c.reason) return { ok: false, err: 'البومب مش متاح دلوقتي' };
        c.owner = otherTeam(state, teamIdx);
        c.reason = 'bomb';
        break;
      case 'harami':
        if (teamIdx === c.original || c.owner !== c.original || c.reason) return { ok: false, err: 'الحرامي مش متاح دلوقتي' };
        if (c.stealBlocked) return { ok: false, err: 'الفريق التاني عمل ريّح' };
        c.owner = teamIdx;
        c.reason = 'harami';
        break;
      default:
        return { ok: false, err: 'وسيلة غير معروفة' };
    }
    t.powerups[pid] = 0;
    return { ok: true };
  }

  function resolve(state, correct, how) {
    var c = state.current;
    if (!c) return { ok: false, err: 'مفيش سؤال' };
    var base = c.points || pointsFor(c.d) || BASE_POINTS;
    var gains = [];
    var note = '';

    if (c.reason === 'harami') {
      if (correct) { gains.push({ team: c.owner, delta: base }); note = 'الحرامي جاوب صح — السؤال بقى ليه!'; }
      else { gains.push({ team: c.original, delta: base }); note = 'الحرامي غلط — النقط رجعت لصاحب السؤال'; }
    } else if (c.reason === 'bomb') {
      if (correct) { gains.push({ team: c.owner, delta: base }); note = 'جاوب السؤال المرمي — خد النقط'; }
      else { gains.push({ team: c.owner, delta: -base }); note = 'اللي اترمي عليه السؤال غلط — نقص نقط'; }
    } else {
      var value = c.double ? base * 2 : base;
      if (correct) { gains.push({ team: c.owner, delta: value }); note = c.double ? 'إجابة صح — والدابل ضاعفت!' : 'إجابة صح'; }
      else { note = 'إجابة غلط'; }
    }

    gains.forEach(function (g) { state.teams[g.team].score += g.delta; });

    state.result = {
      correct: !!correct, how: how || 'judge', note: note, gains: gains,
      q: c.q, a: c.a, en: c.en || null, emoji: c.emoji || null, type: c.type || 'open',
      d: c.d, points: base,
      catId: c.catId, catName: c.catName,
      owner: c.owner, original: c.original, reason: c.reason, double: c.double,
      correctIdx: c.correctIdx, options: c.options
    };
    state.log.push({
      round: state.round, catId: c.catId, q: c.q, a: c.a, d: c.d, points: base,
      correct: !!correct, gains: gains, turn: state.turn
    });
    state.phase = 'result';
    return { ok: true };
  }

  function judge(state, correct) {
    if (state.phase !== 'question' || !state.current) return { ok: false, err: 'مفيش سؤال شغال' };
    return resolve(state, !!correct, 'judge');
  }

  /* Multiple-choice answer. One wrong pick burns an attempt; أتدلع gives 2 attempts. */
  function mcAnswer(state, teamIdx, optionIdx) {
    var c = state.current;
    if (state.phase !== 'question' || !c) return { ok: false, err: 'مفيش سؤال شغال' };
    if (teamIdx !== c.owner) return { ok: false, err: 'مش دور الفريق ده' };
    if (c.attemptsLeft <= 0) return { ok: false, err: 'المحاولات خلصت' };
    if (optionIdx < 0 || optionIdx >= c.options.length) return { ok: false, err: 'اختيار غلط' };
    if (c.eliminated.indexOf(optionIdx) >= 0) return { ok: false, err: 'الاختيار ده اتجرب' };

    if (optionIdx === c.correctIdx) { resolve(state, true, 'choice'); return { ok: true, correct: true }; }

    c.eliminated.push(optionIdx);
    c.attemptsLeft -= 1;
    if (c.attemptsLeft <= 0) { resolve(state, false, 'choice'); return { ok: true, correct: false }; }
    return { ok: true, correct: false, retry: true };
  }

  function next(state) {
    if (state.phase !== 'result') return { ok: false, err: 'مش وقت الانتقال' };
    var quotaDone = state.asked.every(function (a) { return a >= state.perTeam; });
    var boardEmpty = state.board.every(function (t) { return t.left <= 0; });
    if (quotaDone || boardEmpty) {
      state.phase = 'ended';
      state.current = null;
      state.result = null;
      return { ok: true, ended: true };
    }
    state.turn = (state.turn + 1) % state.teams.length;
    state.phase = 'board';
    state.current = null;
    state.result = null;
    state.pending = { double: false, block: false };
    state.round += 1;
    return { ok: true, ended: false };
  }

  function winners(state) {
    var best = -Infinity;
    state.teams.forEach(function (t) { if (t.score > best) best = t.score; });
    var out = [];
    state.teams.forEach(function (t, i) { if (t.score === best) out.push(i); });
    return out;
  }

  return {
    BASE_POINTS: BASE_POINTS,
    POINTS: POINTS,
    LEVELS: LEVELS,
    POWERUPS: POWERUPS,
    POWERUP_IDS: POWERUP_IDS,
    TEAM_COLORS: TEAM_COLORS,
    TEAM_NAMES_DEFAULT: TEAM_NAMES_DEFAULT,
    hashStr: hashStr,
    rngFrom: rngFrom,
    shuffle: shuffle,
    isNumericAnswer: isNumericAnswer,
    difficulty: difficulty,
    pointsFor: pointsFor,
    buildOptions: buildOptions,
    createMatch: createMatch,
    pickQuestion: pickQuestion,
    usePowerup: usePowerup,
    mcAnswer: mcAnswer,
    judge: judge,
    next: next,
    winners: winners
  };
});
