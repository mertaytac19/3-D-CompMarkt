// Tüm sayfalarda kullanılan ortak veriler (menü kategorileri, kullanıcı, sepet özeti, sayaçlar, CSRF token)
const db = require('../db');
const { sepetDetay } = require('../services/sepet');
const { istatistik } = require('../services/istatistik');

async function ortakVerileriYukle(req, res) {
  res.locals.kullanici = req.session ? req.session.kullanici || null : null;
  try { res.locals.csrfToken = req.csrfToken(); } catch { res.locals.csrfToken = ''; }
  res.locals.aktifYol = req.path;
  const [kategoriler] = await db.query(
    `SELECT k.id, k.ad, k.slug, k.ikon, k.parca_turu, COUNT(u.id) AS urun_sayisi
       FROM kategoriler k LEFT JOIN urunler u ON u.kategori_id = k.id AND u.aktif = 1
      GROUP BY k.id ORDER BY k.sira, k.ad`);
  res.locals.kategoriler = kategoriler;
  res.locals.sepetOzet = req.session ? await sepetDetay(req) : res.locals.sepetOzet;
  res.locals.istatistik = await istatistik();
  // Ürün kartlarındaki kalp simgesi için kullanıcının favori ürünleri
  res.locals.favoriler = res.locals.kullanici
    ? (await db.query('SELECT urun_id FROM favoriler WHERE kullanici_id = ?', [res.locals.kullanici.id]))[0].map(f => f.urun_id)
    : [];
}

async function ortakVeriler(req, res, next) {
  if (req.session && req.session.mesaj) {
    res.locals.mesaj = req.session.mesaj;
    delete req.session.mesaj;
  }
  await ortakVerileriYukle(req, res);
  next();
}

module.exports = { ortakVeriler, ortakVerileriYukle };
