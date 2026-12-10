# AUDIT — SeranganAngka vs BeratMana & Pacuan-Kuda

Tahap 1 (audit saja, **tidak ada kode game yang diubah**). Tanggal: 2026-12-07.
Acuan (read-only): `D:\Claude\BeratMana` (SPA Vite+TS, "BM") dan `D:\Claude\Pacuan-Kuda` (dua halaman `host.html` / `play.html`, JS biasa, "PK").

## 0. Cara audit

- Membaca `CLAUDE.md`, `DESIGN.md`, `tokens.css`, `base.css`, `screens/room.css`, `router.ts`, `student-controller.ts`, `protocol.ts` (BM) dan `DESIGN.md`, `shared.css`, `play.js`, `host.html` (PK).
- SeranganAngka: membaca `index.html`, `css/style.css`, `css/room.css`, `js/student.js`, `js/host.js`, `js/game.js`, `js/room-shared.js`.
- **Pengukuran nyata** di browser pane (server multiplayer lokal, 24 bot di lobi guru) pada 360×740, 812×375 (HP landscape), dan 1280×800: overflow horizontal, elemen terpotong, tap target < 44px, teks < 12px, area scroll. Dua screenshot (menu 360×740, menu 812×375) dipakai sebagai bukti.
- **Belum diverifikasi di perangkat fisik**: keyboard virtual iOS/Android, multi-touch jempol ganda, notch. Ditandai "(belum dites di perangkat)".
- Tidak diukur: 768×1024 (tablet) dan 1920×1080; layout 1280×800 dan 360×740 yang diukur.

## Status perbaikan

| ID | Status | Catatan |
|---|---|---|
| F-01 | **Selesai** (keputusan Q1: tiga pilihan setara) | Layar baru `#screen-home` (Main Sendiri · Gabung Ruangan · Buat Ruangan). DOM/CSS `.tb-class`, `.m-class`, `.cls-btn`, `.catch` dihapus. Menu solo mendapat tombol Kembali dan tanpa judul, sehingga grid level di 360×740 naik dari 246px ke 461px (6 dari 7 level terlihat). Keluar ruangan, tutup ruangan, dan Balik Menu kini kembali ke Pilih. Tombol suara ada di kedua layar. |
| F-02 | **Selesai** | `.deck-wrap` (Atur + Mulai + status) menempel di bawah layar untuk lebar ≤859px (`css/room.css`). Portrait pendek (<700px tinggi): deck ada di bawah QR (QR 160px, judul disembunyikan) sehingga Mulai ada di layar pertama. Terukur dengan 30 siswa: Mulai terlihat di 360×740 (sticky, kedalaman scroll 2722px tidak berpengaruh), 360×640 (y=547), 812×375 (sebelumnya 1250px), 768×1024; desktop 1280×800 tidak berubah. Kalimat status disingkat: "N siswa siap. Setelah mulai, siswa baru tidak bisa masuk." Label "Permainan" disembunyikan di ≤859px. |
| F-03 | **Selesai** (bersama F-06) | Topbar menu solo muat di 812×375 dan 360×740 (label "Rekor Saya" menjadi ikon piala di HP). Tap target kecil ditutup oleh F-06. |
| F-06 | **Selesai** (keputusan Q3: 48px) | Token `--tap-min: 48px` menggantikan `--tap: 44px`. Visual kecil (tombol suara, mute, Gerakan, Jeda) diperluas dengan `::after` tak terlihat; tombol landscape (`.diff-btn`, `.main-btn`, `.m-btn`, `.deck-btn`, `.share-copy`, `.pick-tab`, `.rm-btn`) naik ke 48px; slider volume: input 48px dengan trek 12px digambar di `::-webkit-slider-runnable-track` / `::-moz-range-track`. Semua teks ≥12px (sebelumnya 8–11px di `.tag`, `.lv-num`, `.r-label`, `.info-pill`, `.opt-text small`, kolom skor siswa). Dipindai di 1280×800, 360×740, 812×375 untuk home, menu, join, wait, host, hasil siswa, hasil, jeda, menu ruangan, dan game: 0 target <48px, 0 teks <12px, 0 overflow horizontal. Menu landscape tetap muat tanpa scroll. `npm test` 27 lulus. |
| F-07 | **Selesai sebagian** (sisanya butuh keputusan, lihat di bawah) | Dihapus: judul + sub-kalimat layar Gabung dan tombol Kembali kini ikon; chip "Kode" dan tombol berlabel di ruang tunggu siswa jadi ikon (Keluar kiri, Cara Main kanan); `#wait-settings` dan `#pick-hint`; chip kode ganda di header lobi guru (kode besar tetap); judul "Ajak Siswa Masuk"; label "Permainan"; pil `#live-count` di papan guru; petunjuk "Menunggu siswa pertama bergabung." (disembunyikan saat belum ada siswa karena sudah ada keadaan kosong, tampil lagi saat ada siswa). CSS mati ikut dibuang. Tombol keluar guru jadi ikon. Pindai 360×740 dan 812×375 bersih; lobi, papan langsung dengan 2 bot, dan `npm test` (27) lulus. **Sengaja dipertahankan:** tag logo "Ritme Matematika"/"Arcade" (identitas visual), "Control:" desktop, toggle Gerakan, "N Soal Terlewat" + "Jawaban Benar" (desain Figma yang baru disetel), kolom Akurasi, `hr-sub`/`sr-sub`, hint Esc/P dan catatan menu ruangan (informasi fungsional), "atau buka alamat…" (siswa tanpa QR butuh alamat). |
| F-04 | **Selesai sebagian** (tanpa perubahan tampilan) | Token baru di `:root`: `--space-1…6` (4/8/12/16/24/32), `--fs-xs…3xl` (12/13/14/15/16/18/20/24, lantai 12), `--z-*` (13 lapis, dari `raised` sampai `error`), `--r-frame` (32px), `--r-3xs` (3px), `--c-on-accent`, `--c-red-hover`, `--rank-silver`, `--rank-bronze`. Diganti otomatis: 287 nilai spasi (gap/padding/margin), 117 ukuran font, 19 z-index, 5 radius, 31 hex. Token mati `--c-ink-soft` dibuang (`--tap` sudah diganti `--tap-min` di F-06). Bukti tanpa regresi: CSS baru dengan token dikembalikan ke angka literal identik dengan CSS lama di luar `:root` (0 selisih); pindai 3 viewport dan `npm test` (27) lulus. **Belum:** nilai di luar skala (spasi 6/10/14/20, font 17/19/22/26/28, semua `clamp()`) tetap angka mentah supaya tampilan tidak bergeser; skrip lint token menunggu Q5. |
| F-05 | **Selesai** | Pasangan selisih 1px diperbaiki (`860→859`, `861→860`); `699→759` (kolom level tablet) dan `600→640` (lobi landscape). Skala tertulis di header `css/style.css`: lebar 479 / 639↔640 / 759 / 859↔860, tinggi 520 / 699 / 800 / 820. Dijaga oleh `npm run lint:tokens`. |
| F-08 | **Selesai** (Q4: zoom aktif, mengikuti BM) | `maximum-scale` dan `user-scalable=no` dihapus; layar game memakai `touch-action: none`, jadi pinch hanya mati saat bermain. |
| F-09 | **Selesai** (belum diuji di perangkat) | `interactive-widget=resizes-content`; fokus otomatis di layar Gabung hanya pada perangkat dengan kursor (`hover: hover`); `scrollIntoView` saat input fokus untuk iOS. |
| F-10 | **Selesai sebagian** | Token `--radius-button` (=`--r-lg`) dipakai semua tombol 3D (`.main-btn`, `.act-btn`, `.m-btn`, `.snd-btn`, `.icon-back`, `.rm-btn`); segmen memakai `--r-md`, pil jeda `--r-pill`, didokumentasikan di token. Tinggi minimum per tombol tidak diseragamkan karena sengaja berbeda (desain Figma). |
| F-11 | **Selesai** | `--z-countdown: 26` di atas semua dialog; `inert` pada semua `.screen` selama angka 3-2-1 tampil (kilatan "GO!" dikecualikan agar tap pertama tidak tertahan). |
| F-12 | **Selesai** | `100vw` diganti `100%` (elemen fixed) / `100dvw` (panel suara). |
| F-13 | **Selesai** | Tombol Buat Ruangan menampilkan "Membuat ruangan…" + `aria-busy` selama permintaan. |
| F-14 | **Selesai** | `!important` pada `.rk-bar` dihapus (urutan cukup); `.m-btn.danger` dan `.m-btn:disabled` dipindah ke `style.css` bersama varian lain. `!important` di `prefers-reduced-motion` dipertahankan (memang tujuannya). |
| F-15 | **Selesai sebagian** | Satu `NA.fmtNum` (di `config.js`) menggantikan 5 pemanggilan `toLocaleString('en-US')`. `$` per modul dan dua `esc` dibiarkan: `esc` berbeda perilaku (kutip) dan `$` per IIFE tidak berbahaya. |
| F-16 | **Selesai** | Token mati dibuang (F-04); `README.md` mencatat `?debug` dan `lint:tokens`. |
| F-17 | **Selesai** | `@media` yang menumpuk di akhir `room.css` dipindah ke bagian layarnya: tinggi laptop dan landscape-HP ke bagian Guru (tetap setelah blok `max-height: 520` agar urutan cascade sama), `479px` ke dialog Pengaturan, aturan `.m-controls` ke `style.css`, dan aturan frame (`.rm-top`, `.rm-btn`, `.rm-card`) yang terselip di media Ruang Tunggu ke bagian FRAME. Header file kini memuat daftar bagian (HOME yang tadinya tidak tercatat sudah masuk) dan aturan tata letak: dasar → media lebar (besar ke kecil) → media tinggi; hanya `prefers-reduced-motion` di akhir. **Bukti:** harness sementara merender 20 keadaan (Pilih, Menu, Gabung, Tunggu, Hasil ×2, hasil siswa, lobi guru penuh/kosong, papan langsung, hasil guru, Jeda, menu ruangan, hitung mundur ×2, Cara Main, toast, game solo, HUD ruangan, dialog Pengaturan) di 15 ukuran (360×740 sampai 1440×900, termasuk tepi 479/639/640/859/860) dan membandingkan style terhitung + geometri tiap elemen antara CSS lama dan baru: 0 selisih dari 300 kombinasi (kontrol CSS identik juga 0). Harness dihapus setelahnya. |
| Q2, Q5 | Diputuskan default | Q2: pesan di form Gabung (perilaku sekarang, sama seperti BM). Q5: skrip lint ringan `scripts/check-tokens.js` (tanpa dependensi) ditambahkan. |
| lint | **Selesai** | `npm run lint:tokens` gagal bila ada z-index mentah, font <12px, hex di luar `:root`, atau breakpoint selisih 1px. Saat pertama dijalankan menemukan font 10–11px pada `.diff-tip` dan sebelas hex mentah; semuanya sudah dijadikan token. |

## 1. Ringkasan P0 / P1

**P0 (merusak alur utama)**

| ID | Ringkas |
|---|---|
| F-01 | Layar pertama mencampur mode solo dan mode kelas. "Gabung/Buat Ruangan" bukan pilihan utama: di HP ia di bawah tombol **Main!**, di desktop ia kecil di topbar. Di 360×740 level 5–7 tersembunyi di scroll internal. |
| F-02 | Lobi guru di HP/landscape: tombol **Mulai** ada di kedalaman scroll **2217px** (24 siswa) di 360×740 dan **1250px** di 812×375. Makin banyak siswa makin jauh. |
| F-03 | Menu di HP landscape (812×375): topbar meluber 31px ke kanan, tombol suara terpotong; 4 grup kontrol 30–40px tingginya. |

**P1 (nyata tetapi tidak memblokir)**

| ID | Ringkas |
|---|---|
| F-04 | Tidak ada skala spasi/ukuran/tipografi/z-index. ~1.600 nilai `px` mentah, ±35 ukuran font berbeda, `--tap` (44px) didefinisikan tapi tidak dipakai (acuan 48px). |
| F-05 | 19 breakpoint berbeda, dengan selisih 1px (`859/860/861`, `639/640`, `899/900`). |
| F-06 | Tap target < 44px dan teks < 12px di beberapa kontrol. |
| F-07 | Informasi ganda di lobi guru dan layar lain (kode ruangan 2×, "atau buka…", label "Permainan", dst.). |
| F-08 | `viewport` mematikan zoom (`user-scalable=no`). BM tidak melakukannya. |
| F-09 | Keyboard virtual: tidak ada penanganan (`visualViewport` / `interactive-widget`) di layar Gabung. (belum dites di perangkat) |
| F-10 | 9 keluarga tombol dengan radius/tinggi/bayangan berbeda-beda; acuan punya satu `.btn` + `--radius-button`. |

## 2. Peta layar / state

### 2.1 SeranganAngka (saat ini)

```
menu (solo: level + kecepatan + Main!  |  kelas: Gabung / Buat — kecil)
 ├─ Main! ──► game ──► results ──► menu / ulang / level berikut
 ├─ Gabung Ruangan ► join ─► wait ─► game(room) ─► sresult ─► menu
 └─ Buat Ruangan ───► host[lobby ─► live ─► result] ─► menu / lobby (Main Lagi)
overlay: pause · room-menu · room(modal/confirm) · countdown · rm-conn · rm-toast · error-banner
```

### 2.2 Acuan

BM (`ui/screens/router.ts:11-17`): `home → (Buat Ruangan) lobby → live → result` dan `home → (Ikut Ruangan) join → wait → game → over`. Layar pertama **hanya** judul + dua tombol sama besar: Buat Ruangan / Ikut Ruangan (`DESIGN.md §4.21`). Tidak ada mode solo.
PK (`DESIGN.md §11`): menu hanya judul + "Buat Ruangan" + "Ikut Ruangan"; siswa ke `/play`: gabung → (ditolak) → lobi → soal → finis → akhir.

### 2.3 Selisih state

| State | BM | PK | SeranganAngka | Catatan |
|---|---|---|---|---|
| Layar pilih peran (Buat vs Gabung) sebagai layar pertama | ada | ada | **tidak ada** — tombolnya sub-bagian di menu solo (`index.html:34-37, 74-80`) | **F-01** |
| Menu solo (level, BPM, rekor) | tidak ada | tidak ada | ada | Ini fitur khas SeranganAngka. Perlu keputusan (lihat §9 Q1). |
| Join dengan `?room=CODE` | ada | ada | ada (`student.js:419-430`) | OK |
| Ditolak / ruangan terkunci | pesan di form gabung | **layar `ditolak` khusus** + tombol Kembali (`play.js:115-123`) | pesan galat di form gabung (`student.js:41-48`) | BM dan PK berbeda → pertanyaan §9 Q2 |
| Kode salah / ruangan tidak ada | pesan di form | pesan di form | pesan di form | Sama, teks `ERROR_TEXT` identik dengan BM (`room-shared.js:92-109`) |
| Ruangan penuh | ada | ada | ada | OK |
| Koneksi putus | banner + sambung ulang | indikator `status-koneksi` | banner `rm-conn` + sambung ulang (`net.js`, `room-ui.js:32-60`) | OK |
| Guru menutup ruangan (siswa) | kembali ke join + pesan | `ruangan-ditutup` → join + pesan | modal "Ruangan ditutup" → Balik Menu (`student.js:104,112`) | OK |
| Guru tab ganda | — | — | modal "dibuka di tab lain" (`host.js:64-66`) | OK, nilai tambah |
| Siswa dikeluarkan guru | — | ada (`dikeluarkan`) | tidak ada | P2, tidak ada di BM juga; abaikan kecuali diminta |
| Siswa join saat game berjalan | `locked` | `terkunci` | `locked` | OK |
| Lobi kosong | kotak kosong + petunjuk | kotak putus-putus | teks kosong (`index.html:247`) | OK |
| Memuat/loading | tombol nonaktif "Membuat ruangan…" (`§4.21`) | — | "Memasuki…" untuk gabung; **tombol Buat Ruangan hanya `disabled` tanpa label** (`host.js:33-35`) | P2 |
| Konfirmasi Keluar/Tutup/Akhiri | (dihapus pada revisi layar kelas: tombol langsung bekerja, `UI.confirm` tidak ada lagi) | konfirmasi | `UI.confirm` (`host.js:95,269,309`, `student.js:129`) | OK |
| Pengaturan permainan | modal (bottom-sheet di HP) | pop-up | modal `host.js:211` | OK |
| Countdown | overlay di atas modal, `inert` pada sisanya (`§4.24`) | — | `#countdown` memakai `.overlay` z-index 20, **di bawah** `#overlay-room-menu` (22) dan `#overlay-room` (24) (`css/room.css:395-396`); tidak ada `inert` | P2 |

State yang **tidak bisa dicapai**: tidak ada. Semua layar `join/wait/host/sresult` dapat dicapai lewat tombol; hanya urutan prioritasnya yang salah (F-01).

## 3. Sistem layout: acuan vs SeranganAngka

| Aspek | BM | PK | SeranganAngka |
|---|---|---|---|
| Skala fluid | `--u: clamp(0.72px, min(0.078125vw, 0.100806dvh), 1.25px)`, semua ukuran `calc(N * var(--u))` (`tokens.css:15`) | `rem`/`vmin`/`dvh` + `clamp` | `html { font-size: clamp(14px, .5vw+11.5px, 19px) }` + `px` mentah dan `clamp` ad-hoc (`style.css:123`) |
| Skala spasi | `--space-{4,8,12,16,24,32}` standar (`DESIGN §3.4`) | `--sp-1…6` = 4/8/12/16/24/32 (`shared.css:361`) | **tidak ada**; `gap` memakai 2,4,6,8,10,12,14,16,18,20,24,28,32 |
| Padding container | `--gutter` simetris `max(16px, safe-left, safe-right)` | `--tepi` 16px (24px ≥1024) + safe-area | `.screen` padding `max(--sar,16px)` kiri/kanan **asimetris** (`style.css:139`) — aman, tapi tidak ada token gutter |
| Tinggi viewport | `--app-h: 100dvh` (`tokens.css:391`) | `dvh` | `#app` `100vh` lalu `100dvh` (`style.css:137`) — benar |
| Safe area | `--safe-*` token | `env()` | `--sat/--sar/--sab/--sal` (`style.css:110-113`) — benar |
| Tap target | `--tap-min: 48px` | ≥ 48px | `--tap: 44px` **tidak dipakai** |
| Teks minimum | 12px (eyebrow), 13px tag, 15px badan | 14px siswa, 12px guru | tidak ada lantai: 8–11px muncul (lihat F-06) |
| Breakpoint | `720px` + `768px` + landscape pendek `520px` tinggi | `820px`, `900px`, `1024px`, tinggi `600px` | 19 nilai (F-05) |
| Radius tombol | satu `--radius-button` | konsisten | berbeda per keluarga tombol (F-10) |
| Z-index | `--z-*` token | — | angka mentah 1–100 (F-04) |
| Orientasi | mode landscape pendek = 2 kolom | `@media` tinggi ≤ 600 | `max-height: 520px` ada (8 blok) tetapi menu tidak masuk (F-03) |
| Sentuh | `touch-action: manipulation` pada semua interaktif (`base.css:28,62`) | `shared.css:94,97` | `html, body, button` (`style.css:127,132`) — benar |
| Guard token | `npm run lint:tokens` gagalkan build | — | tidak ada |

## 4. Temuan terperinci

Kolom Lokasi memakai `file:baris` di SeranganAngka. Angka ukuran = hasil ukur nyata (§0).

### P0

| ID | Temuan | Lokasi | Dampak | Acuan | Prio | Perbaikan |
|---|---|---|---|---|---|---|
| F-01 | Layar pertama = menu solo. Pilihan kelas ada di dua tempat berbeda (`.tb-class` di topbar ≥900px `room.css:43,47`; `.m-class` di bawah **Main!** <900px `index.html:74-80`) sehingga DOM tombol Gabung/Buat **ganda**. Di 360×740 grid level hanya 246px tinggi dengan scroll internal (610px isi): Level 5–7 tersembunyi. Teks "Guru" pada tombol Buat Ruangan tidak terlihat di HP. | `index.html:34-37,74-80`; `css/room.css:43-65`; `css/style.css:237,308-330` | Guru/siswa tidak langsung melihat dua pilihan utama; alur kelas terasa tempelan; scroll bersarang membuat level terlewat. | BM `DESIGN §4.21` (Beranda = Buat Ruangan + Ikut Ruangan, ≤720px bertumpuk lebar penuh), PK `DESIGN §11` | P0 | Tambah **layar Pilih** (judul + 3 pilihan sama bobot: Main Sendiri / Gabung Ruangan / Buat Ruangan, tanpa duplikat DOM). Menu solo menjadi layar kedua. Hapus `.m-class` dan `.tb-class`. Level tidak lagi di scroll internal di HP (halaman yang scroll). |
| F-02 | Lobi guru di HP: `.players-grid { max-height: none; overflow: visible }` pada ≤859px, `.deck` (Atur + **Mulai**) static di bawah daftar. Dengan 24 siswa Mulai berada di 2217px dari atas (viewport 740). Landscape 812×375: 1250px. Pada 200 siswa (batas server `room-shared.js:20`) tak terjangkau. | `css/room.css:233-237,209-216`; `index.html:250-258` | Aksi utama guru tidak terlihat; guru harus scroll jauh tiap kali. | BM `§4.26` ≤768px: grup Soal+Mulai `position: sticky` bawah (tinggi ≥700px) atau di bawah QR (tinggi <700px), area scroll tunggal untuk siswa. PK `§12`: kotak siswa scroll di dalam, Mulai tetap terlihat. | P0 | Jadikan `.deck` sticky bawah (padding `--safe-bottom`) di HP; batasi `.players-grid` dengan scroll internal; di tinggi < 700px letakkan deck di bawah QR. |
| F-03 | Menu 812×375: `.m-tools` berhenti di x=843 (viewport 812) → tombol suara terpotong; `.cls-btn` 40px, `.mode-btn` 30px, `.diff-btn` 38px, `.snd-btn` 40px tinggi. Level 6–7 di luar layar. | `css/style.css:185-190,705-735`; `css/room.css:58-65,520-527` | HP landscape (umum untuk game ritme) tidak bisa mengakses pengaturan suara; kontrol sulit disentuh. | BM `§5`/`§8`: landscape pendek = 2 kolom, tap ≥48px | P0 | Setelah F-01, layar Pilih singkat tidak punya masalah ini; layar menu solo butuh aturan landscape (grid level 1 baris scrollable horizontal dengan `scroll-snap` + topbar yang bisa dilipat). |

### P1

| ID | Temuan | Lokasi | Dampak | Acuan | Prio | Perbaikan |
|---|---|---|---|---|---|---|
| F-04 | Tidak ada skala token. `px` mentah: style.css 894, room.css 722. Hex di CSS luar `:root`: `#FFB27A`, `#DDE3EA` (podium, `room.css:304,305,352,354`), `#FF5568` (`room.css:83`), `#fff` ×6. ±35 ukuran font berbeda (mis. 11,12,13,14,15,16,17,18,19,20,22,24,26,28 px). z-index angka mentah: 1,2,3,4,5,6,15,20,22,24,30,60,100. Radius mentah: `32px` ×3 (`style.css`), `16px`, `3px`. Token mati: `--c-ink-soft`, `--tap`. | `css/style.css:80-113`; `css/room.css:83,297-305,352-356,395-396,457,462`; `style.css:701` | Nilai bergeser antar layar; perubahan sulit; tidak ada pegangan menjaga konsistensi saat ditambah. | BM `tokens.css` (+ `scripts/check-tokens.mjs`, `lint:tokens`); PK `shared.css:361` | P1 | Tambah token: `--space-*` (4/8/12/16/24/32), `--fs-*` dengan lantai 12/13/15, `--z-*`, `--tap-min: 48px`, `--rank-silver/bronze`. Ganti nilai mentah. Opsional: skrip lint token ringan. |
| F-05 | 19 breakpoint unik; pasangan off-by-one: `max 859` (5×), `max 860` (1×), `min 861` (1×); `max 639` (15×) vs `min 640` (3×); `max 899`/`min 900`. | `css/style.css:305-318,581,621-627`; `css/room.css:47-50,148,233` | Ada rentang 1px dengan dua layout; sulit diprediksi. | BM: `720`/`768` + `520` tinggi; PK: `820/900/1024` + `600` tinggi | P1 | Pilih 3 breakpoint (mis. `640`, `900`, tinggi `520`) sebagai token dokumentasi; ratakan sisanya. |
| F-06 | Tap target < 44px (terukur): `.mode-btn` 34 (360px), 40 (1280px), 30 (landscape); `.cls-btn` 40; `.diff-btn` 38; `.snd-btn` 40; `#btn-pause` 52×32 (landscape game); `.tb-class .cls-btn` `min-height:40px` (`room.css:62`). Teks < 12px (terukur): `.hs-label` 10px, `.tag` 8–11px, `.cls-tag` 10px, `.lv-num` 11px, `.r-label` 11px, `.info-pill` 11px, kepala kolom peringkat 11px. | `css/style.css:193,324,328,504,729`; `css/room.css:62,486`; `css/room.css:286`; `css/style.css:150` | Target jempol terlalu kecil untuk 12–16 tahun; teks tidak terbaca di HP. | BM `--tap-min` 48, lantai font 12/13/15; PK ≥48px, teks ≥14px siswa | P1 | `--tap-min: 48px` (area sentuh diperluas dengan `::after` bila ikon 40px). Lantai font lewat token. |
| F-07 | Informasi/teks ganda atau tidak perlu — daftar lengkap di §5. | `index.html` (banyak) | Layar penuh, makin padat di HP. | PK `DESIGN §1` "tampilkan hanya yang dibutuhkan"; BM `§4.26` (kode ruangan tidak ditampilkan) | P1 | Lihat §5. |
| F-08 | `viewport`: `maximum-scale=1, user-scalable=no`. | `index.html:6` | Pengguna low-vision tidak bisa zoom di luar game (WCAG 1.4.4). Zoom dobel-tap sudah dicegah `touch-action: manipulation`. | BM `index.html:5` tidak mematikan zoom | P1 | Hapus `maximum-scale`/`user-scalable`; zoom pinch dicegah dengan `touch-action` (layar game saja `touch-action: none`). |
| F-09 | Tidak ada penanganan keyboard virtual. Layar Gabung memakai `.rm-center` (`margin:auto`) di `rm-scroll`; tidak ada `visualViewport`/`interactive-widget`/`scrollIntoView`. Fokus otomatis ke input 120ms setelah layar tampil (`student.js:34`) → keyboard langsung muncul saat QR dibuka. (belum dites di perangkat) | `js/student.js:26-35`; `css/room.css:72-73,98-109` | Pada Android Chrome (default `resizes-visual`) keyboard dapat menutup kolom Nama / tombol Masuk. | BM `.screen--scroll` untuk layar yang bisa lebih tinggi dari viewport (`§4.21`) | P1 | Tambah `interactive-widget=resizes-content` pada meta viewport; layar Gabung rata atas (bukan `margin:auto`) di tinggi < 600; fokus otomatis hanya bila kode kosong; tes di Android/iOS. |
| F-10 | 9 keluarga tombol: `.m-btn`, `.act-btn`, `.cls-btn`, `.rm-btn`, `.main-btn`, `.pause-btn`, `.mode-btn`, `.diff-btn`, `.snd-btn`. Radius berbeda (`r-lg`, `r-xl`, `r-md`, `r-pill`), tinggi minimal berbeda (38/40/44/58/62/70). | `css/style.css:178-330,598-619,678-682`; `css/room.css:75-96,213` | Layar kelas (hasil salinan) terasa berbeda dari menu. | BM `--radius-button` + `.btn`/`.icon-btn`/`.sym-btn` (`DESIGN §3.4, §4.1-4.6`) | P1 | Ringkas menjadi: tombol utama, sekunder, ikon, pil/segmen. Satu `--radius-button` (gaya tombol 3D SeranganAngka tetap). |

### P2

| ID | Temuan | Lokasi | Dampak | Acuan | Prio | Perbaikan |
|---|---|---|---|---|---|---|
| F-11 | Countdown (`z-index:20`) di bawah modal (22/24) dan tanpa `inert` di belakang. | `css/style.css:670`; `css/room.css:395-396` | Modal bisa menutupi hitung mundur; fokus bisa menembus. | BM `§4.24` (`--z-countdown` 45, `inert`) | P2 | Token z-index + `inert` pada layar saat countdown. |
| F-12 | `100vw` pada `max-width` pop-up/toast/banner (termasuk lebar scrollbar). | `css/style.css:160`; `css/room.css:457,462` | Potensi meluber 15px di desktop dengan scrollbar. | — | P2 | Ganti `100%`/`100dvw`. |
| F-13 | Tombol **Buat Ruangan** hanya `disabled` saat membuat; tidak ada label/aria-busy. | `js/host.js:33-35` | Tidak ada umpan di jaringan lambat. | BM `§4.21` "Membuat ruangan…" + `aria-busy` | P2 | Label sementara + `aria-busy`. |
| F-14 | `!important` di `.rk-bar` (2×) dan 1× di style.css; `.m-btn.danger`/`:disabled` diperluas di file lain (`room.css:110,403`) sehingga urutan load menentukan hasil. | `css/room.css:297-298,110,403`; `css/style.css` | Rawan konflik saat dirapikan. | — | P2 | Gabung definisi komponen di satu tempat. |
| F-15 | Helper ganda: `$` didefinisikan 5× (`ui.js:6`, `game.js:14`, `room-ui.js:7`, `debug.js:9`; `host.js`/`student.js` memakai `UI.$`), `esc` 2× (`fractions.js:44`, `room-ui.js:9`), `toLocaleString('en-US')` 5× padahal `UI.fmtNum` ada (`room-ui.js:13`). | `js/*.js` | Duplikasi hasil salin; risiko divergensi. | — | P2 | Satu util bersama. |
| F-16 | Kode/aset yang tidak dipakai: token `--c-ink-soft`, `--tap`. DOM tersembunyi permanen: `#host-warn`, `#wait-settings`, `#wait-friends` hanya bila perlu (aman). `js/debug.js` hanya aktif dengan `?debug` (sengaja). | `css/style.css:25,117` | Sedikit sampah. | — | P2 | Hapus token mati. |
| F-17 | `index.html` memuat semua layar sekaligus (≈390 baris) dan `room.css` 527 baris dengan banyak `@media` bertumpuk di akhir file (`room.css:481-527`) yang menimpa aturan di atasnya. | `css/room.css:481-527` | Sulit dilacak; spesifisitas tumpang tindih. | BM `screens/*.css` per layar | P2 | Atur ulang per layar saat perbaikan F-01..F-06. |

## 5. Informasi/teks/elemen yang tidak perlu (per layar)

| Layar | Elemen | Alasan buang / pindah | Lokasi |
|---|---|---|---|
| Menu | Duplikat tombol Gabung/Buat (topbar + bawah) | Satu tempat saja (layar Pilih) | `index.html:34-37,74-80` |
| Menu | Label "Main bareng satu kelas", "Kelas", tag "Guru", tag "Arcade", "Ritme Matematika", tagline "Pilih jawaban benar sesuai irama!" | Dekorasi; BM menghapus tagline di game dan menyederhanakan judul (`§5`); sebagian sudah disembunyikan di layar pendek (`room.css:510,517`) | `index.html:54-59,66-72` |
| Menu | "Control: …" (key-chips) | Hanya relevan desktop; sudah `display:none` di sentuh (`style.css:305`). Pindah ke Jeda/Cara Main | `index.html:81` |
| Menu | "Mode gerak soal" (Halus/Langkah) di topbar | Opsi uji coba (`?mode=step`); hampir tak pernah dipakai pemain. Pindah ke panel suara/pengaturan | `index.html:38-43` |
| Gabung | Judul "Gabung Ruangan" + sub-kalimat panjang | BM: tanpa judul; nama layar lewat `aria-label` (`§4.21`) | `index.html:174-175` |
| Gabung | Tombol "Kembali" bertuliskan teks | Cukup ikon (PK: Keluar kiri atas) | `index.html:164-167` |
| Tunggu (siswa) | Chip "Kode" (sudah masuk), "Cara Main" berlabel teks, `#wait-settings` pill, `#pick-hint` | BM `§4.20`: tanpa ringkasan pengaturan (S2a), "?" ikon 48px, kode tidak perlu | `index.html:195-197,207,217` |
| Lobi guru | **Kode ruangan tampil 2×** (`#host-code-chip` di header dan `#host-code` besar) | Hapus salah satu; BM tidak menampilkan kode sama sekali di lobi (QR/Salin Link) | `index.html:229,241` |
| Lobi guru | "atau buka alamat… lalu masukkan kode", `#host-warn` | Petunjuk jaringan; BM tidak menampilkan, PK memindahkannya ke ikon info | `index.html:239-240` |
| Lobi guru | Judul "Ajak Siswa Masuk" dan "Siswa" + badge | BM: judul "Scan QR" + hitungan siswa satu kali di header | `index.html:237,245` |
| Lobi guru | `deck-label "Permainan"`, `#host-start-hint` ("Menunggu siswa pertama bergabung.") | Teks status duplikat dengan keadaan kosong dan tombol Mulai yang nonaktif | `index.html:252,258` |
| Papan guru | `#live-summary` + `#live-count` pil; kolom Akurasi | Informasi ganda dengan header; sudah ada Benar + Skor | `index.html:265` |
| Hasil (solo) | `#res-missbadge` "N Soal Terlewat" **dan** "Jawaban Benar x/y" di kartu yang sama | Dua angka untuk hal sama | `index.html:151-152` |
| Hasil guru/siswa | `#hr-sub`, `#sr-sub` info-pill, "Menunggu hasil dari guru…" + tombol | Ringkas jadi satu baris status | `index.html:278,302,325` |
| Jeda | `modal-hint` "Tekan Esc atau P untuk jeda" | Sudah disembunyikan di sentuh (`style.css:687`); pindah ke Cara Main | `index.html:344` |
| Menu ruangan (siswa) | Catatan "Permainan tetap berjalan untuk semua siswa." | Boleh jadi tooltip/satu baris | `index.html:356` |

## 6. Inkonsistensi nilai (padding, margin, gap, font-size, radius, z-index)

- **Gap** mentah paling sering: `8px` ×37, `12px` ×22, `10px` ×21, `6px` ×12, `4px` ×11, `16px` ×10, `14px` ×10, `20px` ×8. Nilai 6/10/14/20 tidak ada di skala acuan (4/8/12/16/24/32).
- **Font-size** (deklarasi `font:`/`font-size:`): `16px` ×12, `13px` ×10, `14px` (beberapa bentuk) ±25, `20px` ×9, `15px` ×7, lalu satu-satu: 17,18,19,22,24,26,28. Tidak ada token; lantai tidak dijaga (8–11px muncul).
- **Radius**: ada token (`--r-xs…--r-pill`) tetapi `32px` ×3, `16px`, `3px` mentah; `--r-modal 38px` dan `--r-2xl 40px` nyaris sama.
- **z-index**: lihat F-04; `rm-conn` dan `rm-toast` sama-sama 60; `error-banner` 100; `.arena-head` 3 vs `.judge` 4 vs `.fx` 4 vs `.toast` 5 di dalam game tanpa token.
- **Warna di luar `:root`**: `#FFB27A`, `#DDE3EA`, `#FF5568`, `#fff` (podium/peringkat/tombol bahaya). Beberapa memang di dalam `:root` sebagai token tetapi tak ada token perak/perunggu.
- **Tinggi tombol**: 38/40/44/58/62/70 tanpa pola; tombol 3D memakai kedalaman bayangan berbeda (`--sh-2…--sh-12` per kelas).

## 7. Responsif

Hasil ukur (✓ = lolos, ✗ = temuan):

| Layar | 360×740 | 812×375 | 1280×800 |
|---|---|---|---|
| Menu | ✗ level scroll internal (610/246); tombol mode 34px; teks 8–11px | ✗ overflow-x 31px; level 6–7 di luar layar | ✓ (mode-btn 40px, teks <12px: tag, lv-num) |
| Gabung | ✓ tanpa overflow | ✗ scroll 473/305 (form lebih tinggi dari viewport) | ✓ |
| Tunggu | ✓ | ✓ scroll tipis (304/297) | ✓ |
| Lobi guru | ✗ Mulai di 2217px | ✗ Mulai di 1250px | ✓ daftar siswa scroll internal (646/368), Mulai terlihat (bawah 683/800) |
| Hasil siswa | ✓ scroll isi (861/716), teks 11px | ✓ (845/363) | ✓ scroll (991/776) |
| Hasil solo | ✓ scroll (1120/716) | — | — |
| Game | — | ✓ tanpa overflow; `#btn-pause` 52×32 | — |

Lain-lain:

- `100vh` vs `dvh`: aman (`style.css:137` fallback lalu `dvh`).
- Safe-area: `.screen` dan `.overlay` memakai `max(env, 12–16px)` per sisi; tidak ada token `--gutter` simetris (landscape bernotch kiri-kanan tidak simetris).
- Keyboard virtual: lihat F-09.
- `html { font-size: clamp(14px,…,19px) }` mengubah semua `rem`; sebagian CSS memakai `rem` (`.countdown-num`) dan sebagian `px`; tidak konsisten.

## 7a. Input (selain keyboard A/W/D)

- ✓ Ada kontrol sentuh/klik: pad bawah (`button.pad`) **dan** kolom tinggi di arena (`.lane-guide`) memakai `pointerdown/up/leave/cancel` + `contextmenu` dicegah (`js/game.js:151-153`).
- ✓ `touch-action: none` di `.pads` (`css/style.css:471`), `manipulation` di `html/body/button` (`style.css:127,132`), `user-select:none`, `-webkit-touch-callout:none`, `tap-highlight` transparan.
- ✓ Multi-touch: tiap lane memakai pointer event sendiri sehingga dua jempol terpisah bekerja (belum dites di perangkat; berdasarkan kode).
- ✗ `pointerleave` memanggil `laneUp` — pada mouse itu sama dengan melepas tombol saat kursor keluar; aman, tetapi jari yang bergeser keluar pad sambil menahan tidak melepas lane (pointer sentuh tertangkap implisit). Perilaku sengaja? Perlu dipastikan; tidak mengubah skor.
- ✗ Zoom pinch dimatikan lewat meta viewport (F-08).
- Pintasan keyboard (Esc/P jeda, Enter mulai, panah level) ada; `kbd` hint disembunyikan di sentuh.
- Tidak ada haptic; BM memakai `services/haptics` (opsional, P2).

## 8. Kode mati, duplikasi, konflik

Lihat F-14, F-15, F-16, F-17. Tambahan:

- `index.html` memuat tiga salinan struktur untuk "kelas" (topbar, bawah menu, layar join) — dua di antaranya akan hilang setelah F-01.
- `js/debug.js` dan `index.html:239` (tag script) ditambahkan di sesi ini; aman karena hanya aktif dengan `?debug`.
- `.claude/launch.json` ditambah entri `serangan-angka-multiplayer` di sesi ini.
- `README.md` sudah menjelaskan `server/bots.js` (benar); belum mencatat `?debug`.
- Tidak ditemukan `console.log`/`TODO` tersisa selain `console.warn` audio (`audio.js:230`, wajar).

## 9. Keputusan yang saya butuhkan (acuan tidak sepakat / ambigu)

1. **Layar pertama.** BM dan PK keduanya hanya punya Buat/Ikut Ruangan; SeranganAngka punya mode solo yang tidak ada di acuan. Usulan: layar Pilih dengan tiga pilihan setara (Main Sendiri · Gabung Ruangan · Buat Ruangan). Setuju, atau solo dijadikan pilihan kedua/bukan tombol besar?
2. **Ruangan terkunci/ditolak (siswa join saat game berjalan).** BM menampilkan pesan di form Gabung; PK punya layar `ditolak` sendiri dengan tombol Kembali. Mana yang diikuti? (usulan: pesan di form, seperti BM, karena itu perilaku saat ini).
3. **Tap target.** Acuan memakai 48px; SeranganAngka punya token 44px. Naikkan ke 48px?
4. **Zoom.** Aktifkan kembali pinch-zoom di luar layar game (F-08)? BM melakukannya.
5. **Lingkup perbaikan token.** Hanya meratakan nilai dan menambah token, atau juga skrip lint seperti `check-tokens.mjs`?

## 10. Usulan urutan perbaikan (Tahap 2, setelah konfirmasi)

1. F-01 layar Pilih + menu solo (hapus DOM ganda).
2. F-02 deck Mulai sticky + daftar siswa scroll internal di HP/landscape.
3. F-03 aturan landscape menu solo.
4. F-04/F-05 token + breakpoint, lalu F-06 tap/teks, F-10 tombol.
5. F-07 buang elemen berlebih (§5), F-08/F-09 viewport & keyboard.
6. P2 (F-11…F-17) sebagai rapi-rapi.

Tidak ada perubahan pada logika inti ritme/skor yang diusulkan.

## 11. Pemeriksaan akhir terhadap brief Tahap 2

Diukur dengan iframe berukuran sama dengan perangkat target (pindai tap target ≥48px, teks ≥12px, scroll/elemen terpotong horizontal, dan geometri game):

| Ukuran | Hasil | Lapangan (px) | Tinggi pad | Garis target di lapangan | Pad terlihat |
|---|---|---|---|---|---|
| 360×640 | bersih | 328×397 | 128 | ya | ya |
| 390×844 | bersih | 358×586 | 143 | ya | ya |
| 844×390 | bersih | 812×238 | 86 | ya | ya |
| 768×1024 | bersih | 736×605 | 148 | ya | ya |
| 1024×768 | bersih | 992×470 | 131 | ya | ya |
| 1366×768 | bersih | 1280×457 | 131 | ya | ya |
| 1920×1080 | bersih | 1280×576 | 148 | ya | ya |

Sudah ada sebelum Tahap 2 dan dipastikan lewat kode: jeda otomatis saat tab di-background (`game.js:40`), `relayout` pada resize/rotasi (note memakai posisi berbasis waktu audio, jadi jarak jatuh vs beat tidak bergeser), buka-kunci audio pada sentuhan pertama (`ui.js:352`), sambung ulang jaringan saat `online`/`visibilitychange` (`net.js`), pesan galat Indonesia untuk semua kode galat ruangan (`room-shared.js:92`), `prefers-reduced-motion`, fokus keyboard terlihat. Belum diuji di perangkat nyata: keyboard virtual, multi-touch, rotasi fisik di tengah permainan.

## 12. Verifikasi Tahap 3

Dijalankan dengan `npm run verify:ui` (`scripts/verify-ui.js`): mengendalikan Chrome terpasang lewat DevTools protocol memakai paket `ws` yang sudah ada, tanpa dependensi baru (Playwright tidak tersedia di proyek; tidak dipasang).

**Layar × viewport.** 17 keadaan (Pilih, Menu solo, Game, Jeda, Hasil, Hasil nyawa habis, Gabung, Gabung galat, Tunggu, Lobi guru penuh/kosong, Papan langsung, Hasil guru, Hasil siswa, Menu ruangan, Hitung mundur, Cara Main) di 7 viewport (HP 360×640 dan 390×844, HP landscape 844×390, tablet 768×1024 dan 1024×768, laptop 1366×768, desktop 1920×1080) = 119 screenshot di `audit-screens/`. Scroll horizontal: 0. Error konsol: 0. (Lobi guru memakai data contoh, jadi kotak QR kosong di screenshot itu.)

**Multiplayer, 1 guru + 3 siswa di konteks browser terpisah (18 pemeriksaan, 18 lolos):**

| Kasus | Hasil |
|---|---|
| Guru membuka ruangan | lobi tampil, kode 6 karakter |
| Kode salah | "Kode tidak ditemukan atau ruangan sudah ditutup." |
| Kode terlalu pendek / nama kosong | pesan galat sesuai |
| Dua siswa masuk | keduanya di ruang tunggu, guru melihat 2 |
| Nama kembar (beda huruf besar) | "Nama ini sudah dipakai. Coba nama lain." |
| Siswa keluar | kembali ke layar Pilih, guru melihat 1 |
| Game berjalan | siswa di layar game, guru di papan langsung |
| Siswa baru saat game berjalan | "Permainan sudah dimulai. Tunggu permainan berikutnya." |
| Guru menutup ruangan | guru ke layar Pilih; siswa keluar dari game dengan dialog "Ruangan ditutup" |
| Ruangan penuh (200 bot) | "Ruangan sudah penuh." |

Screenshot kasus multiplayer ada di `audit-screens/multiplayer/`.

**Status akhir semua temuan:** F-01 sampai F-17 selesai; ditunda/sebagian: F-04 (nilai di luar skala dibiarkan agar tampilan tidak bergeser), F-10 (tinggi minimum tombol tidak diseragamkan, sesuai desain Figma), F-15 (`$` per modul dan dua `esc` dibiarkan). Lihat tabel di bagian atas.
