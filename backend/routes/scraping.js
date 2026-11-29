// backend/routes/scraping.js
/**
 * MODUL SCRAPING WEB — Router
 * ===========================
 * Dipasang di server.js sebagai /api/scraping.
 *
 * Endpoint:
 *   GET    /sumber?                  daftar halaman yang dipantau
 *   POST   /sumber                   tambah halaman { nama, url }
 *   DELETE /sumber/:id               hapus halaman + seluruh dokumennya
 *   POST   /sumber/:id/tarik         jalankan scraping sekarang
 *   GET    /dokumen?sumber=&kategori=&tahun=&q=&page=&limit=
 *   GET    /kategori?sumber=         daftar kategori + jumlah dokumen
 *   GET    /pilihan?sumber=          daftar tahun + kategori untuk dropdown
 *   DELETE /dokumen?sumber=          kosongkan dokumen satu sumber
 *
 * DUA TINGKAT HAK AKSES:
 *   - Membaca (GET /sumber, /dokumen, /kategori, /pilihan): sesi sah apa pun.
 *   - Mengubah (POST/DELETE/tarik): harus peran admin (lihat hanyaAdmin).
 *
 * MENARIK halaman = operasi keluar jaringan, jadi sengaja dibatasi admin.
 */
const express = require('express');
const crypto = require('crypto');
const { keycloakAuth, hanyaAdmin, getUsername } = require('../middleware/keycloakAuth');
const scrap = require('../lib/scraping');
const db = require('../db');

const router = express.Router();

/** Batas jumlah halaman yang boleh dipantau, supaya tidak jadi alat nge-bot. */
const MAKS_SUMBER = 20;
/** Batas jumlah dokumen yang dikembalikan sekali tarik. */
const MAKS_DOKUMEN_SEKALI_TARIK = 5000;

// ---------------------------------------------------------------------------
// Utilitas
// ---------------------------------------------------------------------------

const angka = (v, bawaan, min, maks) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return bawaan;
  return Math.min(Math.max(Math.trunc(n), min), maks);
};

/** Normalisasi URL untuk disimpan: buang spasi & fragmen. */
function rapikanUrl(url) {
  const u = new URL(String(url).trim());
  u.hash = '';
  return u.href;
}

// ---------------------------------------------------------------------------
// GET /sumber — daftar halaman yang dipantau
// ---------------------------------------------------------------------------
router.get('/sumber', keycloakAuth, async (req, res, next) => {
  try {
    const [baris] = await db.query(
      `SELECT id, nama, url, aktif, terakhir_jalan, terakhir_status,
              terakhir_pesan, jumlah_dokumen, dibuat_oleh, dibuat_pada, diubah_pada
         FROM scraping_sumber
        ORDER BY aktif DESC, id ASC`
    );
    return res.json({ success: true, data: baris });
  } catch (e) {
    return next(e);
  }
});

// ---------------------------------------------------------------------------
// POST /sumber — tambah halaman
// ---------------------------------------------------------------------------
router.post('/sumber', keycloakAuth, hanyaAdmin, async (req, res, next) => {
  try {
    const nama = String(req.body?.nama || '').trim();
    const urlMasuk = String(req.body?.url || '').trim();

    if (!nama) {
      return res.status(400).json({ success: false, message: 'Nama sumber wajib diisi.' });
    }
    if (nama.length > 120) {
      return res.status(400).json({ success: false, message: 'Nama sumber maksimal 120 karakter.' });
    }

    const periksa = scrap.periksaAlamat(urlMasuk);
    if (!periksa.ok) {
      return res.status(400).json({ success: false, message: periksa.pesan });
    }

    let url;
    try {
      url = rapikanUrl(urlMasuk);
    } catch {
      return res.status(400).json({ success: false, message: 'Alamat tidak valid.' });
    }
    if (url.length > 500) {
      return res.status(400).json({ success: false, message: 'Alamat terlalu panjang (maksimal 500 karakter).' });
    }

    const [[{ jumlah }]] = await db.query('SELECT COUNT(*) AS jumlah FROM scraping_sumber');
    if (jumlah >= MAKS_SUMBER) {
      return res.status(400).json({
        success: false,
        message: `Maksimal ${MAKS_SUMBER} halaman sumber. Hapus salah satu lebih dulu.`,
      });
    }

    try {
      const [hasil] = await db.query(
        `INSERT INTO scraping_sumber (nama, url, dibuat_oleh, terakhir_status)
         VALUES (?, ?, ?, 'belum')`,
        [nama, url, getUsername(req.user) || null]
      );
      return res.status(201).json({
        success: true,
        message: 'Halaman ditambahkan. Jalankan "Tarik data" untuk mengambil dokumennya.',
        data: { id: hasil.insertId, nama, url },
      });
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ success: false, message: 'Alamat itu sudah ada di daftar.' });
      }
      throw e;
    }
  } catch (e) {
    return next(e);
  }
});

// ---------------------------------------------------------------------------
// DELETE /sumber/:id — hapus halaman (dokumennya ikut terhapus via FK CASCADE)
// ---------------------------------------------------------------------------
router.delete('/sumber/:id', keycloakAuth, hanyaAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: 'ID tidak valid.' });
    }
    const [hasil] = await db.query('DELETE FROM scraping_sumber WHERE id = ?', [id]);
    if (!hasil.affectedRows) {
      return res.status(404).json({ success: false, message: 'Halaman tidak ditemukan.' });
    }
    return res.json({ success: true, message: 'Halaman dan dokumennya dihapus.' });
  } catch (e) {
    return next(e);
  }
});

// ---------------------------------------------------------------------------
// POST /sumber/:id/tarik — jalankan scraping
// ---------------------------------------------------------------------------
router.post('/sumber/:id/tarik', keycloakAuth, hanyaAdmin, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, message: 'ID tidak valid.' });
  }

  try {
    const [cari] = await db.query('SELECT * FROM scraping_sumber WHERE id = ?', [id]);
    if (!cari.length) {
      return res.status(404).json({ success: false, message: 'Halaman tidak ditemukan.' });
    }
    const sumber = cari[0];

    // ---- 1. Ambil halaman ----
    let html;
    let urlAkhir = sumber.url;
    try {
      const hasil = await scrap.ambilHalaman(sumber.url);
      html = hasil.html;
      urlAkhir = hasil.urlAkhir || sumber.url;
    } catch (e) {
      await db.query(
        `UPDATE scraping_sumber
            SET terakhir_jalan = NOW(), terakhir_status = 'galat', terakhir_pesan = ?
          WHERE id = ?`,
        [String(e.message).slice(0, 2000), id]
      );
      return res.status(502).json({
        success: false,
        message: `Gagal menarik halaman: ${e.message}`,
        code: 'SCRAPING_GAGAL_AMBIL',
      });
    }

    // ---- 2. Uraikan ----
    let bagian;
    try {
      bagian = scrap.uraikanHalaman(html, urlAkhir);
    } catch (e) {
      await db.query(
        `UPDATE scraping_sumber
            SET terakhir_jalan = NOW(), terakhir_status = 'galat', terakhir_pesan = ?
          WHERE id = ?`,
        [`Gagal membaca isi halaman: ${e.message}`.slice(0, 2000), id]
      );
      return res.status(422).json({
        success: false,
        message: `Halaman terbaca tetapi isinya tidak dapat diurai: ${e.message}`,
        code: 'SCRAPING_GAGAL_URAI',
      });
    }

    const semua = [];
    for (const satu of bagian) {
      const kategori = scrap.rapikanKategori(satu.kategori) || 'Tanpa kategori';
      for (const b of satu.baris) {
        semua.push({ ...b, kategori });
      }
    }

    if (!semua.length) {
      await db.query(
        `UPDATE scraping_sumber
            SET terakhir_jalan = NOW(), terakhir_status = 'galat', terakhir_pesan = ?
          WHERE id = ?`,
        [
          'Tidak ada dokumen yang dikenali. Pastikan halaman memuat tabel berisi tautan berkas (PDF/Excel).',
          id,
        ]
      );
      return res.status(422).json({
        success: false,
        message:
          'Tidak ada dokumen yang dikenali di halaman itu. Halaman mungkin memuat daftar lewat JavaScript, atau tautan berkasnya tidak berakhiran .pdf/.xlsx.',
        code: 'SCRAPING_KOSONG',
      });
    }

    if (semua.length > MAKS_DOKUMEN_SEKALI_TARIK) {
      semua.length = MAKS_DOKUMEN_SEKALI_TARIK;
    }

    // ---- 3. Simpan dalam SATU transaksi (ganti seluruh isi sumber ini) ----
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('DELETE FROM scraping_dokumen WHERE sumber_id = ?', [id]);

      const nilai = semua.map((d) => [
        id,
        scrap.kunciDokumen(id, d.url_berkas),
        d.kategori,
        d.tahun_teks,
        d.tahun_mulai,
        d.nama_dokumen,
        d.url_berkas,
        d.nama_berkas,
      ]);

      // INSERT berkelompok supaya 43 baris (atau ribuan) tidak jadi ribuan round-trip.
      const PER_KELOMPOK = 200;
      for (let i = 0; i < nilai.length; i += PER_KELOMPOK) {
        const potong = nilai.slice(i, i + PER_KELOMPOK);
        await conn.query(
          `INSERT INTO scraping_dokumen
             (sumber_id, kunci, kategori, tahun_teks, tahun_mulai,
              nama_dokumen, url_berkas, nama_berkas)
           VALUES ?`,
          [potong]
        );
      }

      const ringkasKategori = [...new Set(semua.map((d) => d.kategori))];
      await conn.query(
        `UPDATE scraping_sumber
            SET terakhir_jalan = NOW(),
                terakhir_status = 'ok',
                terakhir_pesan = ?,
                jumlah_dokumen = ?
          WHERE id = ?`,
        [
          `${semua.length} dokumen dari ${ringkasKategori.length} kategori.`,
          semua.length,
          id,
        ]
      );

      await conn.commit();

      return res.json({
        success: true,
        message: `${semua.length} dokumen diperbarui dari ${ringkasKategori.length} kategori.`,
        data: {
          jumlah_dokumen: semua.length,
          jumlah_kategori: ringkasKategori.length,
          kategori: ringkasKategori,
          url: urlAkhir,
        },
      });
    } catch (e) {
      try { await conn.rollback(); } catch { /* diabaikan */ }
      throw e;
    } finally {
      conn.release();
    }
  } catch (e) {
    return next(e);
  }
});

// ---------------------------------------------------------------------------
// GET /kategori?sumber= — kategori + jumlahnya
// ---------------------------------------------------------------------------
router.get('/kategori', keycloakAuth, async (req, res, next) => {
  try {
    const sumber = Number(req.query.sumber) || null;
    const [baris] = await db.query(
      `SELECT kategori, COUNT(*) AS jumlah
         FROM scraping_dokumen
        ${sumber ? 'WHERE sumber_id = ?' : ''}
        GROUP BY kategori
        ORDER BY kategori ASC`,
      sumber ? [sumber] : []
    );
    // `data` = array nama kategori supaya pemanggil bisa langsung memakainya
    // untuk <option>. Hitungan per kategori ada di `rincian`.
    return res.json({
      success: true,
      data: baris.map((b) => b.kategori),
      rincian: baris.map((b) => ({ kategori: b.kategori, jumlah: Number(b.jumlah) || 0 })),
    });
  } catch (e) {
    return next(e);
  }
});

// ---------------------------------------------------------------------------
// GET /pilihan?sumber= — tahun + kategori untuk dropdown filter
// ---------------------------------------------------------------------------
router.get('/pilihan', keycloakAuth, async (req, res, next) => {
  try {
    const sumber = Number(req.query.sumber) || null;
    const where = sumber ? 'WHERE sumber_id = ?' : '';
    const param = sumber ? [sumber] : [];

    // Dua query dijalankan berurutan tetapi dikirim SEKALI, supaya dropdown
    // tahun & kategori terisi bersamaan (tidak berkedip).
    const [tahun] = await db.query(
      `SELECT DISTINCT tahun_mulai AS tahun
         FROM scraping_dokumen
        ${where ? where + ' AND' : 'WHERE'} tahun_mulai IS NOT NULL
        ORDER BY tahun DESC`,
      param
    );
    const [kategori] = await db.query(
      `SELECT DISTINCT kategori
         FROM scraping_dokumen
        ${where}
        ORDER BY kategori ASC`,
      param
    );
    const [sumberList] = await db.query(
      'SELECT id, nama FROM scraping_sumber ORDER BY aktif DESC, nama ASC'
    );

    return res.json({
      success: true,
      data: {
        tahun: tahun.map((t) => Number(t.tahun)),
        kategori: kategori.map((k) => k.kategori),
        sumber: sumberList,
      },
    });
  } catch (e) {
    return next(e);
  }
});

// ---------------------------------------------------------------------------
// GET /dokumen — daftar dokumen dengan filter + paginasi
// ---------------------------------------------------------------------------
router.get('/dokumen', keycloakAuth, async (req, res, next) => {
  try {
    const sumber = Number(req.query.sumber) || null;
    const kategori = String(req.query.kategori || '').trim();
    const tahun = Number(req.query.tahun) || null;
    const q = String(req.query.q || '').trim();
    const page = angka(req.query.page, 1, 1, 100000);
    const limit = angka(req.query.limit, 50, 1, 200);
    const urut = ['tahun', 'kategori', 'nama'].includes(String(req.query.urut))
      ? String(req.query.urut)
      : 'tahun';
    const arah = String(req.query.arah).toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    // Syarat dibangun dengan awalan alias `d.` supaya kueri hitung dan kueri
    // data memakai SATU string yang sama — tidak ada penulisan ulang teks.
    const syarat = [];
    const param = [];
    if (sumber) { syarat.push('d.sumber_id = ?'); param.push(sumber); }
    if (kategori) {
      // Kategori bisa dikirim penuh ("RAPK (Rencana Aksi …)") atau singkatannya
      // ("RAPK"). Cocokkan keduanya supaya pemanggil tidak perlu tahu format
      // penyimpanan — singkatan selalu menjadi awalan sebelum tanda kurung.
      syarat.push('(d.kategori = ? OR d.kategori LIKE ?)');
      param.push(kategori, `${kategori} (%`);
    }
    if (tahun) { syarat.push('d.tahun_mulai = ?'); param.push(tahun); }
    if (q) {
      syarat.push('(d.nama_dokumen LIKE ? OR d.nama_berkas LIKE ?)');
      param.push(`%${q}%`, `%${q}%`);
    }
    const where = syarat.length ? `WHERE ${syarat.join(' AND ')}` : '';

    const kolomUrut =
      urut === 'kategori' ? 'd.kategori' : urut === 'nama' ? 'd.nama_dokumen' : 'd.tahun_mulai';
    const urutanLanjutan =
      urut === 'tahun' ? ', d.kategori ASC, d.nama_dokumen ASC' : ', d.tahun_mulai DESC';

    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total
         FROM scraping_dokumen d
         JOIN scraping_sumber s ON s.id = d.sumber_id
        ${where}`,
      param
    );

    const [baris] = await db.query(
      `SELECT d.id, d.sumber_id, s.nama AS sumber_nama,
              d.kategori, d.tahun_teks, d.tahun_mulai,
              d.nama_dokumen, d.url_berkas, d.nama_berkas, d.diambil_pada
         FROM scraping_dokumen d
         JOIN scraping_sumber s ON s.id = d.sumber_id
        ${where}
        ORDER BY ${kolomUrut} ${arah}${urutanLanjutan}
        LIMIT ? OFFSET ?`,
      [...param, limit, (page - 1) * limit]
    );

    return res.json({
      success: true,
      data: {
        rows: baris,
        total,
        page,
        limit,
        total_halaman: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (e) {
    return next(e);
  }
});

// ---------------------------------------------------------------------------
// DELETE /dokumen?sumber= — kosongkan dokumen satu sumber
// ---------------------------------------------------------------------------
router.delete('/dokumen', keycloakAuth, hanyaAdmin, async (req, res, next) => {
  try {
    const sumber = Number(req.query.sumber);
    if (!Number.isInteger(sumber) || sumber <= 0) {
      return res.status(400).json({ success: false, message: 'Parameter sumber wajib diisi.' });
    }
    const [hasil] = await db.query('DELETE FROM scraping_dokumen WHERE sumber_id = ?', [sumber]);
    await db.query(
      `UPDATE scraping_sumber SET jumlah_dokumen = 0, terakhir_status = 'belum',
              terakhir_pesan = 'Dokumen dikosongkan manual.'
        WHERE id = ?`,
      [sumber]
    );
    return res.json({
      success: true,
      message: `${hasil.affectedRows} dokumen dikosongkan.`,
    });
  } catch (e) {
    return next(e);
  }
});

module.exports = router;
