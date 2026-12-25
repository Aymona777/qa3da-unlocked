/* قعدة — UI + room glue. Depends on engine.js, art.js, net.js, data/*.js, vendor/mqtt.min.js
 * Languages: ar (عربي) / mix (عربي + English) / en (English)
 */
(function () {
  'use strict';

  var E = window.Q3Engine;
  var ART = window.Q3Art;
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
  var PER_TEAM_OPTIONS = [3, 5, 7, 10, 15, 20, 25];

  /* ---------------- i18n ---------------- */
  var T = {
    brandSub: { ar: 'لعبة أسئلة — كل الفئات مفتوحة', mix: 'لعبة أسئلة — كل الفئات unlocked', en: 'Trivia game — everything unlocked' },
    homeKicker: { ar: 'كل الفئات مفتوحة — من غير حساب', mix: 'كل الفئات unlocked — من غير account', en: 'All categories unlocked — no account' },
    homeP: {
      ar: 'لعبة أسئلة جماعية مصرية: فرق، فئات، 6 وسائل مساعدة، ومستويات صعوبة بنقط مختلفة. العب على جهاز واحد أو مع صحابك أونلاين بكود.',
      mix: 'لعبة أسئلة جماعية: فرق، فئات بـ levels ونقط مختلفة، 6 power-ups. العب local على جهاز واحد أو online مع صحابك بكود room.',
      en: 'Egyptian group trivia: teams, categories with difficulty levels and points, 6 power-ups. Play locally on one device or online with friends using a room code.'
    },
    statCats: { ar: 'فئة', mix: 'category', en: 'categories' },
    statQs: { ar: 'سؤال', mix: 'question', en: 'questions' },
    statPower: { ar: 'وسائل مساعدة', mix: 'power-ups', en: 'power-ups' },
    statAcc: { ar: 'حساب', mix: 'account', en: 'accounts' },
    modeLocalT: { ar: 'العب على الجهاز', mix: 'العب Local', en: 'Play locally' },
    modeLocalD: { ar: 'فرق متقابلة على شاشة واحدة. اختار الفئات ووسائل المساعدة وابدأ.', mix: 'فرق على شاشة واحدة. اختار الفئات والـpower-ups وابدأ.', en: '2–4 teams on one screen. Pick categories and power-ups, then start.' },
    modeLocalP: { ar: 'من فريقين لـ 4 فرق', mix: '2–4 teams', en: '2–4 teams' },
    modeRoomT: { ar: 'اعمل أوضة أونلاين', mix: 'اعمل Room Online', en: 'Host an online room' },
    modeRoomD: { ar: 'هيديك كود. صحابك يدخلوا بالكود من موبايلاتهم ويجاوبوا معاك.', mix: 'هيديك room code. صحابك يدخلوا من موبايلاتهم ويجاوبوا معاك live.', en: 'You get a code. Friends join from their phones and answer live.' },
    modeRoomP: { ar: 'لينك + كود', mix: 'link + code', en: 'link + code' },
    modeJoinT: { ar: 'انضم بكود', mix: 'Join بالكود', en: 'Join with a code' },
    modeJoinD: { ar: 'معاك كود أوضة؟ اكتبه وادخل مع صحابك.', mix: 'معاك room code؟ اكتبه وادخل.', en: 'Got a room code? Type it and jump in.' },
    modeJoinP: { ar: 'من غير تسجيل', mix: 'no signup', en: 'no signup' },
    featTitle: { ar: 'إيه اللي جوه؟', mix: 'What\'s inside?', en: 'What\'s inside?' },
    feat1: {
      ar: '{cats} فئة و{qs} سؤال: مصري، دراما، أنمي، ألعاب، رياضة، تريند… وباكدجات Dexter وHarry Potter وMarvel. وكل سؤال فيه صورة ومستوى صعوبة.',
      mix: '{cats} category و{qs} question: مصري، دراما، أنمي، games، رياضة، Trend… وباكدجات Dexter وHarry Potter وMarvel. كل سؤال بـ image وlevel.',
      en: '{cats} categories and {qs} questions: Egyptian, drama, anime, games, sports, trends… plus Dexter, Harry Potter and Marvel packs. Every question has artwork and a difficulty level.'
    },
    feat2: { ar: '6 وسائل مساعدة: دابل، ريّح، حرامي، أتدلع، رنة، بومب.', mix: '6 power-ups: دابل، ريّح، حرامي، أتدلع، رنة، بومب.', en: '6 power-ups: Double, Rayyeh, Harami, Et-dal3, Ranna, Bomb.' },
    feat3: {
      ar: '3 مستويات صعوبة: سهل 100 نقطة، متوسط 200، صعب 300 — والدابل بيضاعف.',
      mix: '3 difficulty levels: سهل = 100 pts، متوسط = 200، صعب = 300 — والدابل ×2.',
      en: '3 difficulty levels: Easy = 100 pts, Medium = 200, Hard = 300 — and Double multiplies by 2.'
    },
    feat4: { ar: 'أونلاين بكود أوضة من غير حساب — كل واحد يجاوب من موبايله.', mix: 'Online بـ room code من غير account — كل واحد يجاوب من موبايله.', en: 'Online with a room code and no account — everyone answers from their phone.' },
    footnote: { ar: 'قعدة — نسخة مفتوحة مستوحاة من فكرة فزلكة، بمحتوى جديد وكل الفئات متاحة.', mix: 'قعدة — open rebuild inspired by فزلكة: original content، كل الفئات unlocked.', en: 'Qa3da — an open rebuild inspired by Fazlka: original content, every category unlocked.' },

    back: { ar: 'رجوع', mix: 'Back', en: 'Back' },
    joinTitle: { ar: 'انضم لأوضة', mix: 'Join Room', en: 'Join a room' },
    yourName: { ar: 'اسمك', mix: 'Your name', en: 'Your name' },
    namePh: { ar: 'اكتب اسمك', mix: 'Type your name', en: 'Type your name' },
    roomCodeLbl: { ar: 'كود الأوضة', mix: 'Room code', en: 'Room code' },
    enterRoom: { ar: 'ادخل الأوضة', mix: 'Enter Room', en: 'Enter room' },
    joinHint: { ar: 'الكود من 4 حروف/أرقام. هتلاقيه عند صاحب الأوضة.', mix: 'الكود 4 chars — هتلاقيه عند صاحب الـroom.', en: 'The code is 4 letters/digits — the host has it.' },

    setupTitle: { ar: 'إعداد اللعبة', mix: 'Game Setup', en: 'Game setup' },
    teamsLbl: { ar: 'الفرق', mix: 'Teams', en: 'Teams' },
    nTeams: { ar: '{n} فرق', mix: '{n} teams', en: '{n} teams' },
    qPerTeamLbl: { ar: 'عدد الأسئلة لكل فريق', mix: 'Questions per team', en: 'Questions per team' },
    nPerTeam: { ar: '{n} لكل فريق', mix: '{n} per team', en: '{n} per team' },
    powerupsLbl: { ar: 'وسائل المساعدة', mix: 'Power-ups', en: 'Power-ups' },
    powerAll: { ar: 'كل الوسائل مفتوحة', mix: 'All power-ups unlocked', en: 'All power-ups unlocked' },
    powerRandom3: { ar: '٣ عشوائية لكل فريق', mix: '3 random per team', en: '3 random per team' },
    catsLbl: { ar: 'الفئات (مختار {n} — سعة اللوحة {c} سؤال)', mix: 'Categories ({n} picked — board holds {c} questions)', en: 'Categories ({n} picked — board holds {c} questions)' },
    catsAll: { ar: 'اختار الكل', mix: 'Select all', en: 'Select all' },
    catsRand: { ar: '{n} فئات عشوائية', mix: '{n} random categories', en: '{n} random categories' },
    catsClear: { ar: 'مسح', mix: 'Clear', en: 'Clear' },
    startGame: { ar: 'ابدأ اللعبة 🎯', mix: 'Start Game 🎯', en: 'Start game 🎯' },
    pickCatsFirst: { ar: 'اختار فئات الأول', mix: 'Pick categories first', en: 'Pick categories first' },
    needMoreCats: { ar: 'محتاج فئات أكتر ({n} سؤال)', mix: 'Need more categories ({n} questions)', en: 'Need more categories ({n} questions)' },
    perTeamHint: { ar: 'الأسئلة بتتوزع على الفئات المتختارة تلقائياً — كل ما تختار فئات أكتر، كل ما السعة تكبر.', mix: 'الأسئلة بتتوزع تلقائياً على الفئات المتختارة — فئات أكتر = سعة أكبر.', en: 'Questions spread automatically across your picked categories — more categories, more capacity.' },

    lobbyTitle: { ar: 'اللوبي', mix: 'Lobby', en: 'Lobby' },
    roomReady: { ar: 'الأوضة جاهزة', mix: 'Room Ready', en: 'Room is ready' },
    roomThis: { ar: 'الأوضة دي — استنى المضيف يبدأ', mix: 'الأوضة دي — استنى المضيف يبدأ', en: 'This room — waiting for the host to start' },
    copyLink: { ar: 'انسخ اللينك', mix: 'Copy Link', en: 'Copy link' },
    linkCopied: { ar: 'اتنسخ اللينك ✓', mix: 'Link copied ✓', en: 'Link copied ✓' },
    lobbyJoinHint: { ar: 'صحابك يفتحوا اللينك أو يدخلوا الكود من «انضم بكود» — من غير أي حساب.', mix: 'صحابك يفتحوا اللينك أو يدخلوا الكود — no account.', en: 'Friends open the link or join with the code — no account needed.' },
    pickTeamLbl: { ar: 'اختار فريقك', mix: 'Pick your team', en: 'Pick your team' },
    clientHint: {
      ar: 'لما السؤال يظهر لفريقك، هتلاقي 4 اختيارات على موبايلك. أول واحدة صح تاخد النقط.',
      mix: 'لما السؤال يظهر لفريقك، هتلاقي 4 options على موبايلك — أول واحدة صح تاخد النقط.',
      en: 'When your team\'s question appears, you get 4 options on your phone. First correct pick takes the points.'
    },
    leaveRoom: { ar: 'اخرج من الأوضة', mix: 'Leave Room', en: 'Leave room' },
    closeRoom: { ar: 'اقفل الأوضة', mix: 'Close Room', en: 'Close room' },
    catsDetails: { ar: 'الفئات ({n} مختارة — سعة {c} سؤال)', mix: 'Categories ({n} picked — {c} questions)', en: 'Categories ({n} picked — {c} questions)' },

    connOnline: { ar: 'متصل', mix: 'Online', en: 'Online' },
    connConnecting: { ar: 'بيتصل…', mix: 'Connecting…', en: 'Connecting…' },
    connReconnecting: { ar: 'بيعيد الاتصال…', mix: 'Reconnecting…', en: 'Reconnecting…' },
    connOffline: { ar: 'مقطوع', mix: 'Offline', en: 'Offline' },
    connError: { ar: 'خطأ في الاتصال', mix: 'Connection error', en: 'Connection error' },
    connClosed: { ar: 'مقفول', mix: 'Closed', en: 'Closed' },
    connWaitingHost: { ar: 'مستني المضيف…', mix: 'Waiting for host…', en: 'Waiting for the host…' },

    turnPick: { ar: 'دور <b>{t}</b> — اختار فئة', mix: '<b>{t}</b> — pick a category', en: '<b>{t}</b> — pick a category' },
    turnAnswer: { ar: 'الإجابة على <b>{t}</b>', mix: '{t} — your answer', en: '<b>{t}</b> to answer' },
    turnHarami: { ar: '🥷 حرامي — الإجابة على <b>{t}</b>', mix: '🥷 Harami — {t} answers', en: '🥷 Harami — <b>{t}</b> to answer' },
    turnBomb: { ar: '💣 بومب — الإجابة على <b>{t}</b>', mix: '💣 Bomb — {t} answers', en: '💣 Bomb — <b>{t}</b> to answer' },
    turnResult: { ar: 'النتيجة', mix: 'Result', en: 'Result' },
    turnEnded: { ar: 'اللعبة خلصت', mix: 'Game Over', en: 'Game over' },
    boardTitle: { ar: 'اختار فئة', mix: 'Pick a Category', en: 'Pick a category' },
    boardTitleClient: { ar: 'اللوحة', mix: 'Board', en: 'Board' },
    boardProgress: { ar: 'سؤال {a} من {b}', mix: 'Question {a}/{b}', en: 'Question {a} of {b}' },
    waitingPick: { ar: 'مستنيين {t} يختاروا فئة 👀', mix: 'Waiting for {t} to pick 👀', en: 'Waiting for {t} to pick a category 👀' },
    revealShow: { ar: 'اعرض الإجابة', mix: 'Show Answer', en: 'Show answer' },
    revealHide: { ar: 'اخفي الإجابة', mix: 'Hide Answer', en: 'Hide answer' },
    answerLbl: { ar: 'الإجابة', mix: 'Answer', en: 'Answer' },
    judgeOk: { ar: 'صح ✅', mix: 'Correct ✅', en: 'Correct ✅' },
    judgeNo: { ar: 'غلط ❌', mix: 'Wrong ❌', en: 'Wrong ❌' },
    manualOk: { ar: 'صح يدوي ✅', mix: 'Force Correct ✅', en: 'Force correct ✅' },
    manualNo: { ar: 'غلط يدوي ❌', mix: 'Force Wrong ❌', en: 'Force wrong ❌' },
    yourTurn: { ar: 'دورك! اختار إجابة واحدة صح.', mix: 'Your turn! Pick one correct answer.', en: 'Your turn! Pick one correct answer.' },
    waitingAnswer: { ar: 'مستنيين إجابة {t}…', mix: 'Waiting for {t} to answer…', en: 'Waiting for {t} to answer…' },
    hostTip: {
      ar: 'المضيف: يجاوب من الشاشة أو يسيب الفريق يجاوب من موبايله',
      mix: 'Host: جاوب من الشاشة أو سيب الفريق يجاوب من موبايله',
      en: 'Host: answer on this screen or let the team answer from their phones'
    },
    waitingHostNext: { ar: 'مستنيين المضيف يكمل…', mix: 'Waiting for the host…', en: 'Waiting for the host…' },
    nextQ: { ar: 'السؤال اللي بعده ←', mix: 'Next Question ←', en: 'Next question ←' },
    finalResultBtn: { ar: 'النتيجة النهائية 🏁', mix: 'Final Results 🏁', en: 'Final results 🏁' },
    resultOk: { ar: 'إجابة صح!', mix: 'Correct!', en: 'Correct!' },
    resultBad: { ar: 'إجابة غلط', mix: 'Wrong answer', en: 'Wrong answer' },
    answerWas: { ar: 'الإجابة الصح: <b>{a}</b>', mix: 'Correct answer: <b>{a}</b>', en: 'Correct answer: <b>{a}</b>' },
    newGame: { ar: 'لعبة جديدة', mix: 'New Game', en: 'New game' },
    backToLobby: { ar: 'ارجع للوبي', mix: 'Back to Lobby', en: 'Back to lobby' },
    waitingNewGame: { ar: 'مستنيين المضيف يبدأ لعبة جديدة…', mix: 'Waiting for the host to start a new game…', en: 'Waiting for the host to start a new game…' },
    tie: { ar: 'تعادل! 🤝', mix: 'Tie! 🤝', en: 'Tie! 🤝' },
    winner: { ar: 'كسب {t}! 🏆', mix: '{t} wins! 🏆', en: '{t} wins! 🏆' },
    seconds: { ar: '{n} ث', mix: '{n}s', en: '{n}s' },
    tagDouble: { ar: '×2 دابل', mix: '×2 Double', en: '×2 Double' },
    tagRaye: { ar: '🙅 ريّح', mix: '🙅 Rayyeh', en: '🙅 Rayyeh' },
    tagHarami: { ar: '🥷 حرامي', mix: '🥷 Harami', en: '🥷 Harami' },
    tagBomb: { ar: '💣 بومب', mix: '💣 Bomb', en: '💣 Bomb' },
    tagAttempts: { ar: '✌️ {n} محاولات', mix: '✌️ {n} tries', en: '✌️ {n} tries' },
    tagYear: { ar: 'سنة ±1', mix: 'Year ±1', en: 'Year ±1' },
    level1: { ar: 'سهل', mix: 'Easy', en: 'Easy' },
    level2: { ar: 'متوسط', mix: 'Medium', en: 'Medium' },
    level3: { ar: 'صعب', mix: 'Hard', en: 'Hard' },
    pts: { ar: '{n} نقطة', mix: '{n} pts', en: '{n} pts' },
    tfTrue: { ar: 'صح ✅', mix: 'True ✅', en: 'True ✅' },
    tfFalse: { ar: 'غلط ❌', mix: 'False ❌', en: 'False ❌' },
    noteOk: { ar: 'إجابة صح', mix: 'إجابة صح', en: 'Correct answer' },
    noteOkDouble: { ar: 'إجابة صح — والدابل ضاعفت!', mix: 'إجابة صح — Double ×2!', en: 'Correct — and Double multiplied it!' },
    noteBad: { ar: 'إجابة غلط', mix: 'إجابة غلط', en: 'Wrong answer' },
    noteHaramiOk: { ar: 'الحرامي جاوب صح — السؤال بقى ليه!', mix: 'الحرامي جاوب صح — السؤال بقى ليه!', en: 'The thief answered correctly — the question is theirs!' },
    noteHaramiBad: { ar: 'الحرامي غلط — النقط رجعت لصاحب السؤال', mix: 'الحرامي غلط — النقط رجعت لصاحب السؤال', en: 'The thief missed — points go back to the question owner' },
    noteBombOk: { ar: 'جاوب السؤال المرمي — خد النقط', mix: 'جاوب السؤال المرمي — خد النقط', en: 'Answered the thrown question — points taken' },
    noteBombBad: { ar: 'اللي اترمي عليه السؤال غلط — نقص نقط', mix: 'اللي اترمي عليه السؤال غلط — نقص نقط', en: 'Missed the thrown question — points deducted' },
    pwrGone: { ar: 'خلصت', mix: 'used', en: 'used' },
    toastRanna: { ar: '📞 رنة: 30 ثانية زيادة', mix: '📞 Ranna: +30 seconds', en: '📞 Ranna: +30 seconds' },
    toastRannaTeam: { ar: '📞 الفريق استخدم رنة: 30 ثانية زيادة', mix: '📞 Team used Ranna: +30 seconds', en: '📞 Team used Ranna: +30 seconds' },
    toastNoServer: { ar: 'تعذر الاتصال بالسيرفر. جرّب تاني.', mix: 'تعذر الاتصال بالسيرفر. جرّب تاني.', en: 'Couldn\'t reach the server. Try again.' },
    toastBadCode: { ar: 'اكتب كود صح (4 حروف/أرقام)', mix: 'Enter a valid 4-character code', en: 'Enter a valid 4-character code' },
    toastPickCat: { ar: 'اختار فئة واحدة على الأقل', mix: 'Pick at least one category', en: 'Pick at least one category' },
    toastNeedCats: { ar: 'اختار فئات أكتر عشان تكفي الأسئلة', mix: 'Pick more categories — not enough questions', en: 'Pick more categories — not enough questions' },

    pwrDouble: { ar: 'دابل', mix: 'دابل ×2', en: 'Double' },
    pwrRaye: { ar: 'ريّح', mix: 'ريّح', en: 'Rayyeh' },
    pwrHarami: { ar: 'حرامي', mix: 'حرامي', en: 'Harami' },
    pwrEtdal3: { ar: 'أتدلع', mix: 'أتدلع', en: 'Et-dal3' },
    pwrRanna: { ar: 'رنة', mix: 'رنة', en: 'Ranna' },
    pwrBomb: { ar: 'بومب', mix: 'بومب', en: 'Bomb' },
    pwrDoubleD: { ar: 'ضعف نقط السؤال لو جاوبت صح', mix: 'ضعف نقط السؤال لو جاوبت صح', en: 'Double the question points if you answer correctly' },
    pwrRayeD: { ar: 'امنع الفريق التاني يسرق سؤالك', mix: 'امنع الفريق التاني يسرق سؤالك', en: 'Stop the other team from stealing your question' },
    pwrHaramiD: { ar: 'اسرق سؤال خصمك — لو غلطت النقط تروح ليه', mix: 'اسرق سؤال خصمك — لو غلطت النقط تروح ليه', en: 'Steal your rival\'s question — miss it and the points go to them' },
    pwrEtdal3D: { ar: 'إجابتين بدل إجابة', mix: 'إجابتين بدل إجابة', en: 'Two answers instead of one' },
    pwrRannaD: { ar: 'كلم صاحبك 30 ثانية زيادة', mix: 'كلم صاحبك 30 ثانية زيادة', en: 'Call a friend — 30 extra seconds' },
    pwrBombD: { ar: 'ارمي السؤال للفريق التاني — لو غلط ينقص', mix: 'ارمي السؤال للفريق التاني — لو غلط ينقص', en: 'Throw the question to the other team — miss and they lose points' }
  };
  var PWR_LABEL = { double: 'pwrDouble', rayeh: 'pwrRaye', harami: 'pwrHarami', etdal3: 'pwrEtdal3', ranna: 'pwrRanna', bomb: 'pwrBomb' };
  var PWR_DESC = { double: 'pwrDoubleD', rayeh: 'pwrRayeD', harami: 'pwrHaramiD', etdal3: 'pwrEtdal3D', ranna: 'pwrRannaD', bomb: 'pwrBombD' };
  var PWR_ICON = { double: '×2', rayeh: '🙅', harami: '🥷', etdal3: '✌️', ranna: '📞', bomb: '💣' };

  var S = {
    screen: 'home',
    role: 'host',
    local: true,
    lang: 'mix',
    me: { id: NET.newId(), name: '', team: 0 },
    joinCode: '',
    setup: {
      names: ['الفريق الأزرق', 'الفريق الأحمر', 'الفريق الأخضر', 'الفريق البنفسجي'],
      teamCount: 2, perTeam: 5, powerMode: 'all',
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

  function t(key, vars) {
    var o = T[key];
    var s = o ? (o[S.lang] || o.ar) : key;
    if (vars) s = s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; });
    return s;
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function g() { return S.env.g; }
  function canControl() { return S.role === 'host'; }
  function cleanName(s) { return String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'لاعب'; }
  function selCats() { return CATS.filter(function (c) { return S.setup.cats[c.id]; }); }
  function selIds() { return selCats().map(function (c) { return c.id; }); }
  function randCats(n) {
    var out = {};
    E.shuffle(CATS.map(function (c) { return c.id; }), Math.random).slice(0, n).forEach(function (id) { out[id] = 1; });
    return out;
  }
  function perCategoryFor(catList, perTeam, teams) {
    return Math.max(3, Math.ceil((perTeam * teams) / Math.max(1, catList.length)));
  }
  function capacityFor(catList, perTeam, teams) {
    var pc = perCategoryFor(catList, perTeam, teams);
    return catList.reduce(function (n, c) { return n + Math.min(pc, c.qs.length); }, 0);
  }
  function pwrName(pid) { return t(PWR_LABEL[pid] || pid); }
  function pwrDesc(pid) { return t(PWR_DESC[pid] || pid); }

  /* question text / answer localized */
  function qMain(c) {
    if (S.lang === 'en' && c.en && c.en.q) return c.en.q;
    return c.q;
  }
  function qSub(c) {
    if (S.lang === 'mix' && c.en && c.en.q) return c.en.q;
    if (S.lang === 'en' && !(c.en && c.en.q)) return c.q;
    return '';
  }
  function aMain(c) {
    if (c.type === 'tf') {
      var isTrue = String(c.a).trim() === 'صح';
      return isTrue ? t('tfTrue') : t('tfFalse');
    }
    if (S.lang === 'en' && c.en && c.en.a) return c.en.a;
    return c.a;
  }
  function optText(o) {
    if (o === '__true') return t('tfTrue');
    if (o === '__false') return t('tfFalse');
    return o;
  }
  function levelName(d) { return t('level' + d); }
  function levelEmoji(d) { return d === 1 ? '🟢' : d === 2 ? '🟡' : '🔴'; }

  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2400);
  }

  /* ---------------- theme / lang ---------------- */
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('qa3da-theme', theme); } catch (e) {}
    var b = $('#themeBtn');
    if (b) b.textContent = theme === 'dark' ? '☀️' : '🌙';
  }
  function toggleTheme() { applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); }

  function applyLang(lang) {
    S.lang = (lang === 'ar' || lang === 'en') ? lang : 'mix';
    var html = document.documentElement;
    html.lang = S.lang === 'en' ? 'en' : 'ar';
    html.dir = S.lang === 'en' ? 'ltr' : 'rtl';
    html.dataset.lang = S.lang;
    try { localStorage.setItem('qa3da-lang', S.lang); } catch (e) {}
  }
  function cycleLang() {
    applyLang(S.lang === 'ar' ? 'mix' : S.lang === 'mix' ? 'en' : 'ar');
    render();
  }
  function langLabel() { return S.lang === 'ar' ? 'ع' : S.lang === 'mix' ? 'AR+EN' : 'EN'; }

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

  function broadcast() {
    if (S.local || !S.room.net || S.role !== 'host') return;
    var now = Date.now();
    prunePlayers(now);
    S.rev += 1;
    S.env.now = now;
    S.room.net.publish('s', {
      k: 's', rev: S.rev, host: S.room.hostId, hostName: S.room.hostName,
      screen: S.screen, code: S.room.code, lang: S.lang,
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
      toast(t('toastRanna'));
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
            toast(t('toastRannaTeam'));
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
    S.setup.perTeam = 5;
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
      toast(t('toastNoServer'));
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
    if (code.length < 4) { toast(t('toastBadCode')); return; }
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
      toast(t('toastNoServer'));
      render();
    });
  }

  function pickTeamClient(team) {
    if (S.role !== 'client') return;
    S.me.team = team === 1 ? 1 : 0;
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
  function catMeta() {
    return selCats().map(function (c) {
      return { id: c.id, name: c.name, icon: c.icon, color: c.color, qsCount: c.qs.length };
    });
  }

  function startLocalMatch() {
    var sc = S.setup;
    var cats = selCats();
    var need = sc.perTeam * sc.teamCount;
    if (!cats.length) { toast(t('toastPickCat')); return; }
    if (capacityFor(cats, sc.perTeam, sc.teamCount) < need) { toast(t('toastNeedCats')); return; }
    var names = sc.names.slice(0, sc.teamCount);
    S.local = true; S.role = 'host';
    S.env.g = E.createMatch({
      names: names, categories: catMeta(),
      perTeam: sc.perTeam, powerups: sc.powerMode, seed: Date.now()
    });
    S.env.timerEnd = 0; S.env.timerTotal = QUESTION_MS;
    S.ui.reveal = false;
    S.screen = 'game';
    render();
  }

  function startRoomMatch() {
    if (S.role !== 'host' || S.local) return;
    var sc = S.setup;
    var cats = selCats();
    if (!cats.length) { toast(t('toastPickCat')); return; }
    if (capacityFor(cats, sc.perTeam, 2) < sc.perTeam * 2) { toast(t('toastNeedCats')); return; }
    S.env.g = E.createMatch({
      names: [sc.names[0], sc.names[1]],
      categories: catMeta(),
      perTeam: sc.perTeam, powerups: sc.powerMode, seed: Date.now()
    });
    S.env.timerEnd = 0; S.env.timerTotal = QUESTION_MS;
    S.screen = 'game';
    broadcast(); render();
  }

  function playAgain() {
    if (!canControl()) return;
    if (S.local) { S.env.g = null; S.screen = 'setup'; render(); return; }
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

  function updateTimerDom() {
    var fill = document.getElementById('timerFill');
    var num = document.getElementById('timerNum');
    var box = document.getElementById('timerBox');
    if (!fill || !num || !box) return;
    var rem = Math.max(0, remainingMs());
    var total = S.env.timerTotal || QUESTION_MS;
    var pct = Math.max(0, Math.min(100, (rem / total) * 100));
    fill.style.width = pct.toFixed(1) + '%';
    num.textContent = t('seconds', { n: Math.ceil(rem / 1000) });
    box.classList.toggle('low', rem <= 10000);
  }

  function tick() {
    var st = g();
    if (S.screen === 'game' && st && st.phase === 'question') {
      updateTimerDom();
      if (canControl() && remainingMs() <= 0 && !S.ui.busy) {
        S.ui.busy = true;
        var r = E.judge(st, false);
        S.env.timerEnd = 0;
        if (r.ok) afterChange();
        S.ui.busy = false;
      }
    }
    var chip = document.getElementById('connChip');
    if (chip && S.role === 'client') {
      var fresh = S.room.hostId && (Date.now() - S.room.lastHeard < 15000);
      if (fresh && S.room.status === 'online') { chip.classList.add('online'); chip.classList.remove('offline'); }
      else if (S.room.status !== 'online') { chip.classList.add('offline'); chip.classList.remove('online'); }
      var lbl = chip.querySelector('span');
      if (lbl) {
        var s = S.room.status;
        lbl.textContent = s === 'online' ? (fresh || !S.room.hostId ? (fresh ? t('connOnline') : t('connWaitingHost')) : t('connWaitingHost'))
          : s === 'connecting' ? t('connConnecting') : s === 'reconnecting' ? t('connReconnecting') : s === 'offline' ? t('connOffline') : s === 'error' ? t('connError') : t('connClosed');
      }
    }
  }

  /* ---------------- views ---------------- */
  function viewHome() {
    function stat(num, label) { return '<div class="stat"><b>' + num + '</b> ' + label + '</div>'; }
    return '<section class="hero reveal">' +
        '<div class="hero-glow" aria-hidden="true"></div>' +
        '<span class="hero-kicker">✦ ' + t('homeKicker') + '</span>' +
        '<h1>قعدة<span class="dot">.</span></h1>' +
        '<p>' + t('homeP') + '</p>' +
        '<div class="stats">' + stat(CATS.length, t('statCats')) + stat(TOTAL_Q, t('statQs')) + stat(6, t('statPower')) + stat(0, t('statAcc')) + '</div>' +
      '</section>' +
      '<div class="mode-grid">' +
        '<button class="mode wide" data-act="start-local">' +
          '<span class="mode-ico">📱</span>' +
          '<span class="mode-body"><h3>' + t('modeLocalT') + '</h3><p>' + t('modeLocalD') + '</p><span class="pill">' + t('modeLocalP') + '</span></span>' +
        '</button>' +
        '<button class="mode" data-act="create-room">' +
          '<span class="mode-ico">🟢</span>' +
          '<span class="mode-body"><h3>' + t('modeRoomT') + '</h3><p>' + t('modeRoomD') + '</p><span class="pill">' + t('modeRoomP') + '</span></span>' +
        '</button>' +
        '<button class="mode" data-act="open-join">' +
          '<span class="mode-ico">🔑</span>' +
          '<span class="mode-body"><h3>' + t('modeJoinT') + '</h3><p>' + t('modeJoinD') + '</p><span class="pill">' + t('modeJoinP') + '</span></span>' +
        '</button>' +
      '</div>' +
      '<div class="card">' +
        '<h3 class="card-title">' + t('featTitle') + '</h3>' +
        '<ul class="feature-list">' +
          '<li>' + t('feat1', { cats: CATS.length, qs: TOTAL_Q }) + '</li>' +
          '<li>' + t('feat2') + '</li>' +
          '<li>' + t('feat3') + '</li>' +
          '<li>' + t('feat4') + '</li>' +
        '</ul>' +
      '</div>' +
      '<div class="footnote">' + t('footnote') + '</div>';
  }

  function viewJoin() {
    return '<section class="card reveal">' +
      '<div class="section-title"><h2>' + t('joinTitle') + '</h2><button class="btn ghost small" data-act="goto-home">' + t('back') + '</button></div>' +
      '<div class="field"><label>' + t('yourName') + '</label><input class="input" data-bind="join-name" maxlength="16" placeholder="' + esc(t('namePh')) + '" value="' + esc(S.me.name) + '"></div>' +
      '<div class="field"><label>' + t('roomCodeLbl') + '</label><input class="input code-input" data-bind="join-code" maxlength="6" placeholder="ABCD" value="' + esc(S.joinCode) + '"></div>' +
      '<button class="btn block" data-act="join-submit">' + t('enterRoom') + '</button>' +
      '<p class="muted small" style="margin-top:10px">' + t('joinHint') + '</p>' +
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
      return '<button class="cat-pick ' + (sc.cats[c.id] ? 'on' : '') + '" data-act="toggle-cat" data-id="' + c.id + '" style="--c:' + c.color + '">' +
        '<span class="cat-art" style="background:linear-gradient(140deg,' + ART.shade(c.color, .25) + ',' + c.color + ')">' + ART.motif(c.id, 'mini-motif') + '</span>' +
        '<span class="cat-pick-body"><span class="nm">' + esc(c.name) + '</span><span class="cnt">' + c.qs.length + ' ' + esc(t('statQs')) + '</span></span></button>';
    }).join('');
    return '<div class="chip-row">' + chips + '</div><div class="cat-grid">' + tiles + '</div>';
  }

  function viewSetup() {
    var sc = S.setup;
    var cats = selCats();
    var capacity = capacityFor(cats, sc.perTeam, sc.teamCount);
    var need = sc.perTeam * sc.teamCount;
    var canStart = cats.length > 0 && capacity >= need;

    var teamRows = '';
    for (var i = 0; i < sc.teamCount; i++) {
      teamRows += '<div class="team-row"><span class="team-dot" style="background:' + TEAM_COLORS[i % 4] + '"></span>' +
        '<input class="input" data-bind="team-name" data-i="' + i + '" maxlength="18" value="' + esc(sc.names[i]) + '"></div>';
    }

    var countBtns = [2, 3, 4].map(function (n) {
      return '<button class="' + (sc.teamCount === n ? 'on' : '') + '" data-act="setup-count" data-n="' + n + '">' + t('nTeams', { n: n }) + '</button>';
    }).join('');
    var perteamBtns = PER_TEAM_OPTIONS.map(function (n) {
      return '<button class="' + (sc.perTeam === n ? 'on' : '') + '" data-act="setup-perteam" data-n="' + n + '">' + t('nPerTeam', { n: n }) + '</button>';
    }).join('');
    var powerBtns =
      '<button class="' + (sc.powerMode === 'all' ? 'on' : '') + '" data-act="setup-power" data-m="all">' + t('powerAll') + '</button>' +
      '<button class="' + (sc.powerMode === 'random3' ? 'on' : '') + '" data-act="setup-power" data-m="random3">' + t('powerRandom3') + '</button>';
    var randCount = Math.max(8, Math.ceil(need / 3));

    return '<section class="card reveal">' +
      '<div class="section-title"><h2>' + t('setupTitle') + '</h2><button class="btn ghost small" data-act="goto-home">' + t('back') + '</button></div>' +
      '<div class="field"><label>' + t('teamsLbl') + '</label>' +
        '<div class="seg" style="margin-bottom:10px">' + countBtns + '</div>' + teamRows +
      '</div>' +
      '<div class="field"><label>' + t('qPerTeamLbl') + '</label><div class="seg seg-wrap">' + perteamBtns + '</div>' +
        '<p class="muted small" style="margin:8px 0 0">' + t('perTeamHint') + '</p></div>' +
      '<div class="field"><label>' + t('powerupsLbl') + '</label><div class="seg">' + powerBtns + '</div></div>' +
      '<div class="field">' +
        '<label>' + t('catsLbl', { n: cats.length, c: capacity }) + '</label>' +
        '<div class="btn-row" style="margin-bottom:8px">' +
          '<button class="btn ghost small" data-act="cats-all">' + t('catsAll') + '</button>' +
          '<button class="btn ghost small" data-act="cats-rand">' + t('catsRand', { n: randCount }) + '</button>' +
          '<button class="btn ghost small" data-act="cats-clear">' + t('catsClear') + '</button>' +
        '</div>' +
        catPickerHTML() +
      '</div>' +
      '<div class="sticky-cta"><button class="btn block btn-hero" data-act="setup-start" ' + (canStart ? '' : 'disabled') + '>' +
        (canStart ? t('startGame') : (cats.length === 0 ? t('pickCatsFirst') : t('needMoreCats', { n: need }))) +
      '</button></div>' +
    '</section>';
  }

  function statusChip() {
    var s = S.room.status;
    var cls = s === 'online' ? 'online' : (s === 'connecting' || s === 'reconnecting') ? '' : 'offline';
    var txt = s === 'online' ? t('connOnline') : s === 'connecting' ? t('connConnecting') : s === 'reconnecting' ? t('connReconnecting') : s === 'offline' ? t('connOffline') : s === 'error' ? t('connError') : t('connClosed');
    return '<span class="chip-status ' + cls + '" id="connChip"><i class="dotl"></i><span>' + txt + '</span></span>';
  }

  function playersHTML(names) {
    var pl = S.room.players || {};
    return '<div class="players">' + [0, 1].map(function (tm) {
      var list = Object.keys(pl).filter(function (id) { return pl[id] && pl[id].team === tm; })
        .map(function (id) { return '<li>' + esc(pl[id].name) + (id === S.me.id && !S.local ? ' <span class="muted">(أنت)</span>' : '') + '</li>'; }).join('');
      return '<div class="players-col col-' + tm + '"><h4><span class="team-dot" style="background:' + TEAM_COLORS[tm] + '"></span>' + esc(names[tm]) + '</h4><ul>' + (list || '<li class="muted empty">—</li>') + '</ul></div>';
    }).join('') + '</div>';
  }

  function viewLobby() {
    var names = [S.setup.names[0], S.setup.names[1]];
    if (S.role === 'client') {
      var teamBtns = [0, 1].map(function (tm) {
        return '<button class="btn team-pick ' + (S.me.team === tm ? '' : 'ghost') + '" data-act="pick-team" data-t="' + tm + '">' + (tm === 0 ? '🟦 ' : '🟥 ') + esc(names[tm]) + '</button>';
      }).join('');
      return '<section class="card code-card reveal">' +
        '<div class="section-title"><h2>' + t('lobbyTitle') + '</h2>' + statusChip() + '</div>' +
        '<div class="code-big">' + esc(S.room.code) + '</div>' +
        '<div class="muted small">' + t('roomThis') + '</div>' +
        playersHTML(names) +
        '<div class="field" style="margin-top:14px"><label>' + t('pickTeamLbl') + '</label><div class="team-switch">' + teamBtns + '</div></div>' +
        '<p class="muted small">' + t('clientHint') + '</p>' +
        '<button class="btn ghost small" data-act="goto-home" style="margin-top:8px">' + t('leaveRoom') + '</button>' +
      '</section>';
    }

    var sc = S.setup;
    var cats = selCats();
    var capacity = capacityFor(cats, sc.perTeam, 2);
    var need = sc.perTeam * 2;
    var canStart = cats.length > 0 && capacity >= need;
    var link = location.origin + location.pathname + '?r=' + S.room.code;
    var perteamBtns = PER_TEAM_OPTIONS.map(function (n) {
      return '<button class="' + (sc.perTeam === n ? 'on' : '') + '" data-act="setup-perteam" data-n="' + n + '">' + t('nPerTeam', { n: n }) + '</button>';
    }).join('');
    var powerBtns =
      '<button class="' + (sc.powerMode === 'all' ? 'on' : '') + '" data-act="setup-power" data-m="all">' + t('powerAll') + '</button>' +
      '<button class="' + (sc.powerMode === 'random3' ? 'on' : '') + '" data-act="setup-power" data-m="random3">' + t('powerRandom3') + '</button>';

    return '<section class="card code-card reveal">' +
        '<div class="section-title"><h2>' + t('roomReady') + '</h2>' + statusChip() + '</div>' +
        '<div class="code-big">' + esc(S.room.code) + '</div>' +
        '<div class="link-text">' + esc(link) + '</div>' +
        '<div class="btn-row" style="margin-top:10px"><button class="btn small" data-act="copy-link">' + t('copyLink') + '</button></div>' +
        playersHTML(names) +
        '<p class="muted small" style="margin-top:8px">' + t('lobbyJoinHint') + '</p>' +
      '</section>' +
      '<section class="card">' +
        '<div class="field"><label>' + t('qPerTeamLbl') + '</label><div class="seg seg-wrap">' + perteamBtns + '</div></div>' +
        '<div class="field"><label>' + t('powerupsLbl') + '</label><div class="seg">' + powerBtns + '</div></div>' +
        '<details class="field"><summary class="details-sum">' + t('catsDetails', { n: cats.length, c: capacity }) + '</summary>' +
          '<div class="btn-row" style="margin:8px 0">' +
            '<button class="btn ghost small" data-act="cats-all">' + t('catsAll') + '</button>' +
            '<button class="btn ghost small" data-act="cats-rand">' + t('catsRand', { n: 12 }) + '</button>' +
            '<button class="btn ghost small" data-act="cats-clear">' + t('catsClear') + '</button>' +
          '</div>' + catPickerHTML() +
        '</details>' +
        '<div class="sticky-cta"><button class="btn block btn-hero" data-act="room-start" ' + (canStart ? '' : 'disabled') + '>' +
          (canStart ? t('startGame') : t('needMoreCats', { n: need })) + '</button></div>' +
        '<button class="btn ghost small" data-act="goto-home" style="margin-top:8px">' + t('closeRoom') + '</button>' +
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
        var tm = st.teams[teamIdx];
        var has = !!tm.powerups[pid];
        var pendingActive = (pid === 'double' && st.pending.double) || (pid === 'rayeh' && st.pending.block);
        var activeNow = (pid === 'etdal3' && c && c.attempts >= 2) || (pid === 'ranna' && c && c.ranna);
        var disabled = !has || pendingActive || activeNow;
        var cls = (pendingActive || activeNow) ? 'hot' : '';
        html += '<button class="power-btn ' + cls + '" data-act="power" data-team="' + teamIdx + '" data-pid="' + pid + '" ' + (disabled ? 'disabled' : '') + ' title="' + esc(pwrDesc(pid)) + '">' +
          '<span class="ic">' + (PWR_ICON[pid] || '') + '</span>' + esc(pwrName(pid)) +
          '<small>' + esc(tm.name) + ((pendingActive || activeNow) ? ' ✓' : has ? '' : ' — ' + t('pwrGone')) + '</small></button>';
      });
    });
    return html ? '<div class="powerbar">' + html + '</div>' : '';
  }

  function scorebarHTML(st) {
    var active = st.phase === 'question' && st.current ? st.current.owner : st.turn;
    var showTurn = st.phase === 'board' || st.phase === 'question';
    var line;
    if (st.phase === 'board') {
      line = t('turnPick', { t: esc(st.teams[st.turn].name) });
    } else if (st.phase === 'question' && st.current) {
      var key = st.current.reason === 'harami' ? 'turnHarami' : st.current.reason === 'bomb' ? 'turnBomb' : 'turnAnswer';
      line = t(key, { t: esc(st.teams[st.current.owner].name) });
    } else if (st.phase === 'result') line = t('turnResult');
    else line = t('turnEnded');

    var cards = st.teams.map(function (tm, i) {
      var on = showTurn && active === i;
      return '<div class="score-team ' + (on ? 'active' : '') + '" style="' + (on ? '--tc:' + tm.color : '--tc:' + tm.color) + '">' +
        '<div class="nm">' + esc(tm.name) + '</div>' +
        '<div class="sc" style="color:' + tm.color + '">' + tm.score + '</div></div>';
    }).join('');
    return '<div class="turn-line">' + line + '</div><div class="scorebar">' + cards + '</div>';
  }

  function boardHTML(st) {
    var tiles = st.board.map(function (tl) {
      var dots = '';
      for (var i = 0; i < tl.total; i++) dots += '<span class="dot ' + (i < tl.left ? '' : 'off') + '"></span>';
      var dis = !canControl() || tl.left <= 0;
      return '<button class="tile" data-act="pick" data-id="' + tl.id + '" style="--tc:' + tl.color + '" ' + (dis ? 'disabled' : '') + '>' +
        '<span class="tile-art">' + ART.motif(tl.id, 'tile-motif') + '</span>' +
        '<span class="tile-foot"><span class="t-nm">' + esc(tl.name) + '</span><span class="t-left">' + dots + '</span></span></button>';
    }).join('');
    var asked = st.asked.reduce(function (a, b) { return a + b; }, 0);
    var total = st.perTeam * st.teams.length;
    return '<div class="reveal">' +
      '<div class="section-title"><h2>' + (canControl() ? t('boardTitle') : t('boardTitleClient')) + '</h2>' +
      '<span class="muted small">' + t('boardProgress', { a: asked + (st.phase === 'board' ? 1 : 0), b: total }) + '</span></div>' +
      (canControl() ? '' : '<div class="card waiting-card">' + t('waitingPick', { t: esc(st.teams[st.turn].name) }) + '</div>') +
      powerBarHTML(st, 'pre') +
      '<div class="board-grid">' + tiles + '</div>' +
    '</div>';
  }

  function posterFor(c, qText) {
    return ART.poster({
      id: c.catId, color: c.catColor, icon: c.catIcon, emoji: c.emoji || '',
      q: c.q, label: c.catName, en: qText || ''
    });
  }

  function questionHTML(st) {
    var c = st.current;
    if (!c) return '';
    var mc = !S.local;
    var ownerName = st.teams[c.owner].name;
    var tags = '<span class="tag tag-level lvl' + c.d + '">' + levelEmoji(c.d) + ' ' + levelName(c.d) + ' · ' + t('pts', { n: c.points }) + '</span>';
    if (c.double) tags += '<span class="tag double">' + t('tagDouble') + '</span>';
    if (c.stealBlocked) tags += '<span class="tag">' + t('tagRaye') + '</span>';
    if (c.reason === 'harami') tags += '<span class="tag harami">' + t('tagHarami') + '</span>';
    if (c.reason === 'bomb') tags += '<span class="tag bomb">' + t('tagBomb') + '</span>';
    if (c.attempts > 1) tags += '<span class="tag">' + t('tagAttempts', { n: c.attemptsLeft }) + '</span>';
    if (c.y) tags += '<span class="tag">' + t('tagYear') + '</span>';

    var sub = qSub(c);
    var html = '<div class="card q-card reveal">' +
      '<div class="q-art-wrap"><img class="q-art" alt="" src="' + posterFor(c) + '">' +
        '<span class="q-cat-chip" style="background:' + c.catColor + '">' + c.catIcon + ' ' + esc(c.catName) + '</span></div>' +
      '<div class="q-meta">' + tags + '</div>' +
      '<div class="q-text">' + esc(qMain(c)) + '</div>' +
      (sub ? '<div class="q-sub">' + esc(sub) + '</div>' : '') +
      '<div class="timer" id="timerBox"><div class="timer-fill" id="timerFill" style="width:100%"></div></div>' +
      '<div class="timer-num" id="timerNum">' + t('seconds', { n: Math.ceil(QUESTION_MS / 1000) }) + '</div>';

    if (!mc) {
      html += '<div class="answer-reveal ' + (S.ui.reveal ? '' : 'hidden') + '"><small>' + t('answerLbl') + '</small>' + esc(aMain(c)) + '</div>' +
        '<div class="btn-row" style="margin-top:12px">' +
          '<button class="btn ghost" data-act="reveal">' + (S.ui.reveal ? t('revealHide') : t('revealShow')) + '</button>' +
        '</div>' +
        '<div class="btn-row" style="margin-top:10px">' +
          '<button class="btn ok" data-act="judge" data-v="1">' + t('judgeOk') + '</button>' +
          '<button class="btn bad" data-act="judge" data-v="0">' + t('judgeNo') + '</button>' +
        '</div>';
    } else {
      var iAmOwner = S.role === 'client' && S.me.team === c.owner;
      var hostMode = canControl();
      var opts = c.options.map(function (o, i) {
        var elim = c.eliminated.indexOf(i) >= 0;
        var dis = elim || (!hostMode && !iAmOwner) || c.attemptsLeft <= 0;
        return '<button class="option ' + (elim ? 'eliminated' : '') + '" data-act="mc" data-idx="' + i + '" ' + (dis ? 'disabled' : '') + '>' +
          '<span class="opt-letter">' + LETTERS[i] + '</span><span class="opt-text">' + esc(optText(o)) + '</span></button>';
      }).join('');
      html += '<div class="options ' + (!hostMode && !iAmOwner ? 'locked' : '') + '">' + opts + '</div>' +
        '<p class="muted small" style="margin:10px 0 0">' +
          (S.role === 'client'
            ? (iAmOwner ? t('yourTurn') : t('waitingAnswer', { t: esc(ownerName) }))
            : t('hostTip')) +
        '</p>';
      if (hostMode) {
        html += '<div class="btn-row" style="margin-top:10px">' +
          '<button class="btn ok small" data-act="judge" data-v="1">' + t('manualOk') + '</button>' +
          '<button class="btn bad small" data-act="judge" data-v="0">' + t('manualNo') + '</button>' +
        '</div>';
      }
    }
    html += '</div>' + powerBarHTML(st, 'post');
    return html;
  }

  function resultNote(r) {
    if (r.reason === 'harami') return r.correct ? t('noteHaramiOk') : t('noteHaramiBad');
    if (r.reason === 'bomb') return r.correct ? t('noteBombOk') : t('noteBombBad');
    if (r.correct) return r.double ? t('noteOkDouble') : t('noteOk');
    return t('noteBad');
  }

  function resultHTML(st) {
    var r = st.result;
    if (!r) return '';
    var gains = r.gains.map(function (x) {
      return '<span class="gain ' + (x.delta >= 0 ? 'plus' : 'minus') + '">' + (x.delta >= 0 ? '+' : '') + x.delta + ' — ' + esc(st.teams[x.team].name) + '</span>';
    }).join('');
    var done = st.asked.every(function (a) { return a >= st.perTeam; }) || st.board.every(function (tl) { return tl.left <= 0; });
    var cta = canControl()
      ? '<button class="btn block btn-hero" data-act="next">' + (done ? t('finalResultBtn') : t('nextQ')) + '</button>'
      : '<div class="muted small">' + t('waitingHostNext') + '</div>';
    var art = r.emoji
      ? '<img class="res-art" alt="" src="' + ART.poster({ id: r.catId, color: (CAT[r.catId] && CAT[r.catId].color) || '#25bcec', icon: '❓', emoji: r.emoji, q: r.q }) + '">'
      : '';
    return '<div class="card result-card reveal">' +
      art +
      '<div class="result-mark">' + (r.correct ? '✅' : '❌') + '</div>' +
      '<div class="result-title ' + (r.correct ? 'ok' : 'bad') + '">' + (r.correct ? t('resultOk') : t('resultBad')) + '</div>' +
      '<div class="result-note">' + esc(resultNote(r)) + '</div>' +
      '<div class="result-gains">' + (gains || '<span class="gain">0</span>') + '</div>' +
      '<div class="result-answer">' + t('answerWas', { a: esc(aMain(r)) }) + '</div>' +
      '<div style="margin-top:16px">' + cta + '</div>' +
    '</div>';
  }

  function endedHTML(st) {
    var ws = E.winners(st);
    var tie = ws.length > 1;
    var title = tie ? t('tie') : t('winner', { t: esc(st.teams[ws[0]].name) });
    var rows = st.teams.map(function (tm, i) {
      return '<div class="end-row ' + (ws.indexOf(i) >= 0 ? 'win' : '') + '"><span>' + esc(tm.name) + '</span><span class="sc">' + tm.score + '</span></div>';
    }).join('');
    var cta = canControl()
      ? '<button class="btn block btn-hero" data-act="play-again">' + (S.local ? t('newGame') : t('backToLobby')) + '</button>'
      : '<div class="muted small">' + t('waitingNewGame') + '</div>';
    return '<div class="card end-card reveal">' +
      '<div class="trophy">' + (tie ? '🤝' : '🏆') + '</div>' +
      '<div class="end-title">' + title + '</div>' +
      '<div class="end-scores">' + rows + '</div>' + cta +
    '</div>';
  }

  function viewGame() {
    var st = g();
    if (!st) {
      return '<div class="card reveal waiting-card">' +
        '<div class="section-title"><h2>' + t('lobbyTitle') + '</h2>' + statusChip() + '</div>' +
        '<p class="muted">' + t('connWaitingHost') + '</p></div>';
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
    if (S.screen === 'game' && g() && g().phase === 'question') updateTimerDom();
    var b = $('#themeBtn');
    if (b) b.textContent = document.documentElement.dataset.theme === 'dark' ? '☀️' : '🌙';
    var sub = $('#brandSub'); if (sub) sub.textContent = t('brandSub');
    var lb = $('#langBtn'); if (lb) lb.textContent = langLabel();
    bindInputs();
  }

  function bindInputs() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-bind]'), function (el) {
      el.addEventListener('input', function () {
        var bind = el.getAttribute('data-bind');
        if (bind === 'team-name') S.setup.names[+el.getAttribute('data-i')] = el.value;
        else if (bind === 'join-name') S.me.name = el.value;
        else if (bind === 'join-code') {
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
      case 'lang': cycleLang(); break;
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
      case 'cats-rand': {
        var teams = S.screen === 'lobby' ? 2 : S.setup.teamCount;
        var need = S.setup.perTeam * teams;
        var n = S.screen === 'lobby' ? Math.max(10, Math.ceil(need / 3)) : Math.max(8, Math.ceil(need / 3));
        S.setup.cats = randCats(Math.min(n, CATS.length)); render(); break;
      }
      case 'setup-start': startLocalMatch(); break;
      case 'room-start': startRoomMatch(); break;
      case 'copy-link': {
        var link = location.origin + location.pathname + '?r=' + S.room.code;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(link).then(function () { toast(t('linkCopied')); }, function () { toast(link); });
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
    var savedTheme = 'light';
    try { savedTheme = localStorage.getItem('qa3da-theme') || 'light'; } catch (e) {}
    applyTheme(savedTheme === 'dark' ? 'dark' : 'light');
    var savedLang = 'mix';
    try { savedLang = localStorage.getItem('qa3da-lang') || 'mix'; } catch (e) {}
    applyLang(savedLang);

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
