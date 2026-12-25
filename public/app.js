/* قعدة — UI + room glue. Depends on engine.js, net.js, data/*.js, vendor/mqtt.min.js */
(function () {
  'use strict';

  var E = window.Q3Engine;
  var NET = window.Q3Net;
  var CATS = window.Q3DA_CATS || [];
  var CAT = {};
  CATS.forEach(function (c) { CAT[c.id] = c; });
  var GROUPS = [];
  CATS.forEach(function (c) { if (GROUPS.indexOf(c.group) < 0) GROUPS.push(c.group); });
  var TOTAL_Q = CATS.reduce(function (n, c) { return n + c.qs.length; }, 0);
  var TEAM_COLORS = E.TEAM_COLORS;
  var QUESTION_MS = 45000;
  var RANNA_MS = 30000;
  var HEARTBEAT_MS = 4000;
  var PING_MS = 4000;
  var PLAYER_TTL = 20000;
  var LETTERS = ['أ', 'ب', 'ج', 'د'];

  var S = {
    screen: 'home',
    role: 'host',          // 'host' = local device or room host; 'client' = room guest
    local: true,
    me: { id: NET.newId(), name: '', team: 0 },
    joinCode: '',
    setup: {
      names: ['الفريق الأزرق', 'الفريق الأحمر', 'الفريق الأخضر', 'الفريق البنفسجي'],
      teamCount: 2, perTeam: 4, powerMode: 'all',
      cats: {}, groupFilter: 'الكل'
    },
    room: {
      code: '', net: null, status: 'offline', hostId: '', hostName: '',
      players: {}, lastHeard: 0, clockOffset: 0
    },
    env: { g: null, timerEnd: 0, timerTotal: QUESTION_MS, now: 0 },
    rev: 0,
    ui: { reveal: false, busy: false },
    timers: { ping: null, beat: null }
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function g() { return S.env.g; }
  function canControl() { return S.role === 'host'; }
  function cleanName(s) { return String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'لاعب'; }
  function selIds() { return CATS.filter(function (c) { return S.setup.cats[c.id]; }).map(function (c) { return c.id; }); }
  function randCats(n) {
    var out = {};
    E.shuffle(CATS.map(function (c) { return c.id; }), Math.random).slice(0, n).forEach(function (id) { out[id] = 1; });
    return out;
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2400);
  }

  /* ---------------- theme ---------------- */
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('qa3da-theme', theme); } catch (e) {}
    var b = $('#themeBtn');
    if (b) b.textContent = theme === 'dark' ? '☀️' : '🌙';
  }
  function toggleTheme() {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  }

  /* ---------------- connection ---------------- */
  function roomStatus(st) {
    S.room.status = st;
    if (S.screen === 'lobby') render();
  }
  function setOnlineStatus(st) { S.room.status = st; }
  function prunePlayers(now) {
    var p = S.room.players, changed = false;
    Object.keys(p).forEach(function (id) {
      if (!p[id] || now - (p[id].seen || 0) > PLAYER_TTL) { delete p[id]; changed = true; }
    });
    return changed;
  }

  /* Host/local -> broadcast full envelope. Local: no-op. */
  function broadcast() {
    if (S.local || !S.room.net || S.role !== 'host') return;
    var now = Date.now();
    prunePlayers(now);
    S.rev += 1;
    S.env.now = now;
    S.room.net.publish('s', {
      k: 's', rev: S.rev, host: S.room.hostId, hostName: S.room.hostName,
      screen: S.screen, code: S.room.code,
      perTeam: S.setup.perTeam, powerMode: S.setup.powerMode,
      g: S.env.g, timerEnd: S.env.timerEnd || 0, timerTotal: S.env.timerTotal || QUESTION_MS,
      now: now, players: S.room.players
    });
  }
  function afterChange() {
    if (canControl()) broadcast();
    render();
  }

  /* ---------------- local actions ---------------- */
  function pickedQuestion(catId) {
    if (!canControl()) return;
    var st = g(); if (!st) return;
    var r = E.pickQuestion(st, catId, CAT[catId], CATS);
    if (!r.ok) { toast(r.err); return; }
    S.ui.reveal = false;
    S.env.timerEnd = Date.now() + QUESTION_MS;
    S.env.timerTotal = QUESTION_MS;
    afterChange();
  }

  function applyPower(teamIdx, pid) {
    var st = g(); if (!st) return;
    var r = E.usePowerup(st, teamIdx, pid);
    if (!r.ok) { toast(r.err); return; }
    if (pid === 'ranna' && st.phase === 'question') {
      S.env.timerEnd = (S.env.timerEnd || Date.now()) + RANNA_MS;
      S.env.timerTotal = (S.env.timerTotal || QUESTION_MS) + RANNA_MS;
      toast('📞 رنة: 30 ثانية زيادة');
    }
    afterChange();
  }

  function pressPower(teamIdx, pid) {
    if (S.role === 'client') {
      if (!S.room.net) return;
      S.room.net.publish('a', { k: 'a', from: S.me.id, type: 'power', pid: pid });
      return;
    }
    applyPower(teamIdx, pid);
  }

  function judge(correct) {
    if (!canControl()) return;
    var r = E.judge(g(), correct);
    if (r.ok) { S.env.timerEnd = 0; afterChange(); }
  }

  function nextQuestion() {
    if (!canControl()) return;
    var st = g(); if (!st) return;
    var r = E.next(st);
    if (!r.ok) return;
    S.env.timerEnd = 0;
    S.env.timerTotal = QUESTION_MS;
    afterChange();
  }

  function tapOption(idx) {
    var st = g(); if (!st || st.phase !== 'question' || !st.current) return;
    if (S.role === 'client') {
      if (S.me.team !== st.current.owner || !S.room.net) return;
      if (st.current.eliminated.indexOf(idx) >= 0) return;
      S.room.net.publish('a', { k: 'a', from: S.me.id, type: 'answer', idx: idx });
      return;
    }
    var r = E.mcAnswer(st, st.current.owner, idx);
    if (!r.ok) { toast(r.err); return; }
    if (st.phase !== 'question') S.env.timerEnd = 0;
    afterChange();
  }

  /* ---------------- rooms ---------------- */
  function hostOnMessage(obj) {
    if (!obj || obj.k !== 'a') return;
    var from = String(obj.from || '');
    if (!from) return;
    var now = Date.now();
    var p = S.room.players[from];

    switch (obj.type) {
      case 'join':
      case 'ping': {
        var team = obj.team === 1 ? 1 : 0;
        if (!p) {
          S.room.players[from] = { name: cleanName(obj.name), team: team, seen: now };
          broadcast(); render();
        } else {
          p.seen = now;
          if (obj.type === 'join') { p.name = cleanName(obj.name); if (S.screen === 'lobby') p.team = team; broadcast(); render(); }
        }
        if (obj.type === 'join') broadcast();
        break;
      }
      case 'team': {
        if (S.screen !== 'lobby' || !p) return;
        p.team = obj.team === 1 ? 1 : 0; p.seen = now;
        broadcast(); render();
        break;
      }
      case 'answer': {
        var st = g();
        if (!p || S.screen !== 'game' || !st || st.phase !== 'question') return;
        var r = E.mcAnswer(st, p.team, obj.idx | 0);
        if (r.ok) { if (st.phase !== 'question') S.env.timerEnd = 0; afterChange(); }
        break;
      }
      case 'power': {
        var st2 = g();
        if (!p || S.screen !== 'game' || !st2) return;
        var pid = String(obj.pid || '');
        if (!E.POWERUPS[pid]) return;
        var r2 = E.usePowerup(st2, p.team, pid);
        if (r2.ok) {
          if (pid === 'ranna' && st2.phase === 'question') {
            S.env.timerEnd = (S.env.timerEnd || Date.now()) + RANNA_MS;
            S.env.timerTotal = (S.env.timerTotal || QUESTION_MS) + RANNA_MS;
            toast('📞 الفريق استخدم رنة: 30 ثانية زيادة');
          }
          afterChange();
        }
        break;
      }
    }
  }

  function clientOnMessage(obj) {
    if (!obj || obj.k !== 's') return;
    if (obj.code && obj.code !== S.room.code) return;
    S.room.hostId = obj.host || '';
    S.room.hostName = obj.hostName || '';
    S.room.lastHeard = Date.now();
    S.room.clockOffset = (obj.now || Date.now()) - Date.now();
    S.room.players = obj.players || {};
    if (obj.perTeam) S.setup.perTeam = obj.perTeam;
    S.env.timerTotal = obj.timerTotal || QUESTION_MS;
    S.env.timerEnd = obj.timerEnd || 0;
    if (obj.screen === 'game' && obj.g) {
      S.env.g = obj.g;
      S.screen = 'game';
    } else {
      S.env.g = null;
      S.screen = 'lobby';
    }
    render();
  }

  function createRoom() {
    if (S.room.net) { try { S.room.net.close(); } catch (e) {} S.room.net = null; }
    S.local = false; S.role = 'host';
    S.room.code = NET.newCode(4);
    S.room.hostId = NET.newId();
    S.room.hostName = 'المضيف';
    S.room.players = {};
    S.room.status = 'connecting';
    S.env.g = null; S.env.timerEnd = 0;
    S.setup.cats = randCats(10);
    S.setup.perTeam = 4;
    S.setup.powerMode = 'all';
    S.setup.groupFilter = 'الكل';
    S.screen = 'lobby';
    render();

    NET.open({ code: S.room.code, onStatus: roomStatus, onMessage: hostOnMessage }).then(function (h) {
      S.room.net = h;
      S.room.status = 'online';
      startHostTimers();
      broadcast(); render();
    }).catch(function () {
      S.room.status = 'error';
      toast('تعذر الاتصال بالسيرفر. جرّب تاني.');
      render();
    });
  }

  function startHostTimers() {
    if (S.timers.beat) clearInterval(S.timers.beat);
    S.timers.beat = setInterval(function () {
      if (S.role !== 'host' || S.local || !S.room.net) return;
      if (S.screen === 'lobby' || S.screen === 'game') broadcast();
    }, HEARTBEAT_MS);
  }

  function startPingLoop() {
    if (S.timers.ping) clearInterval(S.timers.ping);
    S.timers.ping = setInterval(function () {
      if (S.role !== 'client' || !S.room.net) return;
      S.room.net.publish('a', { k: 'a', from: S.me.id, type: 'ping', name: S.me.name, team: S.me.team });
    }, PING_MS);
  }

  function sendJoin() {
    if (!S.room.net) return;
    S.room.net.publish('a', { k: 'a', from: S.me.id, type: 'join', name: S.me.name, team: S.me.team });
  }

  function joinRoom() {
    var code = NET.normalizeCode(S.joinCode);
    if (code.length < 4) { toast('اكتب كود صح (4 حروف/أرقام)'); return; }
    S.me.name = cleanName(S.me.name || 'لاعب');
    if (S.room.net) { try { S.room.net.close(); } catch (e) {} S.room.net = null; }
    S.local = false; S.role = 'client';
    S.room.code = code; S.room.status = 'connecting'; S.room.players = {};
    S.env.g = null; S.env.timerEnd = 0;
    S.screen = 'lobby';
    render();

    NET.open({ code: code, onStatus: setOnlineStatus, onMessage: clientOnMessage }).then(function (h) {
      S.room.net = h;
      S.room.status = 'online';
      sendJoin();
      startPingLoop();
      render();
    }).catch(function () {
      S.room.status = 'error';
      S.screen = 'join';
      toast('تعذر الاتصال بالسيرفر. جرّب تاني.');
      render();
    });
  }

  function pickTeamClient(t) {
    if (S.role !== 'client') return;
    S.me.team = t === 1 ? 1 : 0;
    if (S.room.net) S.room.net.publish('a', { k: 'a', from: S.me.id, type: 'team', team: S.me.team });
    render();
  }

  function leaveToHome() {
    if (S.room.net) { try { S.room.net.close(); } catch (e) {} S.room.net = null; }
    if (S.timers.ping) { clearInterval(S.timers.ping); S.timers.ping = null; }
    if (S.timers.beat) { clearInterval(S.timers.beat); S.timers.beat = null; }
    S.screen = 'home'; S.role = 'host'; S.local = true;
    S.env.g = null; S.env.timerEnd = 0; S.room.code = ''; S.room.players = {}; S.room.status = 'offline';
    render();
  }

  /* ---------------- game start ---------------- */
  function startLocalMatch() {
    var sc = S.setup;
    var ids = selIds();
    var capacity = ids.length * 3;
    if (!ids.length) { toast('اختار فئة واحدة على الأقل'); return; }
    if (capacity < sc.perTeam * sc.teamCount) { toast('اختار فئات أكتر عشان تكفي الأسئلة'); return; }
    var names = sc.names.slice(0, sc.teamCount);
    S.local = true; S.role = 'host';
    S.env.g = E.createMatch({
      names: names, categories: ids.map(function (id) { return CAT[id]; }),
      perTeam: sc.perTeam, perCategory: 3, powerups: sc.powerMode, seed: Date.now()
    });
    S.env.timerEnd = 0; S.env.timerTotal = QUESTION_MS;
    S.ui.reveal = false;
    S.screen = 'game';
    render();
  }

  function startRoomMatch() {
    if (S.role !== 'host' || S.local) return;
    var sc = S.setup;
    var ids = selIds();
    if (!ids.length) { toast('اختار فئة واحدة على الأقل'); return; }
    if (ids.length * 3 < sc.perTeam * 2) { toast('اختار فئات أكتر'); return; }
    S.env.g = E.createMatch({
      names: [sc.names[0], sc.names[1]],
      categories: ids.map(function (id) { return CAT[id]; }),
      perTeam: sc.perTeam, perCategory: 3, powerups: sc.powerMode, seed: Date.now()
    });
    S.env.timerEnd = 0; S.env.timerTotal = QUESTION_MS;
    S.screen = 'game';
    broadcast(); render();
  }

  function playAgain() {
    if (!canControl()) return;
    if (S.local) {
      S.env.g = null; S.screen = 'setup'; render(); return;
    }
    S.env.g = null; S.env.timerEnd = 0;
    S.screen = 'lobby';
    broadcast(); render();
  }

  /* ---------------- timer ---------------- */
  function remainingMs() {
    if (!S.env.timerEnd) return 0;
    var now = Date.now() + (S.local || S.role === 'host' ? 0 : S.room.clockOffset);
    return S.env.timerEnd - now;
  }

  function updateTimerDom(st) {
    var fill = document.getElementById('timerFill');
    var num = document.getElementById('timerNum');
    var box = document.getElementById('timerBox');
    if (!fill || !num || !box) return;
    var rem = Math.max(0, remainingMs());
    var total = S.env.timerTotal || QUESTION_MS;
    var pct = Math.max(0, Math.min(100, (rem / total) * 100));
    fill.style.width = pct.toFixed(1) + '%';
    num.textContent = Math.ceil(rem / 1000) + ' ث';
    box.classList.toggle('low', rem <= 10000);
  }

  function tick() {
    var st = g();
    if (S.screen === 'game' && st && st.phase === 'question') {
      updateTimerDom(st);
      if (canControl() && remainingMs() <= 0 && !S.ui.busy) {
        S.ui.busy = true;
        var r = E.judge(st, false);
        S.env.timerEnd = 0;
        if (r.ok) afterChange();
        S.ui.busy = false;
      }
    }
    // connection chip freshness (client)
    var chip = document.getElementById('connChip');
    if (chip && S.role === 'client') {
      var fresh = S.room.hostId && (Date.now() - S.room.lastHeard < 15000);
      if (fresh && S.room.status === 'online') { chip.classList.add('online'); chip.classList.remove('offline'); }
      else if (S.room.status !== 'online') { chip.classList.add('offline'); chip.classList.remove('online'); }
      var lbl = chip.querySelector('span');
      if (lbl) {
        var s = S.room.status;
        lbl.textContent = s === 'online' ? (fresh || !S.room.hostId ? (fresh ? 'متصل' : 'مستني المضيف…') : 'مستني المضيف…')
          : s === 'connecting' ? 'بيتصل…' : s === 'reconnecting' ? 'بيعيد الاتصال…' : s === 'offline' ? 'مقطوع' : s === 'error' ? 'خطأ في الاتصال' : 'مقفول';
      }
    }
  }

  /* ---------------- views ---------------- */
  function viewHome() {
    return '' +
    '<section class="hero reveal">' +
      '<span class="hero-kicker">✦ كل الفئات مفتوحة — من غير حساب</span>' +
      '<h1>قعدة<span>.</span></h1>' +
      '<p>لعبة أسئلة جماعية مصرية: فرق، فئات، 6 وسائل مساعدة، وسؤال كل دور. العب على جهاز واحد أو مع صحابك أونلاين بكود.</p>' +
      '<div class="stats">' +
        '<div class="stat"><b>' + CATS.length + '</b> فئة</div>' +
        '<div class="stat"><b>' + TOTAL_Q + '</b> سؤال</div>' +
        '<div class="stat"><b>6</b> وسائل مساعدة</div>' +
        '<div class="stat"><b>0</b> حساب</div>' +
      '</div>' +
    '</section>' +
    '<div class="mode-grid">' +
      '<button class="mode wide" data-act="start-local">' +
        '<span class="mode-ico">📱</span>' +
        '<span><h3>العب على الجهاز</h3><p>فرق متقابلة على شاشة واحدة. اختار الفئات ووسائل المساعدة وابدأ.</p><span class="pill">من فريقين لـ 4 فرق</span></span>' +
      '</button>' +
      '<button class="mode" data-act="create-room">' +
        '<span class="mode-ico">🟢</span>' +
        '<span><h3>اعمل أوضة أونلاين</h3><p>هيديك كود. صحابك يدخلوا بالكود من موبايلاتهم ويجاوبوا معاك.</p><span class="pill">لينك + كود</span></span>' +
      '</button>' +
      '<button class="mode" data-act="open-join">' +
        '<span class="mode-ico">🔑</span>' +
        '<span><h3>انضم بكود</h3><p>معاك كود أوضة؟ اكتبه وادخل مع صحابك.</p><span class="pill">من غير تسجيل</span></span>' +
      '</button>' +
    '</div>' +
    '<div class="card">' +
      '<h3 style="margin:0 0 6px;font-size:17px">إيه اللي جوه؟</h3>' +
      '<ul class="feature-list">' +
        '<li>' + CATS.length + ' فئة: مصري، دراما، أنمي، ألعاب، رياضة، معلومات… وباكدجات Dexter وHarry Potter وMarvel وكمان.</li>' +
        '<li>6 وسائل مساعدة زي الأصلية: دابل، ريّح، حرامي، أتدلع، رنة، بومب.</li>' +
        '<li>أونلاين: كل واحد يجاوب من موبايله بأربع اختيارات — أول إجابة صح تاخد النقط.</li>' +
        '<li>كل حاجة على جهازك. مفيش تسجيل ولا حساب.</li>' +
      '</ul>' +
    '</div>' +
    '<div class="footnote">قعدة — نسخة مفتوحة مستوحاة من فكرة فزلكة، بمحتوى جديد وكل الفئات متاحة.</div>';
  }

  function viewJoin() {
    return '<section class="card reveal">' +
      '<div class="section-title"><h2>انضم لأوضة</h2><button class="btn ghost small" data-act="goto-home">رجوع</button></div>' +
      '<div class="field"><label>اسمك</label><input class="input" data-bind="join-name" maxlength="16" placeholder="اكتب اسمك" value="' + esc(S.me.name) + '"></div>' +
      '<div class="field"><label>كود الأوضة</label><input class="input code-input" data-bind="join-code" maxlength="6" placeholder="ABCD" value="' + esc(S.joinCode) + '"></div>' +
      '<button class="btn block" data-act="join-submit">ادخل الأوضة</button>' +
      '<p class="muted small" style="margin-top:10px">الكود من 4 حروف/أرقام. هتلاقيه عند صاحب الأوضة.</p>' +
    '</section>';
  }

  function teamNames() {
    return S.setup.names.slice(0, S.role === 'host' && !S.local ? 2 : S.setup.teamCount);
  }

  function catPickerHTML() {
    var sc = S.setup;
    var list = CATS.filter(function (c) { return sc.groupFilter === 'الكل' || c.group === sc.groupFilter; });
    var chips = ['الكل'].concat(GROUPS).map(function (gr) {
      return '<button class="chip ' + (sc.groupFilter === gr ? 'on' : '') + '" data-act="group-filter" data-g="' + esc(gr) + '">' + esc(gr) + '</button>';
    }).join('');
    var tiles = list.map(function (c) {
      return '<button class="cat-pick ' + (sc.cats[c.id] ? 'on' : '') + '" data-act="toggle-cat" data-id="' + c.id + '">' +
        '<span class="ico">' + c.icon + '</span><span class="nm">' + esc(c.name) + '<div class="cnt">' + c.qs.length + ' سؤال</div></span></button>';
    }).join('');
    return '<div class="chip-row">' + chips + '</div><div class="cat-grid">' + tiles + '</div>';
  }

  function viewSetup() {
    var sc = S.setup;
    var selCount = selIds().length;
    var capacity = selCount * 3;
    var need = sc.perTeam * sc.teamCount;
    var canStart = selCount > 0 && capacity >= need;

    var teamRows = '';
    for (var i = 0; i < sc.teamCount; i++) {
      teamRows += '<div class="team-row"><span class="team-dot" style="background:' + TEAM_COLORS[i % 4] + '"></span>' +
        '<input class="input" data-bind="team-name" data-i="' + i + '" maxlength="18" value="' + esc(sc.names[i]) + '"></div>';
    }

    var countBtns = [2, 3, 4].map(function (n) {
      return '<button class="' + (sc.teamCount === n ? 'on' : '') + '" data-act="setup-count" data-n="' + n + '">' + n + ' فرق</button>';
    }).join('');
    var perteamBtns = [3, 4, 5].map(function (n) {
      return '<button class="' + (sc.perTeam === n ? 'on' : '') + '" data-act="setup-perteam" data-n="' + n + '">' + n + ' لكل فريق</button>';
    }).join('');
    var powerBtns =
      '<button class="' + (sc.powerMode === 'all' ? 'on' : '') + '" data-act="setup-power" data-m="all">كل الوسائل مفتوحة</button>' +
      '<button class="' + (sc.powerMode === 'random3' ? 'on' : '') + '" data-act="setup-power" data-m="random3">٣ عشوائية لكل فريق</button>';

    return '<section class="card reveal">' +
      '<div class="section-title"><h2>إعداد اللعبة</h2><button class="btn ghost small" data-act="goto-home">رجوع</button></div>' +
      '<div class="field"><label>الفرق</label>' +
        '<div class="seg" style="margin-bottom:10px">' + countBtns + '</div>' + teamRows +
      '</div>' +
      '<div class="field"><label>عدد الأسئلة لكل فريق</label><div class="seg">' + perteamBtns + '</div></div>' +
      '<div class="field"><label>وسائل المساعدة</label><div class="seg">' + powerBtns + '</div></div>' +
      '<div class="field">' +
        '<label>الفئات (مختار ' + selCount + ' — سعة اللوحة ' + capacity + ' سؤال)</label>' +
        '<div class="btn-row" style="margin-bottom:8px">' +
          '<button class="btn ghost small" data-act="cats-all">اختار الكل</button>' +
          '<button class="btn ghost small" data-act="cats-rand">' + Math.max(8, Math.ceil(need / 3)) + ' فئات عشوائية</button>' +
          '<button class="btn ghost small" data-act="cats-clear">مسح</button>' +
        '</div>' +
        catPickerHTML() +
      '</div>' +
      '<div class="sticky-cta"><button class="btn block" data-act="setup-start" ' + (canStart ? '' : 'disabled') + '>' +
        (canStart ? 'ابدأ اللعبة 🎯' : (selCount === 0 ? 'اختار فئات الأول' : 'محتاج فئات أكتر (' + need + ' سؤال)')) +
      '</button></div>' +
    '</section>';
  }

  function statusChip() {
    var s = S.room.status;
    var cls = s === 'online' ? 'online' : (s === 'connecting' || s === 'reconnecting') ? '' : 'offline';
    var txt = s === 'online' ? 'متصل' : s === 'connecting' ? 'بيتصل…' : s === 'reconnecting' ? 'بيعيد الاتصال…' : s === 'offline' ? 'مقطوع' : s === 'error' ? 'خطأ في الاتصال' : 'مقفول';
    return '<span class="chip-status ' + cls + '" id="connChip"><i class="dotl"></i><span>' + txt + '</span></span>';
  }

  function playersHTML(names) {
    var pl = S.room.players || {};
    return '<div class="players">' + [0, 1].map(function (t) {
      var list = Object.keys(pl).filter(function (id) { return pl[id] && pl[id].team === t; })
        .map(function (id) { return '<li>' + esc(pl[id].name) + (id === S.me.id && !S.local ? ' <span class="muted">(أنت)</span>' : '') + '</li>'; }).join('');
      return '<div class="players-col col-' + t + '"><h4><span class="team-dot" style="background:' + TEAM_COLORS[t] + '"></span>' + esc(names[t]) + '</h4><ul>' + (list || '<li class="muted" style="background:transparent;border-style:dashed">لسه فاضي</li>') + '</ul></div>';
    }).join('') + '</div>';
  }

  function viewLobby() {
    var names = [S.setup.names[0], S.setup.names[1]];
    if (S.role === 'client') {
      var teamBtns = [0, 1].map(function (t) {
        return '<button class="btn ' + (S.me.team === t ? '' : 'ghost') + '" data-act="pick-team" data-t="' + t + '">' + (t === 0 ? '🟦 ' : '🟥 ') + esc(names[t]) + '</button>';
      }).join('');
      return '<section class="card code-card reveal">' +
        '<div class="section-title"><h2>اللوبي</h2>' + statusChip() + '</div>' +
        '<div class="code-big">' + esc(S.room.code) + '</div>' +
        '<div class="muted small">الأوضة دي — استنى المضيف يبدأ</div>' +
        playersHTML(names) +
        '<div class="field" style="margin-top:14px"><label>اختار فريقك</label><div class="team-switch">' + teamBtns + '</div></div>' +
        '<p class="muted small">لما السؤال يظهر لفريقك، هتلاقي 4 اختيارات على موبايلك. أول واحدة صح تاخد النقط.</p>' +
        '<button class="btn ghost small" data-act="goto-home" style="margin-top:8px">اخرج من الأوضة</button>' +
      '</section>';
    }

    var sc = S.setup;
    var selCount = selIds().length;
    var capacity = selCount * 3;
    var need = sc.perTeam * 2;
    var canStart = selCount > 0 && capacity >= need;
    var link = location.origin + location.pathname + '?r=' + S.room.code;
    var perteamBtns = [3, 4, 5].map(function (n) {
      return '<button class="' + (sc.perTeam === n ? 'on' : '') + '" data-act="setup-perteam" data-n="' + n + '">' + n + ' لكل فريق</button>';
    }).join('');
    var powerBtns =
      '<button class="' + (sc.powerMode === 'all' ? 'on' : '') + '" data-act="setup-power" data-m="all">كل الوسائل مفتوحة</button>' +
      '<button class="' + (sc.powerMode === 'random3' ? 'on' : '') + '" data-act="setup-power" data-m="random3">٣ عشوائية</button>';

    return '<section class="card code-card reveal">' +
        '<div class="section-title"><h2>الأوضة جاهزة</h2>' + statusChip() + '</div>' +
        '<div class="code-big">' + esc(S.room.code) + '</div>' +
        '<div class="link-text">' + esc(link) + '</div>' +
        '<div class="btn-row" style="margin-top:10px"><button class="btn small" data-act="copy-link">انسخ اللينك</button></div>' +
        playersHTML(names) +
        '<p class="muted small" style="margin-top:8px">صحابك يفتحوا اللينك أو يدخلوا الكود من «انضم بكود» — من غير أي حساب.</p>' +
      '</section>' +
      '<section class="card">' +
        '<div class="field"><label>عدد الأسئلة لكل فريق</label><div class="seg">' + perteamBtns + '</div></div>' +
        '<div class="field"><label>وسائل المساعدة</label><div class="seg">' + powerBtns + '</div></div>' +
        '<details class="field"><summary style="cursor:pointer;font-weight:800">الفئات (' + selCount + ' مختارة — سعة ' + capacity + ' سؤال)</summary>' +
          '<div class="btn-row" style="margin:8px 0">' +
            '<button class="btn ghost small" data-act="cats-all">اختار الكل</button>' +
            '<button class="btn ghost small" data-act="cats-rand">١٠ عشوائي</button>' +
            '<button class="btn ghost small" data-act="cats-clear">مسح</button>' +
          '</div>' + catPickerHTML() +
        '</details>' +
        '<div class="sticky-cta"><button class="btn block" data-act="room-start" ' + (canStart ? '' : 'disabled') + '>' +
          (canStart ? 'ابدأ اللعبة 🎯' : 'اختار فئات أكتر (' + need + ' سؤال)') + '</button></div>' +
        '<button class="btn ghost small" data-act="goto-home" style="margin-top:8px">اقفل الأوضة</button>' +
      '</section>';
  }

  /* ---- game view ---- */
  function eligibleFor(st, pid) {
    var p = E.POWERUPS[pid];
    if (!p) return [];
    if (st.phase === 'board') return p.timing === 'pre' ? [st.turn] : [];
    if (st.phase !== 'question' || !st.current) return [];
    var c = st.current, out = [], i;
    if (pid === 'etdal3' || pid === 'ranna') out.push(c.owner);
    if (pid === 'bomb' && c.owner === c.original && !c.reason) out.push(c.original);
    if (pid === 'harami' && c.owner === c.original && !c.reason && !c.stealBlocked) {
      for (i = 0; i < st.teams.length; i++) if (i !== c.original) out.push(i);
    }
    return out;
  }

  function powerBarHTML(st, timing) {
    var ids = timing === 'pre' ? ['double', 'rayeh'] : ['etdal3', 'ranna', 'bomb', 'harami'];
    var c = st.current;
    var html = '';
    ids.forEach(function (pid) {
      var elig = eligibleFor(st, pid);
      if (!elig.length) return;
      elig.forEach(function (teamIdx) {
        if (S.role === 'client' && teamIdx !== S.me.team) return;
        var t = st.teams[teamIdx];
        var has = !!t.powerups[pid];
        var pendingActive = (pid === 'double' && st.pending.double) || (pid === 'rayeh' && st.pending.block);
        var activeNow = (pid === 'etdal3' && c && c.attempts >= 2) || (pid === 'ranna' && c && c.ranna);
        var disabled = !has || pendingActive || activeNow;
        var cls = (pendingActive || activeNow) ? 'hot' : '';
        html += '<button class="power-btn ' + cls + '" data-act="power" data-team="' + teamIdx + '" data-pid="' + pid + '" ' + (disabled ? 'disabled' : '') + ' title="' + esc(E.POWERUPS[pid].desc) + '">' +
          '<span class="ic">' + E.POWERUPS[pid].icon + '</span>' + esc(E.POWERUPS[pid].name) +
          '<small>' + esc(t.name) + ((pendingActive || activeNow) ? ' ✓' : has ? '' : ' — خلصت') + '</small></button>';
      });
    });
    return html ? '<div class="powerbar">' + html + '</div>' : '';
  }

  function scorebarHTML(st) {
    var active = st.phase === 'question' && st.current ? st.current.owner : st.turn;
    var showTurn = st.phase === 'board' || st.phase === 'question';
    var line;
    if (st.phase === 'board') {
      line = 'دور <b>' + esc(st.teams[st.turn].name) + '</b> — اختار فئة';
    } else if (st.phase === 'question' && st.current) {
      var why = st.current.reason === 'harami' ? '🥷 حرامي — ' : st.current.reason === 'bomb' ? '💣 بومب — ' : '';
      line = why + 'الإجابة على <b>' + esc(st.teams[st.current.owner].name) + '</b>';
    } else if (st.phase === 'result') line = 'النتيجة';
    else line = 'اللعبة خلصت';

    var cards = st.teams.map(function (t, i) {
      var on = showTurn && active === i;
      return '<div class="score-team ' + (on ? 'active' : '') + '" style="' + (on ? 'border-color:' + t.color : '') + '">' +
        '<div class="nm">' + esc(t.name) + '</div>' +
        '<div class="sc" style="color:' + t.color + '">' + t.score + '</div></div>';
    }).join('');
    return '<div class="turn-line">' + line + '</div><div class="scorebar">' + cards + '</div>';
  }

  function boardHTML(st) {
    var tiles = st.board.map(function (t) {
      var dots = '';
      for (var i = 0; i < t.total; i++) dots += '<span class="dot ' + (i < t.left ? '' : 'off') + '"></span>';
      var dis = !canControl() || t.left <= 0;
      return '<button class="tile" data-act="pick" data-id="' + t.id + '" style="background:' + t.color + '" ' + (dis ? 'disabled' : '') + '>' +
        '<span class="t-ico">' + t.icon + '</span><span class="t-nm">' + esc(t.name) + '</span><span class="t-left">' + dots + '</span></button>';
    }).join('');
    var asked = st.asked.reduce(function (a, b) { return a + b; }, 0);
    var total = st.perTeam * st.teams.length;
    return '<div class="reveal">' +
      '<div class="section-title"><h2>' + (canControl() ? 'اختار فئة' : 'اللوحة') + '</h2><span class="muted small">سؤال ' + (asked + (st.phase === 'board' ? 1 : 0)) + ' من ' + total + '</span></div>' +
      (canControl() ? '' : '<div class="card" style="text-align:center;font-weight:800;margin-bottom:10px">مستنيين ' + esc(st.teams[st.turn].name) + ' يختاروا فئة 👀</div>') +
      powerBarHTML(st, 'pre') +
      '<div class="board-grid">' + tiles + '</div>' +
    '</div>';
  }

  function questionHTML(st) {
    var c = st.current;
    if (!c) return '';
    var mc = !S.local;
    var ownerName = st.teams[c.owner].name;
    var tags = '<span class="tag owner">' + esc(ownerName) + '</span>';
    if (c.double) tags += '<span class="tag double">×2 دابل</span>';
    if (c.stealBlocked) tags += '<span class="tag">🙅 ريّح</span>';
    if (c.reason === 'harami') tags += '<span class="tag harami">🥷 حرامي</span>';
    if (c.reason === 'bomb') tags += '<span class="tag bomb">💣 بومب</span>';
    if (c.attempts > 1) tags += '<span class="tag">✌️ ' + c.attemptsLeft + ' محاولات</span>';
    if (c.y) tags += '<span class="tag">سنة ±1</span>';

    var html = '<div class="card q-card reveal">' +
      '<span class="q-cat" style="background:' + c.catColor + '">' + c.catIcon + ' ' + esc(c.catName) + '</span>' +
      '<div class="q-meta" style="margin-top:8px">' + tags + '</div>' +
      '<div class="q-text">' + esc(c.q) + '</div>' +
      '<div class="timer" id="timerBox"><div class="timer-fill" id="timerFill" style="width:100%"></div></div>' +
      '<div class="timer-num" id="timerNum">' + Math.ceil(QUESTION_MS / 1000) + ' ث</div>';

    if (!mc) {
      html += '<div class="answer-reveal ' + (S.ui.reveal ? '' : 'hidden') + '"><small>الإجابة</small>' + esc(c.a) + '</div>' +
        '<div class="btn-row" style="margin-top:12px">' +
          '<button class="btn ghost" data-act="reveal">' + (S.ui.reveal ? 'اخفي الإجابة' : 'اعرض الإجابة') + '</button>' +
        '</div>' +
        '<div class="btn-row" style="margin-top:10px">' +
          '<button class="btn ok" data-act="judge" data-v="1">صح ✅</button>' +
          '<button class="btn bad" data-act="judge" data-v="0">غلط ❌</button>' +
        '</div>';
    } else {
      var iAmOwner = S.role === 'client' && S.me.team === c.owner;
      var hostMode = canControl();
      var opts = c.options.map(function (o, i) {
        var elim = c.eliminated.indexOf(i) >= 0;
        var dis = elim || (!hostMode && !iAmOwner) || c.attemptsLeft <= 0;
        return '<button class="option ' + (elim ? 'eliminated' : '') + '" data-act="mc" data-idx="' + i + '" ' + (dis ? 'disabled' : '') + '>' +
          '<span class="opt-letter">' + LETTERS[i] + '</span><span>' + esc(o) + '</span></button>';
      }).join('');
      html += '<div class="options ' + (!hostMode && !iAmOwner ? 'locked' : '') + '">' + opts + '</div>' +
        '<p class="muted small" style="margin:10px 0 0">' +
          (S.role === 'client'
            ? (iAmOwner ? 'دورك! اختار إجابة واحدة صح.' : 'مستنيين إجابة ' + esc(ownerName) + '…')
            : 'المضيف: يجاوب من الشاشة أو يسيب الفريق يجاوب من موبايله') +
        '</p>';
      if (hostMode) {
        html += '<div class="btn-row" style="margin-top:10px">' +
          '<button class="btn ok small" data-act="judge" data-v="1">صح يدوي ✅</button>' +
          '<button class="btn bad small" data-act="judge" data-v="0">غلط يدوي ❌</button>' +
        '</div>';
      }
    }
    html += '</div>' + powerBarHTML(st, 'post');
    return html;
  }

  function resultHTML(st) {
    var r = st.result;
    if (!r) return '';
    var gains = r.gains.map(function (x) {
      return '<span class="gain ' + (x.delta >= 0 ? 'plus' : 'minus') + '">' + (x.delta >= 0 ? '+' : '') + x.delta + ' — ' + esc(st.teams[x.team].name) + '</span>';
    }).join('');
    var done = st.asked.every(function (a) { return a >= st.perTeam; }) || st.board.every(function (t) { return t.left <= 0; });
    var cta = canControl()
      ? '<button class="btn block" data-act="next">' + (done ? 'النتيجة النهائية 🏁' : 'السؤال اللي بعده ←') + '</button>'
      : '<div class="muted small">مستنيين المضيف يكمل…</div>';
    return '<div class="card result-card reveal">' +
      '<div class="result-mark">' + (r.correct ? '✅' : '❌') + '</div>' +
      '<div class="result-title ' + (r.correct ? 'ok' : 'bad') + '">' + (r.correct ? 'إجابة صح!' : 'إجابة غلط') + '</div>' +
      '<div class="result-note">' + esc(r.note) + '</div>' +
      '<div class="result-gains">' + (gains || '<span class="gain">0</span>') + '</div>' +
      '<div class="result-answer">الإجابة الصح: <b>' + esc(r.a) + '</b></div>' +
      '<div style="margin-top:16px">' + cta + '</div>' +
    '</div>';
  }

  function endedHTML(st) {
    var ws = E.winners(st);
    var tie = ws.length > 1;
    var title = tie ? 'تعادل! 🤝' : 'كسب ' + esc(st.teams[ws[0]].name) + '! 🏆';
    var rows = st.teams.map(function (t, i) {
      return '<div class="end-row ' + (ws.indexOf(i) >= 0 ? 'win' : '') + '"><span>' + esc(t.name) + '</span><span class="sc">' + t.score + '</span></div>';
    }).join('');
    var cta = canControl()
      ? '<button class="btn block" data-act="play-again">' + (S.local ? 'لعبة جديدة' : 'ارجع للوبي') + '</button>'
      : '<div class="muted small">مستنيين المضيف يبدأ لعبة جديدة…</div>';
    return '<div class="card end-card reveal">' +
      '<div class="trophy">' + (tie ? '🤝' : '🏆') + '</div>' +
      '<div class="end-title">' + title + '</div>' +
      '<div class="end-scores">' + rows + '</div>' + cta +
    '</div>';
  }

  function viewGame() {
    var st = g();
    if (!st) {
      return '<div class="card reveal" style="text-align:center;padding:30px">' +
        '<div class="section-title"><h2>اللعبة</h2>' + statusChip() + '</div>' +
        '<p class="muted">مستنيين بداية اللعبة من المضيف…</p></div>';
    }
    var body = '';
    if (st.phase === 'board') body = boardHTML(st);
    else if (st.phase === 'question') body = questionHTML(st);
    else if (st.phase === 'result') body = resultHTML(st);
    else if (st.phase === 'ended') body = endedHTML(st);
    return '<div class="reveal">' + scorebarHTML(st) + '</div>' + body;
  }

  /* ---------------- render ---------------- */
  function render() {
    var v = $('#view');
    if (!v) return;
    var html = '';
    if (S.screen === 'home') html = viewHome();
    else if (S.screen === 'setup') html = viewSetup();
    else if (S.screen === 'join') html = viewJoin();
    else if (S.screen === 'lobby') html = viewLobby();
    else if (S.screen === 'game') html = viewGame();
    else html = viewHome();
    v.innerHTML = html;
    if (S.screen === 'game' && g() && g().phase === 'question') updateTimerDom(g());
    var b = $('#themeBtn');
    if (b) b.textContent = document.documentElement.dataset.theme === 'dark' ? '☀️' : '🌙';
    bindInputs();
  }

  function bindInputs() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-bind]'), function (el) {
      el.addEventListener('input', function () {
        var bind = el.getAttribute('data-bind');
        if (bind === 'team-name') {
          S.setup.names[+el.getAttribute('data-i')] = el.value;
        } else if (bind === 'join-name') {
          S.me.name = el.value;
        } else if (bind === 'join-code') {
          var v = NET.normalizeCode(el.value);
          S.joinCode = v;
          if (el.value !== v) el.value = v;
        }
      });
    });
  }

  /* ---------------- click router ---------------- */
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');
    switch (act) {
      case 'goto-home': if (ev.preventDefault) ev.preventDefault(); leaveToHome(); break;
      case 'theme': toggleTheme(); break;
      case 'start-local': S.local = true; S.role = 'host'; S.screen = 'setup'; render(); break;
      case 'open-join': S.joinCode = ''; S.screen = 'join'; render(); break;
      case 'create-room': createRoom(); break;
      case 'join-submit': joinRoom(); break;
      case 'setup-count': S.setup.teamCount = +el.getAttribute('data-n'); render(); break;
      case 'setup-perteam': S.setup.perTeam = +el.getAttribute('data-n'); render(); break;
      case 'setup-power': S.setup.powerMode = el.getAttribute('data-m'); render(); break;
      case 'group-filter': S.setup.groupFilter = el.getAttribute('data-g'); render(); break;
      case 'toggle-cat': {
        var id = el.getAttribute('data-id');
        if (S.setup.cats[id]) delete S.setup.cats[id]; else S.setup.cats[id] = 1;
        render(); break;
      }
      case 'cats-all': CATS.forEach(function (c) { S.setup.cats[c.id] = 1; }); render(); break;
      case 'cats-clear': S.setup.cats = {}; render(); break;
      case 'cats-rand': S.setup.cats = randCats(S.screen === 'lobby' ? 10 : Math.max(8, Math.ceil((S.setup.perTeam * (S.local ? S.setup.teamCount : 2)) / 3))); render(); break;
      case 'setup-start': startLocalMatch(); break;
      case 'room-start': startRoomMatch(); break;
      case 'copy-link': {
        var link = location.origin + location.pathname + '?r=' + S.room.code;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(link).then(function () { toast('اتنسخ اللينك ✓'); }, function () { toast(link); });
        } else toast(link);
        break;
      }
      case 'pick-team': pickTeamClient(+el.getAttribute('data-t')); break;
      case 'pick': pickedQuestion(el.getAttribute('data-id')); break;
      case 'power': pressPower(+el.getAttribute('data-team'), el.getAttribute('data-pid')); break;
      case 'reveal': S.ui.reveal = !S.ui.reveal; render(); break;
      case 'judge': judge(el.getAttribute('data-v') === '1'); break;
      case 'mc': tapOption(+el.getAttribute('data-idx')); break;
      case 'next': nextQuestion(); break;
      case 'play-again': playAgain(); break;
    }
  });

  /* ---------------- boot ---------------- */
  function boot() {
    var saved = 'light';
    try { saved = localStorage.getItem('qa3da-theme') || 'light'; } catch (e) {}
    applyTheme(saved === 'dark' ? 'dark' : 'light');

    try {
      var params = new URLSearchParams(location.search);
      var rc = NET.normalizeCode(params.get('r') || '');
      if (rc) { S.joinCode = rc; S.screen = 'join'; }
    } catch (e) {}

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && S.screen !== 'home' && S.screen !== 'game') leaveToHome();
    });

    setInterval(tick, 200);
    render();
  }

  boot();
})();
