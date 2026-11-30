// components/navbar/helper.js
/**
 * HELPER NAVBAR PUBLIK — "Jendela Kinerja"
 * ----------------------------------------
 * Satu sumber kebenaran untuk daftar menu di navbar publik. Konstanta saja,
 * tanpa state/API (konvensi `components/<kelompok>/<modul>/helper.js`).
 *
 * Menu "Jendela Kinerja" sudah aktif; sisanya masih dikerjakan sehingga
 * endpoint-nya belum ada. Halaman persiapannya memakai `components/navbar/Segera.jsx`.
 */

/** Menu navbar publik, urut tampil dari kiri ke kanan. */
export const MENU_PUBLIK = [
  {
    label: 'Jendela Kinerja',
    href: '/dashboard',
    icon: 'FaRegWindowMaximize',
    siap: true,
  },
  {
    // Dashboard realisasi keuangan publik: agregat pagu/realisasi.
    // Ditaruh setelah Jendela Kinerja karena keduanya dashboard publik.
    label: 'Realisasi Anggaran',
    href: '/realisasi-anggaran',
    icon: 'FaChartPie',
    siap: true,
  },
  {
    label: 'Prestasi Unit Kerja',
    href: '/prestasi-unit-kerja',
    icon: 'FaAward',
    siap: false,
  },
  // Entri 'Anggaran dan Realisasi' DIHAPUS dari navbar publik: modulnya kini
  // bernama /data-realisasi dan bersifat internal (wajib login). Menu untuk
  // pengguna ber-sesi ada di sidebar dashboard (components/DashboardLayout.js).
  // Menu 'Dokumen PK dan RAPK' dan 'Sumber Daya' DIHAPUS dari navbar publik
  // (permintaan pemilik aplikasi). Halaman /dokumen-pk-rapk tetap ada dan bisa
  // dibuka lewat alamat langsung, jadi tautan lama tidak mati - hanya tidak ada
  // lagi entri menunya.
];

/** True bila `pathname` masih bagian dari menu ini (termasuk sub-halaman). */
export function menuAktif(href, pathname) {
  if (!pathname) return false;
  // Cocok untuk alamat baru maupun lama (redirect 308) agar menu tetap aktif.
  if (href === '/dashboard') return pathname.startsWith('/dashboard') || pathname.startsWith('/jendela-kinerja');
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Menu yang belum selesai — dipakai halaman "segera hadir". */
export function cariMenu(href) {
  return MENU_PUBLIK.find((m) => m.href === href) || null;
}
