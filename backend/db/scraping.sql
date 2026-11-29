-- backend/db/scraping.sql
-- ============================================================================
-- MODUL SCRAPING WEB (Setting -> Scraping Web)
-- ----------------------------------------------------------------------------
-- Menarik daftar dokumen dari halaman publik milik instansi lain
-- (mis. https://palangkaraya.pom.go.id/berita/laporan-perencanaan-kinerja)
-- lalu menyimpannya sebagai baris terstruktur: kategori, tahun, nama dokumen,
-- dan tautan berkas. Berkasnya TIDAK diunduh ke server ini; yang disimpan
-- hanya tautan + nama berkas, karena berkas resmi tetap berada di domain
-- sumbernya.
--
-- Dua tabel:
--   scraping_sumber  = halaman yang dipantau (satu baris per alamat)
--   scraping_dokumen = hasil tarikan per halaman
--
-- Semua DDL idempoten (CREATE TABLE IF NOT EXISTS) supaya aman diulang setiap
-- backend start lewat backend/scripts/apply-schema.js.
-- ============================================================================

CREATE TABLE IF NOT EXISTS `scraping_sumber` (
  `id`            INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  `nama`          VARCHAR(120)    NOT NULL COMMENT 'Nama yang ditampilkan di daftar',
  `url`           VARCHAR(500)    NOT NULL COMMENT 'Alamat halaman yang ditarik',
  `aktif`         TINYINT(1)      NOT NULL DEFAULT 1,
  `pola_baris`    VARCHAR(255)    NULL     COMMENT 'Catatan tipe halaman, lihat lib/scraping.js',
  `terakhir_jalan` DATETIME       NULL,
  `terakhir_status` VARCHAR(20)   NULL     COMMENT 'ok | galat | belum',
  `terakhir_pesan` TEXT           NULL,
  `jumlah_dokumen` INT UNSIGNED   NOT NULL DEFAULT 0,
  `dibuat_oleh`   VARCHAR(120)    NULL,
  `dibuat_pada`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `diubah_pada`   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_scraping_url` (`url`(191))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `scraping_dokumen` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sumber_id`     INT UNSIGNED    NOT NULL,
  `kunci`         CHAR(64)        NOT NULL COMMENT 'SHA-256 sumber_id|url_berkas untuk UPSERT idempoten',
  `kategori`      VARCHAR(160)    NOT NULL COMMENT 'Judul bagian di halaman sumber, mis. IKU / Renstra / PK',
  `tahun_teks`    VARCHAR(24)     NULL     COMMENT 'Apa adanya dari halaman, mis. 2025-2029',
  `tahun_mulai`   SMALLINT        NULL     COMMENT 'Angka tahun pertama, diturunkan dari tahun_teks',
  `nama_dokumen`  VARCHAR(400)    NOT NULL,
  `url_berkas`    VARCHAR(1000)   NOT NULL,
  `nama_berkas`   VARCHAR(400)    NULL     COMMENT 'Nama berkas dari tautan (sudah di-decode)',
  `ukuran_berkas` BIGINT UNSIGNED NULL     COMMENT 'Diisi hanya bila sumber menyebutkannya',
  `diambil_pada`  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_scraping_kunci` (`kunci`),
  KEY `ix_scraping_sumber` (`sumber_id`),
  KEY `ix_scraping_tahun` (`tahun_mulai`),
  KEY `ix_scraping_kategori` (`kategori`),
  CONSTRAINT `fk_scraping_sumber` FOREIGN KEY (`sumber_id`)
    REFERENCES `scraping_sumber` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
