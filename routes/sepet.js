// Sepet işlemleri (oturumda tutulur) ve 3D sepet sayfası
const express = require('express');
const db = require('../db');
const { mesaj, geriAdres, guvenliDonus } = require('../utils/yardimci');
const { sepetNesnesi, sepetDetay, adetSinirla, AZAMI_ADET } = require('../services/sepet');
const { sepet3dVerisi, onerileriSec, TURLER, CEVRE_TURLERI } = require('../services/parcalar');

const router = express.Router();

function urunId(deger) {
  const id = Number.parseInt(deger, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

router.get('/sepet', async (req, res) => {
  const sepet = await sepetDetay(req);
  let oneriler = [];
  if (!sepet.kalemler.length) {
    [oneriler] = await db.query(
      `SELECT u.id, u.ad, u.slug, u.marka, u.fiyat, u.eski_fiyat, u.stok, u.resim, u.one_cikanlar,
              k.ad AS kategori_ad, k.slug AS kategori_slug, k.ikon
         FROM urunler u JOIN kategoriler k ON k.id = u.kategori_id
        WHERE u.aktif = 1 AND u.stok > 0 ORDER BY u.goruntulenme DESC LIMIT 4`);
  }
  res.render('sepet', { sayfaBasligi: 'Sepetim', sepet, oneriler, AZAMI_ADET });
});

router.post('/sepet/ekle', async (req, res) => {
  const id = urunId(req.body.urun_id);
  const donus = guvenliDonus(req.body.donus, geriAdres(req, '/sepet'));
  const [[urun]] = id ? await db.query('SELECT id, ad, stok FROM urunler WHERE id = ? AND aktif = 1', [id]) : [[null]];
  if (!urun) { mesaj(req, 'hata', 'Ürün bulunamadı.'); return res.redirect(donus); }
  if (urun.stok <= 0) { mesaj(req, 'hata', `"${urun.ad}" şu anda stokta yok.`); return res.redirect(donus); }

  const sepet = sepetNesnesi(req);
  const istenen = (Number(sepet[urun.id]) || 0) + Math.max(1, Number.parseInt(req.body.adet, 10) || 1);
  const yeni = adetSinirla(istenen, urun.stok);
  sepet[urun.id] = yeni;
  mesaj(req, 'basari', yeni < istenen
    ? `"${urun.ad}" için en fazla ${yeni} adet ekleyebilirsiniz.`
    : `"${urun.ad}" sepete eklendi.`);
  res.redirect(donus);
});

router.post('/sepet/guncelle', async (req, res) => {
  const id = urunId(req.body.urun_id);
  const sepet = sepetNesnesi(req);
  if (id && sepet[id] !== undefined) {
    const [[urun]] = await db.query('SELECT stok FROM urunler WHERE id = ?', [id]);
    const adet = adetSinirla(req.body.adet, urun ? urun.stok : 0);
    if (adet > 0) sepet[id] = adet; else delete sepet[id];
    mesaj(req, 'basari', adet > 0 ? 'Sepet güncellendi.' : 'Ürün sepetten çıkarıldı.');
  }
  res.redirect(guvenliDonus(req.body.donus, '/sepet'));
});

router.post('/sepet/sil', (req, res) => {
  const id = urunId(req.body.urun_id);
  const sepet = sepetNesnesi(req);
  if (id && sepet[id] !== undefined) {
    delete sepet[id];
    mesaj(req, 'basari', 'Ürün sepetten çıkarıldı.');
  }
  res.redirect(guvenliDonus(req.body.donus, '/sepet'));
});

router.post('/sepet/bosalt', (req, res) => {
  req.session.sepet = {};
  mesaj(req, 'basari', 'Sepetiniz boşaltıldı.');
  res.redirect('/sepet');
});

// ---------- 3D sepet ----------
// Eksik parçalar için sepetteki parçalarla uyumlu öneriler (soket, bellek tipi, güç)
async function uyumluOneriler(veri, cevre = false) {
  const [adaylar] = await db.query(
    `SELECT u.id, u.ad, u.slug, u.marka, u.fiyat, u.stok, u.resim, u.one_cikanlar, u.ozellikler,
            k.parca_turu, k.ad AS kategori_ad, k.slug AS kategori_slug, k.ikon
       FROM urunler u JOIN kategoriler k ON k.id = u.kategori_id
      WHERE u.aktif = 1 AND u.stok > 0
      ORDER BY u.goruntulenme DESC, u.fiyat ASC`);
  return onerileriSec(veri.parcalar, adaylar, { cevre });
}

router.get('/sepet/3d', async (req, res) => {
  const sepet = await sepetDetay(req);
  const veri = sepet3dVerisi(sepet.kalemler);
  res.render('sepet-3d', {
    sayfaBasligi: '3D Sepet',
    sayfaAciklamasi: 'Sepetinizdeki PC parçalarını sanal kasada 3D olarak görün.',
    sepet, veri, TURLER, CEVRE_TURLERI,
    oneriler: await uyumluOneriler(veri),
    cevreOneriler: await uyumluOneriler(veri, true)
  });
});

// Eksik parçaların hepsini uyumlu önerilerle sepete ekler
// cevre=1 gelirse eksik çevre birimleri (monitör, klavye, mouse, kulaklık) eklenir
router.post('/sepet/3d/tamamla', async (req, res) => {
  const cevre = req.body.cevre === '1';
  const sepet = await sepetDetay(req);
  const oneriler = await uyumluOneriler(sepet3dVerisi(sepet.kalemler), cevre);
  const sepetObj = sepetNesnesi(req);
  for (const o of oneriler) sepetObj[o.id] = adetSinirla((Number(sepetObj[o.id]) || 0) + 1, o.stok);
  mesaj(req, oneriler.length ? 'basari' : 'uyari', oneriler.length
    ? (cevre ? `${oneriler.length} çevre birimi sepete eklendi, masan tamamlandı.` : `${oneriler.length} uyumlu parça sepete eklendi, sistemin tamamlandı.`)
    : (cevre ? 'Masanda eksik çevre birimi yok.' : 'Sisteminde eksik parça yok.'));
  res.redirect('/sepet/3d');
});

module.exports = router;
