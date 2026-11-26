# DESIGN.md: ERP PT Lontar Pratama Jaya

> Catatan R-37: Dokumen arah desain ini disusun pada saat Audit Anti-Slop 001 berdasarkan identitas resmi kop surat PT Lontar Pratama Jaya (Surabaya) dan konteks operasional aplikasi ERP internal (keuangan double-entry, penagihan invoice, surat jalan continuous form, surat penawaran harga, dan ekspor pajak CoreTax DJP).

## Design Read & Three Dials

Reading this as: Aplikasi web ERP & akuntansi internal B2B untuk staf keuangan dan admin operasional PT Lontar Pratama Jaya, dalam bahasa visual buku besar operasional yang tegas, bersih, dan terstruktur, dial **ENERGY 1 / RHYTHM 2 / MOTION 1**.

- **ENERGY 1 (Tenang & Fungsional):** Staf membuka aplikasi ini berkali-kali sehari untuk menginput nominal Rupiah, mengecek tagihan belum lunas, dan mencetak dokumen fisik. Hierarki mengutamakan keterbacaan tabel dan angka tanpa dekorasi mencolok.
- **RHYTHM 2 (Terstruktur dengan Variasi Kontekstual):** Halaman operasional menggunakan tata letak yang mengikuti kebutuhan kerja masing-masing modul: panel tindak lanjut + ringkasan metrik + belahan asimetris grafik/riwayat pada Dashboard, belahan berdampingan form dan kertas pratinjau A4 pada pembuat dokumen, serta tabel kerja penuh pada master data dan arsip.
- **MOTION 1 (Hanya Status Interaksi):** Transisi dibatasi pada umpan balik `:hover`, `:focus-visible`, dan buka-tutup dialog/drawer (< 200ms), menghormati `prefers-reduced-motion: reduce`, tanpa animasi putaran tanpa henti dan tanpa splash screen penghambat.

## Palet Warna (Maksimal 2 Warna Dasar Netral + 1 Aksen Utama)

Seluruh pasangan teks dan latar telah diverifikasi menggunakan `contrast-check.py` untuk memenuhi standar minimum WCAG AA (>= 4.5:1 teks normal, >= 3.0:1 batas komponen).

### Mode Terang (`:root`)
- **Background utama:** `#F8FAFC` (abu terang bersih untuk memisahkan kertas kerja kartu dari latar).
- **Permukaan kartu (`--card`):** `#FFFFFF` (kontras bersih untuk tabel dan formulir).
- **Teks utama (`--foreground`):** `#0F172A` (`17.06:1` di atas `#F8FAFC`, `17.85:1` di atas `#FFFFFF`).
- **Teks sekunder (`--muted-foreground`):** `#475569` (`7.24:1` di atas `#F8FAFC`, `7.58:1` di atas `#FFFFFF`).
- **Aksen utama (`--primary`):** `#14532D` Hijau Hutan Korporat dengan teks `#FFFFFF` (`9.11:1`), digunakan hanya pada tombol aksi utama dan penanda navigasi aktif.
- **Batas komponen (`--border` / `--input`):** `#CBD5E1` untuk batas kontrol form agar terlihat jelas terhadap permukaan putih.

### Mode Gelap (`.dark`)
- **Background utama:** `#0B1120` (slate gelap pekat yang nyaman di ruang kerja redup).
- **Permukaan kartu (`--card`):** `#111827` (satu tingkat elevasi di atas latar utama).
- **Teks utama (`--foreground`):** `#F8FAFC` (`18.00:1` di atas `#0B1120`, `16.96:1` di atas `#111827`).
- **Teks sekunder (`--muted-foreground`):** `#94A3B8` (`6.92:1` di atas `#111827`, `7.34:1` di atas `#0B1120`).
- **Aksen utama (`--primary`):** `#34D399` dengan teks gelap `#052E16` (`7.75:1`), menjaga keterbacaan tombol utama di latar gelap.
- **Batas komponen (`--border` / `--input`):** `#334155`.

### Warna Status Semantik (Hanya untuk Makna Data)
- **Lunas / Kas Masuk:** teks `#065F46` di atas `#D1FAE5` (terang) / `#6EE7B7` di atas `#064E3B` (gelap).
- **Menunggu Pembayaran / Peringatan:** teks `#92400E` di atas `#FEF3C7` (terang) / `#FDE68A` di atas `#78350F` (gelap), tombol aksi `#B45309` dengan teks `#FFFFFF` (`5.02:1`).
- **Kas Keluar / Hapus (`--destructive`):** `#B91C1C` dengan teks `#FFFFFF` (`6.47:1`).

## Tipografi

- **Huruf Antarmuka (`Geist`):** Dipilih karena proporsi x-height yang tinggi dan bentuk karakter netral yang tetap tajam pada ukuran 12px-14px di tabel akuntansi padat.
- **Huruf Angka & Kode (`Geist Mono` + `tabular-nums`):** Dipilih khusus untuk nominal Rupiah, nomor dokumen (`INV/LPJ/...`, `SJ/LPJ/...`, `SPH/LPJ/...`), kode akun COA (`1-1001`), dan NPWP agar digit sejajar vertikal saat dibandingkan antarbaris.

## Sistem Sudut (`Border Radius`) & Elevasi

- **Kontrol & Lencana (`rounded-lg` / `8px`):** Digunakan pada tombol, input, select, dan badge status agar terbaca tegas sebagai elemen interaktif.
- **Kontainer & Kartu (`rounded-xl` / `12px`):** Digunakan pada kartu data, panel form, dan dialog modal untuk membedakan wadah dari kontrol di dalamnya.
- **Glassmorphism (Batas Dosis 1 Elemen):** `backdrop-blur` hanya digunakan pada `TopHeader` lengket (`sticky`) agar konteks halaman tetap terasa saat tabel panjang digulir; seluruh kartu, tab, dan tabel memakai permukaan solid.
- **Bayangan (`shadow-xs`):** Hanya digunakan tipis pada kartu aktif dan popover/dialog sebagai penanda elevasi lapisan.

## Sistem Ikon & Motif Identitas

- **Ikon (`lucide-react`, ketebalan garis konsisten):** Menggantikan campuran gambar PNG 3D agar setiap modul ERP memiliki simbol vektor yang berbeda, relevan terhadap fungsinya (`LayoutDashboard`, `BookOpen`, `CreditCard`, `FileText`, `Truck`, `FileCheck2`, `Package`, `Building2`, `Archive`, `Settings`, `UserCog`), serta otomatis mengikuti warna teks pada mode terang maupun gelap.
- **Motif Identitas:** Bar aksen vertikal hijau di sisi kiri menu aktif dan panel tindak lanjut operasional, dipadukan dengan tipografi angka sejajar (`tabular-nums`) pada seluruh nilai mata uang Rupiah.

## Alasan Satu Baris untuk Setiap Keputusan Utama (R-31)

- **Mengapa palet hijau hutan `#14532D` dan netral slate?** Memberi satu titik fokus tegas untuk tindakan finansial utama sambil menjaga tabel data tetap tenang dan memenuhi kontras WCAG AA di kedua tema.
- **Mengapa tata letak Dashboard menempatkan panel tagihan belum lunas di atas?** Memprioritaskan keputusan harian terpenting staf keuangan (menagih piutang dan menerbitkan surat jalan) sebelum melihat statistik historis.
- **Mengapa font `Geist` dengan `Geist Mono` tabular?** Menjamin keterbacaan label form rapat sekaligus kesejajaran digit vertikal pada kolom nominal Rupiah dan nomor faktur.
- **Mengapa skala spasi rapat-terukur (`p-4` di mobile, `p-6` di desktop)?** Memaksimalkan jumlah baris transaksi yang terlihat dalam satu layar tanpa mengorbankan batas area sentuh minimum 44x44px.
- **Mengapa menggunakan kartu berbatas tegas (`border-border bg-card rounded-xl`)?** Memisahkan kelompok informasi akuntansi secara jelas baik di mode terang maupun gelap tanpa efek melayang berlebihan.
- **Mengapa memakai satu keluarga ikon garis `lucide-react`?** Memberi setiap modul ERP simbol unik yang langsung dikenali dan berubah warna secara konsisten di mode terang maupun gelap.
