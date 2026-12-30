# Time Catcher

**Rencana proyek solo untuk SyntaxHacks 2026**  
**Tenggat kirim:** Minggu, 17 Januari 2027 pukul 22.00 UTC, atau **Senin, 18 Januari pukul 05.00 WIB**.  
**Target kirim internal:** Minggu, 17 Januari pukul 17.00 WIB, 12 jam sebelum penutupan.  
**Anggaran kerja:** 32 jam. Bahasa Inggris menjadi bahasa utama UI, README, pitch, dan video demo. Semua teks bawaan versi lomba menggunakan bahasa Inggris.

## 1. Apa yang dibuat

Time Catcher adalah nama baru untuk ide **Sisa Waktu**. Aplikasi web satu halaman ini membantu mahasiswa melihat dampak ketika satu slot belajar batal. Mahasiswa bisa mengetahui tugas mana yang terancam, melihat perkiraan menit yang masih kurang, dan memilih apakah akan memakai jadwal pengganti.

**Pitch singkat.** “Lost a study slot? Time Catcher shows what slipped, why, and which safe schedule change gets you back on track.”

**Hipotesis manfaat.** Mahasiswa bisa menemukan tugas yang terancam dan menyusun rencana yang sah lebih cepat daripada dengan kalender biasa. Ini perlu diuji.

## 2. Cakupan versi lomba

| Prioritas | Yang dibuat | Selesai ketika |
| --- | --- | --- |
| Wajib | Demo **Try an example** | Juri membatalkan slot 45 menit, melihat mengapa laporan kurang 30 menit, lalu menerapkan satu pemindahan yang mengembalikan kekurangan ke nol. Demo bisa diulang. |
| Wajib | Pilihan pemulihan dan tampilan sebelum–sesudah | Tampilkan opsi yang lulus aturan jadwal, blok yang berpindah beserta alasannya, dan tombol **Apply**, **Undo** dan **Restore slot**. |
| Wajib | Aturan jadwal dan ringkasan per tugas | Jadwal menghormati waktu kosong, tenggat, durasi sesi minimum, dan reservasi manual. Ringkasan menjelaskan alasan tugas berisiko. |
| Wajib | Edit data dasar | Pengguna bisa menambah atau mengubah tugas, mengoreksi perkiraan durasi, menambah atau membatalkan slot, dan meninjau usulan baru sebelum menerapkannya. |
| Wajib | Tugas sekali duduk | Pengguna bisa mencadangkan satu slot utuh secara manual. Jika slot itu hilang, aplikasi menampilkan kebutuhan sesi utuh. |
| Jika fitur inti selesai lebih awal | Penyimpanan lokal atau ekspor `.ics` sederhana | Prioritaskan stabilitas demo. Ekspor opsional hanya untuk sesi sekali jalan, memakai waktu UTC dan diuji pada kalender yang ditargetkan sebelum disebut di kiriman. |
| Di luar versi lomba | Optimasi global, impor `.ics`, sinkronisasi kalender dan akun | Impor menambah kasus zona waktu, acara berulang, dan acara seharian. MVP menerima slot yang diisi pengguna. |

## 3. Demo siap pakai

### 3.1 Jam dan data awal

**Try an example** memuat salinan baru data simulasi. Kunci `referenceNow = 2027-01-11T01:00:00Z` (Senin 11 Januari 2027, 08.00 WIB). Tampilkan **Demo · Mon, Jan 11, 2027 · 08:00 WIB**. Jam ini tidak berjalan. Gunakan nilai yang sama untuk memuat, menghitung, memeriksa tenggat, meninjau, menerapkan, mengurungkan dan memulihkan slot, bahkan saat demo dibuka setelah 15 Januari.

**My schedule** memakai waktu aktual perangkat pada setiap operasi, dibulatkan ke bawah ke menit. Simpan data, riwayat dan jam kedua mode secara terpisah. **Reset demo** hanya memuat ulang simulasi. Tampilkan semua waktu dalam WIB (UTC+07:00) dengan format Inggris 24 jam, terlepas dari zona perangkat. Seluruh tanggal tabel berikut berada pada Januari 2027.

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

### 3.2 Urutan interaksi

1. **Try an example** menampilkan jadwal awal yang sudah dialokasikan seperti tabel. C adalah sesi otomatis yang boleh dipindah. Jangan membuat jadwal awal dari slot kosong karena itu dapat menempatkan Slides di B.
2. **Cancel slot** pada A. Pertahankan Slides di C. Perpanjang Report di B dari 15:00–15:15 menjadi 15:00–15:30. Tampilkan **45 min lost · 15 min recovered · 30 min still needed.**
3. **Preview** pada kartu **Move Slides to Friday and recover 30 min for Report.** Sorot C dan D. Jelaskan **Friday is too late for Report, but Slides can finish at 14:30 before its 17:00 deadline.** Angka usulan diberi label **If applied**. Jadwal aktif tetap kurang 30 menit.
4. **Apply** menghasilkan kolom terakhir. Kekurangan Report sepanjang demo **0 → 30 → 0**. **Undo** kembali ke kolom tengah dengan A tetap batal. **Restore slot** pada A membuka waktu Rabu kembali secara terpisah. **Reset demo** mengulang kolom awal secara persis.
5. **Add availability** membuka formulir waktu baru. Gunakan hanya waktu yang dikonfirmasi pengguna. Tombol ini tetap tersedia ketika tidak ada perpindahan aman.

## 4. Kontrak implementasi untuk coding agent

### 4.1 Masukan, waktu dan batas

Gunakan aplikasi statis HTML, CSS dan JavaScript tanpa server atau API key. Pisahkan fungsi perhitungan dari tampilan. Masukkan waktu acuan sebagai parameter eksplisit agar hasil bisa diulang. Gunakan menit bulat dan rentang setengah terbuka `[start, end)`. Akhir tepat pada tenggat sah.

| Entitas | Data yang diperlukan |
|---|---|
| Task | ID stabil, nama, tenggat, menit tersisa, jenis Flexible atau Single session, minimum positif untuk Flexible, prioritas High > Medium > Low, urutan masuk |
| Slot | ID, awal, akhir, status Active atau Cancelled, ID reservasi manual bila ada |
| Session | ID tugas dan slot, awal, akhir, jenis Automatic atau Manual, ID reservasi atau null, status alokasi. Simpan asal fragmen untuk tampilan perubahan |
| State | Mode, versi data yang selalu naik, tugas, slot, sesi aktif. Pratinjau dan satu cadangan Undo disimpan terpisah |

Tolak nama kosong, angka negatif atau pecahan menit, minimum nol untuk Flexible, akhir ≤ awal dan bentrok slot aktif. Jangan jadwalkan tugas dengan sisa nol. Pada mode pribadi gunakan hanya bagian slot sejak waktu acuan. Jangan menyimpulkan progres dari waktu yang berlalu. Untuk tugas sekali duduk, kunci satu slot manual yang cukup sampai tenggat. Bila batal atau tidak sah, tandai reservasinya untuk ditinjau dan jangan pindahkan otomatis.

### 4.2 Pembatalan dan penggabungan sesi

Saat tugas di **My schedule** diedit, lewati langkah 1. Sebelum langkah 2, pangkas atau lepaskan hanya sesi otomatis tugas itu yang melewati tenggat baru, lalu kurangi sesi paling akhir terlebih dahulu hingga total menit terjadwal tidak melebihi `remainingMinutes` terbaru. Lepaskan sisa potongan yang tidak memenuhi minimum setelah penggabungan dan tangani reservasi manual sesuai 4.1.

1. Simpan jadwal sebelum pembatalan untuk perbandingan. Nonaktifkan slot, keluarkan sesi di slot itu dari hitungan. Pertahankan sesi sah lain dan kunci manual. Jangan mengosongkan jadwal untuk menyusun ulang dari awal.
2. Isi celah aktif menurut tenggat terdekat, prioritas tertinggi lalu urutan masuk. Coba celah paling awal dahulu, batasi pada sisa kerja dan tenggat. Jangan langsung menyaring celah atau tambahan di bawah `minimumSession`. Coba isi jika tambahan tepat menempel pada sesi sah tugas yang sama di slot aktif yang sama dan dapat digabung sesuai langkah 3 (T03, 15 + 5 → 20 menit). Belum ada sesi lain yang digeser pada tahap ini.
3. **Gabungkan sebelum memeriksa minimum.** Urutkan sesi menurut slot dan jam. Gabungkan berulang jika akhir kiri tepat sama dengan awal kanan, tugas sama, slot aktif sama, jenis alokasi, ID reservasi dan status sama. Label perubahan seperti **Added** bukan status alokasi. Jangan campur data jadwal aktif dengan pratinjau. Jangan gabung lintas jeda, batas slot, reservasi berbeda atau waktu yang bertumpuk. Tolak bentrok.
4. Periksa batas slot, tenggat, durasi minimum, reservasi dan jumlah menit pada hasil gabungan. Tambahan 5 menit ke sesi sah 15 menit boleh menjadi 20 menit. Fragmen 5 menit yang berdiri sendiri tidak boleh disimpan jika minimum 15. Bila penambahan gagal, pertahankan sesi lama dan biarkan sisa belum terjadwal.
5. Hitung `shortfall = remainingMinutes − jumlah menit sesi sah` per tugas. Tolak hasil negatif. Bandingkan jadwal yang sudah digabung pada kedua sisi. A hilang dan B **Extended · +15 min**, satu sesi 30 menit, tanpa dua blok baru atau hitung ganda. Pada pratinjau bandingkan dengan kondisi setelah pembatalan. B tetap, Slides **Moved** C → D, Report **Added** di C. Gunakan label dan jam selain warna.

### 4.3 Pencarian satu perpindahan

- Untuk tiap tugas Flexible yang masih kurang, gunakan jadwal setelah pengisian celah sebagai dasar tetap. Coba satu sesi otomatis utuh milik tugas lain dengan **prioritas sama atau lebih rendah** dari tugas sasaran. Abaikan prioritas lebih tinggi, sesi manual dan slot terkunci.
- Pada salinan baru per percobaan, pindahkan sesi tersebut ke celah lain yang sudah kosong dan muat sebelum atau tepat pada tenggat pemiliknya. Tempatkan tugas sasaran di bagian waktu yang dilepas sebelum tenggatnya sendiri. Jangan pindahkan sesi kedua, pecah sesi donor, atau ubah batas minimum secara otomatis.
- Gabungkan dan validasi ulang sesuai 4.2. Wajib ada penurunan kekurangan sasaran dan **setiap** tugas lain harus memiliki kekurangan ≤ nilai dasarnya, termasuk pemilik sesi. Reservasi tetap identik. Tolak pelanggaran walaupun jumlah kekurangan keseluruhan turun.
- Hilangkan duplikat berdasarkan jadwal akhir. Urutkan menurut menit pulih terbanyak, lalu selisih absolut jam mulai lama dan baru terkecil, lalu ID stabil. Tampilkan maksimal dua kartu per sasaran. Cantumkan waktu lama dan baru, menit pulih dan tenggat donor. Pencarian ini terbatas pada satu perpindahan per opsi. Perubahan minimum hanya lewat edit eksplisit pengguna.

### 4.4 Transaksi dan pratinjau kedaluwarsa

| Aksi | Perubahan yang diizinkan |
|---|---|
| Preview | Hitung di salinan. Ikat kartu ke mode, versi dasar, ID sesi dan waktu usulan. Tidak mengubah jadwal atau riwayat |
| Apply | Periksa mode dan versi, baca ulang waktu sesuai mode, simulasikan lagi dari data terkini. Jika hasil atau kelayakan berubah, tolak kartu, hitung ulang dan minta tinjauan baru. Jika sah, simpan kondisi persis sebelum Apply lalu terapkan seluruh hasil sekaligus |
| Undo | Hanya satu Apply terakhir. Aktif jika versi masih sama dengan hasil Apply dan kondisi cadangan masih sah pada waktu kini. Pulihkan kondisi sebelum Apply, habiskan cadangan. Pada demo A tetap batal. Apply berikutnya mengganti cadangan sebelumnya |
| Add availability | Membuka formulir atau membatalkannya tidak mengubah data. Saat pengguna mengonfirmasi slot yang sah, simpan slot dan langsung isi kekurangan dari jadwal terbaru seperti Restore slot dalam satu transaksi tanpa pratinjau (4.2 langkah 2–5). Pertahankan semua sesi sah. Perpindahan tetap memerlukan Preview dan Apply. |
| Restore slot | Selalu sediakan pada kartu slot batal, dengan atau tanpa Apply atau Undo. Baca data terbaru, cek bentrok dan waktu. Jika sah, aktifkan hanya slot itu, pertahankan semua sesi sah terkini dan isi kekurangan dari celah yang tersedia. Jangan memuat salinan lama atau menghidupkan reservasi usang tanpa konfirmasi. Jika bentrok atau sudah lewat, jelaskan dan pertahankan data |
| Reset demo | Kembali ke data contoh awal, kosongkan pratinjau dan riwayat demo. Data pribadi tidak berubah |

Setiap perubahan berhasil menaikkan versi dan membuang semua kartu lama. Edit, pembatalan slot, Add availability yang berhasil, Restore slot dan reset membatalkan cadangan Undo yang terdahulu. Setelah Undo, versi tetap naik. Ganti mode membuang pratinjau. Jika jam pribadi membuat hasil kedaluwarsa, jangan timpa data dengan cadangan atau kartu lama. Hitung ulang dan minta tinjauan. Tindakan gagal tidak boleh mengubah jadwal.

**Contoh pembeda.** Restore slot sesudah Apply mempertahankan Report di B+C dan Slides di D. A aktif dan kosong. Restore slot sesudah Undo mempertahankan B dan C, menambah Report 30 menit di A dan menyisakan 15 menit kosong di A. Keduanya menghasilkan kekurangan nol tanpa mengembalikan susunan awal secara paksa.

### 4.5 Teks antarmuka

Seluruh teks produk, contoh bawaan, alasan, galat, label aksesibilitas, tanggal dan video menggunakan bahasa Inggris. Pertahankan nama yang diketik pengguna. Pilih pesan sesuai penyebab aktual. Untuk **Single session**, ganti `{remainingMinutes}` dengan sisa menit terbaru tugas. Misalnya, jika tersisa 30 menit, tampilkan “Reserve one uninterrupted 30-minute slot.”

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

## 5. Tahap pengerjaan

| Target WIB | Jam | Fokus dan bukti selesai |
| --- | ---: | --- |
| 29 Des–3 Jan | 8 | Data demo, perhitungan awal, simulasi perpindahan, dan tes urutan 0 → 30 → 0. |
| 4–7 Jan | 6 | UI Inggris, tampilan sebelum–sesudah, Apply, Undo, Restore slot dan Reset demo. |
| 8–10 Jan | 5 | Form tugas dan slot, validasi, serta reservasi manual. |
| 11–13 Jan | 5 | Uji aturan dan alur keyboard/ponsel. Uji singkat bersama mahasiswa bila tersedia. |
| 14–16 Jan | 7 | Deploy, README, deskripsi, rekam video berbahasa Inggris, dan cek tautan. |
| 17 Jan, 17.00 | 1 | Cek akhir dan verifikasi status kiriman. |

Jika jadwal mundur, coret ekspor kalender, penyimpanan lokal, lalu kartu pemulihan kedua. Pertahankan satu perpindahan aman yang bisa dipratinjau, diterapkan, dan diurungkan.

## 6. Uji sebelum kirim

Spesifikasi penerimaan berikut belum dijalankan. Aplikasi belum diimplementasikan dalam tahap ini.

| Kasus | Hasil yang diharapkan |
| --- | --- |
| T01 · Jam simulasi | Buka pada 30 Januari 2027 dari perangkat zona UTC dan WIB. Demo tetap 11 Januari 08:00 WIB, A–D tersedia dan urutan 0 → 30 → 0 sama. My schedule pada saat itu menolak slot 13–15 Januari yang lewat. Reset demo tidak mengubah data pribadi. |
| T02 · Bahasa | Periksa layar awal, kartu, alasan, pesan kosong, galat, tanggal, label pembaca layar dan video. Semua teks bawaan berbahasa Inggris termasuk Try an example dan Restore slot. |
| T03 · Penggabungan | Setelah A batal, B memuat satu Report 15:00–15:30, Extended +15 min. Tambahan 5 menit yang menempel boleh bergabung. Jeda satu menit, slot berbeda walau bersentuhan, tugas, jenis, reservasi atau status berbeda harus tetap terpisah dan masing-masing lolos minimum. |
| T04 · Prioritas | Ulangi demo dengan kedua tugas Medium. Opsi C → D tetap tersedia. Ulangi dengan Report Medium dan Slides High, opsi hilang. Tolak juga jika satu tugas lain bertambah kurang satu menit atau reservasi berubah. |
| T05 · Undo | Cancel slot → Preview → Apply → Undo. A tetap batal, B Report 30, C Slides 30, D kosong. Undo kedua tidak tersedia. |
| T06 · Restore slot | Uji langsung setelah batal, setelah Undo dan setelah Apply. Hasil mengikuti 4.4. Setelah Apply lalu edit nama dan Restore slot, nama baru serta sesi B+C dan D tetap. Undo lama tidak tersedia. |
| T07 · Konflik dan kartu lama | Buat slot baru bertumpuk dengan A saat A batal. Restore slot ditolak tanpa kehilangan slot baru. Uji Apply dari kartu sebelum edit, Restore slot, pergantian mode atau saat jam pribadi melewati sesi tujuan. Semua ditolak dan opsi diperbarui. |
| Slot 45 menit batal pada data contoh | Report terjadwal 30 menit, kurang 30 menit. Slides pada slot C tetap utuh. |
| Pratinjau, terapkan, lalu urungkan pemulihan | Pratinjau belum mengubah jadwal. Apply memindahkan Slides ke D dan menaruh Report di C. Keduanya kekurangan nol. Undo memulihkan kekurangan Report 30 menit. |
| Slot D penuh, terlambat, atau dikunci | Opsi memindahkan Slides tidak muncul. Kekurangan Slides tidak boleh naik sebagai efek samping. |
| Jadwal berubah setelah kartu muncul | Kartu lama tidak bisa diterapkan sebelum dihitung ulang. |
| Slot melintasi tenggat tugas | Untuk tugas yang bisa dicicil, hanya gunakan bagian sebelum tenggat yang cukup untuk sesi minimum. |
| Sesi minimal 15 menit dan sisa slot 10 menit | Jangan buat sesi 10 menit. Laporkan waktu tugas yang belum terjadwal. |
| Tugas sekali duduk 45 menit, dua slot 30 menit | Jangan pecah tugas. Minta satu slot utuh. |
| Reservasi manual dibatalkan | Jangan gunakan slot itu dalam hasil. Tampilkan kebutuhan sesi utuh. |
| Tugas bertenggat sama dan slot terbatas | Urutan tetap konsisten setiap kali contoh diulang. Tidak ada jadwal bertumpuk. |
| Sisa tugas nol, semua slot batal, atau isian tidak sah | Tampilkan status yang sesuai dan jangan buat jadwal dari masukan yang invalid. |
| Buka tautan publik dari ponsel dan desktop | Demo, tombol reset, dan formulir utama dapat dipakai. |

**Uji eksplorasi bersama tiga mahasiswa.** Gunakan dua skenario setara dan gilir urutan alat. Bandingkan kalender biasa dengan Time Catcher. Catat waktu untuk menemukan tugas berisiko, menit kurang yang benar, dan apakah jadwal usulan memenuhi slot, durasi minimum, serta tenggat. Catat waktu mengisi data secara terpisah. Tulis jumlah peserta dan hasil sebenarnya. Jika uji tidak terlaksana, sebutkan bahwa manfaat baru ditunjukkan lewat simulasi.

## 7. Paket kiriman SyntaxHacks

- [ ] **Live demo** · Open the public link in a private window. Select **Try an example** and verify the fixed demo clock.
- [ ] **Recovery walkthrough** · Cancel A. Show one extended Report session in B. Preview Slides moving from C to D. Select **Apply** and verify the Report shortfall changes from 0 to 30 to 0 minutes.
- [ ] **Control check** · Select **Undo**. A stays cancelled. Select **Restore slot** to reopen A. Select **Reset demo** to start over.
- [ ] **Public repository and README** · Include setup, demo steps, scheduling rules, edge cases, limits and credits.
- [ ] **Devpost description** · Explain the audience, problem, demo, technical contribution and use of libraries, assets, templates and AI tools.
- [ ] **English demo video** · Keep it under three minutes. Show cancellation and the 30-minute shortfall in the first 20 seconds. Show both deadlines, the move, Apply and Undo.
- [ ] **Final check** · Verify the project name, links and submission status. Aim for Jan 17, 2027 at 17:00 WIB. Deadline: Jan 17 at 22:00 UTC / Jan 18 at 05:00 WIB.

**Cara menjawab rubrik.** Jadikan satu perpindahan yang sah sebagai kontribusi teknis utama. Tunjukkan dua tenggat pada layar yang sama dan alasan pemindahan dengan label, bukan hanya warna. Fokus pada peringkat umum. Kategori Best Demo Video hanya menjadi opsi tambahan bila persyaratan sponsor resmi sudah dicek. Prelint tidak masuk jalur kritis 32 jam.

Rujukan tenggat dan kiriman dari panduan lomba yang dilampirkan. [Jadwal Devpost](https://syntax-hacks-2026.devpost.com/details/dates) · [Aturan Devpost](https://syntax-hacks-2026.devpost.com/rules)
