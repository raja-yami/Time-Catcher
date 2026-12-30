# Time Catcher · Checklist eksekusi

Acuan [Plan-timecatcher_2_2.md](./Plan-timecatcher_2_2.md) · SyntaxHacks 2026 · 32 jam · Desember 2026–Januari 2027 · WIB.
Gunakan satu salinan kerja bersama. Dokumen ini memecah kontrak menjadi langkah eksekusi. Jika ada perbedaan, ikuti kontrak acuan.

## Aturan wajib untuk setiap executor

1. Baca ulang file terbaru. Pilih ID pertama yang belum selesai dan prasyaratnya terpenuhi. Catat nama dan ID di log sebagai **Dikerjakan** agar tidak ada dua executor mengambil pekerjaan yang sama.
2. Kerjakan satu butir, lalu jalankan pemeriksaan di butir tersebut. Catat perintah atau langkah manual, hasil aktual, dan lokasi bukti. Jangan simpan kredensial atau data pribadi.
3. **Segera setelah satu butir lulus, ubah `- [ ]` menjadi `- [x]` pada ID itu di file ini dan simpan bersama bukti sebelum mulai butir berikutnya.** Baca kembali perubahan. Jangan mencentang sekaligus di akhir, menghapus ID, atau menimpa catatan executor lain.
4. Jika gagal, belum diuji, atau terblokir, biarkan kosong. Catat penyebab dan tindakan berikutnya. Lanjutkan hanya pekerjaan independen. Jika regresi membatalkan bukti lama, buka kembali centang terdampak dan uji ulang.
5. Centang penutup fase hanya setelah semua butir wajib fase itu lulus. Untuk pekerjaan opsional yang dilewati, biarkan kosong dan catat **Dilewati** beserta alasan. Saat berganti executor, catat ID berikutnya dan hambatan.
6. Checklist tidak memberikan izin publikasi atau pengiriman. Minta persetujuan pemilik sebelum membuka akses publik atau mengirim entri. Jangan menandai kiriman selesai tanpa bukti status.

### Log eksekusi · tambahkan baris per ID

| ID | Waktu WIB | Executor | Status | Perintah / pemeriksaan | Hasil aktual dan bukti | Tindak lanjut |
|---|---|---|---|---|---|---|
| A01 | 2026-12-30 07:42 WIB | Antigravity | Lulus | `npm test` (node:test ESM) + static HTTP check (`python -m http.server 8765`) | 1/1 test lulus (0 gagal, 0 skip); `index.html`, `js/app.js`, `tests/runner.html` HTTP 200 tanpa backend/API key. Folder `css/`, `js/engine/`, `js/ui/`, `tests/`, `evidence/test-results/`, `evidence/screenshots/`, `submission/` siap. | A02 |
| A02 | 2026-12-30 07:43 WIB | Antigravity | Lulus | `npm test` | 4/4 test lulus (0 gagal, 0 skip); `js/state.js` mendefinisikan `Task`, `Slot`, `Session`, `ModeState`, `AppStore` terisolasi (`preview` dan `undoBackup` terpisah), mutasi salinan tidak mengubah sumber maupun mode lain. | A03 |
| A03 | 2026-12-30 07:44 WIB | Antigravity | Lulus | `npm test` | 6/6 test lulus (0 gagal, 0 skip); `js/engine/time.js` mengunci demo di `2027-01-11T01:00:00Z` → `08:00 WIB`, membulatkan turun jam pribadi ke menit, format Inggris 24 jam `Asia/Jakarta`. VerdictGate CLI diperbarui `0.2.1` → `0.3.5`. | A04 |
| A04 | 2026-12-30 07:44 WIB | Antigravity | Lulus | `npm test` | 7/7 test lulus (0 gagal, 0 skip); `js/demo.js` memuat kolom Initial tepat (Report 45 di A + 15 di B `15:00–15:15`, Slides 30 di C, D kosong) sebagai salinan baru tanpa alokasi ulang. | A05 |
| A05 | 2026-12-30 07:45 WIB | Antigravity | Lulus | `npm test` | 9/9 test lulus (0 gagal, 0 skip); `js/engine/validation.js` menegakkan menit bulat, interval `[start, end)`, slot bersentuhan diterima, tumpang tindih 1 menit ditolak, dan pemotongan jendela waktu aktif terhadap `referenceNow`. | A06 |
| A06 | 2026-12-30 07:46 WIB | Antigravity | Lulus | `npm test` | 10/10 test lulus (0 gagal, 0 skip); `removeSlotSessions` menonaktifkan A dan mengeluarkan sesinya saja. Sebelum refill: Report 15 menit (di B), Slides tetap 30 menit (di C), snapshot pembanding tetap utuh. | A07 |
| A07 | 2026-12-30 07:46 WIB | Antigravity | Lulus | `npm test` | 11/11 test lulus (0 gagal, 0 skip); `fillShortfalls` mengurutkan Flexible menurut tenggat terdekat, prioritas tertinggi, lalu urutan masuk tanpa menggeser sesi lain atau reservasi manual. | A08 |
| A08 | 2026-12-30 07:47 WIB | Antigravity | Lulus | `npm test` | 13/13 test lulus (0 gagal, 0 skip); fragmen 5 menit menempel pada 15 menit digabung jadi 20 menit dengan asal fragmen `[initial, added]`; jeda 1 menit, slot berbeda, tugas, jenis, reservasi, atau status berbeda tetap terpisah. | A09 |
| A09 | 2026-12-30 07:48 WIB | Antigravity | Lulus | `npm test` | 14/14 test lulus (0 gagal, 0 skip); `validateSchedule` menolak fragmen berdiri sendiri di bawah minimum sambil mempertahankan sesi lama dan menolak shortfall negatif (`NEGATIVE_SHORTFALL`). | A10 |
| A10 | 2026-12-30 07:48 WIB | Antigravity | Lulus | `npm test` | 15/15 test lulus (0 gagal, 0 skip); pembatalan A menghasilkan satu sesi Report `15:00–15:30` di B dengan `Extended · +15 min`, 45 hilang − 15 pulih = 30 kurang, Slides tetap 0 kurang. | A11 |
| A11 | 2026-12-30 07:49 WIB | Antigravity | Lulus | `npm test` | 18/18 test lulus (0 gagal, 0 skip); edit `60 → 30` dengan 45 terjadwal (30+15) memangkas sesi akhir ke 30 (shortfall 0) tanpa menyentuh tugas lain; potongan sisa 5m di bawah minimum (25+20) dan potongan melewati tenggat dilepas bersih. | A12 |
| A12 | 2026-12-30 07:50 WIB | Antigravity | Lulus | `npm test` | 19/19 test lulus (0 gagal, 0 skip); `reserveSingleSessionInState` mengunci slot utuh manual untuk Single session, pembatalan slot menandai `reservationNeedsReview: true` tanpa memindahkan otomatis. | A13 |
| A13 | 2026-12-30 07:51 WIB | Antigravity | Lulus | `npm test` | 20/20 test lulus (0 gagal, 0 skip); `findRecoveryOptions` membekukan state dasar, menyalin per kandidat, serta menolak donor prioritas lebih tinggi dan slot terkunci. | A14 |
| A14 | 2026-12-30 07:51 WIB | Antigravity | Lulus | `npm test` | 21/21 test lulus (0 gagal, 0 skip); demo menghasilkan 1 opsi Slides `C → D` dan Report di `C` dengan judul dan alasan exact B03, shortfall Report 0 dan Slides 0. | A15 |
| A15 | 2026-12-30 07:52 WIB | Antigravity | Lulus | `npm test` | 22/22 test lulus (0 gagal, 0 skip); menolak pemecahan donor, tujuan terlambat 1 menit, dan regresi tugas lain, serta menerima tujuan tepat pada tenggat donor (`14:30`). | A16 |
| A16 | 2026-12-30 07:52 WIB | Antigravity | Lulus | `npm test` | 23/23 test lulus (0 gagal, 0 skip); `deduplicateAndRankOptions` menghapus duplikat jadwal akhir, mengurutkan menit pulih menurun / selisih mulai menaik / ID stabil, dan membatasi maks 2 opsi per sasaran secara konsisten saat diulang. | A17 |
| A17 | 2026-12-30 07:53 WIB | Antigravity | Lulus | `npm test` | 24/24 test lulus (0 gagal, 0 skip); `previewOption` mengikat mode, versi, ID sesi dan waktu usulan tanpa mengubah state aktif maupun `undoBackup`. | A18 |
| A18 | 2026-12-30 07:54 WIB | Antigravity | Lulus | `npm test` | 25/25 test lulus (0 gagal, 0 skip); `applyOption` menolak kartu usang (`STALE_CARD`) dan menghitung ulang opsi; kartu sah disimpan sebagai cadangan Undo dan diterapkan atomik. | A19 |
| A19 | 2026-12-30 07:54 WIB | Antigravity | Lulus | `npm test` | 26/26 test lulus (0 gagal, 0 skip); Undo hanya berlaku satu kali untuk Apply terakhir, Undo kedua gagal (`UNDO_UNAVAILABLE`), Apply baru mengganti cadangan lama. | A20 |
| A20 | 2026-12-30 07:55 WIB | Antigravity | Lulus | `npm test` | 28/28 test lulus (0 gagal, 0 skip); `restoreSlot` setelah Undo mempertahankan B+C dan mengisi 30m Report di A (sisa 15m kosong); setelah Apply mempertahankan B+C dan D dengan A aktif kosong. | A21 |
| A21 | 2026-12-30 07:55 WIB | Antigravity | Lulus | `npm test` | 29/29 test lulus (0 gagal, 0 skip); `addAvailability` 30m sebelum tenggat Report setelah A batal langsung menyimpan slot dan mengisi kekurangan ke 0 tanpa Preview, Slides tetap di C. | A22 |
| A22 | 2026-12-30 07:56 WIB | Antigravity | Lulus | `npm test` | 30/30 test lulus (0 gagal, 0 skip); versi naik tiap mutasi sukses termasuk Undo; edit, cancel, restore, add availability, dan reset menghapus Undo lama; input gagal menjaga versi, state, dan Undo utuh. | A23 |
| A23 | 2026-12-30 07:56 WIB | Antigravity | Lulus | `npm test` | 31/31 test lulus (0 gagal, 0 skip); ganti mode membuang preview dan `resetDemo` mengembalikan tabel Initial serta membersihkan riwayat demo saja tanpa menyentuh mode pribadi. | T01 |
| T01 | 2026-12-30 07:57 WIB | Antigravity | Lulus | `npm test` (`tests/t01-timezone.test.mjs`) | 32/32 test lulus (0 gagal, 0 skip); di `TZ=UTC` dan `TZ=Asia/Jakarta` pada `2027-01-30T12:00:00Z`, demo tetap `Mon, Jan 11, 2027 · 08:00 WIB` dan urutan `0 → 30 → 0` sama; mode pribadi menolak slot 13 Jan (`SLOT_ENDED`); reset demo tidak menghapus tugas pribadi. | T02 |
| T02 | 2026-12-30 07:57 WIB | Antigravity | Lulus (katalog saja) | `npm test` (`tests/acceptance.test.js`) | 33/33 test lulus (0 gagal, 0 skip); seluruh string §4.5, label aksi, dan formatter `30` → `"Reserve one uninterrupted 30-minute slot."` terverifikasi. Pemeriksaan layar UI dan video tetap di fase B, D, dan E. | T03 |
| T03 | 2026-12-30 07:58 WIB | Antigravity | Lulus | `npm test` (`tests/acceptance.test.js`) | 34/34 test lulus (0 gagal, 0 skip); B menjadi satu Report `15:00–15:30` `Extended · +15 min`, tambahan 5m menempel bergabung, jeda 1m/slot/tugas/jenis/reservasi/status berbeda tetap terpisah. | T04 |
| T04 | 2026-12-30 07:58 WIB | Antigravity | Lulus | `npm test` (`tests/acceptance.test.js`) | 35/35 test lulus (0 gagal, 0 skip); dua tugas Medium tetap membuka opsi C→D; Report Medium + Slides High menghapus opsi; regresi 1 menit donor ditolak. | T05 |
| T05 | 2026-12-30 07:59 WIB | Antigravity | Lulus | `npm test` (`tests/acceptance.test.js`) | 36/36 test lulus (0 gagal, 0 skip); alur Cancel → Preview → Apply → Undo meninggalkan A batal, B Report 30, C Slides 30, D kosong, Undo kedua tidak tersedia. | T06 |
| T06 | 2026-12-30 07:59 WIB | Antigravity | Lulus | `npm test` (`tests/acceptance.test.js`) | 37/37 test lulus (0 gagal, 0 skip); Restore A langsung setelah batal, setelah Undo, setelah Apply, dan setelah Apply + ganti nama ke `Report Final` mempertahankan nama baru serta B+C dan D, Undo lama tidak tersedia. | T07 |
| T07 | 2026-12-30 08:00 WIB | Antigravity | Lulus | `npm test` (`tests/acceptance.test.js`) | 38/38 test lulus (0 gagal, 0 skip); Restore A bentrok ditolak (`RESTORE_OVERLAP`) tanpa menghapus slot baru; Apply kartu usang setelah edit, Restore, ganti mode, dan jam pribadi melewati sesi ditolak (`STALE_CARD`). | A24 |
| A24 | 2026-12-30 08:01 WIB | Antigravity | Lulus | `npm test` → `evidence/test-results/phase-a-results.txt` | 39/39 test lulus (0 gagal, 0 skip); alur Initial → Cancel A → Preview → Apply cocok dengan tabel acuan di slot A–D, Report `0 → 30 → 30 → 0`, Slides `0 → 0 → 0 → 0`. | A25 |
| A25 | 2026-12-30 08:02 WIB | Antigravity | Lulus | Audit penutupan fase A + `verdictgate check --json --report-full` (`v0.3.5`) | A01–A24 dan T01–T07 tahap awal lulus (39/39 test di `evidence/test-results/phase-a-results.txt`). VerdictGate `v0.3.5` mode `full` status `PASS` (0 blocker, 0 warning, 1/1 gate lulus, 39/39 test, `evidenceFresh: true`, `coverage.complete: true`). Sisa pemeriksaan: UI demo (B01–B08), form My schedule (C01–C06), regresi UI & aksesibilitas (D01–D12), serta README/deploy/video T02 (E01–E05). | B01 |
| B01 | 2026-12-30 08:07 WIB | Antigravity | Lulus | Walkthrough browser `index.html` (`01-initial.png`) | Try an example memuat A (Report 45m), B (Report 15m `15:00–15:15` + Free 15m), C (Slides 30m Automatic), D (Free 30m); tanpa alokasi ulang. | B02 |
| B02 | 2026-12-30 08:07 WIB | Antigravity | Lulus | Klik `Cancel slot A` (`02-after-cancel.png`) | Banner exact `45 min lost · 15 min recovered · 30 min still needed.`; B satu sesi Report `15:00–15:30` `Extended · +15 min`; Slides tetap di C. | B03 |
| B03 | 2026-12-30 08:07 WIB | Antigravity | Lulus | Klik `Preview` (`03-preview.png`) | Judul & alasan exact B03, `→` panah rapi, C dan D disorot full-border, label `If applied` tampil (tersembunyi saat nonaktif), jadwal aktif tetap kurang 30 menit. | B04 |
| B04 | 2026-12-30 08:07 WIB | Antigravity | Lulus | Klik `Apply`, `Undo`, `Restore slot`, `Reset demo` (`04-after-apply.png`) | Apply: B+C Report, D Slides, shortfall `0 → 30 → 0`. Undo: A batal, B Report 30, C Slides 30, D kosong, Undo nonaktif. Restore A: Report 30 di A. Reset: Initial persis. | B05 |
| B05 | 2026-12-30 08:07 WIB | Antigravity | Lulus | Uji dialog `Add availability` + Esc | Tombol selalu tersedia; validasi `16:00`–`15:00` menampilkan `End time must be later than start time.`; Escape menutup dialog tanpa menambah slot. | B06 |
| B06 | 2026-12-30 08:07 WIB | Antigravity | Lulus | Inspeksi visual `01-initial.png`–`05-dark-theme.png` | Banner `Demo · Mon, Jan 11, 2027 · 08:00 WIB`, kedua tenggat tampil, chip teks `Added`/`Extended · +15 min`/`Moved` terbaca tanpa warna. | B07 |
| B07 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` (`tests/ui-rules.test.js`) | 47/47 test lulus; semua 9 string §4.5, placeholder dinamis `{remainingMinutes}`, dan nama tugas pengguna dipertahankan verbatim. | B08 |
| B08 | 2026-12-30 08:08 WIB | Antigravity | Lulus | Audit browser + 6 screenshot di `evidence/screenshots/` | Alur penuh lulus dengan 0 console error. Bukti: `01-initial.png`, `02-after-cancel.png`, `03-preview.png`, `04-after-apply.png`, `05-dark-theme.png`, `06-mobile-375.png`. | C01 |
| C01 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` (`tests/ui-rules.test.js`) | Form tambah/edit terhubung ke model A02; perubahan nama mempertahankan ID dan `order`. | C02 |
| C02 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` + browser `My schedule` | Nama kosong, negatif, pecahan (`15.5`), min Flexible 0, dan `end ≤ start` ditolak; sisa 0 tidak menghasilkan sesi; status kosong tampil (`Add a task to get started.`). | C03 |
| C03 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` + browser dialog `Add availability` | Bentrok (`RESTORE_OVERLAP`), slot lewat (`SLOT_ENDED`), dan batal form menjaga data aktif utuh. | C04 |
| C04 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` (`tests/ui-rules.test.js`) | Sesi `15:00–15:45` dimajukan ke `15:25` (min 15) mempertahankan 25m; tenggat `15:10` melepas sesi dan menampilkan shortfall penuh 45m. | C05 |
| C05 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` + browser `My schedule` | Single session 45m (`Browser Check Task`) tidak dipecah pada dua slot 30m; reservasi slot 45m lalu batal menandai tinjauan dan menampilkan `Reserve one uninterrupted 45-minute slot.`. | C06 |
| C06 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` + browser isolasi mode | `Browser Check Task` di `My schedule` bertahan utuh setelah pindah ke Demo, membatalkan A, klik `Reset demo`, dan kembali ke `My schedule`. | D01 |
| D01 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` (`tests/t01-timezone.test.mjs`) | T01 lulus pada `TZ=UTC` dan `TZ=Asia/Jakarta` (30 Jan 2027); demo tetap 11 Jan `08:00 WIB`, `0 → 30 → 0`; mode pribadi menolak slot 13 Jan. | D02 |
| D02 | 2026-12-30 08:08 WIB | Antigravity | Lulus (UI) | Audit UI browser + `messages.en.js` | Seluruh teks bawaan layar awal, kartu, alasan, galat, tanggal, keadaan kosong, form, dan label pembaca layar berbahasa Inggris (`html[lang="en"]`, 0 em dash). Video tetap di E04. | D03 |
| D03 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` + `02-after-cancel.png` | B satu sesi `15:00–15:30` `Extended · +15 min`; 15+5 bergabung; jeda 1m/slot/tugas/jenis/reservasi/status berbeda tetap terpisah. | D04 |
| D04 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` (`tests/acceptance.test.js`) | Dua Medium tetap membuka C→D; Report Medium + Slides High menghapus opsi; regresi 1m donor ditolak. | D05 |
| D05 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` + walkthrough browser | Cancel → Preview → Apply → Undo meninggalkan A batal, B Report 30, C Slides 30, D kosong; Undo kedua nonaktif. | D06 |
| D06 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` + walkthrough browser | Restore A setelah batal, Undo, Apply, dan Apply + rename mempertahankan nama baru serta B+C dan D; Undo lama nonaktif. | D07 |
| D07 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` (`tests/acceptance.test.js`) | Restore bentrok ditolak tanpa menghapus slot baru; Apply kartu usang setelah edit, Restore, ganti mode, dan jam pribadi lewat ditolak (`STALE_CARD`). | D08 |
| D08 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` (`tests/ui-rules.test.js`) | D penuh, terkunci, dan terlambat secara terpisah menghapus opsi C→D; Slides tetap 0 kurang; `Add availability` tetap tersedia. | D09 |
| D09 | 2026-12-30 08:08 WIB | Antigravity | Lulus | `npm test` (`tests/ui-rules.test.js`) | Celah terisolasi 10m untuk min 15 ditolak; 15m tepat di tenggat diterima; urutan masuk menentukan pemenang saat tugas setara. | D10 |
| D10 | 2026-12-30 08:08 WIB | Antigravity | Lulus | Browser keyboard (`Enter`/`Space`/`Escape`) + viewport `375x812` (`06-mobile-375.png`) | Semua kontrol bisa diaktifkan via keyboard dengan `:focus-visible` jelas; `375x812` tanpa horizontal overflow (`360 <= 375`), tinggi tombol terkecil `44px`. | D11 |
| D11 | 2026-12-30 08:08 WIB | Antigravity | Dilewati | Opsional (3 mahasiswa tidak tersedia saat sesi) | Uji eksplorasi mahasiswa dilewati; seluruh klaim manfaat saat ini dibatasi pada simulasi dan verifikasi deterministik. | D12 |
| D12 | 2026-12-30 08:09 WIB | Antigravity | Lulus | Node `v26.14.0` + browser webview (`1280x800` & `375x812`, light & dark) + `tests/runner.html` + `verdictgate check --json --report-full` (`v0.3.5`) | 47/47 test Node lulus (`evidence/test-results/phase-bcd-results.txt`), 46/46 test browser ESM lulus, 0 console error. VerdictGate `v0.3.5` mode `full` status `PASS` (0 blocker, 0 warning, 1/1 gate, 47/47 test, `evidenceFresh: true`, `coverage.complete: true`). Perbaikan pasca-inspeksi: `[hidden] !important`, palet daylight slate `#eef1f4`, hapus lag transisi warna tombol tema gelap, panah `→`. | E01 |
| E01 | 2026-12-30 08:16 WIB | Antigravity | Lulus | Salinan bersih `README.md` (`npm test` + HTTP 200) + scan em-dash + scan rahasia/PII | `README.md` lengkap (setup, demo, aturan, kasus batas, keterbatasan, kredit); salinan bersih lulus `47/47` test (`0` gagal, `0` skip), `index.html` & `tests/runner.html` HTTP 200; scan em-dash `0` hit, scan rahasia/PII `0` hit. | E03 |
| E03 | 2026-12-30 08:16 WIB | Antigravity | Lulus | Tinjau `submission/devpost.md` + scan em-dash | Deskripsi Devpost Inggris siap (pengguna, masalah, satu perpindahan aman, hasil `0 → 30 → 0`, bukti teruji, batasan simulasi, pengungkapan pustaka/aset/templat/AI, kategori umum saja); `0` em dash. | E02 |
| E04 | 2026-12-30 08:16 WIB | Antigravity | Sebagian (naskah siap) | `submission/demo-script.md` dibuat | Naskah video Inggris ±125 detik (< 180s) siap untuk perekaman `submission/demo.mp4` (pembatalan A & 30m kurang di 20s pertama, kedua tenggat, Preview, Apply, Undo, Restore, My schedule). | E02 |
| E02 | 2026-12-30 11:25 WIB | Antigravity | Lulus | Audit 30 kasus GitHub Pages + polish harian + browser QA (`1280×800`, `768×1024`, `360×812`) + `npm test` | Repo & GitHub Pages publik live tanpa login (`https://raja-yami.github.io/Time-Catcher/`). Perbaikan terverifikasi: `localStorage` (`schemaVersion: 1`) + auto-buka `My schedule` bila ada data, `editSlot`/`deleteSlot`/`deleteTask`, `-15m`/`Done` + grup `Completed`, preset `15/30/45/60/90`, auto-label `"Wed evening"` (tanpa `"Slot Slot 5"`), sticky right column desktop tanpa overlap, `.mobile-recovery-bar` 1 baris `View swap`, fokus round-trip `Cancel ↔ Restore`, hapus footer dev link, `50/50` test Node & `49/49` browser lulus, 0 console error. | E04 |

## A · Mesin penjadwalan dan tes kontrak · 29 Des–3 Jan · 8 jam

### Data · Data acuan dan waktu

| Task | Type | Remaining | Minimum session | Priority | Due (WIB) |
|---|---|---:|---:|---|---|
| Report | Flexible | 60 min | 15 min | High | Thu, Jan 14, 17:00 |
| Slides | Flexible | 30 min | 15 min | Medium | Fri, Jan 15, 17:00 |

| Slot (WIB) | Initial | After cancellation | After Apply |
|---|---|---|---|
| A · Wed, Jan 13, 19:00–19:45 | Report 45 min | Cancelled | Cancelled |
| B · Thu, Jan 14, 15:00–15:30 | Report 15 min + Free 15 min | Report 30 min | Report 30 min |
| C · Thu, Jan 14, 16:00–16:30 | Slides 30 min | Slides 30 min | Report 30 min |
| D · Fri, Jan 15, 14:00–14:30 | Free | Free | Slides 30 min |
| Report shortfall | 0 min | 30 min | 0 min |
| Slides shortfall | 0 min | 0 min | 0 min |

- [x] A01 Periksa struktur proyek. Siapkan HTML, CSS, JavaScript statis, modul perhitungan terpisah dan runner tes. Catat cara menjalankan keduanya. Pastikan halaman dan satu tes sederhana berjalan tanpa backend atau API key.
- [x] A02 Definisikan model berikut. Buat dua state independen. Ubah satu objek dalam salinan dan pastikan data sumber serta mode lain tetap identik.

| Entitas | Data yang diperlukan |
|---|---|
| Task | ID stabil, nama, tenggat, menit tersisa, jenis Flexible atau Single session, minimum positif untuk Flexible, prioritas High > Medium > Low, urutan masuk |
| Slot | ID, awal, akhir, status Active atau Cancelled, ID reservasi manual bila ada |
| Session | ID tugas dan slot, awal, akhir, jenis Automatic atau Manual, ID reservasi atau null, status alokasi. Simpan asal fragmen untuk tampilan perubahan |
| State | Mode, versi data yang selalu naik, tugas, slot, sesi aktif. Pratinjau dan satu cadangan Undo disimpan terpisah |

- [x] A03 Injeksi referenceNow ke setiap operasi. Kunci demo di `2027-01-11T01:00:00Z`. My schedule membaca waktu perangkat setiap operasi dan membulatkan turun ke menit. Verifikasi tampilan Inggris 24 jam di Asia/Jakarta menghasilkan 08:00 WIB untuk waktu demo.
- [x] A04 Muat kolom Initial sebagai salinan baru dengan Report di B mulai 15:00 dan Slides otomatis di C. Jangan melakukan alokasi ulang saat memuat. Pastikan Report 45 + 15 = 60, Slides 30, D kosong.
- [x] A05 Gunakan menit bulat dan interval [start, end). Uji dua slot bersentuhan diterima, tumpang tindih satu menit ditolak. Di mode pribadi potong waktu tersedia sebelum sekarang tanpa mengurangi estimasi tugas.

### Engine · Penempatan dan validasi

- [x] A06 Simpan kondisi pembanding, batalkan A, keluarkan sesi A dari hitungan. Sebelum mengisi celah, pastikan Report terjadwal 15 menit dan Slides tetap 30 menit di C.
- [x] A07 Urutkan Flexible menurut tenggat terdekat, prioritas tertinggi, lalu urutan masuk. Isi celah aktif paling awal hingga batas kebutuhan dan tenggat. Pastikan sesi lain dan reservasi tidak bergeser.
- [x] A08 Coba fragmen di bawah minimum jika tepat menempel pada sesi sah tugas dan slot yang sama. Gabungkan berulang menurut waktu hanya jika jenis alokasi, ID reservasi dan status cocok. Simpan asal fragmen untuk diff. Uji 15 + 5 → 20.
- [x] A09 Validasi hasil gabungan terhadap batas slot, bentrok, minimum, tenggat dan kunci. Jika tambahan gagal, pertahankan sesi lama. Hitung shortfall = remainingMinutes − total menit sah per tugas. Tolak nilai negatif.
- [x] A10 Uji pembatalan A hingga selesai. B menjadi satu Report 15:00–15:30 dengan Extended · +15 min. Selisih Report 45 hilang dikurangi 15 pulih menghasilkan 30 kurang. Slides tetap cukup.
- [x] A11 Saat edit, potong atau lepaskan sesi otomatis tugas terkait di luar tenggat baru, lalu pangkas kelebihan dari sesi terakhir. Lepaskan potongan yang gagal minimum setelah penggabungan. Isi ulang celah tanpa menghapus jadwal lain. Uji 60 → 30 dengan 45 terjadwal menjadi 30 dan shortfall 0.
- [x] A12 Kunci Single session secara manual pada satu slot cukup sebelum tenggat. Batalkan slot dan pastikan reservasi ditandai untuk ditinjau tanpa pemindahan otomatis.

### Pemulihan · Simulasi dan transaksi

- [x] A13 Bekukan jadwal setelah pengisian. Untuk tiap Flexible yang kurang, salin ulang dasar per kandidat. Pilih satu sesi otomatis utuh milik tugas lain dengan prioritas sama atau lebih rendah dan slot tidak terkunci.
- [x] A14 Cari celah kosong yang muat sebelum atau tepat pada tenggat donor. Pindahkan satu sesi utuh, lalu isi waktu yang dilepas untuk sasaran sesuai tenggatnya. Pastikan demo menghasilkan Slides C → D dan Report di C.
- [x] A15 Gabungkan dan validasi ulang. Terima hanya jika shortfall sasaran turun, setiap tugas lain tidak bertambah kurang dan reservasi tetap identik. Tolak pemecahan donor, perpindahan kedua dan perubahan minimum.
- [x] A16 Hapus duplikat berdasarkan jadwal akhir. Urutkan menit pulih menurun, selisih absolut waktu mulai menaik, lalu ID stabil. Beri tiga kandidat unik dan satu duplikat. Pastikan maksimal dua opsi per sasaran dan urutan konsisten saat diulang.
- [x] A17 Ikat Preview ke mode, versi, ID sesi dan waktu usulan. Bandingkan state aktif dan riwayat sebelum dan sesudah Preview. Keduanya harus identik.
- [x] A18 Saat Apply, cek mode, versi, waktu dan hasil simulasi ulang. Jika berubah, tolak dan hitung ulang opsi. Jika sah, simpan kondisi sebelum Apply lalu terapkan seluruh hasil secara atomik.
- [x] A19 Izinkan Undo sekali untuk Apply terakhir jika versi cocok dan kondisi lama masih sah. Pastikan Undo kedua gagal dan Apply baru mengganti cadangan lama.
- [x] A20 Restore slot memeriksa bentrok dan waktu terkini, membuka hanya slot yang dipilih dan mengisi kekurangan tanpa memulihkan snapshot atau reservasi usang. Uji hasil setelah Undo dan setelah Apply secara terpisah.
- [x] A21 Add availability yang dikonfirmasi sah langsung menyimpan slot dan mengisi kekurangan dalam satu transaksi tanpa Preview. Uji tambahan 30 menit sebelum tenggat Report setelah A batal. Report cukup, Slides tetap di C. Perpindahan tetap memerlukan Preview dan Apply.
- [x] A22 Naikkan versi sekali per mutasi sukses termasuk Undo. Buang kartu lama. Edit, pembatalan slot, Restore slot, Add availability dan reset menghapus cadangan Undo lama. Uji penambahan sah setelah Apply menghapus Undo, sedangkan membatalkan formulir atau masukan gagal tidak mengubah versi, jadwal atau cadangan.
- [x] A23 Pisahkan reset demo dari data pribadi. Ganti mode membuang pratinjau. Pastikan reset mengembalikan tabel Initial dan membersihkan riwayat demo saja.

### Verifikasi · Tes penerimaan awal

Gunakan data baru tiap skenario. Pada fase A uji logika dan teks bawaan yang tersedia melalui runner. Centang T02 di fase ini hanya untuk katalog. T02 baru selesai sepenuhnya setelah layar dan video diperiksa di B dan E.

- [x] **T01 · Jam simulasi** — Buka pada 30 Januari 2027 dari perangkat zona UTC dan WIB. Demo tetap 11 Januari 08:00 WIB, A–D tersedia dan urutan 0 → 30 → 0 sama. My schedule pada saat itu menolak slot 13–15 Januari yang lewat. Reset demo tidak mengubah data pribadi.
- [x] **T02 · Bahasa** — Periksa katalog string Inggris §4.5 dan label aksi. Pastikan nilai 30 menghasilkan “Reserve one uninterrupted 30-minute slot.” Catat cakupan awal sebagai tes katalog saja.
- [x] **T03 · Penggabungan** — Setelah A batal, B memuat satu Report 15:00–15:30, Extended +15 min. Tambahan 5 menit yang menempel boleh bergabung. Jeda satu menit, slot berbeda walau bersentuhan, tugas, jenis, reservasi atau status berbeda harus tetap terpisah dan masing-masing lolos minimum.
- [x] **T04 · Prioritas** — Ulangi demo dengan kedua tugas Medium. Opsi C → D tetap tersedia. Ulangi dengan Report Medium dan Slides High, opsi hilang. Tolak juga jika satu tugas lain bertambah kurang satu menit atau reservasi berubah.
- [x] **T05 · Undo** — Cancel slot → Preview → Apply → Undo. A tetap batal, B Report 30, C Slides 30, D kosong. Undo kedua tidak tersedia.
- [x] **T06 · Restore slot** — Uji langsung setelah batal, setelah Undo dan setelah Apply. Hasil mengikuti 4.4. Setelah Apply lalu edit nama dan Restore slot, nama baru serta sesi B+C dan D tetap. Undo lama tidak tersedia.
- [x] **T07 · Konflik dan kartu lama** — Buat slot baru bertumpuk dengan A saat A batal. Restore slot ditolak tanpa kehilangan slot baru. Uji Apply dari kartu sebelum edit, Restore slot, pergantian mode atau saat jam pribadi melewati sesi tujuan. Semua ditolak dan opsi diperbarui.
- [x] A24 Jalankan tes integrasi Initial → Cancel A → Preview → Apply. Bandingkan tiap slot dengan tabel. Report harus 0 → 30 → 30 → 0 dan Slides selalu 0. Simpan keluaran runner.
- [x] A25 Tutup fase A setelah A01–A24 dan T01–T07 tahap awal lulus. Catat pemeriksaan UI dan video yang masih tersisa.

## B · Antarmuka demo · 4–7 Jan · 6 jam

- [x] B01 **Try an example** menampilkan jadwal awal yang sudah dialokasikan seperti tabel. C adalah sesi otomatis yang boleh dipindah. Jangan membuat jadwal awal dari slot kosong karena itu dapat menempatkan Slides di B.
- [x] B02 **Cancel slot** pada A. Pertahankan Slides di C. Perpanjang Report di B dari 15:00–15:15 menjadi 15:00–15:30. Tampilkan **45 min lost · 15 min recovered · 30 min still needed.**
- [x] B03 **Preview** pada kartu **Move Slides to Friday and recover 30 min for Report.** Sorot C dan D. Jelaskan **Friday is too late for Report, but Slides can finish at 14:30 before its 17:00 deadline.** Angka usulan diberi label **If applied**. Jadwal aktif tetap kurang 30 menit.
- [x] B04 **Apply** menghasilkan kolom terakhir. Kekurangan Report sepanjang demo **0 → 30 → 0**. **Undo** kembali ke kolom tengah dengan A tetap batal. **Restore slot** pada A membuka waktu Rabu kembali secara terpisah. **Reset demo** mengulang kolom awal secara persis.
- [x] B05 **Add availability** membuka formulir waktu baru. Gunakan hanya waktu yang dikonfirmasi pengguna. Tombol ini tetap tersedia ketika tidak ada perpindahan aman.
- [x] B06 Tampilkan Demo · Mon, Jan 11, 2027 · 08:00 WIB, kedua tenggat, waktu lama dan baru, serta menit pulih. Pastikan Added, Extended dan Moved terbaca tanpa warna dan tidak menghitung menit dua kali.
- [x] B07 Cocokkan teks setiap kondisi berikut dengan katalog. Isi placeholder dari remainingMinutes terkini. Pertahankan nama masukan pengguna.

| Kondisi | UI copy |
|---|---|
| Celah terlambat | The remaining free time is after your deadline. |
| Perlu sesi utuh | Reserve one uninterrupted {remainingMinutes}-minute slot. |
| Tidak ada solusi satu langkah | No safe single move found. Try adding availability. |
| Kartu lama | Your schedule changed. Review the updated options. |
| Pemulihan bentrok | This slot overlaps an active slot. Edit the times first. |
| Slot lewat | This slot has already ended. |
| Belum ada tugas | Add a task to get started. |
| Semua tertampung | All estimated work fits. |
| Waktu tidak sah | End time must be later than start time. |
- [x] B08 Tutup fase B setelah mengulang alur A24 di browser, termasuk Undo, Restore dan Reset. Simpan tangkapan sebelum, setelah batal, pratinjau dan setelah Apply.

## C · My schedule · 8–10 Jan · 5 jam

- [x] C01 Hubungkan formulir tambah dan edit tugas ke model A02. Simpan nama, tenggat, estimasi, jenis, minimum dan prioritas. Uji perubahan nama mempertahankan ID dan urutan masuk.
- [x] C02 Tolak nama kosong, angka negatif atau pecahan, minimum Flexible nol dan akhir slot ≤ awal. Pastikan sisa nol tidak menghasilkan sesi. Uji status tanpa tugas dan semua slot batal.
- [x] C03 Tambah, batalkan dan pulihkan slot dari formulir. Uji bentrok, slot sudah lewat dan pembatalan formulir. Periksa data aktif tetap utuh pada kegagalan.
- [x] C04 Ulangi A11 dari formulir. Majukan tenggat sesi 15:00–15:45 menjadi 15:25 dengan minimum 15. Pertahankan 25 menit. Ulangi dari awal dengan tenggat 15:10 tanpa celah lain. Lepaskan sesi dan tampilkan seluruh kekurangan.
- [x] C05 Coba Single session 45 menit dengan dua slot 30 menit. Pastikan tidak dipecah. Tambahkan slot 45 menit, reservasi manual, lalu batalkan. Periksa permintaan satu slot utuh muncul lagi.
- [x] C06 Tutup fase C setelah membuktikan data pribadi bertahan saat berpindah ke demo, mereset demo dan kembali ke My schedule.

## D · Regresi dan aksesibilitas · 11–13 Jan · 5 jam

- [x] D01 Ulangi T01 · Jam simulasi pada aplikasi. Buka pada 30 Januari 2027 dari perangkat zona UTC dan WIB. Demo tetap 11 Januari 08:00 WIB, A–D tersedia dan urutan 0 → 30 → 0 sama. My schedule pada saat itu menolak slot 13–15 Januari yang lewat. Reset demo tidak mengubah data pribadi.
- [x] D02 Ulangi T02 · Bahasa pada aplikasi. Periksa layar awal, kartu, alasan, galat, tanggal, keadaan kosong, formulir dan label pembaca layar. Semua teks bawaan harus berbahasa Inggris. Video diperiksa di E04.
- [x] D03 Ulangi T03 · Penggabungan pada aplikasi. Setelah A batal, B memuat satu Report 15:00–15:30, Extended +15 min. Tambahan 5 menit yang menempel boleh bergabung. Jeda satu menit, slot berbeda walau bersentuhan, tugas, jenis, reservasi atau status berbeda harus tetap terpisah dan masing-masing lolos minimum.
- [x] D04 Ulangi T04 · Prioritas pada aplikasi. Ulangi demo dengan kedua tugas Medium. Opsi C → D tetap tersedia. Ulangi dengan Report Medium dan Slides High, opsi hilang. Tolak juga jika satu tugas lain bertambah kurang satu menit atau reservasi berubah.
- [x] D05 Ulangi T05 · Undo pada aplikasi. Cancel slot → Preview → Apply → Undo. A tetap batal, B Report 30, C Slides 30, D kosong. Undo kedua tidak tersedia.
- [x] D06 Ulangi T06 · Restore slot pada aplikasi. Uji langsung setelah batal, setelah Undo dan setelah Apply. Hasil mengikuti 4.4. Setelah Apply lalu edit nama dan Restore slot, nama baru serta sesi B+C dan D tetap. Undo lama tidak tersedia.
- [x] D07 Ulangi T07 · Konflik dan kartu lama pada aplikasi. Buat slot baru bertumpuk dengan A saat A batal. Restore slot ditolak tanpa kehilangan slot baru. Uji Apply dari kartu sebelum edit, Restore slot, pergantian mode atau saat jam pribadi melewati sesi tujuan. Semua ditolak dan opsi diperbarui.
- [x] D08 Uji D penuh, terkunci dan terlambat secara terpisah. Opsi C → D harus hilang, Slides tetap cukup dan Add availability tersedia.
- [x] D09 Uji minimum 15 dengan celah terisolasi 10 menit, lalu 15 menit berakhir tepat di tenggat. Hanya kasus kedua diterima. Ulangi dengan dua tugas setara, urutan masuk menentukan pemenang.
- [x] D10 Gunakan keyboard saja untuk membuka demo, membatalkan A, Preview, Apply, Undo dan Reset. Periksa fokus terlihat dan semua tombol dapat diaktifkan. Ulangi dengan sentuhan di ponsel.
- [ ] D11 Opsional jika tersedia tiga mahasiswa. Gunakan dua skenario setara, gilir urutan kalender biasa dan Time Catcher. Pisahkan waktu input dari waktu identifikasi tugas berisiko. Catat ketepatan menit kurang dan validitas solusi. Jika dilewati, batasi klaim pada simulasi.
- [x] D12 Tutup fase D setelah semua tes wajib lulus pada versi yang sama. Catat perangkat, zona waktu, hasil dan pengujian ulang setelah perbaikan.

## E · Paket lomba · 14–16 Jan · 7 jam

- [x] E01 Siapkan README Inggris berisi setup, langkah demo, aturan, kasus batas, keterbatasan dan kredit. Coba instruksi dari salinan bersih. Pastikan tidak ada rahasia atau data pribadi dalam paket.
- [x] E02 Setelah persetujuan, publikasikan repositori dan aplikasi statis. Buka kedua tautan tanpa login. Ulangi A24, reset dan formulir utama dari ponsel dan desktop.
- [x] E03 Tulis deskripsi Inggris untuk Devpost. Jelaskan pengguna, masalah, satu perpindahan aman, contoh hasil, batasan dan penggunaan pustaka, aset, templat serta alat AI. Cocokkan klaim dengan bukti.
- [ ] E04 Selesaikan T02 untuk video. Rekam dalam bahasa Inggris dengan durasi < 180 detik. Dalam 20 detik pertama tunjukkan pembatalan dan kekurangan 30 menit. Tampilkan kedua tenggat, alasan pemindahan, Apply dan Undo. Catat durasi dan timestamp.
- [ ] E05 Tutup fase E setelah memeriksa versi akhir README, deskripsi, video dan akses tautan melalui jendela privat. Fokus kategori umum. Jangan mencantumkan kategori sponsor tanpa verifikasi syarat resmi.

## F · Pemeriksaan akhir · 17 Jan · 1 jam

- [ ] F01 Cocokkan nama Time Catcher, URL demo, repositori, video dan isi formulir dengan versi yang diuji. Jalankan sekali lagi demo 0 → 30 → 0 di tautan publik.
- [ ] F02 Setelah persetujuan pemilik, kirim satu kali dengan target 17 Januari 2027 pukul 17.00 WIB. Jika status tidak jelas, periksa entri yang ada sebelum mencoba lagi.
- [ ] F03 Verifikasi status terkirim pada platform dan catat waktu WIB serta bukti konfirmasi. Tenggat acuan 17 Januari 22.00 UTC atau 18 Januari 05.00 WIB. Tutup fase F hanya setelah status terkonfirmasi.

## Batas cakupan

Jika waktu menyusut, lepaskan ekspor kalender, penyimpanan lokal, lalu kartu kedua. Pertahankan minimal satu opsi aman pada demo, Preview, Apply dan Undo. Ekspor opsional hanya untuk sesi sekali jalan dalam UTC setelah diuji di kalender sasaran. Optimasi global, impor .ics, sinkronisasi dan akun berada di luar MVP.

## Directory tree · Struktur target Time Catcher

```text
D:\Competition\SyntaxHacks\
├── Plan-timecatcher_2_2.md
├── plan-executor.md
├── README.md
├── index.html
├── css\
│   └── styles.css
├── js\
│   ├── app.js
│   ├── demo.js
│   ├── state.js
│   ├── engine\
│   │   ├── time.js
│   │   ├── validation.js
│   │   ├── scheduling.js
│   │   ├── recovery.js
│   │   └── transactions.js
│   └── ui\
│       ├── schedule.js
│       ├── forms.js
│       └── messages.en.js
├── tests\
│   ├── runner.html
│   ├── fixtures.js
│   ├── scheduling.test.js
│   ├── recovery.test.js
│   ├── transactions.test.js
│   └── acceptance.test.js
├── evidence\
│   ├── test-results\
│   └── screenshots\
└── submission\
    ├── devpost.md
    ├── demo-script.md
    └── demo.mp4
```
