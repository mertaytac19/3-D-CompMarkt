// Yönetim paneli (yalnızca admin rolü). Tüm POST istekleri CSRF korumalıdır.
const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../db');
const { adminGerekli } = require('../middleware/yetki');
const { yukleyici, icerikDenetle, gorselKaydet, gorselSil } = require('../middleware/yukleme');
const { benzersizSlug } = require('../utils/slugify');
const { mesaj, jsonDizi, geriAdres } = require('../utils/yardimci');
const { onbellegiSifirla, istatistik: istatistikGetir } = require('../services/istatistik');
const { siparisIptal, DURUMLAR, DURUM_SIRASI, ODEMELER, TESLIMATLAR } = require('../services/siparis');
const { epostaBicimHatasi, epostaNormal } = require('../utils/dogrulama');

const router = express.Router();
// YETKİ & ROZET: Her admin isteğinde yetki kontrolü + yan menü bildirim sayıları
router.use(adminGerekli);
router.use(async (req, res, next) => {
  res.locals.adminYol = req.path;
  // Yan menüdeki rozetler
  const [[r]] = await db.query(
    `SELECT (SELECT COUNT(*) FROM sorular WHERE cevap IS NULL) AS soru,
            (SELECT COUNT(*) FROM siparisler WHERE durum = 'alindi') AS siparis,
            (SELECT COUNT(*) FROM iletisim_mesajlari WHERE okundu = 0) AS mesaj`);
  res.locals.cevapsizSoru = r.soru;
  res.locals.yeniSiparis = r.siparis;
  res.locals.okunmamisMesaj = r.mesaj;
  next();
});

// ---------- Ortak yardımcılar ----------
// YARDIMCI: Metin kırpma, tam sayı, TL ondalık çevirici, satır bölme, ikon ve 3D parça listesi
const metin = (v, uzunluk = 1000) => String(v ?? '').trim().slice(0, uzunluk);
const tamSayi = v => { const n = Number.parseInt(v, 10); return Number.isInteger(n) ? n : null; };
// '32499,90', '1.299,90', '1299.90' ve '1.299' (binlik ayraçlı) biçimlerini kabul eder
const ondalik = v => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  let s = String(v).replace(/[\s₺]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};
const satirlar = v => String(v || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
const IKONLAR = ['gpu-card', 'cpu', 'motherboard', 'memory', 'device-ssd', 'device-hdd', 'lightning-charge', 'pc', 'pc-display', 'fan', 'keyboard', 'mouse', 'headset', 'display', 'router', 'usb-drive', 'box'];
const PARCA_TURLERI = { gpu: 'Ekran kartı', cpu: 'İşlemci', anakart: 'Anakart', ram: 'RAM', ssd: 'SSD / Depolama', psu: 'Güç kaynağı', kasa: 'Kasa', sogutucu: 'Soğutucu', monitor: 'Monitör (masada)', klavye: 'Klavye (masada)', mouse: 'Mouse (masada)', kulaklik: 'Kulaklık (masada)', diger: 'Diğer (3D\'de gösterilmez)' };

// YARDIMCI (404 YÖNLENDİRME): Kayıt bulunamazsa hata mesajıyla ilgili listeye döner
// Kayıt bulunamazsa ilgili listeye döner (ör. /admin/urunler/99/duzenle -> /admin/urunler)
function bulunamadi(req, res, ne) {
  mesaj(req, 'hata', `${ne} bulunamadı.`);
  return res.redirect('/admin/' + (req.path.split('/')[1] || ''));
}

// ======================================================================
// PANO
// ======================================================================
// PANO (DASHBOARD): Genel sayılar, 7 günlük ziyaret grafiği, az stok, cevapsız sorular, online üyeler, ciro
router.get('/', async (req, res) => {
  const [[sayilar]] = await db.query(
    `SELECT (SELECT COUNT(*) FROM urunler) AS urun,
            (SELECT COUNT(*) FROM urunler WHERE aktif = 1 AND stok <= 5) AS azStok,
            (SELECT COUNT(*) FROM kategoriler) AS kategori,
            (SELECT COUNT(*) FROM kullanicilar) AS kullanici,
            (SELECT COUNT(*) FROM sorular WHERE cevap IS NULL) AS cevapsiz,
            (SELECT COUNT(*) FROM haberler) AS haber,
            (SELECT COUNT(*) FROM galeri) AS galeri`);
  const [ziyaret] = await db.query(
    "SELECT DATE_FORMAT(tarih, '%Y-%m-%d') AS gun, adet FROM ziyaretler WHERE tarih >= CURDATE() - INTERVAL 6 DAY");
  const gunler = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 864e5);
    const anahtar = d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
    gunler.push({
      etiket: d.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', timeZone: 'Europe/Istanbul' }),
      adet: Number((ziyaret.find(z => z.gun === anahtar) || {}).adet || 0)
    });
  }
  const [cevapsizlar] = await db.query(
    `SELECT s.id, s.soru, s.olusturma, u.ad AS urun_ad, k.ad_soyad
       FROM sorular s JOIN urunler u ON u.id = s.urun_id LEFT JOIN kullanicilar k ON k.id = s.kullanici_id
      WHERE s.cevap IS NULL ORDER BY s.olusturma DESC LIMIT 5`);
  const [azStoklar] = await db.query('SELECT id, ad, stok, resim FROM urunler WHERE aktif = 1 ORDER BY stok ASC, ad LIMIT 5');
  const [onlineListe] = await db.query(
    `SELECT o.son_gorulme, k.ad_soyad, k.rol FROM online_kullanicilar o LEFT JOIN kullanicilar k ON k.id = o.kullanici_id
      WHERE o.son_gorulme >= NOW() - INTERVAL 5 MINUTE ORDER BY o.son_gorulme DESC LIMIT 8`);
  const [[siparisOzet]] = await db.query(
    `SELECT COUNT(*) AS adet,
            COALESCE(SUM(CASE WHEN durum <> 'iptal' THEN toplam END), 0) AS ciro,
            COALESCE(SUM(CASE WHEN durum <> 'iptal' AND DATE(olusturma) = CURDATE() THEN toplam END), 0) AS bugunCiro,
            SUM(durum = 'alindi') AS yeni, SUM(durum IN ('hazirlaniyor', 'kargoda')) AS yolda
       FROM siparisler`);
  const [sonSiparisler] = await db.query(
    'SELECT siparis_no, ad_soyad, toplam, durum, olusturma FROM siparisler ORDER BY olusturma DESC LIMIT 5');
  res.render('admin/pano', { sayfaBasligi: 'Yönetim paneli', sayilar, gunler, cevapsizlar, azStoklar, onlineListe, siparisOzet, sonSiparisler, DURUMLAR });
});

// CANLI İSTATİSTİK (AJAX): 15 sn'de bir anlık online/misafir/üye sayısını JSON döner
// Pano canlı verisi (15 saniyede bir istenir): anlık, bugün, 7 gün, toplam ziyaretçi ve çevrimiçi liste
router.get('/canli', async (req, res) => {
  onbellegiSifirla();
  const ist = await istatistikGetir();
  const [[{ hafta }]] = await db.query('SELECT COALESCE(SUM(adet), 0) AS hafta FROM ziyaretler WHERE tarih >= CURDATE() - INTERVAL 6 DAY');
  const [liste] = await db.query(
    `SELECT o.son_gorulme, k.ad_soyad, k.rol FROM online_kullanicilar o LEFT JOIN kullanicilar k ON k.id = o.kullanici_id
      WHERE o.son_gorulme >= NOW() - INTERVAL 5 MINUTE ORDER BY o.son_gorulme DESC LIMIT 8`);
  res.set('Cache-Control', 'no-store').json({
    ...ist, hafta: Number(hafta), misafir: Math.max(0, ist.online - ist.onlineUye),
    liste: liste.map(o => ({ ad: o.ad_soyad || 'Ziyaretçi', rol: o.rol || null, saat: new Date(o.son_gorulme).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }) })),
    zaman: new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul' })
  });
});

// ======================================================================
// ÜRÜNLER
// ======================================================================
// MULTER YÜKLEME: 1 ana resim + en fazla 6 ek resim alır, içerik baytlarını doğrular
const URUN_GORSEL_ALANLARI = [yukleyici.fields([{ name: 'resim', maxCount: 1 }, { name: 'ek_resimler', maxCount: 6 }]), icerikDenetle];

// ÜRÜN LİSTESİ: Arama (q), kategori filtresi ve 20'li sayfalama (pagination)
router.get('/urunler', async (req, res) => {
  const q = metin(req.query.q, 80);
  const kategoriId = tamSayi(req.query.kategori);
  const sayfa = Math.max(1, tamSayi(req.query.sayfa) || 1);
  const kosul = ['1 = 1'];
  const p = [];
  if (q) { kosul.push('(u.ad LIKE ? OR u.marka LIKE ?)'); p.push(`%${q}%`, `%${q}%`); }
  if (kategoriId) { kosul.push('u.kategori_id = ?'); p.push(kategoriId); }
  const [[{ toplam }]] = await db.query(`SELECT COUNT(*) AS toplam FROM urunler u WHERE ${kosul.join(' AND ')}`, p);
  const [urunler] = await db.query(
    `SELECT u.id, u.ad, u.slug, u.marka, u.fiyat, u.eski_fiyat, u.stok, u.resim, u.aktif, k.ad AS kategori_ad, k.ikon
       FROM urunler u JOIN kategoriler k ON k.id = u.kategori_id
      WHERE ${kosul.join(' AND ')} ORDER BY u.id DESC LIMIT 20 OFFSET ?`, [...p, (sayfa - 1) * 20]);
  const [kategoriListesi] = await db.query('SELECT id, ad FROM kategoriler ORDER BY sira, ad');
  res.render('admin/urunler', {
    sayfaBasligi: 'Ürünler', urunler, kategoriListesi, q, kategoriId, sayfa, sayfaSayisi: Math.max(1, Math.ceil(toplam / 20)), toplam
  });
});

// ÜRÜN FORMU: Kategorileri ve varsa ek resimleri çekip ürün formunu ekrana basar
async function urunFormuGoster(res, urun, hatalar = {}, durum = 200) {
  const [kategoriListesi] = await db.query('SELECT id, ad FROM kategoriler ORDER BY sira, ad');
  const ekResimler = urun.id ? (await db.query('SELECT id, dosya FROM urun_resimleri WHERE urun_id = ? ORDER BY sira, id', [urun.id]))[0] : [];
  res.status(durum).render('admin/urun-form', { sayfaBasligi: urun.id ? 'Ürünü düzenle' : 'Yeni ürün', urun, hatalar, kategoriListesi, ekResimler });
}

// FORM OKUMA: Gelen veriyi temizler; 'Ad: Değer' satırlarını JSON özellik dizisine çevirir
function urunFormunuOku(body) {
  const ozellikler = satirlar(body.ozellikler).map(s => {
    const i = s.indexOf(':');
    return i > 0 ? { ad: s.slice(0, i).trim().slice(0, 80), deger: s.slice(i + 1).trim().slice(0, 200) } : null;
  }).filter(o => o && o.ad && o.deger).slice(0, 30);
  return {
    ad: metin(body.ad, 200),
    slug: metin(body.slug, 200),
    kategori_id: tamSayi(body.kategori_id),
    marka: metin(body.marka, 60),
    fiyat: ondalik(body.fiyat),
    eski_fiyat: ondalik(body.eski_fiyat),
    stok: tamSayi(body.stok),
    kisa_aciklama: metin(body.kisa_aciklama, 300),
    aciklama: metin(body.aciklama, 10000),
    one_cikanlar: satirlar(body.one_cikanlar).slice(0, 4).map(s => s.slice(0, 60)),
    ozellikler,
    aktif: body.aktif === '1' ? 1 : 0
  };
}

// DOĞRULAMA: Ürün adı, marka, kategori, fiyat/eski fiyat, stok ve görsel hatası kontrolü
async function urunDogrula(u, req) {
  const h = {};
  if (u.ad.length < 3) h.ad = 'Ürün adı en az 3 karakter olmalıdır.';
  if (!u.marka) h.marka = 'Marka zorunludur.';
  if (!u.kategori_id) h.kategori_id = 'Kategori seçin.';
  else {
    const [[k]] = await db.query('SELECT id FROM kategoriler WHERE id = ?', [u.kategori_id]);
    if (!k) h.kategori_id = 'Geçersiz kategori.';
  }
  if (u.fiyat === null || Number.isNaN(u.fiyat) || u.fiyat <= 0 || u.fiyat > 9999999) h.fiyat = 'Geçerli bir fiyat girin.';
  if (Number.isNaN(u.eski_fiyat) || (u.eski_fiyat !== null && !(u.eski_fiyat > u.fiyat))) h.eski_fiyat = 'Eski fiyat boş bırakılmalı ya da satış fiyatından büyük olmalıdır.';
  if (u.stok === null || u.stok < 0 || u.stok > 100000) h.stok = 'Stok 0 veya daha büyük bir tam sayı olmalıdır.';
  if (req.dosyaHatasi) h.resim = req.dosyaHatasi;
  return h;
}

// FORM DÖNÜŞÜMÜ: JSON dizilerini textarea'da göstermek için satırlı metne çevirir
function urunGorunumu(u) {
  return { ...u, one_metin: u.one_cikanlar.join('\n'), ozellik_metin: u.ozellikler.map(o => `${o.ad}: ${o.deger}`).join('\n') };
}

// YENİ ÜRÜN SAYFASI: Boş ürün ekleme formunu açar
router.get('/urunler/yeni', async (req, res) => {
  await urunFormuGoster(res, { ad: '', slug: '', marka: '', fiyat: '', eski_fiyat: '', stok: 10, kisa_aciklama: '', aciklama: '', one_metin: '', ozellik_metin: '', aktif: 1, kategori_id: tamSayi(req.query.kategori) });
});

// ÜRÜN EKLEME (CREATE): Doğrular, benzersiz slug üretir, resimleri diske kaydeder, DB'ye yazar
router.post('/urunler/yeni', URUN_GORSEL_ALANLARI, async (req, res) => {
  const u = urunFormunuOku(req.body);
  const hatalar = await urunDogrula(u, req);
  if (Object.keys(hatalar).length) return urunFormuGoster(res, urunGorunumu(u), hatalar, 422);

  const slug = await benzersizSlug(db, 'urunler', u.slug || u.ad);
  const dosyalar = req.files || {};
  const resim = dosyalar.resim ? await gorselKaydet(dosyalar.resim[0], 'products', slug) : null;
  const [sonuc] = await db.query(
    `INSERT INTO urunler (kategori_id, ad, slug, marka, fiyat, eski_fiyat, stok, resim, kisa_aciklama, aciklama, one_cikanlar, ozellikler, aktif)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [u.kategori_id, u.ad, slug, u.marka, u.fiyat, u.eski_fiyat, u.stok, resim, u.kisa_aciklama || null, u.aciklama || null,
    JSON.stringify(u.one_cikanlar), JSON.stringify(u.ozellikler), u.aktif]);
  let sira = 1;
  for (const d of dosyalar.ek_resimler || []) {
    await db.query('INSERT INTO urun_resimleri (urun_id, dosya, sira) VALUES (?, ?, ?)', [sonuc.insertId, await gorselKaydet(d, 'products', slug), sira++]);
  }
  mesaj(req, 'basari', `"${u.ad}" eklendi.`);
  res.redirect('/admin/urunler');
});

// ÜRÜN DÜZENLEME SAYFASI: Seçili ürünün bilgilerini forma doldurur
router.get('/urunler/:id/duzenle', async (req, res) => {
  const [[k]] = await db.query('SELECT * FROM urunler WHERE id = ?', [tamSayi(req.params.id)]);
  if (!k) return bulunamadi(req, res, 'Ürün');
  await urunFormuGoster(res, urunGorunumu({ ...k, one_cikanlar: jsonDizi(k.one_cikanlar), ozellikler: jsonDizi(k.ozellikler) }));
});

// ÜRÜN GÜNCELLEME (UPDATE): Bilgileri ve ana/ek resimleri günceller, kaldırılan eski görselleri siler
router.post('/urunler/:id/duzenle', URUN_GORSEL_ALANLARI, async (req, res) => {
  const [[eski]] = await db.query('SELECT * FROM urunler WHERE id = ?', [tamSayi(req.params.id)]);
  if (!eski) return bulunamadi(req, res, 'Ürün');
  const u = urunFormunuOku(req.body);
  const hatalar = await urunDogrula(u, req);
  if (Object.keys(hatalar).length) return urunFormuGoster(res, urunGorunumu({ ...u, id: eski.id, resim: eski.resim }), hatalar, 422);

  const slug = await benzersizSlug(db, 'urunler', u.slug || u.ad, eski.id);
  const dosyalar = req.files || {};
  let resim = eski.resim;
  if (dosyalar.resim) resim = await gorselKaydet(dosyalar.resim[0], 'products', slug);
  await db.query(
    `UPDATE urunler SET kategori_id = ?, ad = ?, slug = ?, marka = ?, fiyat = ?, eski_fiyat = ?, stok = ?, resim = ?,
            kisa_aciklama = ?, aciklama = ?, one_cikanlar = ?, ozellikler = ?, aktif = ? WHERE id = ?`,
    [u.kategori_id, u.ad, slug, u.marka, u.fiyat, u.eski_fiyat, u.stok, resim, u.kisa_aciklama || null, u.aciklama || null,
    JSON.stringify(u.one_cikanlar), JSON.stringify(u.ozellikler), u.aktif, eski.id]);
  if (resim !== eski.resim) await gorselSil(eski.resim);

  // Seçilen ek görselleri kaldır
  const silinecek = [].concat(req.body.sil_resim || []).map(tamSayi).filter(Boolean);
  if (silinecek.length) {
    const [kayitlar] = await db.query('SELECT id, dosya FROM urun_resimleri WHERE urun_id = ? AND id IN (?)', [eski.id, silinecek]);
    await db.query('DELETE FROM urun_resimleri WHERE urun_id = ? AND id IN (?)', [eski.id, silinecek]);
    for (const k of kayitlar) await gorselSil(k.dosya);
  }
  const [[{ enBuyuk }]] = await db.query('SELECT COALESCE(MAX(sira), 0) AS enBuyuk FROM urun_resimleri WHERE urun_id = ?', [eski.id]);
  let sira = enBuyuk + 1;
  for (const d of dosyalar.ek_resimler || []) {
    await db.query('INSERT INTO urun_resimleri (urun_id, dosya, sira) VALUES (?, ?, ?)', [eski.id, await gorselKaydet(d, 'products', slug), sira++]);
  }
  mesaj(req, 'basari', `"${u.ad}" güncellendi.`);
  res.redirect('/admin/urunler');
});

// AKTİF/PASİF (TOGGLE): Tek tıkla ürünün yayında (1) veya pasif (0) durumunu tersine çevirir
router.post('/urunler/:id/durum', async (req, res) => {
  await db.query('UPDATE urunler SET aktif = 1 - aktif WHERE id = ?', [tamSayi(req.params.id)]);
  mesaj(req, 'basari', 'Ürünün yayın durumu değiştirildi.');
  const donus = geriAdres(req, '/admin/urunler');
  res.redirect(donus.startsWith('/admin') ? donus : '/admin/urunler');
});

// ÜRÜN SİLME (DELETE): Ürünü DB'den siler, kullanılmayan ana/ek görselleri diskten temizler
router.post('/urunler/:id/sil', async (req, res) => {
  const [[u]] = await db.query('SELECT id, ad, resim FROM urunler WHERE id = ?', [tamSayi(req.params.id)]);
  if (!u) return bulunamadi(req, res, 'Ürün');
  const [ekler] = await db.query('SELECT dosya FROM urun_resimleri WHERE urun_id = ?', [u.id]);
  await db.query('DELETE FROM urunler WHERE id = ?', [u.id]); // ek görseller ve sorular CASCADE ile silinir
  for (const yol of [u.resim, ...ekler.map(e => e.dosya)]) await gorselSil(yol);
  mesaj(req, 'basari', `"${u.ad}" silindi.`);
  res.redirect('/admin/urunler');
});

// ======================================================================
// KATEGORİLER
// ======================================================================
// KATEGORİ LİSTESİ: Kategorileri ürün sayılarıyla birlikte listeler
router.get('/kategoriler', async (req, res) => {
  const [kategoriler] = await db.query(
    `SELECT k.*, COUNT(u.id) AS urun_sayisi FROM kategoriler k LEFT JOIN urunler u ON u.kategori_id = k.id
      GROUP BY k.id ORDER BY k.sira, k.ad`);
  res.render('admin/kategoriler', { sayfaBasligi: 'Kategoriler', liste: kategoriler, PARCA_TURLERI });
});

// KATEGORİ FORMU: Ekleme/düzenleme formunu ikon ve 3D parça türü listesiyle açar
function kategoriFormu(res, kategori, hatalar = {}, durum = 200) {
  res.status(durum).render('admin/kategori-form', { sayfaBasligi: kategori.id ? 'Kategoriyi düzenle' : 'Yeni kategori', kategori, hatalar, IKONLAR, PARCA_TURLERI });
}

// FORM OKUMA: Kategori adı, slug, ikon, 3D parça türü ve sıra numarasını temizler
function kategoriOku(body) {
  return {
    ad: metin(body.ad, 80), slug: metin(body.slug, 100), ikon: IKONLAR.includes(body.ikon) ? body.ikon : 'box',
    parca_turu: PARCA_TURLERI[body.parca_turu] ? body.parca_turu : 'diger', aciklama: metin(body.aciklama, 255), sira: tamSayi(body.sira) || 0
  };
}

// YENİ KATEGORİ SAYFASI: Boş kategori formunu açar
router.get('/kategoriler/yeni', (req, res) => kategoriFormu(res, { ad: '', slug: '', ikon: 'box', parca_turu: 'diger', aciklama: '', sira: 0 }));

// KATEGORİ EKLEME (CREATE): Ad kontrolü ve benzersiz slug ile yeni kategori kaydeder
router.post('/kategoriler/yeni', async (req, res) => {
  const k = kategoriOku(req.body);
  if (k.ad.length < 2) return kategoriFormu(res, k, { ad: 'Kategori adı en az 2 karakter olmalıdır.' }, 422);
  const slug = await benzersizSlug(db, 'kategoriler', k.slug || k.ad);
  await db.query('INSERT INTO kategoriler (ad, slug, ikon, parca_turu, aciklama, sira) VALUES (?, ?, ?, ?, ?, ?)',
    [k.ad, slug, k.ikon, k.parca_turu, k.aciklama || null, k.sira]);
  mesaj(req, 'basari', `"${k.ad}" kategorisi eklendi.`);
  res.redirect('/admin/kategoriler');
});

// KATEGORİ DÜZENLEME SAYFASI: Mevcut kategoriyi forma getirir
router.get('/kategoriler/:id/duzenle', async (req, res) => {
  const [[k]] = await db.query('SELECT * FROM kategoriler WHERE id = ?', [tamSayi(req.params.id)]);
  if (!k) return bulunamadi(req, res, 'Kategori');
  kategoriFormu(res, k);
});

// KATEGORİ GÜNCELLEME (UPDATE): Kategori bilgilerini ve slug'ı günceller
router.post('/kategoriler/:id/duzenle', async (req, res) => {
  const [[eski]] = await db.query('SELECT id FROM kategoriler WHERE id = ?', [tamSayi(req.params.id)]);
  if (!eski) return bulunamadi(req, res, 'Kategori');
  const k = { ...kategoriOku(req.body), id: eski.id };
  if (k.ad.length < 2) return kategoriFormu(res, k, { ad: 'Kategori adı en az 2 karakter olmalıdır.' }, 422);
  const slug = await benzersizSlug(db, 'kategoriler', k.slug || k.ad, eski.id);
  await db.query('UPDATE kategoriler SET ad = ?, slug = ?, ikon = ?, parca_turu = ?, aciklama = ?, sira = ? WHERE id = ?',
    [k.ad, slug, k.ikon, k.parca_turu, k.aciklama || null, k.sira, eski.id]);
  mesaj(req, 'basari', `"${k.ad}" kategorisi güncellendi.`);
  res.redirect('/admin/kategoriler');
});

// KATEGORİ SİLME (DELETE): İçinde ürün varsa silmeyi engeller, boşsa siler
router.post('/kategoriler/:id/sil', async (req, res) => {
  const [[k]] = await db.query(
    'SELECT k.id, k.ad, (SELECT COUNT(*) FROM urunler WHERE kategori_id = k.id) AS urun_sayisi FROM kategoriler k WHERE k.id = ?',
    [tamSayi(req.params.id)]);
  if (!k) return bulunamadi(req, res, 'Kategori');
  if (k.urun_sayisi > 0) {
    mesaj(req, 'hata', `"${k.ad}" kategorisinde ${k.urun_sayisi} ürün var. Önce ürünleri başka kategoriye taşıyın ya da silin.`);
  } else {
    await db.query('DELETE FROM kategoriler WHERE id = ?', [k.id]);
    mesaj(req, 'basari', `"${k.ad}" kategorisi silindi.`);
  }
  res.redirect('/admin/kategoriler');
});

// ======================================================================
// HABERLER / DUYURULAR
// ======================================================================
// HABER LİSTESİ: Tüm haber ve duyuruları tarihe göre listeler
router.get('/haberler', async (req, res) => {
  const [haberler] = await db.query('SELECT id, baslik, slug, ozet, resim, yayinda, olusturma FROM haberler ORDER BY olusturma DESC');
  res.render('admin/haberler', { sayfaBasligi: 'Haberler ve duyurular', haberler });
});

// HABER FORMU: Haber ekleme/düzenleme formunu ekrana basar
function haberFormu(res, haber, hatalar = {}, durum = 200) {
  res.status(durum).render('admin/haber-form', { sayfaBasligi: haber.id ? 'Haberi düzenle' : 'Yeni haber', haber, hatalar });
}

// FORM OKUMA: Başlık, slug, özet, içerik ve yayında durumunu temizler
function haberOku(body) {
  return { baslik: metin(body.baslik, 200), slug: metin(body.slug, 200), ozet: metin(body.ozet, 300), icerik: metin(body.icerik, 20000), yayinda: body.yayinda === '1' ? 1 : 0 };
}

// DOĞRULAMA: Başlık, özet, içerik uzunluğu ve kapak görseli hatasını kontrol eder
function haberDogrula(h, req) {
  const e = {};
  if (h.baslik.length < 5) e.baslik = 'Başlık en az 5 karakter olmalıdır.';
  if (h.ozet.length < 10) e.ozet = 'Özet en az 10 karakter olmalıdır.';
  if (h.icerik.length < 20) e.icerik = 'İçerik en az 20 karakter olmalıdır.';
  if (req.dosyaHatasi) e.resim = req.dosyaHatasi;
  return e;
}

// YENİ HABER SAYFASI: Boş haber formunu açar
router.get('/haberler/yeni', (req, res) => haberFormu(res, { baslik: '', slug: '', ozet: '', icerik: '', yayinda: 1 }));

// HABER EKLEME (CREATE): Doğrular, benzersiz slug üretir, kapak görselini kaydedip DB'ye yazar
router.post('/haberler/yeni', yukleyici.single('resim'), icerikDenetle, async (req, res) => {
  const h = haberOku(req.body);
  const hatalar = haberDogrula(h, req);
  if (Object.keys(hatalar).length) return haberFormu(res, h, hatalar, 422);
  const slug = await benzersizSlug(db, 'haberler', h.slug || h.baslik);
  const resim = req.file ? await gorselKaydet(req.file, 'haberler', slug) : null;
  await db.query('INSERT INTO haberler (baslik, slug, ozet, icerik, resim, yayinda) VALUES (?, ?, ?, ?, ?, ?)',
    [h.baslik, slug, h.ozet, h.icerik, resim, h.yayinda]);
  mesaj(req, 'basari', 'Haber yayımlandı.');
  res.redirect('/admin/haberler');
});

// HABER DÜZENLEME SAYFASI: Mevcut haberi forma getirir
router.get('/haberler/:id/duzenle', async (req, res) => {
  const [[h]] = await db.query('SELECT * FROM haberler WHERE id = ?', [tamSayi(req.params.id)]);
  if (!h) return bulunamadi(req, res, 'Haber');
  haberFormu(res, h);
});

// HABER GÜNCELLEME (UPDATE): İçeriği ve görseli günceller, değişen/kaldırılan eski resmi siler
router.post('/haberler/:id/duzenle', yukleyici.single('resim'), icerikDenetle, async (req, res) => {
  const [[eski]] = await db.query('SELECT id, resim FROM haberler WHERE id = ?', [tamSayi(req.params.id)]);
  if (!eski) return bulunamadi(req, res, 'Haber');
  const h = { ...haberOku(req.body), id: eski.id, resim: eski.resim };
  const hatalar = haberDogrula(h, req);
  if (Object.keys(hatalar).length) return haberFormu(res, h, hatalar, 422);
  const slug = await benzersizSlug(db, 'haberler', h.slug || h.baslik, eski.id);
  let resim = eski.resim;
  if (req.file) resim = await gorselKaydet(req.file, 'haberler', slug);
  else if (req.body.resmi_kaldir === '1') resim = null;
  await db.query('UPDATE haberler SET baslik = ?, slug = ?, ozet = ?, icerik = ?, resim = ?, yayinda = ? WHERE id = ?',
    [h.baslik, slug, h.ozet, h.icerik, resim, h.yayinda, eski.id]);
  if (resim !== eski.resim) await gorselSil(eski.resim);
  mesaj(req, 'basari', 'Haber güncellendi.');
  res.redirect('/admin/haberler');
});

// HABER SİLME (DELETE): Haberi ve kullanılmayan kapak görselini siler
router.post('/haberler/:id/sil', async (req, res) => {
  const [[h]] = await db.query('SELECT id, baslik, resim FROM haberler WHERE id = ?', [tamSayi(req.params.id)]);
  if (!h) return bulunamadi(req, res, 'Haber');
  await db.query('DELETE FROM haberler WHERE id = ?', [h.id]);
  await gorselSil(h.resim);
  mesaj(req, 'basari', `"${h.baslik}" silindi.`);
  res.redirect('/admin/haberler');
});

// ======================================================================
// GALERİ
// ======================================================================
// GALERİ LİSTESİ: Öne çıkan galeri görsellerini sıraya göre listeler
router.get('/galeri', async (req, res) => {
  const [resimler] = await db.query('SELECT * FROM galeri ORDER BY sira, id DESC');
  res.render('admin/galeri', { sayfaBasligi: 'Galeri', resimler });
});

// ÇOKLU GÖRSEL YÜKLEME (UPLOAD): Tek seferde en fazla 8 görseli doğrulayıp galeriye ekler
router.post('/galeri/yukle', yukleyici.array('resimler', 8), icerikDenetle, async (req, res) => {
  const dosyalar = req.files || [];
  if (req.dosyaHatasi && !dosyalar.length) { mesaj(req, 'hata', req.dosyaHatasi); return res.redirect('/admin/galeri'); }
  if (!dosyalar.length) { mesaj(req, 'hata', 'Yüklemek için en az bir görsel seçin.'); return res.redirect('/admin/galeri'); }
  const baslik = metin(req.body.baslik, 150);
  const aciklama = metin(req.body.aciklama, 300) || null;
  const [[{ enBuyuk }]] = await db.query('SELECT COALESCE(MAX(sira), 0) AS enBuyuk FROM galeri');
  let sira = enBuyuk + 1;
  for (const d of dosyalar) {
    const ad = baslik || d.originalname.replace(/\.[^.]+$/, '').slice(0, 150);
    const yol = await gorselKaydet(d, 'galeri', ad);
    await db.query('INSERT INTO galeri (baslik, aciklama, dosya, sira) VALUES (?, ?, ?, ?)', [ad, aciklama, yol, sira++]);
  }
  mesaj(req, 'basari', `${dosyalar.length} görsel galeriye eklendi.` + (req.dosyaHatasi ? ' Desteklenmeyen dosyalar atlandı.' : ''));
  res.redirect('/admin/galeri');
});

// GALERİ GÜNCELLEME: Görselin başlık, açıklama ve sırasını günceller
router.post('/galeri/:id/duzenle', async (req, res) => {
  const baslik = metin(req.body.baslik, 150);
  if (baslik.length < 2) { mesaj(req, 'hata', 'Başlık en az 2 karakter olmalıdır.'); return res.redirect('/admin/galeri'); }
  await db.query('UPDATE galeri SET baslik = ?, aciklama = ?, sira = ? WHERE id = ?',
    [baslik, metin(req.body.aciklama, 300) || null, tamSayi(req.body.sira) || 0, tamSayi(req.params.id)]);
  mesaj(req, 'basari', 'Görsel bilgileri güncellendi.');
  res.redirect('/admin/galeri');
});

// GALERİ SİLME: Kaydı veritabanından, dosyayı (başka yerde yoksa) diskten siler
router.post('/galeri/:id/sil', async (req, res) => {
  const [[g]] = await db.query('SELECT id, dosya FROM galeri WHERE id = ?', [tamSayi(req.params.id)]);
  if (!g) return bulunamadi(req, res, 'Görsel');
  await db.query('DELETE FROM galeri WHERE id = ?', [g.id]);
  await gorselSil(g.dosya);
  mesaj(req, 'basari', 'Görsel galeriden silindi.');
  res.redirect('/admin/galeri');
});

// ======================================================================
// SORU - CEVAP
// ======================================================================
// SORU LİSTESİ: Cevapsız, cevaplı veya tüm ürün sorularını filtreleyip listeler
router.get('/sorular', async (req, res) => {
  const durum = ['cevapsiz', 'cevapli', 'tum'].includes(req.query.durum) ? req.query.durum : 'cevapsiz';
  const kosul = { cevapsiz: 's.cevap IS NULL', cevapli: 's.cevap IS NOT NULL', tum: '1 = 1' }[durum];
  const [sorular] = await db.query(
    `SELECT s.*, u.ad AS urun_ad, u.slug AS urun_slug, u.resim AS urun_resim, k.ad_soyad, k.eposta, c.ad_soyad AS cevaplayan
       FROM sorular s JOIN urunler u ON u.id = s.urun_id
       LEFT JOIN kullanicilar k ON k.id = s.kullanici_id LEFT JOIN kullanicilar c ON c.id = s.cevaplayan_id
      WHERE ${kosul} ORDER BY s.olusturma DESC`);
  const [[sayilar]] = await db.query(
    'SELECT SUM(cevap IS NULL) AS cevapsiz, SUM(cevap IS NOT NULL) AS cevapli, COUNT(*) AS tum FROM sorular');
  res.render('admin/sorular', { sayfaBasligi: 'Soru & cevap', sorular, durum, sayilar });
});

// SORU CEVAPLAMA: Admin cevabını, cevaplayan ID'yi ve tarihi kaydedip yayınlar
router.post('/sorular/:id/cevapla', async (req, res) => {
  const cevap = metin(req.body.cevap, 2000);
  if (cevap.length < 2) {
    mesaj(req, 'hata', 'Cevap boş olamaz.');
  } else {
    await db.query('UPDATE sorular SET cevap = ?, cevaplayan_id = ?, cevap_tarihi = NOW() WHERE id = ?',
      [cevap, req.session.kullanici.id, tamSayi(req.params.id)]);
    mesaj(req, 'basari', 'Cevap kaydedildi ve ürün sayfasında yayınlandı.');
  }
  res.redirect('/admin/sorular?durum=' + (['cevapsiz', 'cevapli', 'tum'].includes(req.body.durum) ? req.body.durum : 'cevapsiz'));
});

// YAYIN DURUMU (TOGGLE): Soruyu sitede gizler veya görünür yapar
router.post('/sorular/:id/yayin', async (req, res) => {
  await db.query('UPDATE sorular SET yayinda = 1 - yayinda WHERE id = ?', [tamSayi(req.params.id)]);
  mesaj(req, 'basari', 'Sorunun yayın durumu değiştirildi.');
  res.redirect('/admin/sorular?durum=' + (['cevapsiz', 'cevapli', 'tum'].includes(req.body.durum) ? req.body.durum : 'tum'));
});

// SORU SİLME: Soruyu veritabanından kalıcı olarak siler
router.post('/sorular/:id/sil', async (req, res) => {
  await db.query('DELETE FROM sorular WHERE id = ?', [tamSayi(req.params.id)]);
  mesaj(req, 'basari', 'Soru silindi.');
  res.redirect('/admin/sorular?durum=' + (['cevapsiz', 'cevapli', 'tum'].includes(req.body.durum) ? req.body.durum : 'tum'));
});

// ======================================================================
// KULLANICILAR
// ======================================================================
// KULLANICI LİSTESİ: Üyeleri, soru sayılarını ve son 5 dk online durumlarını listeler
router.get('/kullanicilar', async (req, res) => {
  const [kullanicilar] = await db.query(
    `SELECT k.id, k.ad_soyad, k.eposta, k.rol, k.olusturma, k.son_giris,
            (SELECT COUNT(*) FROM sorular s WHERE s.kullanici_id = k.id) AS soru_sayisi,
            EXISTS(SELECT 1 FROM online_kullanicilar o WHERE o.kullanici_id = k.id AND o.son_gorulme >= NOW() - INTERVAL 5 MINUTE) AS online
       FROM kullanicilar k ORDER BY k.rol = 'admin' DESC, k.olusturma DESC`);
  res.render('admin/kullanicilar', { sayfaBasligi: 'Kullanıcılar', kullanicilar });
});

// KULLANICI FORMU: Kullanıcı ekleme/düzenleme formunu ekrana basar
function kullaniciFormu(res, hesap, hatalar = {}, durum = 200) {
  res.status(durum).render('admin/kullanici-form', { sayfaBasligi: hesap.id ? 'Kullanıcıyı düzenle' : 'Yeni kullanıcı', hesap, hatalar });
}

// DOĞRULAMA: Ad, e-posta benzersizliği ve şifre (min 8, harf+rakam) kontrolü
async function kullaniciDogrula(h, sifre, yeni, haricId) {
  const e = {};
  if (h.ad_soyad.length < 3) e.ad_soyad = 'Ad soyad en az 3 karakter olmalıdır.';
  const epostaSorunu = epostaBicimHatasi(h.eposta);
  if (epostaSorunu) e.eposta = epostaSorunu;
  else {
    const [[var_]] = await db.query('SELECT id FROM kullanicilar WHERE eposta = ? AND id <> ?', [h.eposta, haricId || 0]);
    if (var_) e.eposta = 'Bu e-posta başka bir hesapta kullanılıyor.';
  }
  if ((yeni || sifre) && (sifre.length < 8 || !/[a-zçğıöşü]/i.test(sifre) || !/\d/.test(sifre))) e.sifre = 'Şifre en az 8 karakter olmalı, harf ve rakam içermelidir.';
  return e;
}

// FORM OKUMA: Ad soyad, normalize e-posta ve rol ('admin' veya 'musteri') okur
const kullaniciOku = b => ({
  ad_soyad: metin(b.ad_soyad, 100), eposta: epostaNormal(metin(b.eposta, 150)), rol: b.rol === 'admin' ? 'admin' : 'musteri'
});

// YENİ KULLANICI SAYFASI: Boş kullanıcı formunu açar
router.get('/kullanicilar/yeni', (req, res) => kullaniciFormu(res, { ad_soyad: '', eposta: '', rol: 'musteri' }));

// KULLANICI EKLEME (CREATE): Şifreyi bcrypt ile hash'leyip yeni kullanıcı oluşturur
router.post('/kullanicilar/yeni', async (req, res) => {
  const h = kullaniciOku(req.body);
  const sifre = String(req.body.sifre || '');
  const hatalar = await kullaniciDogrula(h, sifre, true);
  if (Object.keys(hatalar).length) return kullaniciFormu(res, h, hatalar, 422);
  await db.query('INSERT INTO kullanicilar (ad_soyad, eposta, sifre_hash, rol) VALUES (?, ?, ?, ?)',
    [h.ad_soyad, h.eposta, await bcrypt.hash(sifre, 10), h.rol]);
  mesaj(req, 'basari', `${h.ad_soyad} eklendi.`);
  res.redirect('/admin/kullanicilar');
});

// KULLANICI DÜZENLEME SAYFASI: Seçili kullanıcıyı forma doldurur
router.get('/kullanicilar/:id/duzenle', async (req, res) => {
  const [[h]] = await db.query('SELECT id, ad_soyad, eposta, rol FROM kullanicilar WHERE id = ?', [tamSayi(req.params.id)]);
  if (!h) return bulunamadi(req, res, 'Kullanıcı');
  kullaniciFormu(res, h);
});

// KULLANICI GÜNCELLEME (UPDATE): Kendi yetkisini ve son admini düşürmeyi engeller; şifre varsa günceller
router.post('/kullanicilar/:id/duzenle', async (req, res) => {
  const [[eski]] = await db.query('SELECT id, rol FROM kullanicilar WHERE id = ?', [tamSayi(req.params.id)]);
  if (!eski) return bulunamadi(req, res, 'Kullanıcı');
  const h = { ...kullaniciOku(req.body), id: eski.id };
  const sifre = String(req.body.sifre || '');
  const hatalar = await kullaniciDogrula(h, sifre, false, eski.id);
  if (eski.id === req.session.kullanici.id && h.rol !== 'admin') hatalar.rol = 'Kendi yönetici yetkinizi kaldıramazsınız.';
  if (eski.rol === 'admin' && h.rol !== 'admin') {
    const [[{ adet }]] = await db.query("SELECT COUNT(*) AS adet FROM kullanicilar WHERE rol = 'admin'");
    if (adet <= 1) hatalar.rol = 'Sistemde en az bir yönetici kalmalıdır.';
  }
  if (Object.keys(hatalar).length) return kullaniciFormu(res, h, hatalar, 422);
  await db.query('UPDATE kullanicilar SET ad_soyad = ?, eposta = ?, rol = ? WHERE id = ?', [h.ad_soyad, h.eposta, h.rol, eski.id]);
  if (sifre) await db.query('UPDATE kullanicilar SET sifre_hash = ? WHERE id = ?', [await bcrypt.hash(sifre, 10), eski.id]);
  mesaj(req, 'basari', `${h.ad_soyad} güncellendi.`);
  res.redirect('/admin/kullanicilar');
});

// KULLANICI SİLME (DELETE): Kendi hesabını ve son admini silmeyi engeller; online kaydını temizler
router.post('/kullanicilar/:id/sil', async (req, res) => {
  const [[h]] = await db.query('SELECT id, ad_soyad, rol FROM kullanicilar WHERE id = ?', [tamSayi(req.params.id)]);
  if (!h) return bulunamadi(req, res, 'Kullanıcı');
  if (h.id === req.session.kullanici.id) {
    mesaj(req, 'hata', 'Kendi hesabınızı silemezsiniz.');
    return res.redirect('/admin/kullanicilar');
  }
  if (h.rol === 'admin') {
    const [[{ adet }]] = await db.query("SELECT COUNT(*) AS adet FROM kullanicilar WHERE rol = 'admin'");
    if (adet <= 1) { mesaj(req, 'hata', 'Son yönetici hesabı silinemez.'); return res.redirect('/admin/kullanicilar'); }
  }
  await db.query('DELETE FROM kullanicilar WHERE id = ?', [h.id]);
  await db.query('DELETE FROM online_kullanicilar WHERE kullanici_id = ?', [h.id]);
  onbellegiSifirla();
  mesaj(req, 'basari', `${h.ad_soyad} silindi. Soruları anonim olarak korunur.`);
  res.redirect('/admin/kullanicilar');
});

// ======================================================================
// SİPARİŞLER
// ======================================================================
// SİPARİŞ LİSTESİ: Durum filtresi ve sipariş no/ad/e-posta/tel aramasıyla listeler
router.get('/siparisler', async (req, res) => {
  const durum = DURUMLAR[req.query.durum] ? req.query.durum : 'tum';
  const q = metin(req.query.q, 60);
  const kosul = [];
  const p = [];
  if (durum !== 'tum') { kosul.push('s.durum = ?'); p.push(durum); }
  if (q) { const d = `%${q.replace(/[\\%_]/g, '\\module.exports = router;')}%`; kosul.push('(s.siparis_no LIKE ? OR s.ad_soyad LIKE ? OR s.eposta LIKE ? OR s.telefon LIKE ?)'); p.push(d, d, d, d); }
  const [siparisler] = await db.query(
    `SELECT s.*, SUM(k.adet) AS adet FROM siparisler s JOIN siparis_kalemleri k ON k.siparis_id = s.id
      ${kosul.length ? 'WHERE ' + kosul.join(' AND ') : ''} GROUP BY s.id ORDER BY s.olusturma DESC LIMIT 200`, p);
  const [sayimlar] = await db.query('SELECT durum, COUNT(*) AS adet FROM siparisler GROUP BY durum');
  const sayilar = { tum: sayimlar.reduce((t, x) => t + x.adet, 0) };
  sayimlar.forEach(x => { sayilar[x.durum] = x.adet; });
  res.render('admin/siparisler', { sayfaBasligi: 'Siparişler', siparisler, durum, q, sayilar, DURUMLAR, ODEMELER });
});

// SİPARİŞ DETAYI: Sipariş bilgileri, kalemleri ve durum güncelleme ekranını açar
router.get('/siparisler/:no', async (req, res) => {
  const [[siparis]] = await db.query(
    `SELECT s.*, k.ad_soyad AS uye_ad, k.eposta AS uye_eposta FROM siparisler s LEFT JOIN kullanicilar k ON k.id = s.kullanici_id
      WHERE s.siparis_no = ?`, [req.params.no]);
  if (!siparis) return bulunamadi(req, res, 'Sipariş');
  const [kalemler] = await db.query('SELECT * FROM siparis_kalemleri WHERE siparis_id = ? ORDER BY id', [siparis.id]);
  res.render('admin/siparis', { sayfaBasligi: `Sipariş ${siparis.siparis_no}`, siparis, kalemler, DURUMLAR, DURUM_SIRASI, ODEMELER, TESLIMATLAR });
});

// DURUM GÜNCELLEME: Kargoda takip no zorunlu; iptalde siparisIptal() ile stokları geri ekler
router.post('/siparisler/:no/durum', async (req, res) => {
  const [[siparis]] = await db.query('SELECT id, siparis_no, durum FROM siparisler WHERE siparis_no = ?', [req.params.no]);
  if (!siparis) return bulunamadi(req, res, 'Sipariş');
  const yeni = DURUMLAR[req.body.durum] ? req.body.durum : siparis.durum;
  const takip = metin(req.body.kargo_takip, 40) || null;
  const geri = `/admin/siparisler/${encodeURIComponent(siparis.siparis_no)}`;
  if (siparis.durum === 'iptal') { mesaj(req, 'hata', 'İptal edilmiş sipariş güncellenemez.'); return res.redirect(geri); }
  if (yeni === 'kargoda' && !takip) { mesaj(req, 'hata', 'Kargoya verilen sipariş için kargo takip numarası girin.'); return res.redirect(geri); }
  if (yeni === 'iptal') {
    await siparisIptal(siparis.id);
    mesaj(req, 'basari', `${siparis.siparis_no} iptal edildi, ürünler stoğa geri eklendi.`);
  } else {
    await db.query('UPDATE siparisler SET durum = ?, kargo_takip = ? WHERE id = ?', [yeni, takip, siparis.id]);
    mesaj(req, 'basari', `${siparis.siparis_no}: durum "${DURUMLAR[yeni].ad}" olarak kaydedildi.`);
  }
  res.redirect(geri);
});

// ======================================================================
// MESAJLAR VE E-BÜLTEN
// ======================================================================
// İLETİŞİM & BÜLTEN: Okunmamış/tüm iletişim mesajlarını veya e-bülten abonelerini listeler
router.get('/mesajlar', async (req, res) => {
  const filtre = ['okunmamis', 'tum', 'bulten'].includes(req.query.filtre) ? req.query.filtre : 'okunmamis';
  const [mesajlar] = filtre === 'bulten' ? [[]] : await db.query(
    `SELECT * FROM iletisim_mesajlari ${filtre === 'okunmamis' ? 'WHERE okundu = 0' : ''} ORDER BY olusturma DESC LIMIT 200`);
  const [aboneler] = filtre === 'bulten' ? await db.query('SELECT * FROM bulten_aboneleri ORDER BY olusturma DESC') : [[]];
  const [[sayilar]] = await db.query(
    'SELECT SUM(okundu = 0) AS okunmamis, COUNT(*) AS tum, (SELECT COUNT(*) FROM bulten_aboneleri) AS bulten FROM iletisim_mesajlari');
  res.render('admin/mesajlar', { sayfaBasligi: 'Mesajlar', filtre, mesajlar, aboneler, sayilar });
});

// OKUNDU (TOGGLE): Mesajın okundu/okunmadı durumunu tersine çevirir
router.post('/mesajlar/:id/okundu', async (req, res) => {
  await db.query('UPDATE iletisim_mesajlari SET okundu = 1 - okundu WHERE id = ?', [tamSayi(req.params.id)]);
  res.redirect(geriAdres(req, '/admin/mesajlar'));
});

// MESAJ SİLME: İletişim mesajını siler
router.post('/mesajlar/:id/sil', async (req, res) => {
  await db.query('DELETE FROM iletisim_mesajlari WHERE id = ?', [tamSayi(req.params.id)]);
  mesaj(req, 'basari', 'Mesaj silindi.');
  res.redirect(geriAdres(req, '/admin/mesajlar'));
});

// ABONE SİLME: E-posta adresini e-bülten listesinden çıkarır
router.post('/bulten/:id/sil', async (req, res) => {
  await db.query('DELETE FROM bulten_aboneleri WHERE id = ?', [tamSayi(req.params.id)]);
  mesaj(req, 'basari', 'Abone listeden çıkarıldı.');
  res.redirect('/admin/mesajlar?filtre=bulten');
});

module.exports = router;
