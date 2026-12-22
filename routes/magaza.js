// Mağaza sayfaları: ana sayfa, kategori, ürün, fırsatlar, arama
const express = require('express');
const db = require('../db');
const { jsonDizi, mesaj } = require('../utils/yardimci');
const { girisGerekli } = require('../middleware/yetki');

const router = express.Router();

const ALANLAR = `u.id, u.ad, u.slug, u.marka, u.fiyat, u.eski_fiyat, u.stok, u.resim, u.kisa_aciklama, u.one_cikanlar,
                 k.ad AS kategori_ad, k.slug AS kategori_slug, k.ikon, k.parca_turu`;
const KAYNAK = 'FROM urunler u JOIN kategoriler k ON k.id = u.kategori_id';

const SIRALAMALAR = {
  onerilen: { ad: 'Önerilen', sql: 'u.goruntulenme DESC, u.id ASC' },
  'fiyat-artan': { ad: 'Fiyat (düşükten yükseğe)', sql: 'u.fiyat ASC' },
  'fiyat-azalan': { ad: 'Fiyat (yüksekten düşüğe)', sql: 'u.fiyat DESC' },
  indirim: { ad: 'İndirim oranı', sql: '(COALESCE(u.eski_fiyat, u.fiyat) - u.fiyat) / COALESCE(u.eski_fiyat, u.fiyat) DESC, u.fiyat ASC' },
  yeni: { ad: 'En yeniler', sql: 'u.olusturma DESC, u.id DESC' },
  ad: { ad: 'Ürün adı (A-Z)', sql: 'u.ad ASC' }
};

async function vitrinUrunu(tur, tercihSlug) {
  const [r] = await db.query(
    `SELECT ${ALANLAR} ${KAYNAK} WHERE u.aktif = 1 AND k.parca_turu = ? ORDER BY (u.slug = ?) DESC, u.fiyat DESC LIMIT 1`,
    [tur, tercihSlug]);
  return r[0] || null;
}

// ---------- Ana sayfa ----------
router.get('/', async (req, res) => {
  const [firsatlar] = await db.query(
    `SELECT ${ALANLAR} ${KAYNAK} WHERE u.aktif = 1 AND u.eski_fiyat > u.fiyat
      ORDER BY (u.eski_fiyat - u.fiyat) / u.eski_fiyat DESC LIMIT 12`);
  const [oneCikanlar] = await db.query(
    `SELECT ${ALANLAR} ${KAYNAK} WHERE u.aktif = 1 AND u.stok > 0 ORDER BY u.goruntulenme DESC, u.fiyat DESC LIMIT 8`);
  const [kategoriVitrini] = await db.query(
    `SELECT k.id, k.ad, k.slug, k.ikon, k.aciklama,
            (SELECT u.resim FROM urunler u WHERE u.kategori_id = k.id AND u.aktif = 1 ORDER BY u.fiyat DESC LIMIT 1) AS resim,
            (SELECT COUNT(*) FROM urunler u WHERE u.kategori_id = k.id AND u.aktif = 1) AS urun_sayisi,
            (SELECT MIN(u.fiyat) FROM urunler u WHERE u.kategori_id = k.id AND u.aktif = 1) AS min_fiyat
       FROM kategoriler k ORDER BY k.sira, k.ad`);
  const [haberler] = await db.query(
    'SELECT id, baslik, slug, ozet, resim, olusturma FROM haberler WHERE yayinda = 1 ORDER BY olusturma DESC LIMIT 3');
  const [markalar] = await db.query(
    'SELECT marka, COUNT(*) AS adet FROM urunler WHERE aktif = 1 GROUP BY marka ORDER BY adet DESC, marka');

  const banner = {
    gpu: await vitrinUrunu('gpu', 'msi-geforce-rtx-5070-ti-16g-ventus-3x-oc-ekran-karti'),
    cpu: await vitrinUrunu('cpu', 'amd-ryzen-7-7800x3d-4-2-ghz-am5-islemci'),
    kasa: await vitrinUrunu('kasa', 'nzxt-h9-flow-rgb-2025-beyaz-mid-tower-kasa')
  };

  res.render('index', {
    sayfaAciklamasi: 'CompMarkt: ekran kartı, işlemci, anakart, RAM, SSD, güç kaynağı, kasa ve soğutucu. PC bileşenlerinde uygun fiyat ve hızlı teslimat.',
    firsatlar, oneCikanlar, kategoriVitrini, haberler, markalar, banner
  });
});

// ---------- Kategori ----------
router.get('/kategori/:slug', async (req, res, next) => {
  const [[kategori]] = await db.query('SELECT * FROM kategoriler WHERE slug = ?', [req.params.slug]);
  if (!kategori) return next();

  const q = req.query;
  const secilenMarkalar = [].concat(q.marka || []).map(String).filter(Boolean).slice(0, 30);
  const min = q.min !== undefined && q.min !== '' && !isNaN(q.min) ? Number(q.min) : null;
  const max = q.max !== undefined && q.max !== '' && !isNaN(q.max) ? Number(q.max) : null;
  const stokta = q.stokta === '1';
  const indirimli = q.indirimli === '1';
  const sirala = SIRALAMALAR[q.sirala] ? q.sirala : 'onerilen';

  const kosullar = ['u.aktif = 1', 'u.kategori_id = ?'];
  const parametreler = [kategori.id];
  if (secilenMarkalar.length) { kosullar.push('u.marka IN (?)'); parametreler.push(secilenMarkalar); }
  if (min !== null) { kosullar.push('u.fiyat >= ?'); parametreler.push(min); }
  if (max !== null) { kosullar.push('u.fiyat <= ?'); parametreler.push(max); }
  if (stokta) kosullar.push('u.stok > 0');
  if (indirimli) kosullar.push('u.eski_fiyat > u.fiyat');

  const [urunler] = await db.query(
    `SELECT ${ALANLAR} ${KAYNAK} WHERE ${kosullar.join(' AND ')} ORDER BY ${SIRALAMALAR[sirala].sql}`, parametreler);
  const [markalar] = await db.query(
    'SELECT marka, COUNT(*) AS adet FROM urunler WHERE aktif = 1 AND kategori_id = ? GROUP BY marka ORDER BY marka', [kategori.id]);
  const [[aralik]] = await db.query(
    'SELECT MIN(fiyat) AS enDusuk, MAX(fiyat) AS enYuksek, COUNT(*) AS toplam FROM urunler WHERE aktif = 1 AND kategori_id = ?', [kategori.id]);

  res.render('kategori', {
    sayfaBasligi: kategori.ad,
    sayfaAciklamasi: `${kategori.ad} modelleri ve fiyatları. ${kategori.aciklama || ''}`,
    kategori, urunler, markalar, aralik, SIRALAMALAR,
    filtre: { markalar: secilenMarkalar, min, max, stokta, indirimli, sirala },
    filtreVar: secilenMarkalar.length || min !== null || max !== null || stokta || indirimli
  });
});

// ---------- Ürün detayı ----------
router.get('/urun/:slug', async (req, res, next) => {
  const [[urun]] = await db.query(
    `SELECT u.*, k.ad AS kategori_ad, k.slug AS kategori_slug, k.ikon, k.parca_turu ${KAYNAK} WHERE u.slug = ? AND u.aktif = 1`,
    [req.params.slug]);
  if (!urun) return next();

  db.query('UPDATE urunler SET goruntulenme = goruntulenme + 1 WHERE id = ?', [urun.id]).catch(() => {});
  const [resimler] = await db.query('SELECT dosya FROM urun_resimleri WHERE urun_id = ? ORDER BY sira, id', [urun.id]);
  const [sorular] = await db.query(
    `SELECT s.id, s.soru, s.cevap, s.olusturma, s.cevap_tarihi, k.ad_soyad
       FROM sorular s LEFT JOIN kullanicilar k ON k.id = s.kullanici_id
      WHERE s.urun_id = ? AND s.yayinda = 1 ORDER BY s.olusturma DESC`, [urun.id]);
  const [benzerler] = await db.query(
    `SELECT ${ALANLAR} ${KAYNAK} WHERE u.aktif = 1 AND u.kategori_id = ? AND u.id <> ? ORDER BY ABS(u.fiyat - ?) LIMIT 4`,
    [urun.kategori_id, urun.id, urun.fiyat]);

  res.render('urun', {
    sayfaBasligi: urun.ad,
    sayfaAciklamasi: urun.kisa_aciklama,
    urun,
    gorseller: [urun.resim, ...resimler.map(r => r.dosya)].filter(Boolean),
    ozellikler: jsonDizi(urun.ozellikler),
    oneCikanlar: jsonDizi(urun.one_cikanlar),
    sorular, benzerler,
    sepettekiAdet: Number((req.session.sepet || {})[urun.id]) || 0
  });
});

// ---------- Soru sor (giriş gerekli) ----------
router.post('/urun/:slug/soru', girisGerekli, async (req, res, next) => {
  const [[urun]] = await db.query('SELECT id, slug FROM urunler WHERE slug = ? AND aktif = 1', [req.params.slug]);
  if (!urun) return next();
  const soru = String(req.body.soru || '').trim();
  if (soru.length < 10 || soru.length > 1000) {
    mesaj(req, 'hata', 'Sorunuz 10 ile 1000 karakter arasında olmalıdır.');
  } else {
    await db.query('INSERT INTO sorular (urun_id, kullanici_id, soru) VALUES (?, ?, ?)', [urun.id, req.session.kullanici.id, soru]);
    mesaj(req, 'basari', 'Sorunuz alındı. Yanıtlandığında bu sayfada yayınlanacak.');
  }
  res.redirect(`/urun/${urun.slug}#soru-cevap`);
});

// ---------- Fırsatlar ----------
router.get('/firsatlar', async (req, res) => {
  const [urunler] = await db.query(
    `SELECT ${ALANLAR} ${KAYNAK} WHERE u.aktif = 1 AND u.eski_fiyat > u.fiyat
      ORDER BY (u.eski_fiyat - u.fiyat) / u.eski_fiyat DESC, u.fiyat ASC`);
  const toplamKazanc = urunler.reduce((t, u) => t + (u.eski_fiyat - u.fiyat), 0);
  res.render('firsatlar', {
    sayfaBasligi: 'Fırsatlar',
    sayfaAciklamasi: 'CompMarkt indirimli PC bileşenleri: işlemci, RAM, güç kaynağı, kasa ve soğutucu fırsatları.',
    urunler, toplamKazanc
  });
});

// ---------- Arama ----------
router.get('/ara', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  let urunler = [];
  if (q.length >= 2) {
    const kelimeler = q.split(/\s+/).filter(Boolean).slice(0, 5);
    const kosul = kelimeler.map(() => '(u.ad LIKE ? OR u.marka LIKE ? OR k.ad LIKE ?)').join(' AND ');
    const parametreler = kelimeler.flatMap(k => { const d = `%${k.replace(/[\\%_]/g, '\\$&')}%`; return [d, d, d]; });
    [urunler] = await db.query(
      `SELECT ${ALANLAR} ${KAYNAK} WHERE u.aktif = 1 AND ${kosul} ORDER BY u.goruntulenme DESC, u.fiyat DESC LIMIT 60`, parametreler);
  }
  res.locals.aramaQ = q;
  res.render('arama', { sayfaBasligi: q ? `"${q}" için sonuçlar` : 'Arama', q, urunler });
});

module.exports = router;
