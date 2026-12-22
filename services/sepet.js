// Oturumda tutulan sepet: req.session.sepet = { urunId: adet }
const db = require('../db');
const config = require('../config');

const AZAMI_ADET = 10;

function sepetNesnesi(req) {
  if (!req.session.sepet || typeof req.session.sepet !== 'object') req.session.sepet = {};
  return req.session.sepet;
}

function adetSinirla(adet, stok) {
  const n = Math.floor(Number(adet) || 0);
  return Math.max(0, Math.min(n, AZAMI_ADET, Math.max(0, stok)));
}

async function sepetDetay(req) {
  const sepet = req.session.sepet || {};
  const idler = Object.keys(sepet).map(Number).filter(n => Number.isInteger(n) && n > 0);
  const bos = { kalemler: [], adet: 0, araToplam: 0, kargo: 0, toplam: 0, kalanUcretsiz: config.ucretsizKargoLimiti };
  if (!idler.length) return bos;

  const [satirlar] = await db.query(
    `SELECT u.id, u.ad, u.slug, u.marka, u.fiyat, u.eski_fiyat, u.stok, u.resim, u.one_cikanlar, u.ozellikler,
            k.ad AS kategori_ad, k.slug AS kategori_slug, k.ikon, k.parca_turu, k.sira AS kategori_sira
       FROM urunler u JOIN kategoriler k ON k.id = u.kategori_id
      WHERE u.id IN (?) AND u.aktif = 1
      ORDER BY k.sira, u.ad`, [idler]);

  // Silinmiş/pasif ürünleri sepetten temizle
  const mevcut = new Set(satirlar.map(s => String(s.id)));
  for (const id of Object.keys(sepet)) if (!mevcut.has(id)) delete sepet[id];

  const kalemler = satirlar.map(s => {
    const adet = Math.max(1, Math.min(Number(sepet[s.id]) || 1, AZAMI_ADET));
    return { ...s, adet, satirToplam: Math.round(s.fiyat * adet * 100) / 100 };
  });
  const araToplam = Math.round(kalemler.reduce((t, k) => t + k.satirToplam, 0) * 100) / 100;
  const kargo = araToplam >= config.ucretsizKargoLimiti ? 0 : config.kargoUcreti;
  return {
    kalemler,
    adet: kalemler.reduce((t, k) => t + k.adet, 0),
    araToplam,
    kargo,
    toplam: Math.round((araToplam + kargo) * 100) / 100,
    kalanUcretsiz: Math.max(0, config.ucretsizKargoLimiti - araToplam)
  };
}

module.exports = { sepetNesnesi, sepetDetay, adetSinirla, AZAMI_ADET };
