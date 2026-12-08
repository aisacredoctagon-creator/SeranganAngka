/*
 * The problem sequence of a ROOM game. Every student gets exactly the same problems in the same order, and so does
 * the server (which uses it to check each answer): problem n only depends on (seed, level, n).
 *
 *   const seq = new NA.Sequence({ seed, levelIdx });
 *   seq.at(7) -> { n, tier, problem, lane }     (problem = NA.makeProblem(...) result, lane = the lane it falls in)
 *
 * The difficulty tier follows the problem NUMBER (not the correct answers, as in solo play), so problem n is the same
 * for everybody however well they did before. The last tier never ends. js/problems.js and js/fractions.js draw from
 * Math.random, so each problem is made with a seeded generator swapped in for that one synchronous call.
 */
(function () {
  const NA = (typeof window !== 'undefined' ? window : globalThis).NA;
  const C = NA.CONFIG;

  // small seeded generator (mulberry32) + an integer hash of (seed, n, salt)
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(seed, n, salt) {
    let h = (seed ^ Math.imul(n + 1, 0x9E3779B1) ^ Math.imul(salt + 1, 0x85EBCA6B)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x45D9F3B) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x45D9F3B) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  }
  function withRandom(rng, fn) {
    const orig = Math.random;
    Math.random = rng;
    try { return fn(); } finally { Math.random = orig; }
  }

  const need = (t) => (t.correct === undefined ? C.defaultCorrect : t.correct);

  // tier of problem number n: each tier lasts `need` problems, the last one forever
  NA.tierOfNote = function (n) {
    let acc = 0;
    for (let i = 0; i < C.tiers.length; i++) {
      acc += need(C.tiers[i]);
      if (n < acc) return i;
    }
    return C.tiers.length - 1;
  };

  NA.Sequence = function Sequence(opts) {
    const seed = opts.seed >>> 0, levelIdx = opts.levelIdx;
    const lanes = C.levels[levelIdx].lanes;                     // (the ?lanes= test shortcut does not apply in a room)
    const cache = [];
    this.levelIdx = levelIdx;
    this.lanes = lanes;

    this.at = function (n) {
      if (cache[n]) return cache[n];
      const tier = NA.tierOfNote(n);
      const prev = n > 0 ? this.at(n - 1).problem.text : '';
      let problem = null;
      for (let salt = 0; salt < 8; salt++) {                       // never the same text twice in a row
        problem = withRandom(mulberry32(hash(seed, n, salt)), () => {
          const t = C.tiers[tier];
          const digitTier = t.mix ? t.mix[Math.floor(Math.random() * t.mix.length)] : tier;
          return NA.makeProblem(levelIdx, digitTier, lanes);
        });
        if (problem.text !== prev) break;
      }
      const lane = Math.floor(mulberry32(hash(seed, n, 99))() * lanes);
      return (cache[n] = { n, tier, problem, lane });
    };
  };
})();
