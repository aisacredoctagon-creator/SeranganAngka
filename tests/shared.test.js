/* The browser and the server must agree on the problems and on the score. */
const test = require('node:test');
const assert = require('node:assert/strict');
const NA = require('../server/shared');

test('same seed gives the same problem sequence', () => {
  for (let level = 0; level < NA.CONFIG.levels.length; level++) {
    const a = new NA.Sequence({ seed: 12345, levelIdx: level });
    const b = new NA.Sequence({ seed: 12345, levelIdx: level });
    for (let n = 0; n < 40; n++) assert.deepEqual(a.at(n), b.at(n));
  }
});

test('a sequence can be read out of order and stays the same', () => {
  const a = new NA.Sequence({ seed: 99, levelIdx: 3 });
  const forward = [0, 1, 2, 3, 4, 5].map((n) => a.at(n));
  const b = new NA.Sequence({ seed: 99, levelIdx: 3 });
  assert.deepEqual(b.at(5), forward[5]);
  assert.deepEqual(b.at(2), forward[2]);
});

test('every problem has a correct lane inside its choices', () => {
  const s = new NA.Sequence({ seed: 7, levelIdx: 4 });
  for (let n = 0; n < 60; n++) {
    const { problem } = s.at(n);
    assert.ok(Number.isInteger(problem.correct) && problem.correct >= 0 && problem.correct < problem.options.length);
  }
});

test('score: points, combo and accuracy', () => {
  const st = NA.Score.newStats();
  const g1 = NA.Score.apply(st, 'perfect', 1);
  assert.equal(g1, 100);
  for (let i = 0; i < 4; i++) NA.Score.apply(st, 'perfect', 1);
  assert.ok(st.maxStreak >= 5);
  NA.Score.apply(st, 'wrong', 1);
  assert.equal(st.streak, 0);
  assert.equal(NA.Score.answered(st), 6);
});

test('room validation helpers', () => {
  const R = NA.Room;
  assert.equal(R.isValidSettings({ level: 0, diff: 0, duration: 60 }), true);
  assert.equal(R.isValidSettings({ level: 0, diff: 0, duration: 61 }), false);
  assert.equal(R.isValidSettings(null), false);
  assert.equal(R.normalizeCode(' ab c-234 '), 'ABC234');
});
