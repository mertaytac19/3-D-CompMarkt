// Ödeme (checkout) ve sipariş onayı. Ders projesidir: gerçek ödeme alınmaz, kart numarası saklanmaz.
const express = require('express');
const db = require('../db');
const { mesaj } = require('../utils/yardimci');
const { epostaNormal, epostaHatasi, telefonNormal, luhn, kartTuru } = require('../utils/dogrulama');
const { girisGerekli } = require('../middleware/yetki');
const { sepetDetay } = require('../services/sepet');
const { siparisOlustur, kargoUcreti, SiparisHatasi, DURUMLAR, ODEMELER, TESLIMATLAR } = require('../services/siparis');
const ILLER = require('../utils/iller');

const router = express.Router();

// Yalnızca ödeme sağlayıcılarının herkese açık test kartları kabul edilir (gerçek kartla "ödeme" yapılamaz)
const TEST_KARTLARI = ['4111111111111111', '5555555555554444', '4242424242424242', '5528790000000008', '9792030394440796'];

async function odemeSayfasi(req, res, form, hatalar = {}, durum = 200) {
  const sepet = await sepetDetay(req);
  if (!sepet.kalemler.length) {
    mesaj(req, 'uyari', 'Ödeme adımına geçmek için sepetinize ürün ekleyin.');
    return res.redirect('/sepet');
  }
  const kargo = kargoUcreti(sepet.araToplam, form.teslimat);
  res.status(durum).render('odeme', {
    sayfaBasligi: 'Ödeme', sepet, form, hatalar, ILLER, ODEMELER, TESLIMATLAR, TEST_KARTLARI,
    kargo, toplam: Math.round((sepet.araToplam + kargo) * 100) / 100
  });
}

router.get('/odeme', girisGerekli, async (req, res) => {
  const k = req.session.kullanici;
  // Önceki siparişteki adres bilgileri formu önceden doldurur
  const [[son]] = await db.query(
    'SELECT telefon, il, ilce, adres FROM siparisler WHERE kullanici_id = ? ORDER BY olusturma DESC LIMIT 1', [k.id]);
  await odemeSayfasi(req, res, {
    ad_soyad: k.ad, eposta: k.eposta, telefon: son ? son.telefon : '', il: son ? son.il : '', ilce: son ? son.ilce : '', adres: son ? son.adres : '',
    teslimat: 'kargo', odeme: 'kart'
  });
});

router.post('/odeme', girisGerekli, async (req, res) => {
  const b = req.body;
  const metin = (v, n) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, n);
  const form = {
    ad_soyad: metin(b.ad_soyad, 100), eposta: epostaNormal(b.eposta), telefon: metin(b.telefon, 20),
    il: metin(b.il, 40), ilce: metin(b.ilce, 60), adres: metin(b.adres, 400), siparis_notu: metin(b.siparis_notu, 500),
    teslimat: TESLIMATLAR[b.teslimat] ? b.teslimat : 'kargo', odeme: ODEMELER[b.odeme] ? b.odeme : '',
    kart_ad: metin(b.kart_ad, 60), kart_skt: metin(b.kart_skt, 5)
  };
  const hatalar = {};
  if (form.ad_soyad.length < 3 || !form.ad_soyad.includes(' ')) hatalar.ad_soyad = 'Adınızı ve soyadınızı yazın.';
  const epostaSorunu = await epostaHatasi(form.eposta);
  if (epostaSorunu) hatalar.eposta = epostaSorunu;
  const tel = telefonNormal(form.telefon);
  if (!tel) hatalar.telefon = 'Geçerli bir telefon numarası girin (ör. 0532 123 45 67).';
  else form.telefon = tel;
  if (!ILLER.includes(form.il)) hatalar.il = 'İl seçin.';
  if (form.ilce.length < 2) hatalar.ilce = 'İlçe girin.';
  if (form.adres.length < 10) hatalar.adres = 'Mahalle, sokak, bina ve daire bilgisiyle açık adresinizi yazın (en az 10 karakter).';
  if (!form.odeme) hatalar.odeme = 'Bir ödeme yöntemi seçin.';
  if (form.odeme === 'kapida' && form.teslimat === 'magaza') hatalar.odeme = 'Mağazadan teslimde ödemeyi kartla ya da havale ile yapabilirsiniz.';

  let kartOzet = null;
  if (form.odeme === 'kart') {
    const no = String(b.kart_no || '').replace(/[\s-]/g, '');
    const cvv = String(b.kart_cvv || '').trim();
    if (form.kart_ad.length < 3) hatalar.kart_ad = 'Kart üzerindeki adı yazın.';
    if (!/^\d{13,19}$/.test(no) || !luhn(no)) hatalar.kart_no = 'Kart numarası geçersiz.';
    else if (!TEST_KARTLARI.includes(no)) hatalar.kart_no = 'Bu bir ders projesidir: gerçek kart bilgisi girmeyin. Sayfadaki test kartlarından birini kullanın.';
    const skt = form.kart_skt.match(/^(\d{2})\s*\/\s*(\d{2})$/);
    const ay = skt ? Number(skt[1]) : 0, yil = skt ? 2000 + Number(skt[2]) : 0;
    const simdi = new Date();
    if (!skt || ay < 1 || ay > 12) hatalar.kart_skt = 'Son kullanma tarihini AA/YY biçiminde girin.';
    else if (yil < simdi.getFullYear() || (yil === simdi.getFullYear() && ay < simdi.getMonth() + 1)) hatalar.kart_skt = 'Kartın son kullanma tarihi geçmiş.';
    if (!/^\d{3,4}$/.test(cvv)) hatalar.kart_cvv = 'CVV 3 haneli olmalıdır.';
    if (!hatalar.kart_no) kartOzet = `${kartTuru(no)} •••• ${no.slice(-4)}`;
  }
  if (b.sozlesme !== '1') hatalar.sozlesme = 'Siparişi tamamlamak için ön bilgilendirme formunu ve mesafeli satış sözleşmesini onaylayın.';

  if (Object.keys(hatalar).length) return odemeSayfasi(req, res, form, hatalar, 422);

  try {
    const sonuc = await siparisOlustur(req.session.sepet || {}, { ...form, kartOzet }, req.session.kullanici.id);
    req.session.sepet = {};
    req.session.sonSiparis = sonuc.siparisNo;
    res.redirect(`/siparis/${encodeURIComponent(sonuc.siparisNo)}/tamamlandi`);
  } catch (e) {
    if (!(e instanceof SiparisHatasi)) throw e;
    mesaj(req, 'hata', e.message);
    res.redirect('/sepet');
  }
});

router.get('/siparis/:no/tamamlandi', girisGerekli, async (req, res, next) => {
  const [[siparis]] = await db.query('SELECT * FROM siparisler WHERE siparis_no = ? AND kullanici_id = ?', [req.params.no, req.session.kullanici.id]);
  if (!siparis) return next();
  const [kalemler] = await db.query('SELECT * FROM siparis_kalemleri WHERE siparis_id = ? ORDER BY id', [siparis.id]);
  res.render('siparis-tamam', { sayfaBasligi: 'Siparişiniz alındı', siparis, kalemler, DURUMLAR, ODEMELER, TESLIMATLAR });
});

module.exports = router;
