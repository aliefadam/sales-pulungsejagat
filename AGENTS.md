# Instruksi UI untuk AI

Saat mengubah atau membuat antarmuka proyek ini:

- Periksa halaman atau modal yang fungsinya serupa sebelum menulis UI baru. Ikuti pola visual yang sudah dipakai di sana: tipografi, warna, radius, jarak, bayangan, keadaan kosong, dan responsivitas.
- Gunakan komponen bersama di `resources/js/components/ui.tsx`, `forms.tsx`, dan `DataTable.tsx` jika sudah memenuhi kebutuhan. Jangan membuat versi baru dari tombol, field, modal, tabel, badge, atau kartu tanpa alasan yang jelas.
- `resources/js` adalah frontend yang dipakai Laravel melalui `resources/js/main.tsx` dan `resources/views/app.blade.php`. Jangan mengacu pada salinan lama di `src` atau `index.html` saat mengubah tampilan aplikasi Laravel.
- Untuk tabel dalam modal, jadikan tabel detail transaksi di `resources/js/pages/SalesPages.tsx` sebagai acuan. Pertahankan padding sel yang lega, perataan angka ke kanan, pemisah baris yang halus, dan pengguliran horizontal pada layar sempit.
- Jaga konsistensi antarhalaman daftar: gunakan `DataTable`, toolbar filter bersama, dan komponen form yang sudah ada. Tampilkan state loading, error, kosong, dan disabled dengan pola yang konsisten.
- Setelah perubahan UI, jalankan `npm run build` dan pastikan halaman yang diubah tidak kehilangan fungsi atau melanggar alur peran pengguna.
