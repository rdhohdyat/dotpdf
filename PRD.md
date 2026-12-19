# DotPDF — Dokumen Kebutuhan Produk (PRD)

**Versi 0.1 · Draf untuk ditinjau sebelum implementasi**  
**Alamat tujuan** [pdf.haloridho.my.id](https://pdf.haloridho.my.id) · **Platform** Web desktop dan seluler

## 1. Keputusan produk

DotPDF membantu pengguna menyelesaikan satu pekerjaan PDF dari browser, memeriksa hasilnya, lalu menyimpannya ke perangkat. Pengguna tidak perlu membuat akun atau mengirim dokumen ke server.

| Status | Ruang lingkup |
| --- | --- |
| Disepakati | Enam alat, pemrosesan sepenuhnya di perangkat, identitas DotPDF sendiri, konsep Swiss Minimalist dan Monochrome Industrial, serta tata letak responsif sesuai mockup pilihan. |
| Target rilis pertama | Gratis tanpa kuota harian atau watermark tambahan, tanpa login, bahasa Indonesia sebagai bahasa awal, dan biaya operasional tambahan Rp0 di luar perpanjangan domain. Kapasitas perangkat tetap membatasi ukuran pekerjaan. |
| Usulan untuk ditinjau | Perilaku rinci dan kriteria penerimaan di bawah, pilihan pustaka, batas kompresi, serta prioritas fitur setelah rilis pertama. |

### Kebutuhan pengguna

- Pengguna HP ingin menyusun foto berkas pendaftaran menjadi satu PDF dengan urutan dan orientasi yang benar.
- Pengguna desktop ingin menggabungkan proposal dan lampiran, memisahkan halaman tertentu, atau mengambil gambar dari PDF.
- Pengguna yang menghadapi batas ukuran unggahan ingin membandingkan ukuran dan keterbacaan hasil kompresi sebelum memakai hasilnya.
- Pengguna yang mengisi surat ingin menempatkan tanda tangan visual dengan tepat dan memeriksa hasil akhirnya.

**Ukuran keberhasilan rilis**

Semua skenario wajib di bagian 7 lulus pada desktop dan HP. Pengujian jaringan menunjukkan tidak ada isi berkas, nama berkas, pratinjau, atau tanda tangan yang keluar dari perangkat. Pengujian menggunakan dokumen contoh tanpa pelacakan pengguna produksi.

## 2. Alur utama

**Beranda → Pilih alat → Pilih file → Atur dan tinjau → Proses → Periksa hasil → Unduh**

| Tahap | Perilaku yang diharapkan |
| --- | --- |
| Beranda | Enam kartu alat dapat dibuka langsung. Setiap alat memiliki URL sendiri yang tetap berfungsi saat dibuka dari tautan atau dimuat ulang. |
| Pilih file | Di desktop, pengguna dapat menyeret berkas atau memakai pemilih berkas. Di HP, tombol pemilih berkas menjadi aksi utama. Tampilkan format, jumlah minimum, dan keterangan bahwa pemrosesan berlangsung di perangkat. |
| Ruang kerja | Tampilkan pratinjau, nama berkas, pengaturan alat, dan ringkasan yang diperbarui saat pilihan berubah. Sediakan tambah atau hapus bila relevan. Tombol utama belum aktif jika masukan belum valid. Jelaskan alasannya di dekat kontrol. |
| Proses | Tampilkan tahap aktif dan progres yang tersedia. Cegah proses ganda saat tombol ditekan berulang kali. Pembatalan mengembalikan pengguna ke pengaturan sebelumnya tanpa menghasilkan unduhan parsial. |
| Hasil | Tampilkan nama, ukuran aktual, jumlah halaman atau jumlah berkas, pratinjau yang relevan, dan tombol unduh sesuai format. Tampilkan status siap diunduh hanya setelah hasil selesai dibuat. |
| Lanjutkan | **Edit lagi** mempertahankan masukan dan pengaturan. **Proses file lain** membersihkan sesi dan membuka pemilih berkas pada alat yang sama. Unduhan dapat diulang selama sesi masih aktif. |

### Perilaku bersama

- Berkas asli tetap utuh. Sediakan opsi mengganti nama hasil sebelum mengunduh. Tambahkan ekstensi yang sesuai satu kali. Nama bawaan harus membedakan hasil dari sumber.
- Saat pengguna meninggalkan pekerjaan yang belum diunduh, jelaskan bahwa sesi akan hilang. Beri kesempatan membatalkan perpindahan di dalam aplikasi. Setelah muat ulang, tampilkan pemilih berkas bila sesi sudah kosong.
- Bila satu berkas rusak, kosong, salah format, atau diproteksi sandi, sebutkan berkas yang bermasalah dan cara menggantinya. Pertahankan masukan lain yang valid. Jangan diam-diam mengabaikan berkas saat membuat hasil.
- Bila perangkat kehabisan sumber daya, hentikan pekerjaan dengan aman sejauh browser memungkinkan. Sarankan mengurangi jumlah halaman, resolusi, atau ukuran masukan. Jangan mengalihkan berkas ke server.

## 3. Enam alat rilis pertama

### F01 · Gabung PDF — `/gabung-pdf`

**Masukan** Dua PDF atau lebih. **Hasil** Satu PDF.

- Tampilkan halaman pertama, nomor urut, nama, dan jumlah halaman setiap berkas. Urutan baca kartu desktop dari kiri ke kanan, lalu ke baris berikutnya. Daftar HP dibaca dari atas ke bawah.
- Pengguna dapat menambah, menghapus, menyeret, atau memindahkan berkas dengan tombol. Ringkasan menghitung ulang jumlah berkas dan halaman.
- **Uji penerimaan** Masukkan Proposal 4 halaman, Anggaran 2 halaman, dan Lampiran 3 halaman. Pindahkan Lampiran ke awal. Hasil berisi 9 halaman dengan Lampiran pada halaman 1–3, Proposal pada 4–7, dan Anggaran pada 8–9. Pertahankan ukuran dan orientasi masing-masing halaman.

### F02 · Pisah PDF — `/pisah-pdf`

**Masukan** Satu PDF. **Hasil** Satu PDF pilihan atau ZIP berisi beberapa PDF.

- Pengguna bisa memilih halaman melalui thumbnail atau rentang bernomor mulai dari 1. Sediakan mode **Ambil halaman** dan **Pisah per rentang**, serta pilihan memisahkan setiap halaman.
- Tampilkan pratinjau kelompok hasil. Tolak nomor di luar dokumen, rentang terbalik, dan rentang tumpang tindih dengan pesan yang dapat diperbaiki.
- **Uji penerimaan** Dari 6 halaman, pilihan `1-2,5` menghasilkan satu PDF berisi halaman 1, 2, dan 5 dalam mode ambil. Mode per rentang menghasilkan dua PDF di ZIP. Masukan `0`, `5-3`, atau `7` tidak dapat diproses.

### F03 · Kompres PDF — `/kompres-pdf`

**Masukan** Satu PDF. **Hasil** PDF yang lebih kecil bila memungkinkan, beserta perbandingan ukuran.

- Usulan pilihan **Ringan**, **Seimbang**, dan **Maksimal**. Gunakan Seimbang sebagai pilihan awal hanya jika prosesnya mempertahankan teks. Tentukan parameter berdasarkan uji dokumen nyata.
- Utamakan optimasi yang mempertahankan teks. Jika suatu mode akan mengubah halaman menjadi gambar, jelaskan dampaknya pada pencarian, salin teks, tautan, formulir, dan ketajaman sebelum pengguna memilihnya secara eksplisit.
- Bila hasil sama besar atau lebih besar, tawarkan berkas asli dan jelaskan bahwa ukuran tidak berkurang. Hindari janji persentase penghematan tertentu.
- **Uji penerimaan** Bandingkan PDF hasil pindai, PDF teks, dan PDF yang sudah terkompresi. Pastikan jumlah dan orientasi halaman tetap sama, ukuran dihitung dari berkas aktual, dan teks tetap bisa dicari pada mode yang menjanjikannya. Jangan rilis opsi yang belum lulus uji tersebut.

### F04 · Gambar ke PDF — `/gambar-ke-pdf`

**Masukan** Satu atau lebih gambar JPG, PNG, atau WebP. **Hasil** Satu PDF dengan satu halaman per gambar.

- Dukung urut ulang, putar, hapus, dan tambah gambar. Sediakan ukuran kertas A4 atau sesuai gambar, orientasi otomatis, potret atau lanskap, serta pilihan margin.
- Pertahankan proporsi, perhitungkan orientasi foto, dan tampilkan pratinjau sebelum memproses. Gunakan latar putih untuk gambar transparan secara bawaan.
- **Uji penerimaan** Gabungkan foto potret, PNG transparan, dan WebP lanskap. Setelah urutan diubah, hasil berisi tiga halaman sesuai pratinjau tanpa distorsi atau bagian terpotong.

### F05 · PDF ke Gambar — `/pdf-ke-gambar`

**Masukan** Satu PDF. **Hasil** JPG atau PNG untuk satu halaman, ZIP untuk beberapa halaman.

- Pilih seluruh halaman atau rentang, format, dan resolusi. Tampilkan dimensi piksel hasil. Kontrol kualitas JPEG hanya muncul untuk JPG.
- **Uji penerimaan** Ekspor halaman 2 dan 4 sebagai PNG. ZIP berisi tepat `halaman-002.png` dan `halaman-004.png`. Ekspor satu halaman sebagai JPG menghasilkan gambar yang dapat dibuka langsung dengan orientasi dan resolusi yang dipilih.

### F06 · Tanda Tangan — `/tanda-tangan`

**Masukan** Satu PDF dan tanda tangan visual. **Hasil** Satu PDF dengan tanda tangan ditempatkan pada halaman pilihan.

- Pengguna menggambar dengan mouse atau sentuhan, atau memilih gambar PNG/JPG. Untuk goresan yang digambar, sediakan tinta hitam, biru, dan merah.
- Dukung navigasi halaman, zoom, penempatan beberapa tanda tangan, geser, ubah ukuran dengan proporsi tetap, dan hapus. Simpan posisi relatif terhadap halaman dokumen agar tetap tepat saat zoom atau layar berubah.
- Tanda tangan berupa elemen visual. Jangan menampilkan klaim verifikasi identitas atau sertifikat digital. Hapus data tanda tangan saat sesi dibersihkan.
- **Uji penerimaan** Letakkan tanda tangan di dua halaman dengan orientasi berbeda, ubah zoom, lalu terapkan. Buka hasil di pembaca PDF lain. Posisi dan ukuran sesuai pratinjau, tanpa kotak seleksi atau pegangan sudut. Halaman lainnya tetap utuh.

## 4. Desain dan interaksi

Gunakan identitas DotPDF yang mandiri. Pertahankan wordmark hitam bertitik merah, ilustrasi dokumen bergaya halftone, pola titik halus, garis tepi tipis, dan tipografi tegas. Pakai warna merah untuk aksi utama dan aksen. Padukan warna dengan teks atau ikon agar status tetap jelas.

| Elemen | Desktop | HP |
| --- | --- | --- |
| Navigasi | Navbar dekat tepi atas, logo kiri, menu di kanan. Pertahankan margin samping lebar seperti revisi terakhir. | Margin samping 16–20 px, logo kiri, menu ringkas kanan. |
| Beranda | Tiga kolom dan dua baris, ilustrasi di kanan judul. | Dua kolom dan tiga baris, deskripsi singkat. Sesuaikan jika teks membesar. |
| Ruang kerja | Pratinjau di kiri dan panel pengaturan di kanan. | Daftar vertikal untuk berkas. Tempatkan kontrol di bawah pratinjau agar dokumen tetap terlihat. |
| Hasil | Kolom terpusat dengan pratinjau dan aksi unduh yang menonjol. | Tombol utama selebar area konten dan mudah dijangkau. |

### Acuan visual yang dipakai

| Layar | Desktop | HP |
| --- | --- | --- |
| Beranda | [Beranda desktop](mockups/desktop/01-beranda.png) | [Beranda HP](mockups/mobile/01-beranda.png) |
| Pilih file | [Pemilih desktop](mockups/desktop/02-pilih-file.png) | [Pemilih HP](mockups/mobile/02-pilih-file.png) |
| Gabung PDF | [Workspace desktop](mockups/desktop/03-gabung-pdf.png) | [Workspace HP](mockups/mobile/03-gabung-pdf.png) |
| Tanda Tangan | [Editor desktop](mockups/desktop/04-tanda-tangan.png) | [Editor HP](mockups/mobile/04-tanda-tangan.png) |
| Hasil unduh | [Hasil desktop](mockups/desktop/05-unduh.png) | [Hasil HP](mockups/mobile/05-unduh.png) |

Folder `mockups/arsip/` menyimpan revisi lama. Empat alat tanpa mockup khusus mengikuti pola pilih file, ruang kerja, dan hasil di atas. Nama, isi, dan ukuran dokumen pada gambar hanyalah data contoh.

## 5. Privasi, performa, dan aksesibilitas

| Bidang | Ketentuan rilis |
| --- | --- |
| Pemrosesan lokal | Browser membaca, memproses, dan menyiapkan hasil unduhan. Tidak ada endpoint unggah atau pemrosesan jarak jauh. Sajikan pustaka, worker, font, dan ikon dari aset aplikasi sendiri. |
| Data sesi | Simpan berkas dan tanda tangan di memori selama diperlukan. Hindari memasukkannya ke URL, log, analitik, penyimpanan persisten, atau cache aplikasi. Lepaskan referensi berkas, URL objek, dan kanvas ketika sesi berakhir. |
| Performa | Muat pustaka PDF saat alat dibutuhkan. Buat thumbnail hanya untuk halaman yang diperlukan, batasi pemrosesan paralel, dan pindahkan operasi berat ke worker jika didukung. UI harus tetap menerima perintah batal. |
| Aksesibilitas | Sediakan fokus yang terlihat, label untuk tombol ikon, urutan tab yang logis, status progres yang dapat dibaca pembaca layar, dan alternatif untuk menyeret. Hormati preferensi pengurangan gerakan. |
| Responsif | Uji lebar 360, 390, 768, 1366, dan 1440 piksel. Kontrol utama tidak terpotong atau menimbulkan gulir horizontal halaman. Area dokumen boleh digeser saat diperbesar. |
| Navigasi | Setiap rute alat mempunyai judul dan deskripsi sendiri. Jangan tampilkan kontrol bahasa, tema, atau tautan bantuan yang belum berfungsi. |

## 6. Usulan implementasi

Pilihan berikut menjadi titik awal evaluasi teknis. Kelayakan ditentukan dari hasil uji bagian 3 dan 7.

| Lapisan | Usulan dan tanggung jawab |
| --- | --- |
| Aplikasi | React, TypeScript, Vite, dan React Router. Prerender halaman publik saat build. Jalankan pengolahan berkas hanya di browser. |
| Antarmuka | Tailwind CSS, Geist Sans dan Mono, Lucide serta SVG khusus. Gunakan Radix UI untuk kontrol yang memerlukannya dan dnd-kit untuk pengurutan. |
| Sesi | State lokal untuk kontrol sederhana. Pertimbangkan Zustand bila beberapa tampilan perlu berbagi sesi. Hindari penyalinan buffer besar. |
| PDF dan gambar | PDF.js untuk membaca dan merender, pdf-lib untuk membuat dan menyusun halaman, Canvas API untuk gambar, Signature Pad untuk goresan, dan JSZip untuk keluaran jamak. Validasi jalur kompresi secara terpisah. |
| Pengujian | Vitest untuk rentang halaman, transformasi koordinat, dan nama keluaran. Playwright untuk alur utama, interaksi, pemeriksaan jaringan, dan unduhan. |
| Publikasi | Hosting aset statis di Cloudflare. Pilihan layanan mengikuti pengaturan DNS yang tersedia. Publikasikan hanya hasil build aplikasi. Kecualikan dokumen ini, data uji, dan mockup dari aset produksi. |

## 7. Pemeriksaan sebelum rilis

Daftar ini adalah rencana pengujian. Semua pemeriksaan masih terbuka.

- [ ] Jalankan F01–F06 dari pemilihan sampai unduhan pada Chrome desktop, Firefox desktop, Safari iOS, dan Chrome Android. Periksa keluaran dengan aplikasi lain.
- [ ] Buka masing-masing URL alat secara langsung, lalu muat ulang. Pastikan halaman valid dan sesi sebelumnya tidak muncul kembali.
- [ ] Uji dokumen kosong, rusak, bersandi, salah format, dan nama file panjang. Pastikan kegagalan tidak menghilangkan masukan lain yang valid.
- [ ] Uji urut ulang dengan mouse, sentuhan, dan keyboard. Periksa urutan berdasarkan isi halaman di hasil, bukan sekadar nama berkas.
- [ ] Batalkan pekerjaan yang sedang berjalan, ulangi, unduh dua kali, gunakan **Edit lagi**, lalu **Proses file lain**. Pastikan sesi baru tidak menampilkan data sebelumnya.
- [ ] Rekam aktivitas jaringan sejak pemilihan file sampai unduhan. Periksa penyimpanan browser setelah sesi dibersihkan. Pastikan tidak ada data dokumen atau tanda tangan yang terkirim atau tersimpan oleh aplikasi.
- [ ] Bandingkan penggunaan memori serta waktu proses pada PDF teks, scan, dan kumpulan foto HP. Catat perangkat uji, jumlah halaman, ukuran, dan kondisi kegagalan sebelum menentukan batas yang ditampilkan kepada pengguna.
- [ ] Bandingkan lima layar acuan desktop dan HP dengan mockup pilihan. Pastikan fokus, pesan kesalahan, teks panjang, dan kontrol tetap terlihat pada layar sempit.

## 8. Batas rilis dan keputusan terbuka

**Di luar rilis pertama** Akun pengguna, penyimpanan cloud, riwayat dokumen permanen, tanda tangan berbasis sertifikat, pembukaan proteksi PDF, dan alat tambahan di luar F01–F06.

| Keputusan | Usulan tindak lanjut |
| --- | --- |
| Seberapa jauh kompresi dapat dilakukan tanpa mengubah teks? | Uji sampel sebelum menetapkan mode final. Jika optimasi teks belum memadai, batasi klaim pada PDF hasil pindai dan tampilkan batasannya sebelum proses. |
| Bagaimana menangani PDF dengan formulir interaktif atau tanda tangan digital yang sudah ada? | Uji perubahan pada dokumen contoh. Jika fitur tersebut tidak dapat dipertahankan, beri peringatan sebelum pengguna memproses salinan. |
| Apakah mode gelap, bahasa Inggris, dan penggunaan offline masuk rilis pertama? | Usulan awal mendahulukan enam alat dalam bahasa Indonesia dengan tema terang. Tinjau ketiga opsi setelah alur utama lulus pengujian. |
| Hosting statis mana yang dipakai? | Konfirmasi pengelolaan DNS untuk `pdf.haloridho.my.id` dan biaya layanan sebelum publikasi. |
