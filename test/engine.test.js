/* قعدة — engine tests. Run: node test/engine.test.js */
const assert = require('assert');
const E = require('../public/engine.js');

function cat(id, qs) { return { id, name: id, icon: '❓', color: '#25bcec', qs }; }

const bank = [
  cat('a', [
    { q: 'س1', a: 'إجابة١', d: 1 }, { q: 'س2', a: 'إجابة٢', d: 1 }, { q: 'س3', a: 'إجابة٣', d: 1 }, { q: 'س4', a: 'إجابة٤', d: 1 },
    { q: 'س5', a: 'إجابة٥', d: 1 }, { q: 'س6', a: 'إجابة٦', d: 1 }, { q: 'س7', a: 'إجابة٧', d: 1 }
  ]),
  cat('b', [
    { q: 'ص1', a: '١٠', y: true }, { q: 'ص2', a: '٢٠', y: true }, { q: 'ص3', a: '٣٠', y: true },
    { q: 'ص4', a: '٤٠', y: true }, { q: 'ص5', a: '٥٠', y: true }, { q: 'ص6', a: '٦٠', y: true }
  ]),
  cat('c', [
    { q: 'الأرض كروية', a: 'صح', type: 'tf', d: 1 },
    { q: 'الشمس بتطلع من الغرب', a: 'غلط', type: 'tf', d: 1 },
    { q: 'أي لون ده؟', a: 'أزرق', opts: ['أزرق', 'أحمر', 'أخضر', 'أصفر'], d: 2 },
    { q: 'أي رقم زوجي؟', a: '4', opts: ['4', '3', '5', '7'], d: 2 },
    { q: 'ق3', a: 'جواب٣', d: 2 },
    { q: 'ق4', a: 'جواب٤', d: 3 }
  ])
];
const byId = Object.fromEntries(bank.map(c => [c.id, c]));

function fresh(extra = {}) {
  return E.createMatch({
    names: ['أزرق', 'أحمر'],
    categories: [{ id: 'a', name: 'فئة أ', qsCount: 7 }, { id: 'b', name: 'فئة ب', qsCount: 6 }, { id: 'c', name: 'فئة ج', qsCount: 6 }],
    perTeam: 2, powerups: 'all', seed: 7, ...extra
  });
}

// 1. createMatch shape + perCategory auto
{
  const s = fresh();
  assert.strictEqual(s.phase, 'board');
  assert.strictEqual(s.teams.length, 2);
  assert.strictEqual(s.board.length, 3);
  assert.strictEqual(s.perCategory, 3, 'default min 3');
  assert.ok(s.teams[0].powerups.double && s.teams[0].powerups.harami);
  assert.strictEqual(s.teams[0].score, 0);
  assert.strictEqual(s.perTeam, 2);

  const big = E.createMatch({
    names: ['أ', 'ب'], categories: [{ id: 'a', name: 'أ', qsCount: 20 }, { id: 'b', name: 'ب', qsCount: 20 }], perTeam: 10, seed: 1
  });
  assert.strictEqual(big.perCategory, 10, 'ceil(20/2) = 10');
  assert.strictEqual(big.board[0].left, 10);

  const capped = E.createMatch({
    names: ['أ', 'ب'], categories: [{ id: 'a', name: 'أ', qsCount: 4 }, { id: 'b', name: 'ب', qsCount: 40 }], perTeam: 10, seed: 1
  });
  assert.strictEqual(capped.perCategory, 10);
  assert.strictEqual(capped.board[0].left, 4, 'tile capped by qs count');
  assert.strictEqual(capped.board[1].left, 10);
}

// 2. random3 powerups gives exactly 3 per team
{
  const s = fresh({ powerups: 'random3' });
  assert.strictEqual(Object.values(s.teams[0].powerups).filter(Boolean).length, 3);
  assert.strictEqual(Object.values(s.teams[1].powerups).filter(Boolean).length, 3);
}

// 3. difficulty + points
{
  assert.strictEqual(E.difficulty(byId.a, byId.a.qs[0]), 1, 'explicit d');
  assert.strictEqual(E.difficulty(byId.b, byId.b.qs[0]), 3, 'year questions are hard');
  assert.strictEqual(E.pointsFor(1), 100);
  assert.strictEqual(E.pointsFor(2), 200);
  assert.strictEqual(E.pointsFor(3), 300);
  const d1 = E.difficulty(byId.c, byId.c.qs[4]);
  const d2 = E.difficulty(byId.c, byId.c.qs[4]);
  assert.strictEqual(d1, d2, 'difficulty deterministic');
  const notExplicit = { q: 'مفيش مستوى', a: 'حاجة' };
  const dd = E.difficulty({ id: 'zzz', qs: [] }, notExplicit);
  assert.ok(dd >= 1 && dd <= 3);
}

// 4. pick -> question, tile decrements, asked increments, options valid, points by difficulty
{
  const s = fresh();
  let r = E.pickQuestion(s, 'a', byId.a, bank);
  assert.ok(r.ok);
  assert.strictEqual(s.phase, 'question');
  assert.strictEqual(s.board[0].left, 2);
  assert.strictEqual(s.asked[0], 1);
  assert.strictEqual(s.current.options.length, 4);
  assert.strictEqual(s.current.options[s.current.correctIdx], s.current.a);
  assert.strictEqual(new Set(s.current.options).size, 4);
  assert.strictEqual(s.current.d, 1);
  assert.strictEqual(s.current.points, 100);
}

// 5. normal judge correct -> +points, wrong -> 0, turn switches
{
  const s = fresh();
  E.pickQuestion(s, 'a', byId.a, bank);
  assert.ok(E.judge(s, true).ok);
  assert.strictEqual(s.teams[0].score, 100);
  assert.strictEqual(s.phase, 'result');
  assert.strictEqual(s.result.points, 100);
  let n = E.next(s);
  assert.ok(n.ok && !n.ended);
  assert.strictEqual(s.turn, 1);
  assert.strictEqual(s.phase, 'board');

  E.pickQuestion(s, 'a', byId.a, bank);
  E.judge(s, false);
  assert.strictEqual(s.teams[1].score, 0);
  n = E.next(s);
  assert.ok(!n.ended);
  assert.strictEqual(s.turn, 0);
}

// 6. hard (year) question is worth 300; double makes it 600
{
  const s = fresh();
  assert.ok(E.usePowerup(s, 0, 'double').ok);
  E.pickQuestion(s, 'b', byId.b, bank);
  assert.strictEqual(s.current.d, 3);
  assert.strictEqual(s.current.points, 300);
  assert.ok(s.current.double);
  E.judge(s, true);
  assert.strictEqual(s.teams[0].score, 600);

  const s2 = fresh();
  E.pickQuestion(s2, 'b', byId.b, bank);
  E.judge(s2, true);
  assert.strictEqual(s2.teams[0].score, 300);
}

// 7. double is pre-only, doubles points
{
  const s = fresh();
  assert.ok(E.usePowerup(s, 0, 'double').ok);
  assert.ok(!E.usePowerup(s, 0, 'double').ok, 'double twice must fail');
  E.pickQuestion(s, 'a', byId.a, bank);
  assert.ok(s.current.double);
  E.judge(s, true);
  assert.strictEqual(s.teams[0].score, 200);
  assert.ok(!E.usePowerup(s, 1, 'double').ok, 'other team cannot double');
}

// 8. harami: opponent steals; wrong -> original gets points; blocked by rayeh
{
  const s = fresh();
  E.pickQuestion(s, 'a', byId.a, bank);
  assert.ok(!E.usePowerup(s, 0, 'harami').ok, 'owner cannot steal own question');
  assert.ok(E.usePowerup(s, 1, 'harami').ok);
  assert.strictEqual(s.current.owner, 1);
  assert.strictEqual(s.current.reason, 'harami');
  E.judge(s, false);
  assert.strictEqual(s.teams[0].score, 100, 'original team gets points when thief fails');
  assert.strictEqual(s.teams[1].score, 0);
  E.next(s);

  assert.ok(E.usePowerup(s, 1, 'rayeh').ok);
  E.pickQuestion(s, 'a', byId.a, bank);
  assert.ok(s.current.stealBlocked);
  assert.ok(!E.usePowerup(s, 0, 'harami').ok, 'rayeh must block harami');

  const s2 = fresh();
  E.pickQuestion(s2, 'a', byId.a, bank);
  assert.ok(E.usePowerup(s2, 1, 'harami').ok);
  E.judge(s2, true);
  assert.strictEqual(s2.teams[1].score, 100);
  assert.strictEqual(s2.teams[0].score, 0);
}

// 9. bomb: wrong -> opponent loses points (scaled by difficulty); correct -> gains
{
  const s = fresh();
  E.pickQuestion(s, 'a', byId.a, bank);
  assert.ok(!E.usePowerup(s, 1, 'bomb').ok, 'opponent cannot bomb');
  assert.ok(E.usePowerup(s, 0, 'bomb').ok);
  assert.strictEqual(s.current.owner, 1);
  assert.ok(!E.usePowerup(s, 0, 'bomb').ok, 'no second bomb');
  assert.ok(!E.usePowerup(s, 0, 'harami').ok, 'cannot harami after bomb');
  E.judge(s, false);
  assert.strictEqual(s.teams[1].score, -100);
  assert.strictEqual(s.teams[0].score, 0);

  const s2 = fresh();
  E.pickQuestion(s2, 'b', byId.b, bank);
  E.usePowerup(s2, 0, 'bomb');
  E.judge(s2, false);
  assert.strictEqual(s2.teams[1].score, -300, 'bomb on hard question = -300');

  const s3 = fresh();
  E.pickQuestion(s3, 'a', byId.a, bank);
  E.usePowerup(s3, 0, 'bomb');
  E.judge(s3, true);
  assert.strictEqual(s3.teams[1].score, 100);
}

// 10. MC: wrong once with 1 attempt resolves wrong; etdal3 gives a retry
{
  const s = fresh();
  E.pickQuestion(s, 'a', byId.a, bank);
  const c = s.current;
  const wrong = (c.correctIdx + 1) % 4;
  let r = E.mcAnswer(s, 0, wrong);
  assert.ok(r.ok && !r.correct);
  assert.strictEqual(s.phase, 'result');
  assert.strictEqual(s.teams[0].score, 0);

  const s2 = fresh();
  E.pickQuestion(s2, 'a', byId.a, bank);
  assert.ok(E.usePowerup(s2, 0, 'etdal3').ok);
  assert.strictEqual(s2.current.attemptsLeft, 2);
  const w = (s2.current.correctIdx + 1) % 4;
  r = E.mcAnswer(s2, 0, w);
  assert.ok(r.ok && r.retry);
  assert.strictEqual(s2.phase, 'question');
  r = E.mcAnswer(s2, 0, w);
  assert.ok(!r.ok, 'same wrong option twice is rejected');
  r = E.mcAnswer(s2, 0, s2.current.correctIdx);
  assert.ok(r.ok && r.correct);
  assert.strictEqual(s2.teams[0].score, 100);
  assert.ok(!E.mcAnswer(s2, 0, 0).ok, 'no answers after resolve');
}

// 11. true/false questions: two tokens, correctIdx by answer
{
  const tfTrue = E.buildOptions(byId.c.qs[0], byId.c, bank);
  assert.deepStrictEqual(tfTrue.options, ['__true', '__false']);
  assert.strictEqual(tfTrue.correctIdx, 0);
  const tfFalse = E.buildOptions(byId.c.qs[1], byId.c, bank);
  assert.strictEqual(tfFalse.correctIdx, 1);

  const s = fresh();
  // force pick tf question: use category with only tf questions
  const tfCat = cat('tf', [{ q: 'ت1', a: 'صح', type: 'tf', d: 1 }, { q: 'ت2', a: 'غلط', type: 'tf', d: 1 }]);
  const tfBank = [tfCat];
  const ms = E.createMatch({ names: ['أ', 'ب'], categories: [{ id: 'tf', name: 'tf', qsCount: 2 }], perTeam: 1, seed: 3 });
  assert.ok(E.pickQuestion(ms, 'tf', tfCat, tfBank).ok);
  assert.strictEqual(ms.current.type, 'tf');
  assert.strictEqual(ms.current.options.length, 2);
  assert.ok(E.mcAnswer(ms, 0, ms.current.correctIdx).ok);
  assert.strictEqual(ms.teams[0].score, 100);
}

// 12. prebuilt opts are used as-is and shuffled deterministically
{
  const o = E.buildOptions(byId.c.qs[2], byId.c, bank);
  assert.deepStrictEqual(o.options.slice().sort(), ['أحمر', 'أزرق', 'أخضر', 'أصفر'].sort());
  assert.strictEqual(o.options[o.correctIdx], 'أزرق');
  assert.deepStrictEqual(E.buildOptions(byId.c.qs[2], byId.c, bank), o, 'deterministic shuffle');
  const o2 = E.buildOptions(byId.c.qs[3], byId.c, bank);
  assert.strictEqual(o2.options[o2.correctIdx], '4');
}

// 13. year options are all numeric; deterministic
{
  const s = fresh();
  E.pickQuestion(s, 'b', byId.b, bank);
  assert.ok(s.current.options.every(o => /^[\d\u0660-\u0669]+$/.test(o)), 'year options numeric: ' + s.current.options.join(','));
  const a = E.buildOptions(byId.b.qs[0], byId.b, bank);
  const b = E.buildOptions(byId.b.qs[0], byId.b, bank);
  assert.deepStrictEqual(a, b);
  assert.strictEqual(a.options[a.correctIdx], byId.b.qs[0].a);
}

// 14. quota ends the match
{
  const s = fresh({ perTeam: 1 });
  E.pickQuestion(s, 'a', byId.a, bank); E.judge(s, true); E.next(s);
  assert.strictEqual(s.phase, 'board');
  E.pickQuestion(s, 'a', byId.a, bank); E.judge(s, true);
  const n = E.next(s);
  assert.ok(n.ended);
  assert.strictEqual(s.phase, 'ended');
}

// 15. board exhaustion ends the match
{
  const s = fresh({ perTeam: 5, perCategory: 1, categories: [{ id: 'a', name: 'أ', qsCount: 7 }, { id: 'b', name: 'ب', qsCount: 6 }] });
  for (let i = 0; i < 2; i++) {
    const catId = s.turn === 0 ? 'a' : 'b';
    const r = E.pickQuestion(s, catId, byId[catId], bank);
    assert.ok(r.ok, JSON.stringify(r));
    E.judge(s, false);
    E.next(s);
  }
  assert.strictEqual(s.phase, 'ended');
}

// 16. no question repeats within a match
{
  const s = fresh({ perTeam: 3 });
  const seen = new Set();
  while (s.phase !== 'ended') {
    const tile = s.board.find(t => t.left > 0);
    const r = E.pickQuestion(s, tile.id, byId[tile.id], bank);
    assert.ok(r.ok);
    assert.ok(!seen.has(s.current.q), 'repeat: ' + s.current.q);
    seen.add(s.current.q);
    E.judge(s, true);
    E.next(s);
  }
  assert.strictEqual(seen.size, 6);
}

// 17. emoji questions with identical text are distinct (key includes emoji)
{
  const em = cat('em', [
    { q: 'خمن الفيلم', emoji: '🦁👑', a: 'الأسد الملك' },
    { q: 'خمن الفيلم', emoji: '🚢🧊', a: 'تايتانيك' },
    { q: 'خمن الفيلم', emoji: '🦇🌃', a: 'باتمان' },
    { q: 'خمن الفيلم', emoji: '🕷️🕸️', a: 'سبايدرمان' }
  ]);
  const ms = E.createMatch({ names: ['أ', 'ب'], categories: [{ id: 'em', name: 'em', qsCount: 4 }], perTeam: 2, seed: 5 });
  const seen = new Set();
  while (ms.phase !== 'ended') {
    const r = E.pickQuestion(ms, 'em', em, [em]);
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(ms.current.emoji, 'emoji carried');
    assert.ok(!seen.has(ms.current.emoji), 'repeat emoji: ' + ms.current.emoji);
    seen.add(ms.current.emoji);
    E.judge(ms, true); E.next(ms);
  }
  assert.strictEqual(seen.size, 4);
}

// 18. winners handles ties
{
  const s = fresh();
  s.teams[0].score = 100; s.teams[1].score = 100;
  assert.deepStrictEqual(E.winners(s), [0, 1]);
  s.teams[1].score = 200;
  assert.deepStrictEqual(E.winners(s), [1]);
}

// 19. powerups cannot be used out of turn
{
  const s = fresh();
  assert.ok(!E.usePowerup(s, 1, 'double').ok);
  assert.strictEqual(E.usePowerup(s, 0, 'ranna').ok, false, 'ranna is post-only');
}

// 20. big match supports 25 per team across categories with adaptive capacity
{
  const cats = Array.from({ length: 10 }, (_, i) => ({ id: 'x' + i, name: 'x' + i, qsCount: 40 }));
  const ms = E.createMatch({ names: ['أ', 'ب'], categories: cats, perTeam: 25, seed: 9 });
  assert.strictEqual(ms.perCategory, Math.ceil(50 / 10));
  const totalCap = ms.board.reduce((n, t) => n + t.left, 0);
  assert.ok(totalCap >= 50, 'board capacity covers quota: ' + totalCap);
}

console.log('engine: all tests passed');
