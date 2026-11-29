// pages/setting/scraping.js
/**
 * HALAMAN: SETTING → SCRAPING WEB (di dalam dashboard ber-SSO)
 * -----------------------------------------------------------
 * Menarik daftar dokumen perencanaan kinerja (IKU/Renstra/POA/PK/RKT/RAPK) dari
 * halaman publik instansi lain, misalnya
 * https://palangkaraya.pom.go.id/berita/laporan-perencanaan-kinerja
 *
 * Yang disimpan hanya daftar + tautan berkas; PDF tidak diunduh ke server ini.
 * Menambah halaman, menarik data, dan menghapus WAJIB admin — ditegakkan di
 * backend (hanyaAdmin) dan di middleware /setting/*.
 *
 * Konvensi modul: logika + tampilan di components/setting/scraping/.
 */
import Head from 'next/head';
import DashboardLayout from '../../components/DashboardLayout';
import { BRAND } from '../../components/Brand';
import ScrapingContainer from '../../components/setting/scraping/Container';

export default function PengaturanScrapingPage() {
  return (
    <>
      <Head>
        <title>{`Setting — Scraping Web | ${BRAND.name}`}</title>
      </Head>

      <DashboardLayout pageTitle="Setting — Scraping Web">
        <ScrapingContainer />
      </DashboardLayout>
    </>
  );
}
