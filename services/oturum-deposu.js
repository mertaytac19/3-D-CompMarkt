// express-session için MySQL oturum deposu.
// Oturumlar (giriş bilgisi, sepet, bildirimler) "oturumlar" tablosunda tutulur:
// sunucu yeniden başlasa da kullanıcılar çıkış yapmış sayılmaz, sepetler kaybolmaz.
// Mevcut mysql2 bağlantı havuzunu (db.js) kullanır, ek paket gerektirmez.
const session = require('express-session');

const VARSAYILAN_OMUR_SN = 24 * 60 * 60; // çerezde süre yoksa 1 gün

// database/compmarkt.sql içindeki tanımla aynı. Tablo yoksa (eski kurulum) uygulama açılırken oluşturulur.
const TABLO_SQL = `CREATE TABLE IF NOT EXISTS oturumlar (
  oturum_id VARCHAR(128) NOT NULL PRIMARY KEY,
  veri MEDIUMTEXT NOT NULL,
  bitis INT UNSIGNED NOT NULL,
  KEY idx_bitis (bitis)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin`;

// Oturumun biteceği an, Unix zamanı (saniye). Saat dilimi ayarlarından etkilenmez.
function bitisZamani(oturum) {
  const ms = oturum && oturum.cookie && oturum.cookie.expires ? new Date(oturum.cookie.expires).getTime() : NaN;
  return Math.floor((Number.isFinite(ms) ? ms : Date.now() + VARSAYILAN_OMUR_SN * 1000) / 1000);
}

class MysqlOturumDeposu extends session.Store {
  constructor(db, { temizlemeDakika = 15 } = {}) {
    super();
    this.db = db;
    this.hazir = null;
    this.tabloHazir().catch(e => console.error('[oturum] tablo hazırlanamadı:', e.message));
    // Süresi dolmuş oturumları arada bir sil (unref: sunucunun kapanmasını engellemez)
    setInterval(() => this.temizle().catch(() => {}), temizlemeDakika * 60 * 1000).unref();
  }

  // Tablo bir kez hazırlanır; MySQL o an kapalıysa sonraki istekte yeniden denenir
  tabloHazir() {
    if (!this.hazir) this.hazir = this.db.query(TABLO_SQL).catch(e => { this.hazir = null; throw e; });
    return this.hazir;
  }

  // Promise tabanlı işi express-session'ın beklediği hata-önce geri çağrıya bağlar
  calistir(is, geriCagri) {
    this.tabloHazir().then(is).then(
      sonuc => geriCagri && geriCagri(null, sonuc),
      hata => geriCagri && geriCagri(hata));
  }

  get(sid, geriCagri) {
    this.calistir(async () => {
      const [[satir]] = await this.db.query(
        'SELECT veri FROM oturumlar WHERE oturum_id = ? AND bitis > UNIX_TIMESTAMP()', [sid]);
      if (!satir) return null;
      try { return JSON.parse(satir.veri); } catch { return null; } // bozuk kayıt: yeni oturum açılır
    }, geriCagri);
  }

  set(sid, oturum, geriCagri) {
    this.calistir(async () => {
      await this.db.query(
        `INSERT INTO oturumlar (oturum_id, veri, bitis) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE veri = VALUES(veri), bitis = VALUES(bitis)`,
        [sid, JSON.stringify(oturum), bitisZamani(oturum)]);
    }, geriCagri);
  }

  // Oturum verisi değişmediğinde yalnızca bitiş süresini yeniler
  touch(sid, oturum, geriCagri) {
    this.calistir(async () => {
      await this.db.query('UPDATE oturumlar SET bitis = ? WHERE oturum_id = ?', [bitisZamani(oturum), sid]);
    }, geriCagri);
  }

  destroy(sid, geriCagri) {
    this.calistir(async () => {
      await this.db.query('DELETE FROM oturumlar WHERE oturum_id = ?', [sid]);
    }, geriCagri);
  }

  async temizle() {
    await this.tabloHazir();
    await this.db.query('DELETE FROM oturumlar WHERE bitis <= UNIX_TIMESTAMP()');
  }
}

module.exports = MysqlOturumDeposu;
