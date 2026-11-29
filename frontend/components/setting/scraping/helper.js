// components/setting/scraping/helper.js
/**
 * MODUL SCRAPING WEB — Helper
 * ---------------------------
 * Konstanta & formatter. TANPA state, TANPA panggilan API (aturan struktur
 * modul: helper harus bisa diuji tanpa React).
 */

/** Metadata tampilan per kategori dokumen. Kategori lain memakai gaya bawaan. */
export const GAYA_KATEGORI = {
  IKU: { chip: 'chip-accent', ikon: 'IKU', ringkas: 'Indikator Kinerja Utama' },
  Renstra: { chip: 'chip-accent', ikon: 'REN', ringkas: 'Rencana Strategis' },
  POA: { chip: 'chip-accent', ikon: 'POA', ringkas: 'Plan of Action' },
  PK: { chip: 'chip-accent', ikon: 'PK', ringkas: 'Perjanjian Kinerja' },
  RKT: { chip: 'chip-accent', ikon: 'RKT', ringkas: 'Rencana Kinerja Tahunan' },
  RAPK: { chip: 'chip-accent', ikon: 'RAPK', ringkas: 'Rencana Aksi Perjanjian Kinerja' },
};

/**
 * Ambil singkatan kategori untuk lencana.
 * "IKU (Indikator Kinerja Utama)" -> "IKU"
 * "Perjanjian Kinerja"           -> "PK" (dicocokkan dari kata kunci)
 */
export function singkatanKategori(kategori) {
  const t = String(kategori || '').trim();
  if (!t) return '—';

  // 1. Awalan singkatan kapital sebelum tanda kurung: "IKU (…)", "RAPK (…)"
  const awalan = t.match(/^([A-Z]{2,6})\b/);
  if (awalan) return awalan[1];

  // 2. Cocokkan kata kunci yang dikenal
  const kecil = t.toLowerCase();
  if (kecil.includes('indikator kinerja')) return 'IKU';
  if (kecil.includes('rencana strategis') || kecil.includes('renstra')) return 'Renstra';
  if (kecil.includes('plan of action') || kecil.includes('poa')) return 'POA';
  if (kecil.includes('rencana aksi')) return 'RAPK';
  if (kecil.includes('perjanjian kinerja')) return 'PK';
  if (kecil.includes('rencana kinerja')) return 'RKT';

  // 3. Cadangan: tiga huruf pertama
  return t.slice(0, 3).toUpperCase();
}

/** Buang keterangan dalam kurung untuk kolom sempit. */
export function namaPendekKategori(kategori) {
  return String(kategori || '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim();
}

/** Angka dengan pemisah ribuan gaya Indonesia. */
export function formatAngka(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  return v.toLocaleString('id-ID');
}

/** Tanggal + jam ringkas: "29 Nov 2026 01.33" */
export function formatWaktu(nilai) {
  if (!nilai) return '—';
  const d = new Date(nilai);
  if (Number.isNaN(d.getTime())) return '—';
  const tgl = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  const jam = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  return `${tgl} ${jam}`;
}

/** Rentang tahun untuk ditampilkan: "2025–2029" atau "2026". */
export function tahunTampil(tahunTeks, tahunMulai) {
  const t = String(tahunTeks || '').trim();
  if (t) return t;
  return tahunMulai ? String(tahunMulai) : '—';
}

/** Kelas lencana status sumber. */
export function gayaStatus(status) {
  switch (String(status || '').toLowerCase()) {
    case 'ok':
      return 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300';
    case 'galat':
      return 'bg-rose-500/10 text-rose-700 ring-rose-500/25 dark:text-rose-300';
    default:
      return 'bg-paper-100 text-ink-500 ring-paper-300 dark:bg-white/[0.06] dark:text-ink-300 dark:ring-white/10';
  }
}

/** Label status sumber dalam bahasa Indonesia. */
export function labelStatus(status) {
  switch (String(status || '').toLowerCase()) {
    case 'ok':
      return 'Berhasil';
    case 'galat':
      return 'Gagal';
    default:
      return 'Belum ditarik';
  }
}

/** Warna batang kategori (dipakai untuk penanda kecil di tabel). */
export const WARNA_KATEGORI = [
  'bg-accent-500',
  'bg-hijau-500',
  'bg-sky-500',
  'bg-teal-500',
  'bg-indigo-500',
  'bg-cyan-600',
];

/** Warna stabil per kategori berdasarkan indeks di daftar kategori. */
export function warnaKategori(kategori, daftarKategori) {
  const i = (daftarKategori || []).indexOf(kategori);
  return WARNA_KATEGORI[(i < 0 ? 0 : i) % WARNA_KATEGORI.length];
}

/** Saran halaman contoh supaya pengguna tahu bentuk yang bisa ditarik. */
export const CONTOH_HALAMAN = [
  {
    nama: 'Laporan Perencanaan Kinerja BBPOM Palangka Raya',
    url: 'https://palangkaraya.pom.go.id/berita/laporan-perencanaan-kinerja',
    keterangan: '6 kategori · 43 dokumen (IKU, Renstra, POA, PK, RKT, RAPK)',
  },
];
