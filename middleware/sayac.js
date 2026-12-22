// Ziyaretçi sayacı + online kullanıcı takibi
// - Her oturum günde bir kez "ziyaret" olarak sayılır.
// - Online listesi en fazla dakikada bir güncellenir; son 5 dakikada görülenler online kabul edilir.
const db = require('../db');
const { onbellegiSifirla } = require('../services/istatistik');

// Yalnızca tarayıcıda açılan sayfalar sayılır. Dosya istekleri (favicon.ico, robots.txt, sitemap.xml),
// tarayıcının arka plan istekleri (/.well-known/...) ve HTML istemeyen araçlar/botlar sayaca ve online listesine girmez.
const sayfaIstegi = req => req.method === 'GET'
  && !req.path.startsWith('/.well-known/')
  && !/\.[a-z0-9]+$/i.test(req.path)
  && (req.get('accept') || '').includes('text/html');

module.exports = async function sayac(req, res, next) {
  if (!sayfaIstegi(req)) return next();
  try {
    const s = req.session;
    const bugun = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }); // YYYY-AA-GG
    if (s.ziyaretTarihi !== bugun) {
      await db.query('INSERT INTO ziyaretler (tarih, adet) VALUES (?, 1) ON DUPLICATE KEY UPDATE adet = adet + 1', [bugun]);
      s.ziyaretTarihi = bugun;
      onbellegiSifirla();
    }
    const simdi = Date.now();
    if (!s.sonGorulme || simdi - s.sonGorulme > 60 * 1000) {
      await db.query(
        'REPLACE INTO online_kullanicilar (oturum_id, kullanici_id, son_gorulme) VALUES (?, ?, NOW())',
        [req.sessionID, s.kullanici ? s.kullanici.id : null]);
      if (!s.sonGorulme) onbellegiSifirla();
      s.sonGorulme = simdi;
      if (Math.random() < 0.05) await db.query('DELETE FROM online_kullanicilar WHERE son_gorulme < NOW() - INTERVAL 1 DAY');
    }
  } catch (e) {
    console.error('[sayac]', e.message);
  }
  next();
};
