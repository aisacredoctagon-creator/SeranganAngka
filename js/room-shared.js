/*
 * Room play: the pieces the browser and the server (server/room.js) both need. Pure data + small functions, no DOM.
 * (The server loads this file in a Node vm sandbox, see server/shared.js, so nothing here is copied.)
 *   room codes, nick-name filter, student characters (avatar), room settings, texts of the error messages.
 */
(function () {
  const NA = (typeof window !== 'undefined' ? window : globalThis).NA;
  const C = NA.CONFIG;

  const R = (NA.Room = {});

  // ---- room code: no look-alike characters (O/0, I/1) -------------------------------------------------------
  R.CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  R.CODE_LENGTH = 6;
  R.normalizeCode = (raw) => (typeof raw === 'string' ? raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, R.CODE_LENGTH) : '');
  R.isCode = (code) => code.length === R.CODE_LENGTH && [...code].every((c) => R.CODE_ALPHABET.includes(c));

  // ---- limits + timing ---------------------------------------------------------------------------------------
  R.LIMITS = {
    maxPlayers: 200,
    durations: [60, 120, 180, 300],      // seconds the teacher can choose
    countdownMs: 3000,                   // the shared 3-2-1 before the song starts
    friendsMax: 5,                       // avatars of friends shown in the waiting room
  };

  // ---- nick names (same filter as Pacuan-Kuda / BeratMana) ---------------------------------------------------
  R.NAME_MAX = 15;
  const RUDE_ANYWHERE = [
    'anjing', 'bangsat', 'bajingan', 'kontol', 'memek', 'ngentot', 'jancok', 'jancuk',
    'pepek', 'keparat', 'brengsek', 'kampret', 'sialan', 'pelacur', 'lonte', 'jembut',
    'bokep', 'goblok', 'tolol', 'pantek', 'ngewe', 'perek', 'cabul', 'bejat',
    'fuck', 'shit', 'bitch', 'porn', 'nigga', 'nigger', 'asshole', 'bastard', 'pussy',
  ];
  // short words: refused only as the whole name or as a whole word ("Basuki" stays allowed)
  const RUDE_WHOLE_WORD = [
    'asu', 'babi', 'tai', 'taik', 'cuk', 'ngentod', 'anjir', 'anjg', 'anjrit', 'bodoh', 'idiot',
    'bego', 'setan', 'iblis', 'sex', 'seks', 'ass', 'dick', 'cock', 'xxx', 'bgst', 'kntl',
    'mmk', 'jnck', 'sinting', 'gila', 'bacot', 'sampah',
  ];
  const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i' };
  const squeeze = (t) => t.replace(/(.)\1+/g, '$1');                       // "anjiiing" -> "anjing"
  R.isRudeName = function (name) {
    const norm = name.toLowerCase().replace(/[0134578@$!]/g, (c) => LEET[c] || c);
    const words = norm.split(/[^a-z]+/).filter(Boolean);
    const joined = norm.replace(/[^a-z]/g, '');
    const joinedShort = squeeze(joined);
    if (RUDE_WHOLE_WORD.some((k) => words.includes(k) || joined === k)) return true;
    return RUDE_ANYWHERE.some((k) => joined.includes(k) || joinedShort.includes(squeeze(k)));
  };
  R.cleanName = function (raw) {
    if (typeof raw !== 'string') return '';
    const t = raw
      .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, '')   // control / hidden characters
      .replace(/[<>&"'`\\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return Array.from(t).slice(0, R.NAME_MAX).join('').trim();
  };

  // ---- student character: an animal + an accessory (ids are the ones in assets/avatar/avatars.sprite.svg) ---
  R.ANIMALS = ['cat', 'dog', 'bear', 'panda', 'tiger', 'monkey', 'pig', 'koala'];
  R.ACCESSORIES = ['none', 'graduation-cap', 'crown', 'top-hat', 'billed-cap', 'womans-hat', 'ribbon', 'flower'];
  R.ANIMAL_LABEL = { cat: 'Kucing', dog: 'Anjing', bear: 'Beruang', panda: 'Panda', tiger: 'Harimau', monkey: 'Monyet', pig: 'Babi', koala: 'Koala' };
  R.ACCESSORY_LABEL = {
    none: 'Tanpa aksesori', 'graduation-cap': 'Topi wisuda', crown: 'Mahkota', 'top-hat': 'Topi tinggi',
    'billed-cap': 'Topi baseball', 'womans-hat': 'Topi wanita', ribbon: 'Pita', flower: 'Bunga',
  };
  R.parseAvatar = function (v) {
    if (!v || typeof v !== 'object') return null;
    return R.ANIMALS.includes(v.animal) && R.ACCESSORIES.includes(v.accessory) ? { animal: v.animal, accessory: v.accessory } : null;
  };
  R.randomAvatar = (rng) => {
    const r = rng || Math.random;
    const pick = (a) => a[Math.min(a.length - 1, Math.floor(r() * a.length))];
    return { animal: pick(R.ANIMALS), accessory: pick(R.ACCESSORIES) };
  };
  R.sameAvatar = (a, b) => !!a && !!b && a.animal === b.animal && a.accessory === b.accessory;

  // ---- room settings: which level, which speed, how long ------------------------------------------------------
  // { level: index into CONFIG.levels, diff: index into CONFIG.difficulties, duration: seconds }
  R.isValidSettings = (s) =>
    !!s && typeof s === 'object' &&
    Number.isInteger(s.level) && s.level >= 0 && s.level < C.levels.length &&
    Number.isInteger(s.diff) && s.diff >= 0 && s.diff < C.difficulties.length && !C.difficulties[s.diff].locked &&
    R.LIMITS.durations.includes(s.duration);
  R.canonicalSettings = (s) => ({ level: s.level, diff: s.diff, duration: s.duration });
  R.DEFAULT_SETTINGS = { level: 0, diff: 0, duration: 120 };
  R.durationLabel = (sec) => (sec % 60 === 0 ? `${sec / 60} menit` : `${sec} detik`);
  R.settingsSummary = (s) => `${C.levels[s.level].name} • ${C.difficulties[s.diff].label} • ${R.durationLabel(s.duration)}`;

  // ---- messages (Indonesian; the server sends the text, the browser shows it as it is) -------------------------
  R.ERROR_TEXT = {
    'not-found': 'Kode tidak ditemukan atau ruangan sudah ditutup.',
    locked: 'Permainan sudah dimulai. Tunggu permainan berikutnya.',
    'name-empty': 'Tulis nama panggilanmu dulu.',
    'name-rude': 'Pakai nama panggilan yang sopan.',
    'name-taken': 'Nama ini sudah dipakai. Coba nama lain.',
    'avatar-locked': 'Karakter tidak bisa diganti setelah permainan dimulai.',
    full: 'Ruangan sudah penuh.',
    'not-host': 'Kamu bukan guru ruangan ini.',
    'no-players': 'Belum ada siswa. Tunggu minimal satu siswa.',
    'no-settings': 'Atur permainan dulu sebelum mulai.',
    'settings-locked': 'Pengaturan hanya bisa diubah sebelum permainan dimulai.',
    'not-playing': 'Permainan tidak sedang berjalan.',
    stale: 'Soal sudah berganti.',
    'bad-request': 'Permintaan tidak sah.',
    rate: 'Terlalu cepat. Tunggu sebentar.',
    server: 'Gangguan di server. Coba lagi.',
  };
  R.END_TEXT = { time: 'Waktu habis', host: 'Diakhiri guru', 'all-left': 'Semua siswa sudah keluar' };

  // ---- the teacher's final screen (BeratMana rules, kept as they are) --------------------------------------------------
  /** Podium slots left to right: 2nd, 1st, 3rd of the ranked list (index into the list). A full tie shares the tier, so two
   *  winners stand side by side at the same height; a missing player leaves an empty ghost block, never a hole. */
  R.PODIUM_ORDER = [1, 0, 2];
  R.podiumSlots = (rows) => R.PODIUM_ORDER.map((index) => {
    const row = rows[index] || null;
    return { place: index + 1, row, tier: row ? Math.min(3, Math.max(1, row.rank)) : 0 };
  });

  /** One CSV cell. Text starting with = + - @ (or tab / CR) gets a leading ' so a spreadsheet never runs it as a formula. */
  R.csvCell = (value) => {
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
    let s = String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  /** Rank, name, score; CRLF between lines (RFC 4180, opens in Excel). The UTF-8 BOM is added when the file is made. */
  R.resultsCsv = (rows) => [['Peringkat', 'Nama', 'Skor'], ...rows.map((r) => [r.rank, r.name, r.score])]
    .map((cells) => cells.map(R.csvCell).join(',')).join('\r\n') + '\r\n';
  R.resultsFileName = (date) => {
    const d = date || new Date(), pad = (n) => String(n).padStart(2, '0');
    return `hasil-serangan-angka-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.csv`;
  };
})();
