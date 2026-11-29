// components/setting/scraping/Container.js
/**
 * MODUL SCRAPING WEB — Container
 * ------------------------------
 * Halaman Setting → Scraping Web. Menarik DAFTAR DOKUMEN dari halaman publik
 * instansi lain dan menampilkannya sebagai tabel yang bisa difilter.
 *
 * ==== ALUR PAKAI ====
 *   1. Tambah halaman sumber (nama + alamat).
 *   2. Tekan "Tarik data" → backend mengambil halaman & mengurai tabelnya.
 *   3. Dokumen muncul di tabel; filter Tahun / Kategori / Cari + unduh berkas.
 *
 * ==== BATASAN YANG DISENGAJA ====
 *   - Berkas TIDAK disalin ke server ini; tautan dibuka ke domain sumber.
 *     Kalau sumber memindahkan berkasnya, tautan lama mati — itu sifat asli
 *     sumber, bukan kerusakan modul.
 *   - Halaman yang memuat daftar lewat JavaScript tidak akan terbaca; pesan
 *     galatnya menjelaskan hal ini alih-alih diam-diam kosong.
 *
 * ==== HAK AKSES ====
 *   Membaca boleh sesi apa pun. Menambah sumber, menarik data, dan menghapus
 *   WAJIB admin — backend menegakkannya (hanyaAdmin), jadi menyembunyikan
 *   tombol di sini hanya lapisan tampilan.
 *
 * Permintaan API lewat proxy server `pages/api/scraping/[...path].js` — token
 * Keycloak tidak pernah menyentuh browser.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FaGlobe,
  FaPlus,
  FaSyncAlt,
  FaTrashAlt,
  FaFilePdf,
  FaSearch,
  FaSpinner,
  FaCheckCircle,
  FaExclamationTriangle,
  FaInfoCircle,
  FaExternalLinkAlt,
  FaChevronLeft,
  FaChevronRight,
  FaClock,
  FaLayerGroup,
} from 'react-icons/fa';
import { useAksesPenuh } from '../../../utils/peran';
import {
  singkatanKategori,
  formatAngka,
  formatWaktu,
  tahunTampil,
  gayaStatus,
  labelStatus,
  warnaKategori,
  namaPendekKategori,
  CONTOH_HALAMAN,
} from './helper';

const API = '/api/scraping';
const LIMIT = 25;

export default function ScrapingContainer() {
  // Menambah/menarik/menghapus hanya untuk admin (lihat hanyaAdmin di backend).
  const aksesPenuh = useAksesPenuh();

  // ---- data ----
  const [sumber, setSumber] = useState([]);
  const [sumberAktif, setSumberAktif] = useState(null);
  const [pilihan, setPilihan] = useState({ tahun: [], kategori: [], sumber: [] });
  const [tabel, setTabel] = useState({ rows: [], total: 0, page: 1, total_halaman: 1 });

  // ---- filter ----
  const [tahun, setTahun] = useState('');
  const [kategori, setKategori] = useState('');
  const [cari, setCari] = useState('');
  const [cariAktif, setCariAktif] = useState('');
  const [halaman, setHalaman] = useState(1);

  // ---- form sumber baru ----
  const [formTerbuka, setFormTerbuka] = useState(false);
  const [namaBaru, setNamaBaru] = useState('');
  const [urlBaru, setUrlBaru] = useState('');

  // ---- status ----
  const [memuat, setMemuat] = useState(true);
  const [menarik, setMenarik] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [menghapus, setMenghapus] = useState(false);
  const [konfirmasiHapus, setKonfirmasiHapus] = useState(null); // { jenis, id, nama }
  const [pesan, setPesan] = useState(null); // { jenis: 'sukses'|'galat', teks }

  // ------------------------------------------------------------------
  // Pengambilan data
  // ------------------------------------------------------------------
  const muatSumber = useCallback(async () => {
    const r = await fetch(`${API}/sumber`, { cache: 'no-store' });
    const j = await r.json();
    if (!r.ok || !j.success) throw new Error(j.message || 'Gagal memuat daftar halaman');
    const daftar = Array.isArray(j.data) ? j.data : [];
    setSumber(daftar);
    return daftar;
  }, []);

  const muatPilihan = useCallback(async (idSumber) => {
    const q = idSumber ? `?sumber=${idSumber}` : '';
    const r = await fetch(`${API}/pilihan${q}`, { cache: 'no-store' });
    const j = await r.json();
    if (!r.ok || !j.success) throw new Error(j.message || 'Gagal memuat pilihan filter');
    setPilihan({
      tahun: j.data?.tahun || [],
      kategori: j.data?.kategori || [],
      sumber: j.data?.sumber || [],
    });
  }, []);

  const muatTabel = useCallback(async (idSumber, hal = 1, t = '', k = '', c = '') => {
    const q = new URLSearchParams({ page: String(hal), limit: String(LIMIT) });
    if (idSumber) q.set('sumber', String(idSumber));
    if (t) q.set('tahun', String(t));
    if (k) q.set('kategori', k);
    if (c) q.set('q', c);
    const r = await fetch(`${API}/dokumen?${q.toString()}`, { cache: 'no-store' });
    const j = await r.json();
    if (!r.ok || !j.success) throw new Error(j.message || 'Gagal memuat daftar dokumen');
    setTabel({
      rows: [],
      total: 0,
      page: 1,
      total_halaman: 1,
      ...(j.data || {}),
    });
  }, []);

  /** Muat seluruh bagian sekaligus supaya tampilan tidak berkedip bergantian. */
  const muatSemua = useCallback(
    async (idSumber, hal = 1, t = '', k = '', c = '') => {
      setMemuat(true);
      try {
        await Promise.all([
          muatSumber(),
          muatPilihan(idSumber),
          muatTabel(idSumber, hal, t, k, c),
        ]);
      } catch (e) {
        setPesan({ jenis: 'galat', teks: e.message });
      } finally {
        setMemuat(false);
      }
    },
    [muatSumber, muatPilihan, muatTabel]
  );

  useEffect(() => {
    muatSemua(null, 1, '', '', '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------------
  // Aksi
  // ------------------------------------------------------------------
  const pilihSumber = async (id) => {
    const baru = id === sumberAktif ? null : id; // klik lagi = lepas filter
    setSumberAktif(baru);
    setHalaman(1);
    setTahun('');
    setKategori('');
    setCariAktif('');
    setMemuat(true);
    try {
      await Promise.all([muatPilihan(baru), muatTabel(baru, 1, '', '', '')]);
    } catch (e) {
      setPesan({ jenis: 'galat', teks: e.message });
    } finally {
      setMemuat(false);
    }
  };

  const terapkanFilter = (e) => {
    e.preventDefault();
    setHalaman(1);
    setCariAktif(cari.trim());
    muatTabel(sumberAktif, 1, tahun, kategori, cari.trim()).catch((err) =>
      setPesan({ jenis: 'galat', teks: err.message })
    );
  };

  const ubahTahun = (nilai) => {
    setTahun(nilai);
    setHalaman(1);
    muatTabel(sumberAktif, 1, nilai, kategori, cariAktif).catch((err) =>
      setPesan({ jenis: 'galat', teks: err.message })
    );
  };

  const ubahKategori = (nilai) => {
    setKategori(nilai);
    setHalaman(1);
    muatTabel(sumberAktif, 1, tahun, nilai, cariAktif).catch((err) =>
      setPesan({ jenis: 'galat', teks: err.message })
    );
  };

  const pindahHalaman = (tujuan) => {
    const t = Math.min(Math.max(1, tujuan), tabel.total_halaman || 1);
    if (t === halaman) return;
    setHalaman(t);
    muatTabel(sumberAktif, t, tahun, kategori, cariAktif).catch((err) =>
      setPesan({ jenis: 'galat', teks: err.message })
    );
  };

  const tambahSumber = async (e) => {
    e.preventDefault();
    setMenyimpan(true);
    setPesan(null);
    try {
      const r = await fetch(`${API}/sumber`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nama: namaBaru, url: urlBaru }),
      });
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal menambah halaman');

      setNamaBaru('');
      setUrlBaru('');
      setFormTerbuka(false);
      setPesan({ jenis: 'sukses', teks: j.message || 'Halaman ditambahkan.' });
      await muatSumber();
      // Langsung tarik supaya pengguna tidak perlu dua langkah.
      if (j.data?.id) await tarikData(j.data.id, { diam: true });
    } catch (err) {
      setPesan({ jenis: 'galat', teks: err.message });
    } finally {
      setMenyimpan(false);
    }
  };

  const tarikData = async (id, opsi = {}) => {
    setMenarik(true);
    if (!opsi.diam) setPesan(null);
    try {
      const r = await fetch(`${API}/sumber/${id}/tarik`, { method: 'POST' });
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal menarik data');
      setPesan({ jenis: 'sukses', teks: j.message });
      await muatSemua(id, 1, '', '', '');
      setSumberAktif(id);
    } catch (err) {
      setPesan({ jenis: 'galat', teks: err.message });
      await muatSumber().catch(() => {});
    } finally {
      setMenarik(false);
    }
  };

  const hapusSumber = async () => {
    if (!konfirmasiHapus || konfirmasiHapus.jenis !== 'sumber') return;
    setMenghapus(true);
    try {
      const r = await fetch(`${API}/sumber/${konfirmasiHapus.id}`, { method: 'DELETE' });
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal menghapus');
      setPesan({ jenis: 'sukses', teks: j.message });
      setKonfirmasiHapus(null);
      if (sumberAktif === konfirmasiHapus.id) setSumberAktif(null);
      await muatSemua(null, 1, '', '', '');
      setTahun('');
      setKategori('');
      setCariAktif('');
    } catch (e) {
      setPesan({ jenis: 'galat', teks: e.message });
    } finally {
      setMenghapus(false);
    }
  };

  const kosongkanDokumen = async () => {
    if (!konfirmasiHapus || konfirmasiHapus.jenis !== 'dokumen') return;
    setMenghapus(true);
    try {
      const r = await fetch(`${API}/dokumen?sumber=${konfirmasiHapus.id}`, { method: 'DELETE' });
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal mengosongkan');
      setPesan({ jenis: 'sukses', teks: j.message });
      setKonfirmasiHapus(null);
      await muatSemua(sumberAktif, 1, tahun, kategori, cariAktif);
    } catch (e) {
      setPesan({ jenis: 'galat', teks: e.message });
    } finally {
      setMenghapus(false);
    }
  };

  // ------------------------------------------------------------------
  // Turunan tampilan
  // ------------------------------------------------------------------
  const jumlahPerKategori = useMemo(() => {
    // Dihitung dari pilihan.kategori agar urutannya tetap; jumlah persis
    // per kategori diambil dari panel ringkasan sumber, bukan ditebak di sini.
    return pilihan.kategori.length;
  }, [pilihan.kategori]);

  const adaData = tabel.total > 0;

  return (
    <div className="space-y-4">
      {/* ================= Judul ================= */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-base font-semibold text-[#0b3d78] dark:text-white">
            <FaGlobe className="shrink-0" /> Scraping Web
          </h1>
          <p className="mt-1 text-[11px] leading-[1.6] text-slate-500 dark:text-slate-400">
            Menarik daftar dokumen dari halaman publik instansi lain. Berkas tidak disalin ke server
            ini — tautannya dibuka ke alamat aslinya.
          </p>
        </div>
        {aksesPenuh && (
          <button
            type="button"
            onClick={() => setFormTerbuka((v) => !v)}
            className="btn-primary-sm shrink-0 px-3"
          >
            <FaPlus className="h-3 w-3" /> {formTerbuka ? 'Tutup' : 'Tambah halaman'}
          </button>
        )}
      </div>

      {/* ================= Hak akses ================= */}
      {!aksesPenuh && (
        <div className="glass-card flex items-start gap-2.5 p-3.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-300">
            <FaInfoCircle size={13} />
          </span>
          <div>
            <p className="text-[12px] font-bold text-slate-800 dark:text-white">Mode baca saja</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Anda dapat melihat daftar dokumen yang sudah ditarik, tetapi menambah halaman,
              menarik data, dan menghapus hanya dapat dilakukan administrator.
            </p>
          </div>
        </div>
      )}

      {/* ================= Pesan ================= */}
      {pesan && (
        <div
          className={[
            'flex items-start gap-2 rounded-xl px-3 py-2.5 text-[12px] ring-1',
            pesan.jenis === 'sukses'
              ? 'bg-emerald-500/10 text-emerald-800 ring-emerald-500/25 dark:text-emerald-200'
              : 'bg-rose-500/10 text-rose-800 ring-rose-500/25 dark:text-rose-200',
          ].join(' ')}
          role="status"
        >
          {pesan.jenis === 'sukses' ? (
            <FaCheckCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          ) : (
            <FaExclamationTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          )}
          <span className="leading-snug">{pesan.teks}</span>
        </div>
      )}

      {/* ================= Form halaman baru ================= */}
      {aksesPenuh && formTerbuka && (
        <div className="glass-card p-4">
          <form onSubmit={tambahSumber} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Nama halaman
                </span>
                <input
                  type="text"
                  value={namaBaru}
                  onChange={(e) => setNamaBaru(e.target.value)}
                  placeholder="mis. Laporan Perencanaan Kinerja"
                  maxLength={120}
                  className="input-sm w-full"
                  required
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Alamat halaman
                </span>
                <input
                  type="url"
                  value={urlBaru}
                  onChange={(e) => setUrlBaru(e.target.value)}
                  placeholder="https://contoh.go.id/halaman"
                  maxLength={500}
                  className="input-sm w-full"
                  required
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" className="btn-primary-sm px-3" disabled={menyimpan || menarik}>
                {menyimpan || menarik ? (
                  <FaSpinner className="h-3 w-3 animate-spin" />
                ) : (
                  <FaPlus className="h-3 w-3" />
                )}
                {menyimpan || menarik ? 'Menarik data…' : 'Simpan & tarik data'}
              </button>
              <button
                type="button"
                className="btn-ghost px-3"
                onClick={() => {
                  setFormTerbuka(false);
                  setNamaBaru('');
                  setUrlBaru('');
                }}
                disabled={menyimpan || menarik}
              >
                Batal
              </button>
            </div>

            {/* Saran cepat */}
            <div className="rounded-xl border border-[#eef4fa] p-3 dark:border-white/10">
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Halaman yang sudah terbukti terbaca:
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {CONTOH_HALAMAN.map((c) => (
                  <button
                    key={c.url}
                    type="button"
                    onClick={() => {
                      setNamaBaru(c.nama);
                      setUrlBaru(c.url);
                    }}
                    className="rounded-lg border border-accent-400/50 bg-accent-500/5 px-2 py-1 text-left text-[10.5px] font-medium text-accent-700 transition hover:bg-accent-500/10 dark:border-accent-500/40 dark:text-accent-300"
                    title={c.url}
                  >
                    {c.nama}
                    <span className="ml-1 opacity-70">· {c.keterangan}</span>
                  </button>
                ))}
              </div>
            </div>
          </form>

          <p className="mt-2.5 text-[10.5px] leading-[1.6] text-slate-400 dark:text-slate-500">
            Halaman harus bisa dibuka tanpa login dan memuat tabel berisi tautan berkas
            (PDF/Excel). Halaman yang daftarnya dimuat lewat JavaScript tidak akan terbaca.
          </p>
        </div>
      )}

      {/* ================= Daftar sumber ================= */}
      <div className="glass-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef4fa] px-4 py-3 dark:border-white/10">
          <div className="flex items-center gap-2">
            <FaGlobe className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
            <h2 className="text-sm font-bold text-slate-800 dark:text-white">Halaman Dipantau</h2>
          </div>
          <span className="glass-chip text-[11px] font-semibold">
            {formatAngka(sumber.length)} halaman
          </span>
        </div>

        {sumber.length === 0 && !memuat ? (
          <div className="px-4 py-8 text-center">
            <p className="text-[12px] font-semibold text-slate-600 dark:text-slate-300">
              Belum ada halaman yang dipantau
            </p>
            <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
              {aksesPenuh
                ? 'Tambahkan alamat halaman lewat tombol "Tambah halaman" di atas.'
                : 'Administrator belum menambahkan halaman apa pun.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#eef4fa] dark:divide-white/10">
            {sumber.map((s) => {
              const aktif = sumberAktif === s.id;
              return (
                <div
                  key={s.id}
                  className={`flex flex-wrap items-start justify-between gap-2 px-4 py-3 transition-colors ${
                    aktif ? 'bg-accent-500/[0.06]' : 'hover:bg-paper-50/70 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => pilihSumber(s.id)}
                      className="block max-w-full text-left"
                      title={aktif ? 'Klik untuk melepas filter' : 'Klik untuk hanya menampilkan dokumen halaman ini'}
                    >
                      <p className="truncate text-[12.5px] font-bold text-slate-800 dark:text-white">
                        {s.nama}
                      </p>
                      <p className="mt-0.5 truncate text-[10.5px] text-slate-400 dark:text-slate-500">
                        {s.url}
                      </p>
                    </button>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ring-1 ${gayaStatus(s.terakhir_status)}`}
                      >
                        {labelStatus(s.terakhir_status)}
                      </span>
                      <span className="glass-chip text-[10px] font-semibold">
                        <FaLayerGroup className="h-2.5 w-2.5" /> {formatAngka(s.jumlah_dokumen)} dokumen
                      </span>
                      {s.terakhir_jalan && (
                        <span className="text-[10px] text-slate-400 dark:text-slate-500">
                          <FaClock className="mr-1 inline h-2.5 w-2.5" />
                          {formatWaktu(s.terakhir_jalan)}
                        </span>
                      )}
                    </div>

                    {s.terakhir_status === 'galat' && s.terakhir_pesan && (
                      <p className="mt-1 break-words text-[10.5px] leading-snug text-rose-600 dark:text-rose-400">
                        {s.terakhir_pesan}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-ghost px-2 py-1.5"
                      title="Buka halaman aslinya"
                    >
                      <FaExternalLinkAlt className="h-3 w-3" />
                    </a>
                    {aksesPenuh && (
                      <>
                        <button
                          type="button"
                          onClick={() => tarikData(s.id)}
                          disabled={menarik}
                          className="btn-primary-sm px-2.5"
                          title="Tarik ulang daftar dokumen"
                        >
                          <FaSyncAlt className={`h-3 w-3 ${menarik ? 'animate-spin' : ''}`} />
                          Tarik
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setKonfirmasiHapus({ jenis: 'sumber', id: s.id, nama: s.nama })
                          }
                          className="btn-danger-sm px-2.5"
                          title="Hapus halaman beserta dokumennya"
                        >
                          <FaTrashAlt className="h-3 w-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ================= Filter ================= */}
      <div className="glass-card p-4">
        <form onSubmit={terapkanFilter} className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1.5 block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Tahun
            </span>
            <select
              value={tahun}
              onChange={(e) => ubahTahun(e.target.value)}
              className="input-sm w-[130px]"
            >
              <option value="">Semua tahun</option>
              {pilihan.tahun.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>

          <label className="block min-w-0 flex-1">
            <span className="mb-1.5 block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Kategori
            </span>
            <select
              value={kategori}
              onChange={(e) => ubahKategori(e.target.value)}
              className="input-sm w-full"
            >
              <option value="">Semua kategori</option>
              {pilihan.kategori.map((k) => (
                <option key={k} value={k}>
                  {singkatanKategori(k)} — {namaPendekKategori(k)}
                </option>
              ))}
            </select>
          </label>

          <label className="block min-w-0 flex-1">
            <span className="mb-1.5 block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Cari nama dokumen
            </span>
            <input
              type="search"
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder="mis. RAPK, Renstra, 2026"
              className="input-sm w-full"
            />
          </label>

          <button type="submit" className="btn-primary-sm h-[34px] px-3" disabled={memuat}>
            <FaSearch className="h-3 w-3" /> Cari
          </button>
          {(tahun || kategori || cariAktif) && (
            <button
              type="button"
              className="btn-ghost h-[34px] px-3"
              onClick={() => {
                setTahun('');
                setKategori('');
                setCari('');
                setCariAktif('');
                setHalaman(1);
                muatTabel(sumberAktif, 1, '', '', '').catch((e) =>
                  setPesan({ jenis: 'galat', teks: e.message })
                );
              }}
            >
              Reset
            </button>
          )}
        </form>

        <p className="mt-2 text-[10.5px] leading-[1.6] text-slate-400 dark:text-slate-500">
          {sumberAktif
            ? 'Menampilkan dokumen dari satu halaman yang dipilih.'
            : `Menampilkan dokumen dari ${formatAngka(pilihan.sumber?.length || 0)} halaman.`}{' '}
          {jumlahPerKategori > 0 && `${jumlahPerKategori} kategori tersedia.`}
        </p>
      </div>

      {/* ================= Tabel dokumen ================= */}
      <div className="glass-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef4fa] px-4 py-3 dark:border-white/10">
          <div className="flex items-center gap-2">
            <FaFilePdf className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
            <h2 className="text-sm font-bold text-slate-800 dark:text-white">Dokumen</h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="glass-chip text-[11px] font-semibold">
              {formatAngka(tabel.total)} dokumen
            </span>
            {aksesPenuh && sumberAktif && adaData && (
              <button
                type="button"
                onClick={() =>
                  setKonfirmasiHapus({
                    jenis: 'dokumen',
                    id: sumberAktif,
                    nama: sumber.find((x) => x.id === sumberAktif)?.nama || 'halaman ini',
                  })
                }
                className="btn-danger-sm px-2.5"
                title="Kosongkan dokumen halaman ini"
              >
                <FaTrashAlt className="h-3 w-3" /> Kosongkan
              </button>
            )}
          </div>
        </div>

        {memuat ? (
          <div className="flex items-center justify-center gap-2 px-4 py-10 text-[12px] text-slate-500 dark:text-slate-400">
            <FaSpinner className="h-3.5 w-3.5 animate-spin" /> Memuat…
          </div>
        ) : !adaData ? (
          <div className="px-4 py-10 text-center">
            <p className="text-[12px] font-semibold text-slate-600 dark:text-slate-300">
              Belum ada dokumen
            </p>
            <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
              Tekan <strong>Tarik</strong> pada salah satu halaman di atas untuk mengambil daftar
              dokumennya.
            </p>
          </div>
        ) : (
          <>
            {/* Tabel untuk layar lebar */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[#eef4fa] text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:text-slate-400">
                    <th className="px-3 py-2">Tahun</th>
                    <th className="px-3 py-2">Kategori</th>
                    <th className="px-3 py-2">Nama Dokumen</th>
                    <th className="px-3 py-2 text-right">Berkas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef4fa] dark:divide-white/10">
                  {tabel.rows.map((d) => (
                    <tr key={d.id} className="align-top hover:bg-paper-50/70 dark:hover:bg-white/[0.03]">
                      <td className="whitespace-nowrap px-3 py-2.5 text-[11.5px] font-bold text-slate-700 dark:text-slate-200">
                        {tahunTampil(d.tahun_teks, d.tahun_mulai)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${warnaKategori(d.kategori, pilihan.kategori)}`}
                          />
                          {singkatanKategori(d.kategori)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="text-[12px] font-medium leading-snug text-slate-800 dark:text-slate-100">
                          {d.nama_dokumen}
                        </p>
                        <p className="mt-0.5 break-all text-[10px] leading-snug text-slate-400 dark:text-slate-500">
                          {d.sumber_nama}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <a
                          href={d.url_berkas}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-accent-400/50 bg-accent-500/5 px-2 py-1 text-[10.5px] font-semibold text-accent-700 transition hover:bg-accent-500/10 dark:border-accent-500/40 dark:text-accent-300"
                          title={d.nama_berkas || d.url_berkas}
                        >
                          <FaFilePdf className="h-2.5 w-2.5" /> Buka
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Kartu untuk layar HP */}
            <div className="divide-y divide-[#eef4fa] sm:hidden dark:divide-white/10">
              {tabel.rows.map((d) => (
                <div key={d.id} className="px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        {tahunTampil(d.tahun_teks, d.tahun_mulai)}
                        <span className="ml-1.5 font-medium text-slate-400 dark:text-slate-500">
                          {singkatanKategori(d.kategori)}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[12px] font-medium leading-snug text-slate-800 dark:text-slate-100">
                        {d.nama_dokumen}
                      </p>
                    </div>
                    <a
                      href={d.url_berkas}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 rounded-lg border border-accent-400/50 bg-accent-500/5 p-1.5 text-accent-700 dark:border-accent-500/40 dark:text-accent-300"
                      title="Buka berkas"
                    >
                      <FaFilePdf className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>

            {/* Paginasi */}
            {tabel.total_halaman > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eef4fa] px-4 py-2.5 dark:border-white/10">
                <p className="text-[10.5px] text-slate-400 dark:text-slate-500">
                  Halaman {tabel.page} dari {tabel.total_halaman} · {formatAngka(tabel.total)}{' '}
                  dokumen
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => pindahHalaman(tabel.page - 1)}
                    disabled={tabel.page <= 1}
                    className="btn-ghost px-2 py-1"
                    aria-label="Halaman sebelumnya"
                  >
                    <FaChevronLeft className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => pindahHalaman(tabel.page + 1)}
                    disabled={tabel.page >= tabel.total_halaman}
                    className="btn-ghost px-2 py-1"
                    aria-label="Halaman berikutnya"
                  >
                    <FaChevronRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ================= Catatan ================= */}
      <div className="glass-card p-4">
        <div className="flex items-start gap-2">
          <FaInfoCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600 dark:text-accent-400" />
          <div>
            <p className="text-[12px] font-bold text-slate-800 dark:text-white">Cara kerja</p>
            <ul className="mt-1 space-y-1 text-[11px] leading-[1.65] text-slate-500 dark:text-slate-400">
              <li>
                Yang ditarik hanya <strong>daftar dokumen</strong> (judul, tahun, kategori, tautan).
                Berkas PDF tidak diunduh dan tidak disimpan di server ini.
              </li>
              <li>
                Dokumen dikelompokkan mengikuti judul bagian di halaman sumber. Bila halaman tidak
                memakai judul bagian, seluruh berkas di halaman itu jadi satu kategori.
              </li>
              <li>
                Menarik ulang <strong>mengganti seluruh</strong> daftar halaman itu — tidak
                menumpuk duplikat.
              </li>
              <li>
                Tautan menunjuk ke domain sumber. Kalau berkas dipindahkan di sana, tautan lama
                ikut mati.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* ================= Dialog konfirmasi ================= */}
      {konfirmasiHapus && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setKonfirmasiHapus(null);
          }}
        >
          <div className="glass-card w-full max-w-sm p-4">
            <h3 className="text-[15px] font-bold text-slate-800 dark:text-white">
              {konfirmasiHapus.jenis === 'sumber' ? 'Hapus halaman?' : 'Kosongkan dokumen?'}
            </h3>
            <p className="mt-1.5 text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">
              {konfirmasiHapus.jenis === 'sumber' ? (
                <>
                  Halaman <strong>{konfirmasiHapus.nama}</strong> beserta seluruh dokumennya akan
                  dihapus. Tindakan ini tidak bisa dibatalkan.
                </>
              ) : (
                <>
                  Seluruh dokumen dari <strong>{konfirmasiHapus.nama}</strong> akan dikosongkan.
                  Halamannya tetap ada dan bisa ditarik ulang kapan saja.
                </>
              )}
            </p>
            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                className="btn-ghost px-3 py-1.5"
                onClick={() => setKonfirmasiHapus(null)}
                disabled={menghapus}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn-danger-sm px-3 py-1.5"
                onClick={konfirmasiHapus.jenis === 'sumber' ? hapusSumber : kosongkanDokumen}
                disabled={menghapus}
              >
                {menghapus ? <FaSpinner className="h-3 w-3 animate-spin" /> : <FaTrashAlt className="h-3 w-3" />}
                {menghapus ? 'Memproses…' : 'Ya, lanjutkan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
