// Ziyaretçi sayacı + online kullanıcı takibi
// - Her IP adresi en az 2 saatte bir ve her oturum günde bir kez "ziyaret" olarak sayılır (F5/gizli sekme manipülasyonu engeli).
// - Online listesi en fazla dakikada bir güncellenir; son 5 dakikada görülenler online kabul edilir.
const db = require('../db');
const { onbellegiSifirla } = require('../services/istatistik');

const IP_BEKLEME = 2 * 60 * 60 * 1000; // Aynı IP için 2 saatlik ziyaret sayımı bekleme süresi
const sonZiyaretIp = new Map();        // ip -> son sayılan ziyaret zamanı (ms)

setInterval(() => {
  const simdi = Date.now();
  for (const [ip, zaman] of sonZiyaretIp) if (simdi - zaman >= IP_BEKLEME) sonZiyaretIp.delete(ip);
}, 30 * 60 * 1000).unref();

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
    const simdi = Date.now();
    const hamIp = String(req.ip || req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
    const ip = hamIp === '::1' ? '127.0.0.1' : (hamIp || 'bilinmiyor');
    const bugun = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }); // YYYY-AA-GG
    const sonIp = sonZiyaretIp.get(ip) || 0;

    // Ziyaretçi sayacı: oturum bugün sayılmadıysa VE aynı IP'den son 2 saat içinde ziyaret sayılmadıysa artır
    if (s.ziyaretTarihi !== bugun && simdi - sonIp >= IP_BEKLEME) {
      await db.query('INSERT INTO ziyaretler (tarih, adet) VALUES (?, 1) ON DUPLICATE KEY UPDATE adet = adet + 1', [bugun]);
      s.ziyaretTarihi = bugun;
      sonZiyaretIp.set(ip, simdi);
      onbellegiSifirla();
    }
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
