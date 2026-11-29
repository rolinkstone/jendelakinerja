// components/dokumen-pk-rapk/Container.js
/**
 * DOKUMEN PK & RAPK — halaman PUBLIK /dokumen-pk-rapk
 * ---------------------------------------------------
 * Menampilkan DUA kategori saja: PK (Perjanjian Kinerja) dan RAPK (Rencana Aksi
 * Perjanjian Kinerja). Datanya berasal dari modul Setting -> Scraping Web yang
 * menarik daftar dokumen dari halaman publik instansi lain; halaman ini TIDAK
 * menarik apa pun sendiri.
 *
 * Penyaringan PK/RAPK dikerjakan backend (`/api/publik/kinerja/dokumen-pk-rapk`
 * hanya mengeluarkan dua kategori itu). Jadi meskipun Scraping Web memuat
 * IKU/Renstra/RKT/POA, halaman publik ini tidak akan menampilkannya.
 *
 * PUBLIK: hanya nama dokumen, tahun, dan tautan. Tidak ada data internal.
 * Bila tabel scraping belum berisi apa pun, halaman tetap tampil dengan
 * keterangan — bukan galat.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FaFileSignature,
  FaFilePdf,
  FaSpinner,
  FaSyncAlt,
  FaExternalLinkAlt,
  FaSearch,
  FaInfoCircle,
  FaCalendarAlt,
  FaClipboardCheck,
  FaTasks,
} from 'react-icons/fa';
import Navbar from '../navbar/Navbar';
import { BRAND } from '../Brand';
import LauraAI from '../jendela-kinerja/LauraAI';
import {
  CATATAN_KATEGORI,
  formatAngka,
  formatPemutakhiran,
  jenisBerkas,
} from './helper';

const API = '/api/publik/kinerja/dokumen-pk-rapk';

export default function DokumenPkRapkContainer() {
  const [data, setData] = useState({
    dokumen: [],
    tahun: [],
    jumlah: { pk: 0, rapk: 0, total: 0 },
    diperbarui: null,
  });
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState(null);
  const [tahun, setTahun] = useState('');
  const [cari, setCari] = useState('');
  const [tab, setTab] = useState('semua'); // semua | PK | RAPK

  const muat = useCallback(async () => {
    setMemuat(true);
    setGalat(null);
    try {
      const r = await fetch(API, { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal memuat dokumen');
      setData({
        dokumen: [],
        tahun: [],
        jumlah: { pk: 0, rapk: 0, total: 0 },
        diperbarui: null,
        ...(j.data || {}),
      });
    } catch (e) {
      setGalat(e.message);
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  // Penyaringan tahun/tab/cari dilakukan di sisi tampilan: jumlahnya kecil
  // (±20 dokumen) sehingga tidak perlu bolak-balik ke server.
  const tampil = useMemo(() => {
    const kunci = cari.trim().toLowerCase();
    return (data.dokumen || []).filter((d) => {
      if (tab !== 'semua' && d.kategori_singkat !== tab) return false;
      if (tahun && String(d.tahun_mulai) !== String(tahun)) return false;
      if (kunci && !String(d.nama).toLowerCase().includes(kunci)) return false;
      return true;
    });
  }, [data.dokumen, tab, tahun, cari]);

  const dikelompokkan = useMemo(() => {
    // Dikelompokkan per kategori lalu per tahun (terbaru dulu) supaya pembaca
    // bisa menemukan "PK 2026" tanpa memindai daftar panjang.
    const peta = new Map();
    for (const d of tampil) {
      const k = d.kategori_singkat;
      if (!peta.has(k)) peta.set(k, []);
      peta.get(k).push(d);
    }
    return CATATAN_KATEGORI.filter((c) => peta.has(c.kode)).map((c) => ({
      ...c,
      dokumen: peta.get(c.kode),
    }));
  }, [tampil]);

  const adaFilter = tahun || cari || tab !== 'semua';

  return (
    <div className="app-surface min-h-screen">
      <Navbar />
      <LauraAI />

      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:py-8">
        {/* ================= Kepala ================= */}
        <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent-600 dark:text-accent-300">
              {BRAND.subtitle}
            </p>
            <h1 className="mt-1 flex items-center gap-2 text-xl font-extrabold text-[#0b3d78] dark:text-white sm:text-2xl">
              <FaFileSignature className="shrink-0 text-accent-600 dark:text-accent-300" />
              Dokumen PK dan RAPK
            </h1>
            <p className="mt-1.5 max-w-2xl text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">
              Perjanjian Kinerja (PK) dan Rencana Aksi Perjanjian Kinerja (RAPK) yang menjadi dasar
              pengukuran kinerja. Berkas dibuka langsung dari alamat resminya.
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            <button
              type="button"
              onClick={muat}
              disabled={memuat}
              className="btn-primary-sm px-3"
              title="Muat ulang daftar dokumen"
            >
              <FaSyncAlt className={`h-3 w-3 ${memuat ? 'animate-spin' : ''}`} /> Muat ulang
            </button>
            {data.diperbarui && (
              <p className="text-[10.5px] text-slate-400 dark:text-slate-500">
                Dimutakhirkan {formatPemutakhiran(data.diperbarui)}
              </p>
            )}
          </div>
        </header>

        {/* ================= Ringkasan ================= */}
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          {CATATAN_KATEGORI.map((c) => {
            const angka = c.kode === 'PK' ? data.jumlah.pk : data.jumlah.rapk;
            const Ikon = c.kode === 'PK' ? FaClipboardCheck : FaTasks;
            return (
              <button
                key={c.kode}
                type="button"
                onClick={() => setTab(tab === c.kode ? 'semua' : c.kode)}
                className={`glass-card flex items-start gap-2.5 p-3.5 text-left transition ${
                  tab === c.kode ? 'ring-2 ring-accent-500/40' : 'hover:ring-1 hover:ring-accent-400/40'
                }`}
                title={tab === c.kode ? 'Klik untuk menampilkan semua' : `Hanya ${c.kode}`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-500/10 text-accent-600 dark:text-accent-300">
                  <Ikon size={14} />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {c.kode}
                  </p>
                  <p className="text-lg font-extrabold leading-tight text-[#0b3d78] dark:text-white">
                    {formatAngka(angka)}
                    <span className="ml-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      dokumen
                    </span>
                  </p>
                  <p className="mt-0.5 text-[10.5px] leading-snug text-slate-500 dark:text-slate-400">
                    {c.label}
                  </p>
                </div>
              </button>
            );
          })}

          <div className="glass-card flex items-start gap-2.5 p-3.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-hijau-500/10 text-hijau-700 dark:text-hijau-300">
              <FaCalendarAlt size={13} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Tahun Tersedia
              </p>
              <p className="text-lg font-extrabold leading-tight text-[#0b3d78] dark:text-white">
                {data.tahun.length
                  ? `${data.tahun[data.tahun.length - 1]}–${data.tahun[0]}`
                  : '—'}
              </p>
              <p className="mt-0.5 text-[10.5px] leading-snug text-slate-500 dark:text-slate-400">
                {data.tahun.length
                  ? `${data.tahun.length} tahun anggaran`
                  : 'Belum ada dokumen'}
              </p>
            </div>
          </div>
        </div>

        {/* ================= Filter ================= */}
        <div className="glass-card mb-4 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[{ kode: 'semua', label: 'Semua' }, ...CATATAN_KATEGORI.map((c) => ({ kode: c.kode, label: c.kode }))].map(
                (t) => (
                  <button
                    key={t.kode}
                    type="button"
                    onClick={() => setTab(t.kode)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      tab === t.kode
                        ? 'bg-accent-600 text-white shadow-sm'
                        : 'bg-paper-100 text-slate-600 hover:bg-paper-200 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {t.label}
                  </button>
                )
              )}
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <select
                value={tahun}
                onChange={(e) => setTahun(e.target.value)}
                className="input-sm w-[130px]"
                aria-label="Filter tahun"
              >
                <option value="">Semua tahun</option>
                {data.tahun.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <div className="relative">
                <FaSearch className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  placeholder="Cari dokumen…"
                  className="input-sm w-[190px] pl-7"
                  aria-label="Cari dokumen"
                />
              </div>

              {adaFilter && (
                <button
                  type="button"
                  className="btn-ghost px-2.5 py-1.5 text-[11px]"
                  onClick={() => {
                    setTahun('');
                    setCari('');
                    setTab('semua');
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ================= Isi ================= */}
        {memuat ? (
          <div className="panel flex items-center justify-center gap-2 py-14 text-[13px] text-slate-500 dark:text-slate-400">
            <FaSpinner className="h-4 w-4 animate-spin" /> Memuat dokumen…
          </div>
        ) : galat ? (
          <div className="panel flex items-start gap-2.5 p-4 text-[12px] text-rose-600 ring-1 ring-rose-500/20 dark:text-rose-400">
            <FaInfoCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-bold">Dokumen gagal dimuat</p>
              <p className="mt-0.5 leading-relaxed">{galat}</p>
            </div>
          </div>
        ) : dikelompokkan.length === 0 ? (
          <div className="panel px-4 py-14 text-center">
            <FaFileSignature className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-[13px] font-bold text-slate-700 dark:text-slate-200">
              {adaFilter ? 'Tidak ada dokumen yang cocok' : 'Belum ada dokumen PK dan RAPK'}
            </p>
            <p className="mx-auto mt-1 max-w-md text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
              {adaFilter
                ? 'Ubah tahun atau kata kunci pencarian, atau tekan Reset untuk melihat semua dokumen.'
                : 'Dokumen akan tampil setelah administrator menariknya lewat menu Setting → Scraping Web.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {dikelompokkan.map((kelompok) => (
              <section key={kelompok.kode} className="panel overflow-hidden">
                {/* Kepala kelompok */}
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#eef4fa] px-4 py-3 dark:border-white/10">
                  <div className="min-w-0">
                    <h2 className="flex items-center gap-2 text-[13px] font-extrabold text-[#0b3d78] dark:text-white">
                      <span className="rounded-md bg-accent-500/10 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-accent-700 dark:text-accent-300">
                        {kelompok.kode}
                      </span>
                      {kelompok.label}
                    </h2>
                    <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {kelompok.ringkas}
                    </p>
                  </div>
                  <span className="glass-chip shrink-0 text-[10.5px] font-semibold">
                    {formatAngka(kelompok.dokumen.length)} dokumen
                  </span>
                </div>

                {/* Tabel (layar lebar) */}
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-[#eef4fa] text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:text-slate-400">
                        <th className="px-4 py-2 w-[92px]">Tahun</th>
                        <th className="px-4 py-2">Nama Dokumen</th>
                        <th className="px-4 py-2 text-right w-[110px]">Berkas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef4fa] dark:divide-white/10">
                      {kelompok.dokumen.map((d) => (
                        <tr
                          key={d.id}
                          className="align-top transition-colors hover:bg-paper-50/70 dark:hover:bg-white/[0.03]"
                        >
                          <td className="whitespace-nowrap px-4 py-2.5 text-[12px] font-bold text-slate-700 dark:text-slate-200">
                            {d.tahun}
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="text-[12.5px] font-medium leading-snug text-slate-800 dark:text-slate-100">
                              {d.nama}
                            </p>
                            <p className="mt-0.5 truncate text-[10px] text-slate-400 dark:text-slate-500">
                              {d.sumber}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right">
                            <a
                              href={d.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-accent-400/50 bg-accent-500/5 px-2.5 py-1 text-[10.5px] font-bold text-accent-700 transition hover:bg-accent-500/10 dark:border-accent-500/40 dark:text-accent-300"
                              title={d.nama_berkas || d.url}
                            >
                              <FaFilePdf className="h-2.5 w-2.5" />
                              {jenisBerkas(d.nama_berkas, d.url)}
                              <FaExternalLinkAlt className="h-2 w-2 opacity-60" />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Kartu (layar HP) */}
                <div className="divide-y divide-[#eef4fa] sm:hidden dark:divide-white/10">
                  {kelompok.dokumen.map((d) => (
                    <a
                      key={d.id}
                      href={d.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start justify-between gap-2 px-4 py-2.5 transition-colors hover:bg-paper-50/70 dark:hover:bg-white/[0.03]"
                    >
                      <div className="min-w-0">
                        <p className="text-[10.5px] font-bold text-accent-700 dark:text-accent-300">
                          {d.tahun}
                        </p>
                        <p className="mt-0.5 text-[12px] font-medium leading-snug text-slate-800 dark:text-slate-100">
                          {d.nama}
                        </p>
                      </div>
                      <FaFilePdf className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600 dark:text-accent-400" />
                    </a>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {/* ================= Keterangan ================= */}
        <div className="panel mt-4 flex items-start gap-2.5 p-3.5">
          <FaInfoCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600 dark:text-accent-400" />
          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            Daftar ini memuat <strong>PK</strong> dan <strong>RAPK</strong> saja. Dokumen lain
            (IKU, Renstra, RKT, POA) tidak ditampilkan di halaman ini. Berkas dibuka dari alamat
            resmi instansi penerbit; bila berkas dipindahkan di sana, tautannya ikut tidak aktif.
          </p>
        </div>
      </main>
    </div>
  );
}
