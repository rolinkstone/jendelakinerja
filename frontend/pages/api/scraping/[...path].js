// pages/api/scraping/[...path].js
/**
 * PROXY BACKEND — /api/scraping/*
 * -------------------------------
 * Halaman Setting → Scraping Web memakai proxy ini supaya token Keycloak tidak
 * pernah sampai ke browser (sama seperti proxy modul lain).
 *
 * Bedanya dengan modul biasa: endpoint di sini MENGELUARKAN permintaan ke
 * internet (menarik halaman instansi lain). Karena itu:
 *   - SEMUA permintaan wajib sesi (tidak ada pengecualian publik).
 *   - Penjagaan peran (admin) ditegakkan di backend lewat hanyaAdmin; proxy ini
 *     hanya meneruskan.
 *
 * WAJIB `cache: 'no-store'` — tanpa itu Next menyimpan hasil fetch dan daftar
 * dokumen tidak berubah setelah "Tarik data" (lihat catatan modul lain).
 */
import { ambilToken } from '../../../utils/authCookies';
import { BACKEND } from '../../../utils/backendUrl';
import { balasKosong } from '../../../utils/balasBackend';

export const config = { api: { bodyParser: false } };

const bacaBody = async (req) => {
  const potongan = [];
  for await (const bagian of req) potongan.push(bagian);
  return potongan.length ? Buffer.concat(potongan) : null;
};

export default async function handler(req, res) {
  const bagian = [].concat(req.query.path || []).join('/');

  const token = await ambilToken(req);
  if (!token || !token.accessToken) {
    return res.status(401).json({
      success: false,
      message: 'Sesi tidak ditemukan. Silakan login ulang.',
    });
  }

  // Teruskan query asli apa adanya (filter tahun/kategori/q/page/limit).
  const indeksQuery = req.url.indexOf('?');
  const query = indeksQuery >= 0 ? req.url.slice(indeksQuery) : '';
  const url = `${BACKEND}/scraping/${bagian}${query}`;

  try {
    const opsi = { method: req.method, headers: {} };

    if (!['GET', 'HEAD'].includes(req.method)) {
      const body = await bacaBody(req);
      if (body) {
        opsi.body = body;
        if (req.headers['content-type']) {
          opsi.headers['content-type'] = req.headers['content-type'];
        }
      }
    }

    opsi.headers.authorization = `Bearer ${token.accessToken}`;

    // Menarik satu halaman bisa memakan beberapa detik (sisi backend 20 detik).
    // Beri kelonggaran lebih supaya proxy tidak memutus lebih dulu.
    const jawaban = await fetch(url, {
      ...opsi,
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
    });
    const teks = await jawaban.text();

    if (req.method !== 'HEAD' && !teks.trim()) return balasKosong(res, jawaban, url);

    res.status(jawaban.status);
    res.setHeader('content-type', jawaban.headers.get('content-type') || 'application/json');
    return res.send(teks);
  } catch (e) {
    const habisWaktu = e.name === 'TimeoutError' || e.name === 'AbortError';
    return res.status(habisWaktu ? 504 : 502).json({
      success: false,
      message: habisWaktu
        ? 'Halaman sumber tidak menjawab dalam batas waktu. Coba lagi beberapa saat.'
        : `Gagal menghubungi backend (${BACKEND}): ${e.message}`,
    });
  }
}
