// components/dokumen-pk-rapk/helper.js
/**
 * DOKUMEN PK & RAPK — Helper
 * --------------------------
 * Konstanta + formatter. Tanpa state, tanpa panggilan API.
 */

/** Dua kategori yang ditampilkan di halaman ini. Urutan = urutan tab. */
export const CATATAN_KATEGORI = [
  {
    kode: 'PK',
    label: 'Perjanjian Kinerja',
    ringkas:
      'Dokumen kesepakatan kinerja antara pejabat penilai dengan pegawai yang dinilai untuk satu tahun anggaran.',
  },
  {
    kode: 'RAPK',
    label: 'Rencana Aksi Perjanjian Kinerja',
    ringkas:
      'Rencana aksi tahunan yang menjabarkan target Perjanjian Kinerja menjadi kegiatan dan anggaran.',
  },
];

/** Bulan panjang untuk keterangan waktu pemutakhiran. */
export const BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

/** Angka dengan pemisah ribuan Indonesia. */
export function formatAngka(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  return v.toLocaleString('id-ID');
}

/** Ambil tahun pertama dari teks tahun ("2025-2029" -> 2025). */
export function ambilTahun(nilai) {
  const cocok = String(nilai ?? '').match(/\d{4}/);
  return cocok ? Number(cocok[0]) : null;
}

/** Keterangan "Dokumen resmi terakhir dimutakhirkan 29 November 2026". */
export function formatPemutakhiran(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Nama berkas ringkas untuk tombol "Buka" — nama penuh sering terpotong dan
 * hanya membingungkan. Yang penting jenis berkasnya (PDF/Excel).
 */
export function jenisBerkas(namaBerkas, url) {
  const s = String(namaBerkas || url || '').toLowerCase();
  if (s.includes('.pdf')) return 'PDF';
  if (/\.(xls|xlsx)$/.test(s)) return 'Excel';
  if (/\.(doc|docx)$/.test(s)) return 'Word';
  return 'Berkas';
}
