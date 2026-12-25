# DotPDF

DotPDF adalah aplikasi web gratis untuk mengolah PDF langsung di browser, tanpa perlu mendaftar. Pilih alat, masukkan file, atur hasilnya, lalu unduh ke perangkat. Tampilan menyesuaikan layar desktop dan HP serta mendukung tema terang dan gelap.

[Desain desktop](mockups/desktop/01-beranda.png) · [Desain HP](mockups/mobile/01-beranda.png) · [Dokumen kebutuhan produk](PRD.md)

## Fitur

| Alat | Yang bisa dilakukan |
| --- | --- |
| Gabung PDF | Urutkan dua PDF atau gambar atau lebih per file atau per halaman, lalu simpan sebagai satu dokumen. |
| Pisah PDF | Ambil halaman pilihan, pisahkan per rentang, atau buat satu PDF per halaman. PDF atau gambar yang ditambahkan menjadi halaman berikutnya. Seret halaman untuk mengubah urutannya. |
| Kompres PDF | Perkecil ukuran PDF dengan pilihan Ringan, Seimbang, atau Maksimal. |
| Gambar ke PDF | Susun JPG, PNG, atau WebP menjadi satu PDF. Putar gambar, atur kertas dan margin, lalu ketuk gambar untuk memeriksa pratinjau setiap halaman. |
| PDF ke Gambar | Pilih halaman, atur resolusi dan kualitas JPG, lalu unduh satu JPG atau PNG maupun beberapa gambar dalam ZIP. |
| Tanda Tangan | Gambar dengan tinta hitam, biru, atau merah, atau pilih PNG/JPG. Geser dan ubah ukuran tanda tangan, lalu salin ke halaman lain bila perlu. |

**Lanjut ke alat lain** — Setelah selesai, pilih alat di bagian **Lanjutkan ke** untuk memakai hasilnya tanpa mengunduh dulu. Misalnya, gabungkan PDF lalu langsung kompres. Dari ZIP, pilih salah satu PDF atau gabungkan semuanya.

**Bagikan ke WhatsApp** — Tombol **Bagikan ke WhatsApp dan lainnya** di halaman hasil membuka menu berbagi perangkat dengan file terlampir. Hasil ZIP dibagikan sebagai file terpisah, maksimal 10 file. Jika browser belum mendukungnya, unduh hasilnya lalu lampirkan di WhatsApp.

**Contoh pemilihan halaman** — Masukkan `1-3,5` di **Pisah PDF**. Mode **Ambil halaman** menghasilkan satu PDF berisi empat halaman. Mode **Pisah per rentang** menghasilkan dua PDF, masing-masing berisi halaman 1–3 dan halaman 5. Jika ada lebih dari satu file hasil, DotPDF mengemasnya dalam ZIP.

## Privasi dan batasan

- DotPDF memproses dokumen dan tanda tangan di perangkat. File hanya keluar dari perangkat jika pengguna membagikannya ke aplikasi lain. Unduh hasil sebelum memuat ulang atau menutup tab karena sesi kerja tidak disimpan. Preferensi tema tersimpan di browser.
- **Kompres PDF** mempertahankan teks yang sudah bisa dicari. Mode Ringan memadatkan struktur tanpa menurunkan kualitas gambar. Seimbang dan Maksimal juga memperkecil gambar yang didukung. Gambar transparan, berpalet, dan beresolusi besar ikut diperkecil. Gambar CMYK, hitam-putih 1-bit, JPEG 2000, JBIG2, CCITT, atau di atas 40 megapiksel (64 megapiksel untuk JPEG) dilewati. Jika hasil tidak lebih kecil, DotPDF menawarkan file asli dan menjelaskan alasannya. Dokumen dengan tanda tangan digital yang terdeteksi tidak diproses agar tanda tangan tidak rusak.
- **PDF ke Gambar** menggunakan resolusi 72, 144, atau 216 dpi saat merender halaman. Periksa ukuran piksel di bawah pratinjau. Gambar dibatasi hingga 16 megapiksel dan 8.192 piksel per sisi. Jika memilih halaman `2,4` dalam format PNG, ZIP berisi `halaman-002.png` dan `halaman-004.png`.
- **Gabung PDF** dan **Pisah PDF** menerima JPG, PNG, dan WebP. Setiap gambar otomatis menjadi satu halaman A4 dengan margin kecil. Gunakan **Gambar ke PDF** untuk mengatur kertas, margin, atau rotasi.
- **Gambar ke PDF** mengikuti orientasi foto dan menggunakan latar putih untuk area transparan. Pilih A4 untuk ukuran cetak atau Sesuai gambar untuk mengikuti dimensi gambar. Gambar besar diperkecil secara proporsional hingga maksimal 16 megapiksel dan 8.192 piksel per sisi saat konversi.
- **Tanda Tangan** menambahkan gambar tanpa sertifikat digital. Gambar unggahan diperkecil jika sisi terpanjang melebihi 2.048 piksel. Gunakan PNG transparan agar latar gambar tidak menutupi teks. Simpan PDF asli karena perubahan bisa memengaruhi tanda tangan digital yang sudah ada.
- PDF yang memerlukan kata sandi belum didukung. PDF yang bisa dibuka tetapi dilindungi dari perubahan hanya dapat dipakai di **PDF ke Gambar**. Ukuran dokumen yang dapat diproses bergantung pada memori perangkat.

## Menjalankan proyek secara lokal

Versi yang disarankan adalah Node.js 22.x mulai 22.18 dengan npm. Jalankan perintah berikut dari direktori tempat proyek akan disimpan.

```sh
git clone https://github.com/rdhohdyat/dotpdf.git
cd dotpdf
npm ci
npm run dev
```

Buka alamat yang ditampilkan Vite di terminal, biasanya [localhost:5173](http://localhost:5173). Aplikasi dapat dijalankan tanpa konfigurasi API atau database.

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Jalankan server pengembangan dengan pembaruan otomatis. |
| `npm run lint` | Periksa kode dengan ESLint. |
| `npm run build` | Periksa tipe TypeScript dan buat berkas produksi di `dist/`. |
| `npm test` | Buat build dan jalankan semua tes di Chrome lokal. |
| `npm run test:qa` | Uji alur lengkap enam alat, navigasi, dan privasi di Chrome lokal. |
| `npm run test:compatibility` | Uji gambar berprofil warna ICC, PDF yang dilindungi dari perubahan, dan font CJK yang tidak tertanam. |
| `npm run test:continue` | Uji hasil yang dilanjutkan ke alat berikutnya. |
| `npm run test:share` | Uji tombol bagikan, isi file, dan pesan saat browser tidak mendukungnya. |
| `npm run test:mixed` | Uji penambahan gambar di Gabung PDF dan Pisah PDF. |
| `npm run test:sort` | Uji pengurutan halaman dengan mouse, sentuhan, dan keyboard. |
| `npm run test:sign` | Uji gambar, sentuhan, zoom, penempatan dan pembatalan di Chrome lokal. Jika `pdftoppm` dari Poppler tersedia di PATH, tes juga membandingkan posisi hasil dengan pratinjau. |
| `npm run test:pdf-to-images` | Uji dimensi, rotasi, kualitas JPG, isi ZIP dan pembatalan ekspor di Chrome lokal. |
| `npm run test:images` | Buat build dan uji urutan gambar, orientasi foto, pratinjau, dan hasil PDF di Chrome lokal. |
| `npm run test:compress` | Uji kompresi, keterbacaan teks, dan ukuran hasil di Chrome lokal. |
| `npm run test:split` | Buat build dan uji pemilihan halaman, hasil PDF, dan ZIP di Chrome lokal. |
| `npm run test:merge` | Buat build dan uji Gabung PDF di Chrome lokal dengan Playwright. |
| `npm run preview` | Tinjau hasil build secara lokal. |

Untuk publikasi statis, unggah isi `dist/` dan arahkan permintaan rute aplikasi ke `index.html` jika tidak ada berkas yang cocok. Dengan begitu, tautan seperti `/gabung-pdf` tetap bisa dibuka langsung atau dimuat ulang.

## Struktur kode

Antarmuka menggunakan React, TypeScript, dan Vite. Ikon memadukan Lucide React dan SVG khusus dengan tipografi Geist.

| Berkas | Tanggung jawab |
| --- | --- |
| [App.tsx](src/App.tsx) | Beranda, navigasi, tema, dan dialog informasi. |
| [Editor.tsx](src/Editor.tsx) | Pemilihan file, pengaturan alat, pratinjau, dan unduhan. |
| [Sign.tsx](src/Sign.tsx) | Menggambar dan menempatkan tanda tangan dengan Signature Pad. |
| [Continue.tsx](src/Continue.tsx) | Pilihan alat berikutnya di halaman hasil. |
| [Share.tsx](src/Share.tsx) | Tombol untuk membagikan hasil lewat menu berbagi perangkat. |
| [PageSorter.tsx](src/PageSorter.tsx) | Pengurutan halaman dengan seret, sentuhan, dan tombol di Gabung PDF dan Pisah PDF. |
| [PagePicker.tsx](src/PagePicker.tsx) dan [split.worker.ts](src/split.worker.ts) | Pemilihan halaman lewat pratinjau serta pembuatan PDF dan ZIP di Web Worker. |
| [imageLayout.ts](src/imageLayout.ts) dan [images.worker.ts](src/images.worker.ts) | Tata letak halaman untuk pratinjau dan ekspor gambar ke PDF. |
| [compress.worker.ts](src/compress.worker.ts) | Memadatkan struktur PDF dan mengoptimalkan gambar di perangkat. |
| [pdfImage.ts](src/pdfImage.ts) | Membaca gambar di dalam PDF, termasuk palet, prediktor, dan transparansi. |
| [merge.worker.ts](src/merge.worker.ts) | Menggabungkan halaman di Web Worker agar pengguna bisa membatalkan proses. |
| [pdf.ts](src/pdf.ts) | Membaca dan merender halaman dengan PDF.js. |
| [signPdf.ts](src/signPdf.ts) dan [sign.worker.ts](src/sign.worker.ts) | Menghitung koordinat dan menempatkan tanda tangan dengan pdf-lib. |
| [pdfToImages.ts](src/pdfToImages.ts) dan [archive.worker.ts](src/archive.worker.ts) | Merender JPG atau PNG dan mengemas beberapa gambar dalam ZIP. |
| [Art.tsx](src/Art.tsx) | Ilustrasi dan ikon khusus DotPDF. |
| [index.css](src/index.css) dan [App.css](src/App.css) | Tema, tata letak responsif, dan animasi interaksi. |
