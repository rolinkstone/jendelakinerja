// backend/lib/scraping.js
/**
 * MESIN SCRAPING WEB — Jendela Kinerja
 * ====================================
 * Menarik DAFTAR DOKUMEN dari halaman publik instansi lain (HTML yang sudah
 * dirender server), lalu mengubahnya jadi baris terstruktur:
 *
 *   kategori | tahun | nama dokumen | url berkas | nama berkas
 *
 * Contoh nyata: https://palangkaraya.pom.go.id/berita/laporan-perencanaan-kinerja
 * Halamannya berisi 6 bagian <h2> (IKU, Renstra, POA, PK, RKT, RAPK) dan tiap
 * bagian punya satu <table> dengan kolom No | Tahun | Nama Dokumen | Download.
 *
 * ==== MENGAPA REGEX, BUKAN PARSER HTML ====
 * Backend ini tidak memasang pustaka parser HTML (cheerio/jsdom) dan sengaja
 * tidak ditambah: satu dependensi baru untuk satu halaman yang bentuknya
 * sederhana tidak sebanding dengan beban pemeliharaannya. Halaman target juga
 * HTML statis hasil render server, bukan SPA, jadi isinya sudah lengkap di
 * respons pertama.
 *
 * ==== ATURAN KESELAMATAN ====
 * 1. HANYA http/https, dan alamat harus publik (localhost/IP privat ditolak).
 *    Tanpa ini, siapa pun yang bisa membuka menu Setting bisa memakai server
 *    ini untuk memindai jaringan internal (SSRF).
 * 2. Batas ukuran respons (MAKS_BYTE) dan batas waktu (BATAS_MS).
 * 3. Hanya <a href> yang berakhiran .pdf/.xlsx/.docx/dll yang dianggap berkas.
 * 4. Berkas TIDAK diunduh; hanya tautannya disimpan.
 *
 * Semua fungsi di sini murni (tanpa akses DB); penyimpanan ada di routes.
 */

const crypto = require('crypto');
const dns = require('dns').promises;

/** Batas keras supaya satu halaman besar tidak menghabiskan memori. */
const MAKS_BYTE = 8 * 1024 * 1024; // 8 MB
const BATAS_MS = 20000;            // 20 detik

/** Ekstensi yang dianggap "berkas" saat menebak tautan unduhan. */
const EKSTENSI_BERKAS = [
  'pdf', 'xlsx', 'xls', 'xlsm', 'doc', 'docx', 'ppt', 'pptx',
  'csv', 'zip', 'rar', 'txt', 'odt', 'ods',
];

// ---------------------------------------------------------------------------
// Utilitas teks
// ---------------------------------------------------------------------------

/** Buang seluruh tag HTML dan rapikan spasi. */
function teksBersih(html) {
  if (!html) return '';
  return String(html)
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#(\d+);/g, (_, n) => {
      const kode = Number(n);
      return Number.isFinite(kode) && kode > 0 && kode < 0x110000
        ? String.fromCodePoint(kode)
        : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Ambil angka tahun pertama dari teks tahun.
 * "2026" -> 2026 ; "2025-2029" -> 2025 ; "2020-2024" -> 2020 ; tanpa tahun -> null
 */
function tahunAngka(tahunTeks) {
  const cocok = String(tahunTeks || '').match(/(19|20)\d{2}/);
  return cocok ? Number(cocok[0]) : null;
}

/** Nama berkas dari sebuah URL (path terakhir, sudah di-decode). */
function namaBerkasDariUrl(url) {
  try {
    const u = new URL(url);
    const bagian = u.pathname.split('/').filter(Boolean);
    const akhir = bagian[bagian.length - 1] || '';
    return decodeURIComponent(akhir) || null;
  } catch {
    return null;
  }
}

/** Apakah URL menunjuk berkas yang kita kenali. */
function tampakBerkas(url) {
  try {
    const ext = new URL(url).pathname.split('.').pop().toLowerCase();
    return EKSTENSI_BERKAS.includes(ext);
  } catch {
    return false;
  }
}

/** Kunci unik stabil untuk UPSERT: satu baris = satu (sumber, berkas). */
function kunciDokumen(sumberId, urlBerkas) {
  return crypto
    .createHash('sha256')
    .update(`${sumberId}|${urlBerkas}`)
    .digest('hex');
}

// ---------------------------------------------------------------------------
// Keselamatan alamat (cegah SSRF)
// ---------------------------------------------------------------------------

/** Apakah alamat IP termasuk ruang privat/loopback/link-local. */
function ipPribadi(ip) {
  if (!ip) return true;
  // IPv4
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;          // link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true;                        // multicast
    return false;
  }
  // IPv6
  const ip6 = ip.toLowerCase();
  if (ip6 === '::1' || ip6 === '::') return true;
  if (ip6.startsWith('fe80')) return true;            // link-local
  if (/^f[cd]/.test(ip6)) return true;                // unique local fc00::/7
  return false;
}

/**
 * Validasi alamat yang boleh ditarik.
 * Mengembalikan { ok: true } atau { ok: false, pesan }.
 */
function periksaAlamat(urlTeks) {
  let u;
  try {
    u = new URL(String(urlTeks || '').trim());
  } catch {
    return { ok: false, pesan: 'Alamat tidak valid. Tulis lengkap, mis. https://contoh.go.id/halaman' };
  }

  if (!['http:', 'https:'].includes(u.protocol)) {
    return { ok: false, pesan: 'Hanya alamat http:// atau https:// yang boleh ditarik.' };
  }
  if (!u.hostname || u.hostname.length > 253) {
    return { ok: false, pesan: 'Nama host tidak valid.' };
  }
  // Host berupa IP langsung, atau localhost/nama tanpa titik → tolak lebih awal.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname) && ipPribadi(u.hostname)) {
    return { ok: false, pesan: 'Alamat IP privat tidak boleh ditarik.' };
  }
  if (u.hostname === 'localhost' || u.hostname.endsWith('.local') || !u.hostname.includes('.')) {
    return { ok: false, pesan: 'Nama host internal tidak boleh ditarik.' };
  }
  return { ok: true, url: u };
}

/**
 * Periksa hasil resolusi DNS: kalau nama host menunjuk ke IP privat,
 * permintaan tidak dijalankan. Ini menutup celah "domain publik yang
 * A-record-nya mengarah ke 127.0.0.1".
 */
async function periksaDns(hostname) {
  try {
    const alamat = await dns.lookup(hostname, { all: true });
    const privat = alamat.filter((a) => ipPribadi(a.address));
    if (privat.length && privat.length === alamat.length) {
      return { ok: false, pesan: 'Nama host mengarah ke alamat internal; ditolak.' };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, pesan: `Nama host tidak dapat diterjemahkan: ${e.code || e.message}` };
  }
}

// ---------------------------------------------------------------------------
// Pengambilan halaman
// ---------------------------------------------------------------------------

/**
 * Ambil HTML halaman. Memakai fetch bawaan Node (>=18), bukan axios, supaya
 * modul ini tidak menambah satu pun dependensi.
 *
 * @returns {Promise<{html: string, urlAkhir: string, status: number}>}
 */
async function ambilHalaman(urlTeks, opsi = {}) {
  const periksa = periksaAlamat(urlTeks);
  if (!periksa.ok) {
    const e = new Error(periksa.pesan);
    e.publik = true;
    throw e;
  }
  const dns_ = await periksaDns(periksa.url.hostname);
  if (!dns_.ok) {
    const e = new Error(dns_.pesan);
    e.publik = true;
    throw e;
  }

  const pengendali = new AbortController();
  const jam = setTimeout(() => pengendali.abort(), opsi.batasMs || BATAS_MS);

  try {
    const res = await fetch(periksa.url.href, {
      signal: pengendali.signal,
      redirect: 'follow',
      headers: {
        // Beberapa situs pemerintah menolak permintaan tanpa User-Agent wajar.
        'user-agent':
          'Mozilla/5.0 (compatible; JendelaKinerja/1.0; +https://bbpompky.id)',
        accept: 'text/html,application/xhtml+xml',
        'accept-language': 'id-ID,id;q=0.9,en;q=0.8',
      },
    });

    if (!res.ok) {
      const e = new Error(`Halaman menjawab HTTP ${res.status}`);
      e.publik = true;
      throw e;
    }

    const tipe = String(res.headers.get('content-type') || '');
    if (tipe && !/text\/html|application\/xhtml/i.test(tipe)) {
      const e = new Error(`Alamat bukan halaman HTML (content-type: ${tipe}).`);
      e.publik = true;
      throw e;
    }

    // Baca bertahap supaya bisa berhenti saat melewati batas.
    const pembaca = res.body?.getReader();
    if (!pembaca) {
      const teks = await res.text();
      return { html: teks, urlAkhir: res.url || periksa.url.href, status: res.status };
    }

    const potongan = [];
    let total = 0;
    let lewat = false;
    while (true) {
      const { done, value } = await pembaca.read();
      if (done) break;
      total += value.length;
      if (total > (opsi.maksByte || MAKS_BYTE)) {
        lewat = true;
        try { await pembaca.cancel(); } catch { /* diabaikan */ }
        break;
      }
      potongan.push(Buffer.from(value));
    }

    const html = Buffer.concat(potongan).toString('utf8');
    return {
      html,
      urlAkhir: res.url || periksa.url.href,
      status: res.status,
      terpotong: lewat,
    };
  } catch (e) {
    if (e.name === 'AbortError') {
      const err = new Error(`Halaman tidak menjawab dalam ${Math.round((opsi.batasMs || BATAS_MS) / 1000)} detik.`);
      err.publik = true;
      throw err;
    }
    if (!e.publik) {
      const err = new Error(`Gagal mengambil halaman: ${e.message}`);
      err.publik = true;
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(jam);
  }
}

// ---------------------------------------------------------------------------
// Penguraian isi
// ---------------------------------------------------------------------------

/**
 * Ambil <a href> + teksnya dari sebuah potongan HTML.
 * @returns {Array<{href: string, teks: string}>}
 */
function tautanDi(html) {
  const hasil = [];
  const pola = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = pola.exec(html)) !== null) {
    hasil.push({ href: m[1], teks: teksBersih(m[2]) });
  }
  return hasil;
}

/**
 * Uraikan satu tabel menjadi baris dokumen.
 * Tabel target berbentuk: No | Tahun | Nama Dokumen | Download (tautan PDF).
 * Kolomnya TIDAK dipaku pada indeks: baris dianggap sah bila punya minimal
 * satu tautan berkas. Nomor baris diambil dari sel pertama bila berupa angka.
 */
function uraikanTabel(tabelHtml, urlDasar) {
  const baris = [];
  const polaTr = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;

  while ((m = polaTr.exec(tabelHtml)) !== null) {
    const isi = m[1];
    const sel = [];
    const polaSel = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let s;
    while ((s = polaSel.exec(isi)) !== null) {
      sel.push({ html: s[1], teks: teksBersih(s[1]) });
    }
    if (sel.length < 2) continue;

    // Kumpulkan tautan berkas dari seluruh sel baris ini.
    const tautan = [];
    for (const satu of sel) {
      for (const t of tautanDi(satu.html)) {
        let absolut;
        try {
          absolut = new URL(t.href, urlDasar).href;
        } catch {
          continue;
        }
        if (!/^https?:/i.test(absolut)) continue;
        if (!tampakBerkas(absolut)) continue;
        tautan.push({ url: absolut, teks: t.teks });
      }
    }
    if (!tautan.length) continue; // baris judul / tanpa berkas → lewati

    // Tahun: sel pertama yang isinya mengandung 4 digit tahun dan bukan nomor urut.
    let tahunTeks = null;
    for (const satu of sel) {
      const t = satu.teks.trim();
      if (/^(19|20)\d{2}(\s*[-–/]\s*((19|20)\d{2})?)?$/.test(t)) {
        tahunTeks = t;
        break;
      }
    }
    if (!tahunTeks) {
      for (const satu of sel) {
        const cocok = satu.teks.match(/(19|20)\d{2}(\s*[-–]\s*((19|20)\d{2}))?/);
        if (cocok) { tahunTeks = cocok[0]; break; }
      }
    }

    // Nama dokumen: sel terpanjang yang BUKAN sel tahun, bukan nomor, dan bukan
    // sel tautan (teks tautan biasanya "📄 Download PDF").
    const teksTautan = new Set(tautan.map((t) => t.teks.toLowerCase()));
    let nama = null;
    let terpanjang = 0;
    for (const satu of sel) {
      const t = satu.teks.trim();
      if (!t) continue;
      if (t === tahunTeks) continue;
      if (/^\d{1,3}$/.test(t)) continue;           // kolom nomor
      if (teksTautan.has(t.toLowerCase())) continue; // kolom unduhan
      // Buang penanda ikon di awal ("📄 Download PDF" → "Download PDF")
      const bersih = t.replace(/^[^\p{L}\p{N}]+/u, '').trim();
      if (bersih.length > terpanjang) {
        terpanjang = bersih.length;
        nama = bersih;
      }
    }
    if (!nama) {
      // Cadangan: pakai nama berkas dari tautan pertama.
      nama = namaBerkasDariUrl(tautan[0].url) || 'Dokumen';
    }

    for (const t of tautan) {
      baris.push({
        tahun_teks: tahunTeks,
        tahun_mulai: tahunAngka(tahunTeks),
        nama_dokumen: nama.slice(0, 400),
        url_berkas: t.url.slice(0, 1000),
        nama_berkas: (namaBerkasDariUrl(t.url) || t.teks || null)?.slice(0, 400) || null,
      });
    }
  }

  return baris;
}

/**
 * Uraikan seluruh halaman: bagi per <h2> (judul bagian), lalu ambil tabel
 * pertama di tiap bagian. Kalau halaman tidak memakai <h2> + <table>,
 * jatuh ke mode "satu kategori": semua tautan berkas di halaman dianggap
 * satu kelompok dengan nama kategori dari <title>.
 *
 * @returns {Array<{kategori: string, baris: Array}>}
 */
function uraikanHalaman(html, urlHalaman) {
  const hasil = [];

  // Bagi berdasarkan <h2>. Bagian sebelum <h2> pertama diabaikan (itu header
  // halaman: judul berita, tanggal, gambar).
  const potongan = html.split(/<h2\b[^>]*>/i);

  if (potongan.length > 1) {
    for (let i = 1; i < potongan.length; i++) {
      const isi = potongan[i];
      const tutupJudul = isi.search(/<\/h2>/i);
      if (tutupJudul < 0) continue;
      const judul = teksBersih(isi.slice(0, tutupJudul));
      const sisa = isi.slice(tutupJudul);
      const tabel = sisa.match(/<table\b[\s\S]*?<\/table>/i);
      if (!tabel) continue;
      const baris = uraikanTabel(tabel[0], urlHalaman);
      if (baris.length) hasil.push({ kategori: judul || 'Tanpa judul', baris });
    }
  }

  if (hasil.length) return hasil;

  // ---- Mode cadangan: satu kategori, semua tabel di halaman ----
  const judulHalaman =
    teksBersih((html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '') ||
    (new URL(urlHalaman).hostname);

  const semua = [];
  const polaTabel = /<table\b[\s\S]*?<\/table>/gi;
  let t;
  while ((t = polaTabel.exec(html)) !== null) {
    semua.push(...uraikanTabel(t[0], urlHalaman));
  }

  if (!semua.length) {
    // Halaman tanpa <table>: ambil semua tautan berkas di mana pun.
    for (const satu of tautanDi(html)) {
      let absolut;
      try { absolut = new URL(satu.href, urlHalaman).href; } catch { continue; }
      if (!/^https?:/i.test(absolut) || !tampakBerkas(absolut)) continue;
      semua.push({
        tahun_teks: null,
        tahun_mulai: tahunAngka(satu.teks) || tahunAngka(absolut),
        nama_dokumen: (satu.teks || namaBerkasDariUrl(absolut) || 'Dokumen').slice(0, 400),
        url_berkas: absolut.slice(0, 1000),
        nama_berkas: (namaBerkasDariUrl(absolut) || null)?.slice(0, 400) || null,
      });
    }
  }

  if (semua.length) hasil.push({ kategori: judulHalaman.slice(0, 160), baris: semua });
  return hasil;
}

/**
 * Bersihkan judul kategori dari emoji/penanda di awal.
 * "📊 IKU (Indikator Kinerja Utama)" -> "IKU (Indikator Kinerja Utama)"
 */
function rapikanKategori(teks) {
  return String(teks || '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .trim()
    .slice(0, 160);
}

module.exports = {
  // pengambilan
  ambilHalaman,
  periksaAlamat,
  periksaDns,
  // penguraian
  uraikanHalaman,
  uraikanTabel,
  rapikanKategori,
  // utilitas
  teksBersih,
  tahunAngka,
  namaBerkasDariUrl,
  tampakBerkas,
  kunciDokumen,
  ipPribadi,
  MAKS_BYTE,
  BATAS_MS,
  EKSTENSI_BERKAS,
};
