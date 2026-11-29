// pages/dokumen-pk-rapk/index.js
/**
 * HALAMAN PUBLIK — Dokumen PK dan RAPK
 * ------------------------------------
 * Halaman tipis: <Head> + container.
 *   pages/dokumen-pk-rapk/index.js           -> halaman (berkas ini)
 *   components/dokumen-pk-rapk/Container.js  -> logika + tampilan
 *   components/dokumen-pk-rapk/helper.js     -> formatter + label kategori
 *
 * Hanya menampilkan DUA kategori: PK dan RAPK. Datanya berasal dari modul
 * Setting -> Scraping Web (backend menarik daftar dokumen dari halaman publik
 * instansi lain). Penyaringan kategori ditegakkan di backend melalui
 * /api/publik/kinerja/dokumen-pk-rapk, jadi IKU/Renstra/RKT/POA yang mungkin
 * ikut tertarik tidak pernah tampil di sini.
 */
import Head from 'next/head';
import DokumenPkRapkContainer from '../../components/dokumen-pk-rapk/Container';
import { BRAND } from '../../components/Brand';

const JUDUL = 'Dokumen PK dan RAPK | Balai Besar POM di Palangka Raya';
const DESKRIPSI =
  'Perjanjian Kinerja (PK) dan Rencana Aksi Perjanjian Kinerja (RAPK) Balai Besar POM di Palangka Raya.';

export default function HalamanDokumenPkRapk() {
  return (
    <>
      <Head>
        <title>{`${BRAND.name} — ${JUDUL}`}</title>
        <meta name="description" content={DESKRIPSI} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <DokumenPkRapkContainer />
    </>
  );
}
