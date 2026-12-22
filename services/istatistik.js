// Ziyaretçi sayacı ve online kullanıcı sayısı (kısa süreli önbellekli)
const db = require('../db');
const config = require('../config');

let onbellek = { zaman: 0, veri: null };

async function istatistik() {
  if (onbellek.veri && Date.now() - onbellek.zaman < 5000) return onbellek.veri;
  const [[s]] = await db.query(
    `SELECT COALESCE((SELECT SUM(adet) FROM ziyaretler), 0) AS toplam,
            COALESCE((SELECT adet FROM ziyaretler WHERE tarih = CURDATE()), 0) AS bugun,
            (SELECT COUNT(*) FROM online_kullanicilar WHERE son_gorulme >= NOW() - INTERVAL ? MINUTE) AS online,
            (SELECT COUNT(*) FROM online_kullanicilar WHERE kullanici_id IS NOT NULL AND son_gorulme >= NOW() - INTERVAL ? MINUTE) AS onlineUye`,
    [config.onlineDakika, config.onlineDakika]);
  const veri = {
    toplam: Number(s.toplam),
    bugun: Number(s.bugun),
    online: Math.max(1, Number(s.online)), // sayfayı gören kişi en az 1'dir
    onlineUye: Number(s.onlineUye)
  };
  onbellek = { zaman: Date.now(), veri };
  return veri;
}

function onbellegiSifirla() { onbellek = { zaman: 0, veri: null }; }

module.exports = { istatistik, onbellegiSifirla };
