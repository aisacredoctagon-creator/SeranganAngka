/*
 * Scoring rules shared by the browser (solo + room play) and the room server (server/room.js).
 * Pure functions on a plain "stats" object, no DOM, so the server can judge the same way the game does.
 *
 *   stats = { score, correct, streak, maxStreak, perfect, good, early, late, miss }
 *   kinds = perfect | good | early | late   (a correct answer, by timing)
 *           wrong | pass                    (a wrong answer / a problem that ran past the line)
 */
(function () {
  const NA = (typeof window !== 'undefined' ? window : globalThis).NA;
  const C = NA.CONFIG;

  const HITS = { perfect: 1, good: 1, early: 1, late: 1 };
  const KINDS = { perfect: 1, good: 1, early: 1, late: 1, wrong: 1, pass: 1 };

  const mult = (streak) => Math.min(C.maxMultiplier, 1 + Math.floor(streak / C.comboStep));

  const Score = (NA.Score = {
    HITS, KINDS, mult,
    isHit: (kind) => !!HITS[kind],
    isKind: (kind) => !!KINDS[kind],

    newStats() {
      return { score: 0, correct: 0, streak: 0, maxStreak: 0, perfect: 0, good: 0, early: 0, late: 0, miss: 0 };
    },

    // Judge counted as: perfect + good + early + late + miss. Applies one judged problem to `s` (in place) and
    // returns the points it gave (0 for a miss). scoreMult = the multiplier of the chosen speed (config difficulties).
    apply(s, kind, scoreMult) {
      if (!HITS[kind]) {
        s.streak = 0;
        s.miss++;
        return 0;
      }
      const gained = Math.round(C.points[kind] * mult(s.streak) * scoreMult);   // combo multiplier x speed multiplier
      s.score += gained;
      s.correct++;
      s[kind]++;
      const onBeat = kind === 'perfect' || kind === 'good';
      if (onBeat ? true : C.offBeat.advancesCombo) {
        s.streak++;
        s.maxStreak = Math.max(s.maxStreak, s.streak);
      } else if (C.offBeat.breaksCombo) {
        s.streak = 0;
      }
      return gained;
    },

    answered: (s) => s.perfect + s.good + s.early + s.late + s.miss,

    // 0..1: how well the timing was, by the weights in the config (also the "Akurasi" on the result screens)
    accuracy(s) {
      const w = C.accuracyWeights;
      const n = Score.answered(s);
      return n ? (s.perfect * w.perfect + s.good * w.good + s.early * w.early + s.late * w.late) / n : 0;
    },
  });
})();
