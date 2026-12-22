// Veritabanı şema güncellemesi: database/compmarkt.sql içindeki "SURUM-2" bölümünü mevcut veritabanına uygular.
// Bölüm yalnızca ekleme yapar (CREATE TABLE IF NOT EXISTS, INSERT IGNORE); mevcut kullanıcılar, siparişler ve ürünler silinmez.
// Uygulama açılırken gerekiyorsa otomatik çalışır; elle çalıştırmak için: npm run db:guncelle
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../config');

const SQL_DOSYASI = path.join(__dirname, '..', 'database', 'compmarkt.sql');

function surumBolumu() {
  const sql = fs.readFileSync(SQL_DOSYASI, 'utf8');
  const bas = sql.indexOf('-- >>> SURUM-2');
  const son = sql.indexOf('-- <<< SURUM-2');
  if (bas < 0 || son < bas) throw new Error('compmarkt.sql içinde SURUM-2 bölümü bulunamadı.');
  return sql.slice(bas, son);
}

// Güncelleme gerekiyor mu? (sipariş tablosu ya da çevre birimi kategorileri yoksa)
async function guncellemeGerekli(db) {
  const [[t]] = await db.query(
    `SELECT COUNT(*) AS adet FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name IN ('siparisler', 'siparis_kalemleri', 'favoriler', 'iletisim_mesajlari', 'bulten_aboneleri')`);
  if (Number(t.adet) < 5) return true;
  const [[k]] = await db.query("SELECT COUNT(*) AS adet FROM kategoriler WHERE slug IN ('monitor', 'klavye', 'mouse', 'kulaklik')");
  return Number(k.adet) < 4;
}

async function semaGuncelle() {
  const baglanti = await mysql.createConnection({ ...config.db, charset: 'utf8mb4', multipleStatements: true });
  try {
    await baglanti.query("SET NAMES utf8mb4; SET time_zone = '+03:00';");
    await baglanti.query(surumBolumu());
  } finally {
    await baglanti.end();
  }
}

// Uygulama açılışında: gerekiyorsa güncelle, sonucu konsola yaz
async function gerekirseGuncelle(db) {
  if (!(await guncellemeGerekli(db))) return false;
  console.log('Veritabanı güncelleniyor (siparişler, favoriler, iletişim, çevre birimleri)...');
  await semaGuncelle();
  console.log('Veritabanı güncellendi. Mevcut veriler korundu.');
  return true;
}

module.exports = { semaGuncelle, gerekirseGuncelle, guncellemeGerekli };

// Komut satırından: npm run db:guncelle
if (require.main === module) {
  semaGuncelle()
    .then(() => { console.log('Veritabanı güncellendi (yalnızca eksik tablolar ve kayıtlar eklendi).'); })
    .catch(e => {
      console.error('[HATA] Güncelleme yapılamadı: ' + (e.code || '') + ' ' + e.message);
      if (e.code === 'ECONNREFUSED') console.error('XAMPP Control Panel\'den MySQL\'i başlatıp tekrar deneyin.');
      process.exitCode = 1;
    });
}
