// Veritabanını kurar: database/compmarkt.sql dosyasını MySQL / MariaDB'ye yükler.
// Tabloları SIFIRLAR ve örnek verileri (ürünler, kategoriler, kullanıcılar, haberler, galeri, sorular) yeniden ekler.
// Kullanım: npm run db   (XAMPP Control Panel'de MySQL "Running" olmalı)
// Farklı bağlantı ayarları ortam değişkenleriyle verilebilir: DB_HOST, DB_PORT, DB_USER, DB_PASS, DB_NAME
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../config');

(async () => {
  const { host, port, user, password, database } = config.db;
  if (!/^[A-Za-z0-9_]+$/.test(database)) {
    console.error(`Geçersiz veritabanı adı: "${database}" (yalnızca harf, rakam ve _ kullanın).`);
    process.exit(1);
  }

  // SQL dosyası "compmarkt" adını kullanır; DB_NAME verilmişse o ada kurulur
  const sql = fs.readFileSync(path.join(__dirname, '..', 'database', 'compmarkt.sql'), 'utf8')
    .replace(/^CREATE DATABASE IF NOT EXISTS compmarkt /m, `CREATE DATABASE IF NOT EXISTS \`${database}\` `)
    .replace(/^USE compmarkt;/m, `USE \`${database}\`;`);

  let baglanti;
  try {
    baglanti = await mysql.createConnection({ host, port, user, password, charset: 'utf8mb4', multipleStatements: true });
  } catch (e) {
    console.error(`\n[HATA] MySQL'e bağlanılamadı (${user}@${host}:${port}) -> ${e.code || e.message}`);
    if (e.code === 'ECONNREFUSED') console.error('XAMPP Control Panel\'i açıp MySQL satırında "Start" düğmesine basın, sonra komutu tekrar çalıştırın.');
    if (e.code === 'ER_ACCESS_DENIED_ERROR') console.error('MySQL kullanıcı adı / şifresi hatalı. PowerShell\'de örnek: $env:DB_PASS="sifreniz"; npm run db');
    process.exit(1);
  }

  try {
    console.log(`"${database}" veritabanı kuruluyor (varsa mevcut tablolar sıfırlanır)...`);
    const baslangic = Date.now();
    await baglanti.query(sql);
    const [[s]] = await baglanti.query(
      `SELECT (SELECT COUNT(*) FROM kategoriler) AS kategori, (SELECT COUNT(*) FROM urunler) AS urun,
              (SELECT COUNT(*) FROM urun_resimleri) AS ek_gorsel, (SELECT COUNT(*) FROM kullanicilar) AS kullanici,
              (SELECT COUNT(*) FROM haberler) AS haber, (SELECT COUNT(*) FROM galeri) AS galeri,
              (SELECT COUNT(*) FROM sorular) AS soru`);
    console.log(`Tamamlandı (${((Date.now() - baslangic) / 1000).toFixed(1)} sn):`);
    console.log(`  ${s.kategori} kategori, ${s.urun} ürün (${s.ek_gorsel} ek görsel), ${s.kullanici} kullanıcı, ${s.haber} haber, ${s.galeri} galeri görseli, ${s.soru} soru`);
    console.log('\nTest hesapları:');
    console.log('  Yönetici : admin@compmarkt.com / admin123');
    console.log('  Müşteri  : musteri@compmarkt.com / 123456');
    console.log('\nSiteyi başlatmak için: npm start  ->  ' + config.siteUrl);
  } catch (e) {
    console.error('\n[HATA] SQL yüklenirken sorun oluştu: ' + e.message);
    process.exitCode = 1;
  } finally {
    await baglanti.end();
  }
})();
