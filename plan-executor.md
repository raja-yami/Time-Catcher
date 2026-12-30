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
| — | — | — | Belum dimulai | — | — | A01 |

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

- [ ] A01 Periksa struktur proyek. Siapkan HTML, CSS, JavaScript statis, modul perhitungan terpisah dan runner tes. Catat cara menjalankan keduanya. Pastikan halaman dan satu tes sederhana berjalan tanpa backend atau API key.
- [ ] A02 Definisikan model berikut. Buat dua state independen. Ubah satu objek dalam salinan dan pastikan data sumber serta mode lain tetap identik.

| Entitas | Data yang diperlukan |
|---|---|
| Task | ID stabil, nama, tenggat, menit tersisa, jenis Flexible atau Single session, minimum positif untuk Flexible, prioritas High > Medium > Low, urutan masuk |
| Slot | ID, awal, akhir, status Active atau Cancelled, ID reservasi manual bila ada |
| Session | ID tugas dan slot, awal, akhir, jenis Automatic atau Manual, ID reservasi atau null, status alokasi. Simpan asal fragmen untuk tampilan perubahan |
| State | Mode, versi data yang selalu naik, tugas, slot, sesi aktif. Pratinjau dan satu cadangan Undo disimpan terpisah |

- [ ] A03 Injeksi referenceNow ke setiap operasi. Kunci demo di `2027-01-11T01:00:00Z`. My schedule membaca waktu perangkat setiap operasi dan membulatkan turun ke menit. Verifikasi tampilan Inggris 24 jam di Asia/Jakarta menghasilkan 08:00 WIB untuk waktu demo.
- [ ] A04 Muat kolom Initial sebagai salinan baru dengan Report di B mulai 15:00 dan Slides otomatis di C. Jangan melakukan alokasi ulang saat memuat. Pastikan Report 45 + 15 = 60, Slides 30, D kosong.
- [ ] A05 Gunakan menit bulat dan interval [start, end). Uji dua slot bersentuhan diterima, tumpang tindih satu menit ditolak. Di mode pribadi potong waktu tersedia sebelum sekarang tanpa mengurangi estimasi tugas.

### Engine · Penempatan dan validasi

- [ ] A06 Simpan kondisi pembanding, batalkan A, keluarkan sesi A dari hitungan. Sebelum mengisi celah, pastikan Report terjadwal 15 menit dan Slides tetap 30 menit di C.
- [ ] A07 Urutkan Flexible menurut tenggat terdekat, prioritas tertinggi, lalu urutan masuk. Isi celah aktif paling awal hingga batas kebutuhan dan tenggat. Pastikan sesi lain dan reservasi tidak bergeser.
- [ ] A08 Coba fragmen di bawah minimum jika tepat menempel pada sesi sah tugas dan slot yang sama. Gabungkan berulang menurut waktu hanya jika jenis alokasi, ID reservasi dan status cocok. Simpan asal fragmen untuk diff. Uji 15 + 5 → 20.
- [ ] A09 Validasi hasil gabungan terhadap batas slot, bentrok, minimum, tenggat dan kunci. Jika tambahan gagal, pertahankan sesi lama. Hitung shortfall = remainingMinutes − total menit sah per tugas. Tolak nilai negatif.
- [ ] A10 Uji pembatalan A hingga selesai. B menjadi satu Report 15:00–15:30 dengan Extended · +15 min. Selisih Report 45 hilang dikurangi 15 pulih menghasilkan 30 kurang. Slides tetap cukup.
- [ ] A11 Saat edit, potong atau lepaskan sesi otomatis tugas terkait di luar tenggat baru, lalu pangkas kelebihan dari sesi terakhir. Lepaskan potongan yang gagal minimum setelah penggabungan. Isi ulang celah tanpa menghapus jadwal lain. Uji 60 → 30 dengan 45 terjadwal menjadi 30 dan shortfall 0.
- [ ] A12 Kunci Single session secara manual pada satu slot cukup sebelum tenggat. Batalkan slot dan pastikan reservasi ditandai untuk ditinjau tanpa pemindahan otomatis.

### Pemulihan · Simulasi dan transaksi

- [ ] A13 Bekukan jadwal setelah pengisian. Untuk tiap Flexible yang kurang, salin ulang dasar per kandidat. Pilih satu sesi otomatis utuh milik tugas lain dengan prioritas sama atau lebih rendah dan slot tidak terkunci.
- [ ] A14 Cari celah kosong yang muat sebelum atau tepat pada tenggat donor. Pindahkan satu sesi utuh, lalu isi waktu yang dilepas untuk sasaran sesuai tenggatnya. Pastikan demo menghasilkan Slides C → D dan Report di C.
- [ ] A15 Gabungkan dan validasi ulang. Terima hanya jika shortfall sasaran turun, setiap tugas lain tidak bertambah kurang dan reservasi tetap identik. Tolak pemecahan donor, perpindahan kedua dan perubahan minimum.
- [ ] A16 Hapus duplikat berdasarkan jadwal akhir. Urutkan menit pulih menurun, selisih absolut waktu mulai menaik, lalu ID stabil. Beri tiga kandidat unik dan satu duplikat. Pastikan maksimal dua opsi per sasaran dan urutan konsisten saat diulang.
- [ ] A17 Ikat Preview ke mode, versi, ID sesi dan waktu usulan. Bandingkan state aktif dan riwayat sebelum dan sesudah Preview. Keduanya harus identik.
- [ ] A18 Saat Apply, cek mode, versi, waktu dan hasil simulasi ulang. Jika berubah, tolak dan hitung ulang opsi. Jika sah, simpan kondisi sebelum Apply lalu terapkan seluruh hasil secara atomik.
- [ ] A19 Izinkan Undo sekali untuk Apply terakhir jika versi cocok dan kondisi lama masih sah. Pastikan Undo kedua gagal dan Apply baru mengganti cadangan lama.
- [ ] A20 Restore slot memeriksa bentrok dan waktu terkini, membuka hanya slot yang dipilih dan mengisi kekurangan tanpa memulihkan snapshot atau reservasi usang. Uji hasil setelah Undo dan setelah Apply secara terpisah.
- [ ] A21 Add availability yang dikonfirmasi sah langsung menyimpan slot dan mengisi kekurangan dalam satu transaksi tanpa Preview. Uji tambahan 30 menit sebelum tenggat Report setelah A batal. Report cukup, Slides tetap di C. Perpindahan tetap memerlukan Preview dan Apply.
- [ ] A22 Naikkan versi sekali per mutasi sukses termasuk Undo. Buang kartu lama. Edit, pembatalan slot, Restore slot, Add availability dan reset menghapus cadangan Undo lama. Uji penambahan sah setelah Apply menghapus Undo, sedangkan membatalkan formulir atau masukan gagal tidak mengubah versi, jadwal atau cadangan.
- [ ] A23 Pisahkan reset demo dari data pribadi. Ganti mode membuang pratinjau. Pastikan reset mengembalikan tabel Initial dan membersihkan riwayat demo saja.

### Verifikasi · Tes penerimaan awal

Gunakan data baru tiap skenario. Pada fase A uji logika dan teks bawaan yang tersedia melalui runner. Centang T02 di fase ini hanya untuk katalog. T02 baru selesai sepenuhnya setelah layar dan video diperiksa di B dan E.

- [ ] **T01 · Jam simulasi** — Buka pada 30 Januari 2027 dari perangkat zona UTC dan WIB. Demo tetap 11 Januari 08:00 WIB, A–D tersedia dan urutan 0 → 30 → 0 sama. My schedule pada saat itu menolak slot 13–15 Januari yang lewat. Reset demo tidak mengubah data pribadi.
- [ ] **T02 · Bahasa** — Periksa katalog string Inggris §4.5 dan label aksi. Pastikan nilai 30 menghasilkan “Reserve one uninterrupted 30-minute slot.” Catat cakupan awal sebagai tes katalog saja.
- [ ] **T03 · Penggabungan** — Setelah A batal, B memuat satu Report 15:00–15:30, Extended +15 min. Tambahan 5 menit yang menempel boleh bergabung. Jeda satu menit, slot berbeda walau bersentuhan, tugas, jenis, reservasi atau status berbeda harus tetap terpisah dan masing-masing lolos minimum.
- [ ] **T04 · Prioritas** — Ulangi demo dengan kedua tugas Medium. Opsi C → D tetap tersedia. Ulangi dengan Report Medium dan Slides High, opsi hilang. Tolak juga jika satu tugas lain bertambah kurang satu menit atau reservasi berubah.
- [ ] **T05 · Undo** — Cancel slot → Preview → Apply → Undo. A tetap batal, B Report 30, C Slides 30, D kosong. Undo kedua tidak tersedia.
- [ ] **T06 · Restore slot** — Uji langsung setelah batal, setelah Undo dan setelah Apply. Hasil mengikuti 4.4. Setelah Apply lalu edit nama dan Restore slot, nama baru serta sesi B+C dan D tetap. Undo lama tidak tersedia.
- [ ] **T07 · Konflik dan kartu lama** — Buat slot baru bertumpuk dengan A saat A batal. Restore slot ditolak tanpa kehilangan slot baru. Uji Apply dari kartu sebelum edit, Restore slot, pergantian mode atau saat jam pribadi melewati sesi tujuan. Semua ditolak dan opsi diperbarui.
- [ ] A24 Jalankan tes integrasi Initial → Cancel A → Preview → Apply. Bandingkan tiap slot dengan tabel. Report harus 0 → 30 → 30 → 0 dan Slides selalu 0. Simpan keluaran runner.
- [ ] A25 Tutup fase A setelah A01–A24 dan T01–T07 tahap awal lulus. Catat pemeriksaan UI dan video yang masih tersisa.

## B · Antarmuka demo · 4–7 Jan · 6 jam

- [ ] B01 **Try an example** menampilkan jadwal awal yang sudah dialokasikan seperti tabel. C adalah sesi otomatis yang boleh dipindah. Jangan membuat jadwal awal dari slot kosong karena itu dapat menempatkan Slides di B.
- [ ] B02 **Cancel slot** pada A. Pertahankan Slides di C. Perpanjang Report di B dari 15:00–15:15 menjadi 15:00–15:30. Tampilkan **45 min lost · 15 min recovered · 30 min still needed.**
- [ ] B03 **Preview** pada kartu **Move Slides to Friday and recover 30 min for Report.** Sorot C dan D. Jelaskan **Friday is too late for Report, but Slides can finish at 14:30 before its 17:00 deadline.** Angka usulan diberi label **If applied**. Jadwal aktif tetap kurang 30 menit.
- [ ] B04 **Apply** menghasilkan kolom terakhir. Kekurangan Report sepanjang demo **0 → 30 → 0**. **Undo** kembali ke kolom tengah dengan A tetap batal. **Restore slot** pada A membuka waktu Rabu kembali secara terpisah. **Reset demo** mengulang kolom awal secara persis.
- [ ] B05 **Add availability** membuka formulir waktu baru. Gunakan hanya waktu yang dikonfirmasi pengguna. Tombol ini tetap tersedia ketika tidak ada perpindahan aman.
- [ ] B06 Tampilkan Demo · Mon, Jan 11, 2027 · 08:00 WIB, kedua tenggat, waktu lama dan baru, serta menit pulih. Pastikan Added, Extended dan Moved terbaca tanpa warna dan tidak menghitung menit dua kali.
- [ ] B07 Cocokkan teks setiap kondisi berikut dengan katalog. Isi placeholder dari remainingMinutes terkini. Pertahankan nama masukan pengguna.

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
- [ ] B08 Tutup fase B setelah mengulang alur A24 di browser, termasuk Undo, Restore dan Reset. Simpan tangkapan sebelum, setelah batal, pratinjau dan setelah Apply.

## C · My schedule · 8–10 Jan · 5 jam

- [ ] C01 Hubungkan formulir tambah dan edit tugas ke model A02. Simpan nama, tenggat, estimasi, jenis, minimum dan prioritas. Uji perubahan nama mempertahankan ID dan urutan masuk.
- [ ] C02 Tolak nama kosong, angka negatif atau pecahan, minimum Flexible nol dan akhir slot ≤ awal. Pastikan sisa nol tidak menghasilkan sesi. Uji status tanpa tugas dan semua slot batal.
- [ ] C03 Tambah, batalkan dan pulihkan slot dari formulir. Uji bentrok, slot sudah lewat dan pembatalan formulir. Periksa data aktif tetap utuh pada kegagalan.
- [ ] C04 Ulangi A11 dari formulir. Majukan tenggat sesi 15:00–15:45 menjadi 15:25 dengan minimum 15. Pertahankan 25 menit. Ulangi dari awal dengan tenggat 15:10 tanpa celah lain. Lepaskan sesi dan tampilkan seluruh kekurangan.
- [ ] C05 Coba Single session 45 menit dengan dua slot 30 menit. Pastikan tidak dipecah. Tambahkan slot 45 menit, reservasi manual, lalu batalkan. Periksa permintaan satu slot utuh muncul lagi.
- [ ] C06 Tutup fase C setelah membuktikan data pribadi bertahan saat berpindah ke demo, mereset demo dan kembali ke My schedule.

## D · Regresi dan aksesibilitas · 11–13 Jan · 5 jam

- [ ] D01 Ulangi T01 · Jam simulasi pada aplikasi. Buka pada 30 Januari 2027 dari perangkat zona UTC dan WIB. Demo tetap 11 Januari 08:00 WIB, A–D tersedia dan urutan 0 → 30 → 0 sama. My schedule pada saat itu menolak slot 13–15 Januari yang lewat. Reset demo tidak mengubah data pribadi.
- [ ] D02 Ulangi T02 · Bahasa pada aplikasi. Periksa layar awal, kartu, alasan, galat, tanggal, keadaan kosong, formulir dan label pembaca layar. Semua teks bawaan harus berbahasa Inggris. Video diperiksa di E04.
- [ ] D03 Ulangi T03 · Penggabungan pada aplikasi. Setelah A batal, B memuat satu Report 15:00–15:30, Extended +15 min. Tambahan 5 menit yang menempel boleh bergabung. Jeda satu menit, slot berbeda walau bersentuhan, tugas, jenis, reservasi atau status berbeda harus tetap terpisah dan masing-masing lolos minimum.
- [ ] D04 Ulangi T04 · Prioritas pada aplikasi. Ulangi demo dengan kedua tugas Medium. Opsi C → D tetap tersedia. Ulangi dengan Report Medium dan Slides High, opsi hilang. Tolak juga jika satu tugas lain bertambah kurang satu menit atau reservasi berubah.
- [ ] D05 Ulangi T05 · Undo pada aplikasi. Cancel slot → Preview → Apply → Undo. A tetap batal, B Report 30, C Slides 30, D kosong. Undo kedua tidak tersedia.
- [ ] D06 Ulangi T06 · Restore slot pada aplikasi. Uji langsung setelah batal, setelah Undo dan setelah Apply. Hasil mengikuti 4.4. Setelah Apply lalu edit nama dan Restore slot, nama baru serta sesi B+C dan D tetap. Undo lama tidak tersedia.
- [ ] D07 Ulangi T07 · Konflik dan kartu lama pada aplikasi. Buat slot baru bertumpuk dengan A saat A batal. Restore slot ditolak tanpa kehilangan slot baru. Uji Apply dari kartu sebelum edit, Restore slot, pergantian mode atau saat jam pribadi melewati sesi tujuan. Semua ditolak dan opsi diperbarui.
- [ ] D08 Uji D penuh, terkunci dan terlambat secara terpisah. Opsi C → D harus hilang, Slides tetap cukup dan Add availability tersedia.
- [ ] D09 Uji minimum 15 dengan celah terisolasi 10 menit, lalu 15 menit berakhir tepat di tenggat. Hanya kasus kedua diterima. Ulangi dengan dua tugas setara, urutan masuk menentukan pemenang.
- [ ] D10 Gunakan keyboard saja untuk membuka demo, membatalkan A, Preview, Apply, Undo dan Reset. Periksa fokus terlihat dan semua tombol dapat diaktifkan. Ulangi dengan sentuhan di ponsel.
- [ ] D11 Opsional jika tersedia tiga mahasiswa. Gunakan dua skenario setara, gilir urutan kalender biasa dan Time Catcher. Pisahkan waktu input dari waktu identifikasi tugas berisiko. Catat ketepatan menit kurang dan validitas solusi. Jika dilewati, batasi klaim pada simulasi.
- [ ] D12 Tutup fase D setelah semua tes wajib lulus pada versi yang sama. Catat perangkat, zona waktu, hasil dan pengujian ulang setelah perbaikan.

## E · Paket lomba · 14–16 Jan · 7 jam

- [ ] E01 Siapkan README Inggris berisi setup, langkah demo, aturan, kasus batas, keterbatasan dan kredit. Coba instruksi dari salinan bersih. Pastikan tidak ada rahasia atau data pribadi dalam paket.
- [ ] E02 Setelah persetujuan, publikasikan repositori dan aplikasi statis. Buka kedua tautan tanpa login. Ulangi A24, reset dan formulir utama dari ponsel dan desktop.
- [ ] E03 Tulis deskripsi Inggris untuk Devpost. Jelaskan pengguna, masalah, satu perpindahan aman, contoh hasil, batasan dan penggunaan pustaka, aset, templat serta alat AI. Cocokkan klaim dengan bukti.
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
