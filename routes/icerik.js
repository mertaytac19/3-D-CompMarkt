// Haberler/duyurular, galeri, site haritası (HTML + XML), robots.txt
const express = require('express');
const db = require('../db');
const config = require('../config');
const KURUMSAL = require('./kurumsal').SAYFALAR;
const { kacis, gorselVar } = require('../utils/yardimci');

const router = express.Router();
const SAYFA_BASINA = 6;

// ---------- Haberler ----------
router.get('/haberler', async (req, res) => {
  const sayfa = Math.max(1, Number.parseInt(req.query.sayfa, 10) || 1);
  const [[{ toplam }]] = await db.query('SELECT COUNT(*) AS toplam FROM haberler WHERE yayinda = 1');
  const [haberler] = await db.query(
    'SELECT id, baslik, slug, ozet, resim, olusturma FROM haberler WHERE yayinda = 1 ORDER BY olusturma DESC LIMIT ? OFFSET ?',
    [SAYFA_BASINA, (sayfa - 1) * SAYFA_BASINA]);
  res.render('haberler', {
    sayfaBasligi: 'Haberler ve duyurular',
    sayfaAciklamasi: 'CompMarkt kampanyaları, duyuruları ve PC donanım rehberleri.',
    haberler, sayfa, sayfaSayisi: Math.max(1, Math.ceil(toplam / SAYFA_BASINA))
  });
});

router.get('/haberler/:slug', async (req, res, next) => {
  const [[haber]] = await db.query('SELECT * FROM haberler WHERE slug = ? AND yayinda = 1', [req.params.slug]);
  if (!haber) return next();
  const [digerleri] = await db.query(
    'SELECT baslik, slug, resim, olusturma FROM haberler WHERE yayinda = 1 AND id <> ? ORDER BY olusturma DESC LIMIT 4', [haber.id]);
  res.render('haber', { sayfaBasligi: haber.baslik, sayfaAciklamasi: haber.ozet, haber, digerleri });
});

// ---------- Galeri ----------
// Yönetimden yüklenen görseller "öne çıkanlar" olarak başta, ardından tüm ürün fotoğrafları (ana + ek görseller).
// Ürün fotoğrafları ürün tablosundan okunur: yeni ürün eklenince galeride kendiliğinden görünür.
router.get('/galeri', async (req, res) => {
  const [[secilmis], [urunler], [ekler]] = await Promise.all([
    db.query('SELECT id, baslik, aciklama, dosya FROM galeri ORDER BY sira, id DESC'),
    db.query(`SELECT u.id, u.ad, u.slug, u.fiyat, u.resim, k.ad AS kategori, k.slug AS kategori_slug, k.ikon
                FROM urunler u JOIN kategoriler k ON k.id = u.kategori_id
               WHERE u.aktif = 1 ORDER BY k.sira, k.id, u.goruntulenme DESC, u.id`),
    db.query('SELECT urun_id, dosya FROM urun_resimleri ORDER BY urun_id, sira, id')
  ]);
  const ekHaritasi = new Map();
  for (const e of ekler) {
    if (!ekHaritasi.has(e.urun_id)) ekHaritasi.set(e.urun_id, []);
    ekHaritasi.get(e.urun_id).push(e.dosya);
  }
  const dosyaUrunu = new Map();
  const urunFotolari = [];
  for (const u of urunler) {
    const dosyalar = [...new Set([u.resim, ...(ekHaritasi.get(u.id) || [])])].filter(gorselVar);
    dosyalar.forEach((dosya, i) => {
      if (!dosyaUrunu.has(dosya)) dosyaUrunu.set(dosya, u);
      urunFotolari.push({ dosya, baslik: u.ad, aciklama: `${u.kategori} · fotoğraf ${i + 1}/${dosyalar.length}`, urun: u });
    });
  }
  const oneCikanlar = secilmis.filter(g => gorselVar(g.dosya))
    .map(g => ({ dosya: g.dosya, baslik: g.baslik, aciklama: g.aciklama, urun: dosyaUrunu.get(g.dosya) || null, oneCikan: true }));
  const oneDosyalar = new Set(oneCikanlar.map(o => o.dosya));
  const tumu = [...oneCikanlar, ...urunFotolari.filter(f => !oneDosyalar.has(f.dosya))];

  // Filtre çipleri: kategori sırasıyla, fotoğrafı olan kategoriler
  const kategoriSayilari = new Map();
  for (const o of tumu) if (o.urun) {
    const k = kategoriSayilari.get(o.urun.kategori_slug) || { slug: o.urun.kategori_slug, ad: o.urun.kategori, ikon: o.urun.ikon, adet: 0 };
    k.adet++;
    kategoriSayilari.set(k.slug, k);
  }
  const filtreler = [...kategoriSayilari.values()];
  const secili = String(req.query.kategori || '');
  let resimler = tumu;
  if (secili === 'one-cikanlar') resimler = oneCikanlar;
  else if (kategoriSayilari.has(secili)) resimler = tumu.filter(o => o.urun && o.urun.kategori_slug === secili);
  const aktifFiltre = secili === 'one-cikanlar' || kategoriSayilari.has(secili) ? secili : '';
  const aktifAd = aktifFiltre === 'one-cikanlar' ? 'Öne çıkanlar' : aktifFiltre ? kategoriSayilari.get(aktifFiltre).ad : '';

  res.render('galeri', {
    sayfaBasligi: aktifAd ? `Galeri: ${aktifAd}` : 'Galeri',
    sayfaAciklamasi: 'CompMarkt ürün fotoğraf galerisi: ekran kartı, işlemci, kasa, monitör ve diğer tüm ürünlerin fotoğrafları.',
    resimler, filtreler, aktifFiltre, aktifAd,
    toplamFoto: tumu.length, oneCikanSayi: oneCikanlar.length, urunSayisi: urunler.length
  });
});

// ---------- Site haritası ----------
async function haritaVerisi() {
  const [kategoriler] = await db.query('SELECT id, ad, slug FROM kategoriler ORDER BY sira, ad');
  const [urunler] = await db.query('SELECT ad, slug, kategori_id, guncelleme FROM urunler WHERE aktif = 1 ORDER BY ad');
  const [haberler] = await db.query('SELECT baslik, slug, guncelleme FROM haberler WHERE yayinda = 1 ORDER BY olusturma DESC');
  return { kategoriler, urunler, haberler };
}

router.get('/site-haritasi', async (req, res) => {
  const veri = await haritaVerisi();
  res.render('site-haritasi', { sayfaBasligi: 'Site haritası', ...veri, KURUMSAL });
});

router.get('/sitemap.xml', async (req, res) => {
  const { kategoriler, urunler, haberler } = await haritaVerisi();
  const taban = config.siteUrl.replace(/\/$/, '');
  const gun = d => new Date(d).toISOString().slice(0, 10);
  const bugun = gun(Date.now());
  const satir = (yol, degisim, oncelik, tarih = bugun) =>
    `  <url>\n    <loc>${kacis(taban + yol)}</loc>\n    <lastmod>${tarih}</lastmod>\n    <changefreq>${degisim}</changefreq>\n    <priority>${oncelik}</priority>\n  </url>`;
  const satirlar = [
    satir('/', 'daily', '1.0'),
    satir('/firsatlar', 'daily', '0.9'),
    satir('/sepet/3d', 'monthly', '0.5'),
    satir('/haberler', 'weekly', '0.7'),
    satir('/galeri', 'weekly', '0.6'),
    satir('/soru-cevap', 'daily', '0.6'),
    satir('/site-haritasi', 'monthly', '0.3'),
    ...Object.entries(KURUMSAL).map(([slug, s]) => satir('/' + slug, 'yearly', s.grup === 'Yasal' ? '0.3' : '0.5')),
    ...kategoriler.map(k => satir(`/kategori/${k.slug}`, 'weekly', '0.8')),
    ...urunler.map(u => satir(`/urun/${u.slug}`, 'weekly', '0.7', gun(u.guncelleme))),
    ...haberler.map(h => satir(`/haberler/${h.slug}`, 'monthly', '0.6', gun(h.guncelleme)))
  ];
  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${satirlar.join('\n')}\n</urlset>\n`);
});

router.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(
    `User-agent: *\nDisallow: /hesabim\nDisallow: /giris\nDisallow: /kayit\nDisallow: /odeme\nDisallow: /siparis\nDisallow: /sepet\nAllow: /sepet/3d\nSitemap: ${config.siteUrl.replace(/\/$/, '')}/sitemap.xml\n`);
});

module.exports = router;
