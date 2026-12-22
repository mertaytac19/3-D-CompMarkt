// Kurumsal ve yasal sayfalar (KVKK, gizlilik, çerez, sözleşmeler), yardım (SSS, kargo, iade), iletişim formu,
// herkese açık soru-cevap listesi ve e-bülten aboneliği
const express = require('express');
const db = require('../db');
const { mesaj, geriAdres } = require('../utils/yardimci');
const { epostaNormal, epostaHatasi } = require('../utils/dogrulama');

const router = express.Router();

// Şirket bilgileri (ders projesi: kurgusal bilgiler, gerçek bir şirket değildir)
const SIRKET = {
  unvan: 'CompMarkt Bilişim Teknolojileri A.Ş.',
  adres: 'Örnek Mah. Teknoloji Cad. No: 1, 34000 Kadıköy / İstanbul',
  telefon: '0850 000 00 00',
  eposta: 'destek@compmarkt.com',
  kvkkEposta: 'kvkk@compmarkt.com',
  mersis: '0000-0000-0000-0000 (örnek)',
  calisma: 'Hafta içi 09.00-18.00, cumartesi 10.00-16.00'
};

// slug -> sayfa. grup: alt menüde ve site haritasında gruplamak için
const SAYFALAR = {
  hakkimizda: { baslik: 'Hakkımızda', grup: 'Kurumsal', ikon: 'building', aciklama: 'CompMarkt kimdir, ne yapar?' },
  iletisim: { baslik: 'İletişim', grup: 'Kurumsal', ikon: 'envelope', aciklama: 'Bize ulaşın: iletişim formu, telefon ve adres bilgileri.' },
  'sikca-sorulan-sorular': { baslik: 'Sıkça sorulan sorular', grup: 'Yardım', ikon: 'question-circle', aciklama: 'Sipariş, ödeme, kargo, iade ve garanti hakkında sık sorulan sorular.' },
  'kargo-ve-teslimat': { baslik: 'Kargo ve teslimat', grup: 'Yardım', ikon: 'truck', aciklama: 'Kargo ücretleri, teslimat süreleri ve mağazadan teslim.' },
  'iade-ve-degisim': { baslik: 'İade ve değişim', grup: 'Yardım', ikon: 'arrow-counterclockwise', aciklama: '14 gün içinde koşulsuz iade ve değişim koşulları.' },
  'garanti-ve-servis': { baslik: 'Garanti ve servis', grup: 'Yardım', ikon: 'shield-check', aciklama: 'Ürün garantisi ve teknik servis süreci.' },
  'kvkk-aydinlatma-metni': { baslik: 'KVKK aydınlatma metni', grup: 'Yasal', ikon: 'file-earmark-lock', aciklama: '6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında aydınlatma metni.' },
  'gizlilik-politikasi': { baslik: 'Gizlilik politikası', grup: 'Yasal', ikon: 'incognito', aciklama: 'Kişisel verilerinizin nasıl korunduğu.' },
  'cerez-politikasi': { baslik: 'Çerez politikası', grup: 'Yasal', ikon: 'cookie', aciklama: 'Sitede kullanılan çerezler ve tercihleriniz.' },
  'uyelik-sozlesmesi': { baslik: 'Üyelik sözleşmesi', grup: 'Yasal', ikon: 'person-check', aciklama: 'CompMarkt üyelik koşulları.' },
  'mesafeli-satis-sozlesmesi': { baslik: 'Mesafeli satış sözleşmesi', grup: 'Yasal', ikon: 'file-earmark-text', aciklama: '6502 sayılı Kanun kapsamında mesafeli satış sözleşmesi.' },
  'on-bilgilendirme-formu': { baslik: 'Ön bilgilendirme formu', grup: 'Yasal', ikon: 'info-circle', aciklama: 'Sipariş öncesi ön bilgilendirme formu.' }
};

const KONULAR = ['Sipariş', 'Ürün bilgisi', 'İade ve değişim', 'Garanti ve servis', 'Öneri / şikâyet', 'Diğer'];

router.use((req, res, next) => { res.locals.SIRKET = SIRKET; res.locals.KURUMSAL_SAYFALAR = SAYFALAR; next(); });

function sayfaGoster(slug, ek = {}) {
  const s = SAYFALAR[slug];
  return { sayfaBasligi: s.baslik, sayfaAciklamasi: s.aciklama, slug, sayfa: s, guncellemeTarihi: '13 Aralık 2026', ...ek };
}

// ---------- İletişim ----------
router.get('/iletisim', (req, res) => {
  const k = req.session.kullanici;
  res.render('kurumsal', sayfaGoster('iletisim', { form: { ad_soyad: k ? k.ad : '', eposta: k ? k.eposta : '', konu: req.query.konu || '' }, hatalar: {}, KONULAR }));
});

router.post('/iletisim', async (req, res) => {
  const metin = (v, n) => String(v ?? '').trim().slice(0, n);
  const form = { ad_soyad: metin(req.body.ad_soyad, 100).replace(/\s+/g, ' '), eposta: epostaNormal(req.body.eposta), konu: metin(req.body.konu, 60), mesaj: metin(req.body.mesaj, 3000) };
  const hatalar = {};
  if (form.ad_soyad.length < 3) hatalar.ad_soyad = 'Adınızı ve soyadınızı yazın.';
  const sorun = await epostaHatasi(form.eposta);
  if (sorun) hatalar.eposta = sorun;
  if (!KONULAR.includes(form.konu)) hatalar.konu = 'Bir konu seçin.';
  if (form.mesaj.length < 20) hatalar.mesaj = 'Mesajınız en az 20 karakter olmalıdır.';
  if (req.body.kvkk !== '1') hatalar.kvkk = 'Devam etmek için aydınlatma metnini okuduğunuzu onaylayın.';
  if (req.body.web_adresi) hatalar.mesaj = 'Mesaj gönderilemedi.'; // bot tuzağı (gizli alan)
  if (Object.keys(hatalar).length) return res.status(422).render('kurumsal', sayfaGoster('iletisim', { form, hatalar, KONULAR }));
  await db.query('INSERT INTO iletisim_mesajlari (kullanici_id, ad_soyad, eposta, konu, mesaj) VALUES (?, ?, ?, ?, ?)',
    [req.session.kullanici ? req.session.kullanici.id : null, form.ad_soyad, form.eposta, form.konu, form.mesaj]);
  mesaj(req, 'basari', 'Mesajınız bize ulaştı. En geç 1 iş günü içinde e-posta ile dönüş yapacağız.');
  res.redirect('/iletisim');
});

// ---------- Diğer kurumsal / yasal sayfalar ----------
for (const slug of Object.keys(SAYFALAR)) {
  if (slug === 'iletisim') continue;
  router.get('/' + slug, (req, res) => res.render('kurumsal', sayfaGoster(slug)));
}

// ---------- Herkese açık soru-cevap ----------
router.get('/soru-cevap', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const sayfa = Math.max(1, Number.parseInt(req.query.sayfa, 10) || 1);
  const SAYFA_BASINA = 10;
  const kosul = ['s.yayinda = 1', 's.cevap IS NOT NULL', 'u.aktif = 1'];
  const p = [];
  if (q.length >= 2) { const d = `%${q.replace(/[\\%_]/g, '\\$&')}%`; kosul.push('(s.soru LIKE ? OR s.cevap LIKE ? OR u.ad LIKE ?)'); p.push(d, d, d); }
  const [[{ toplam }]] = await db.query(`SELECT COUNT(*) AS toplam FROM sorular s JOIN urunler u ON u.id = s.urun_id WHERE ${kosul.join(' AND ')}`, p);
  const [sorular] = await db.query(
    `SELECT s.soru, s.cevap, s.olusturma, s.cevap_tarihi, u.ad AS urun_ad, u.slug AS urun_slug, u.resim, k.ikon, kl.ad_soyad
       FROM sorular s JOIN urunler u ON u.id = s.urun_id JOIN kategoriler k ON k.id = u.kategori_id
       LEFT JOIN kullanicilar kl ON kl.id = s.kullanici_id
      WHERE ${kosul.join(' AND ')} ORDER BY s.cevap_tarihi DESC LIMIT ? OFFSET ?`, [...p, SAYFA_BASINA, (sayfa - 1) * SAYFA_BASINA]);
  const [[{ bekleyen }]] = await db.query('SELECT COUNT(*) AS bekleyen FROM sorular WHERE cevap IS NULL');
  res.render('soru-cevap', {
    sayfaBasligi: 'Soru & cevap', sayfaAciklamasi: 'Ürünler hakkında müşterilerimizin sorduğu sorular ve uzman yanıtları.',
    sorular, q, sayfa, sayfaSayisi: Math.max(1, Math.ceil(toplam / SAYFA_BASINA)), toplam, bekleyen
  });
});

// ---------- E-bülten ----------
router.post('/bulten', async (req, res) => {
  const eposta = epostaNormal(req.body.eposta);
  const donus = geriAdres(req, '/') + '#bulten';
  const sorun = await epostaHatasi(eposta);
  if (sorun) { mesaj(req, 'hata', 'E-bülten: ' + sorun); return res.redirect(donus); }
  if (req.body.kvkk !== '1') { mesaj(req, 'hata', 'E-bülten için aydınlatma metnini onaylayın.'); return res.redirect(donus); }
  const [s] = await db.query('INSERT IGNORE INTO bulten_aboneleri (eposta) VALUES (?)', [eposta]);
  mesaj(req, 'basari', s.affectedRows ? 'E-bültene abone oldunuz. Kampanyalardan ilk siz haberdar olacaksınız.' : 'Bu e-posta adresi zaten e-bültene kayıtlı.');
  res.redirect(donus);
});

module.exports = router;
module.exports.SAYFALAR = SAYFALAR;
