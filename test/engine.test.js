/* قعدة — engine tests. Run: node test/engine.test.js */
const assert = require('assert');
const E = require('../public/engine.js');

function cat(id, qs) { return { id, name: id, icon: '❓', color: '#25bcec', qs }; }
const bank = [
  cat('a', [
    { q: 'س1', a: 'إجابة١' }, { q: 'س2', a: 'إجابة٢' }, { q: 'س3', a: 'إجابة٣' }, { q: 'س4', a: 'إجابة٤' },
    { q: 'س5', a: 'إجابة٥' }, { q: 'س6', a: 'إجابة٦' }, { q: 'س7', a: 'إجابة٧' }
  ]),
  cat('b', [
    { q: 'ص1', a: '١٠', y: true }, { q: 'ص2', a: '٢٠', y: true }, { q: 'ص3', a: '٣٠', y: true },
    { q: 'ص4', a: '٤٠', y: true }, { q: 'ص5', a: '٥٠', y: true }, { q: 'ص6', a: '٦٠', y: true }
  ])
];
const byId = Object.fromEntries(bank.map(c => [c.id, c]));

function fresh(extra = {}) {
  return E.createMatch({
    names: ['أزرق', 'أحمر'], categories: [{ id: 'a', name: 'فئة أ' }, { id: 'b', name: 'فئة ب' }],
    perTeam: 2, perCategory: 3, powerups: 'all', seed: 7, ...extra
  });
}

// 1. createMatch shape
{
  const s = fresh();
  assert.strictEqual(s.phase, 'board');
  assert.strictEqual(s.teams.length, 2);
  assert.strictEqual(s.board.length, 2);
  assert.ok(s.teams[0].powerups.double && s.teams[0].powerups.harami);
  assert.strictEqual(s.teams[0].score, 0);
  assert.strictEqual(s.perTeam, 2);
}

// 2. random3 powerups gives exactly 3 per team
{
  const s = fresh({ powerups: 'random3' });
  assert.strictEqual(Object.values(s.teams[0].powerups).filter(Boolean).length, 3);
  assert.strictEqual(Object.values(s.teams[1].powerups).filter(Boolean).length, 3);
}

// 3. pick -> question, tile decrements, asked increments, options valid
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
}

// 4. normal judge correct -> +100, wrong -> 0, turn switches
{
  const s = fresh();
  E.pickQuestion(s, 'a', byId.a, bank);
  assert.ok(E.judge(s, true).ok);
  assert.strictEqual(s.teams[0].score, 100);
  assert.strictEqual(s.phase, 'result');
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

// 5. double is pre-only, doubles points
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

// 6. harami: opponent steals; wrong -> original gets points; blocked by rayeh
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

  // rayeh blocks steal
  assert.ok(E.usePowerup(s, 1, 'rayeh').ok);
  E.pickQuestion(s, 'a', byId.a, bank);
  assert.ok(s.current.stealBlocked);
  assert.ok(!E.usePowerup(s, 0, 'harami').ok, 'rayeh must block harami');

  // harami correct -> thief takes points
  const s2 = fresh();
  E.pickQuestion(s2, 'a', byId.a, bank);
  assert.ok(E.usePowerup(s2, 1, 'harami').ok);
  E.judge(s2, true);
  assert.strictEqual(s2.teams[1].score, 100);
  assert.strictEqual(s2.teams[0].score, 0);
}

// 7. bomb: wrong -> opponent loses points; correct -> opponent gains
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
  E.pickQuestion(s2, 'a', byId.a, bank);
  E.usePowerup(s2, 0, 'bomb');
  E.judge(s2, true);
  assert.strictEqual(s2.teams[1].score, 100);
}

// 8. MC: wrong once with 1 attempt resolves wrong; etdal3 gives a retry
{
  const s = fresh();
  E.pickQuestion(s, 'b', byId.b, bank);
  const c = s.current;
  const wrong = (c.correctIdx + 1) % 4;
  let r = E.mcAnswer(s, 0, wrong);
  assert.ok(r.ok && !r.correct);
  assert.strictEqual(s.phase, 'result');
  assert.strictEqual(s.teams[0].score, 0);

  const s2 = fresh();
  E.pickQuestion(s2, 'b', byId.b, bank);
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

// 9. year options are all numeric; deterministic
{
  const s = fresh();
  E.pickQuestion(s, 'b', byId.b, bank);
  assert.ok(s.current.options.every(o => /^[\d\u0660-\u0669]+$/.test(o)), 'year options numeric: ' + s.current.options.join(','));
  const a = E.buildOptions(byId.b.qs[0], byId.b, bank);
  const b = E.buildOptions(byId.b.qs[0], byId.b, bank);
  assert.deepStrictEqual(a, b);
  assert.strictEqual(a.options[a.correctIdx], byId.b.qs[0].a);
}

// 10. quota ends the match
{
  const s = fresh({ perTeam: 1 });
  E.pickQuestion(s, 'a', byId.a, bank); E.judge(s, true); E.next(s);
  assert.strictEqual(s.phase, 'board');
  E.pickQuestion(s, 'a', byId.a, bank); E.judge(s, true);
  const n = E.next(s);
  assert.ok(n.ended);
  assert.strictEqual(s.phase, 'ended');
}

// 11. board exhaustion ends the match
{
  const s = fresh({ perTeam: 5, perCategory: 1 });
  for (let i = 0; i < 2; i++) {
    const catId = s.turn === 0 ? 'a' : 'b';
    const r = E.pickQuestion(s, catId, byId[catId], bank);
    assert.ok(r.ok, JSON.stringify(r));
    E.judge(s, false);
    E.next(s);
  }
  assert.strictEqual(s.phase, 'ended');
}

// 12. no question repeats within a match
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

// 13. winners handles ties
{
  const s = fresh();
  s.teams[0].score = 100; s.teams[1].score = 100;
  assert.deepStrictEqual(E.winners(s), [0, 1]);
  s.teams[1].score = 200;
  assert.deepStrictEqual(E.winners(s), [1]);
}

// 14. powerups cannot be used out of turn
{
  const s = fresh();
  assert.ok(!E.usePowerup(s, 1, 'double').ok);
  assert.ok(E.usePowerup(s, 0, 'ranna') .ok === false, 'ranna is post-only');
}

console.log('engine: all tests passed');
