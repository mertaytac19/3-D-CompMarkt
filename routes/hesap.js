// Kayıt, giriş (müşteri + yönetici), çıkış ve hesabım (profil, şifre, siparişler, favoriler)
const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../db');
const config = require('../config');
const { mesaj, guvenliDonus, geriAdres } = require('../utils/yardimci');
const { epostaNormal, epostaBicimHatasi, epostaHatasi } = require('../utils/dogrulama');
const { girisGerekli } = require('../middleware/yetki');
const { kilitDurumu, hataliDeneme, basariliGiris } = require('../middleware/giris-siniri');
const { onbellegiSifirla } = require('../services/istatistik');
const { siparisIptal, DURUMLAR } = require('../services/siparis');

const router = express.Router();
// Olmayan e-postalarda da bcrypt çalıştırılır; böylece yanıt süresinden hesap varlığı anlaşılamaz
const SAHTE_HASH = bcrypt.hashSync('compmarkt-sahte-sifre', 10);

// Yeni şifre kuralı: en az 8 karakter, en az bir harf ve bir rakam
function sifreHatasi(sifre) {
  if (sifre.length < 8) return 'Şifre en az 8 karakter olmalıdır.';
  if (sifre.length > 72) return 'Şifre en fazla 72 karakter olabilir.';
  if (!/[a-zçğıöşü]/i.test(sifre) || !/\d/.test(sifre)) return 'Şifre en az bir harf ve bir rakam içermelidir.';
  return null;
}

// Oturum sabitleme saldırısına karşı girişte oturum kimliği yenilenir; sepet korunur.
function oturumAc(req, k) {
  const eskiId = req.sessionID;
  const { sepet, ziyaretTarihi } = req.session;
  return new Promise((tamam, hata) => {
    req.session.regenerate(err => {
      if (err) return hata(err);
      req.session.sepet = sepet || {};
      req.session.ziyaretTarihi = ziyaretTarihi;
      req.session.kullanici = { id: k.id, ad: k.ad_soyad, eposta: k.eposta, rol: k.rol };
      db.query('DELETE FROM online_kullanicilar WHERE oturum_id = ?', [eskiId]).catch(() => {});
      onbellegiSifirla();
      tamam();
    });
  });
}

function hatirlaAyarla(res, eposta, hatirla) {
  if (hatirla) res.cookie('hatirla_eposta', eposta, { maxAge: config.hatirlaGun * 864e5, httpOnly: true, sameSite: 'lax' });
  else res.clearCookie('hatirla_eposta');
}

// ---------- Giriş ----------
// Müşteri girişi /giris, yönetici girişi /giris/admin adresindedir. Sitede yönetim paneline bağlantı yoktur.
function girisFormu(res, yonetici, veri, durum = 200) {
  res.status(durum).render('giris', {
    sayfaBasligi: yonetici ? 'Yönetici girişi' : 'Giriş yap',
    yonetici, form: {}, donus: '', hata: null, hatalar: {}, ...veri
  });
}

function girisSayfasi(yonetici) {
  return (req, res) => {
    const k = req.session.kullanici;
    if (k && (!yonetici || k.rol === 'admin')) return res.redirect(yonetici ? '/admin' : '/');
    const hatirlanan = yonetici ? '' : req.cookies.hatirla_eposta || '';
    girisFormu(res, yonetici, {
      form: { eposta: hatirlanan, hatirla: Boolean(hatirlanan) },
      donus: guvenliDonus(req.query.donus, '')
    });
  };
}

function girisIslemi(yonetici) {
  return async (req, res) => {
    const eposta = epostaNormal(req.body.eposta);
    const sifre = String(req.body.sifre || '');
    const hatirla = !yonetici && req.body.hatirla === '1';
    const donus = guvenliDonus(req.body.donus, '');
    const form = { eposta, hatirla };

    const bicim = epostaBicimHatasi(eposta, { siki: false });
    if (bicim) return girisFormu(res, yonetici, { form, donus, hatalar: { eposta: bicim } }, 422);
    if (!sifre) return girisFormu(res, yonetici, { form, donus, hatalar: { sifre: 'Şifrenizi girin.' } }, 422);

    const kilit = kilitDurumu(req.ip, eposta);
    if (kilit) {
      return girisFormu(res, yonetici, { form, donus, hata: `Çok fazla hatalı deneme yapıldı. Güvenliğiniz için giriş ${kilit} dakika kilitlendi.` }, 429);
    }

    const [[k]] = await db.query('SELECT * FROM kullanicilar WHERE eposta = ?', [eposta]);
    const dogru = await bcrypt.compare(sifre, k ? k.sifre_hash : SAHTE_HASH);
    // Yönetici sayfasında müşteri hesabı da "hatalı" sayılır: panelin hangi hesaplara açık olduğu belli edilmez
    if (!k || !dogru || (yonetici && k.rol !== 'admin')) {
      const kalan = hataliDeneme(req.ip, eposta);
      const ek = kalan > 0 && kalan <= 2 ? ` ${kalan} deneme hakkınız kaldı.` : '';
      return girisFormu(res, yonetici, {
        form, donus,
        hata: (yonetici ? 'E-posta, şifre ya da yetki hatalı.' : 'E-posta adresi veya şifre hatalı.') + ek
      }, 401);
    }
    basariliGiris(req.ip, eposta);
    if (!yonetici) hatirlaAyarla(res, eposta, hatirla);
    await oturumAc(req, k);
    await db.query('UPDATE kullanicilar SET son_giris = NOW() WHERE id = ?', [k.id]);
    mesaj(req, 'basari', `Hoş geldin, ${k.ad_soyad.split(' ')[0]}!`);
    res.redirect(yonetici ? '/admin' : donus || '/');
  };
}

router.get('/giris', girisSayfasi(false));
router.post('/giris', girisIslemi(false));
router.get('/giris/admin', girisSayfasi(true));
router.post('/giris/admin', girisIslemi(true));

// ---------- Kayıt ----------
router.get('/kayit', (req, res) => {
  if (req.session.kullanici) return res.redirect('/');
  res.render('kayit', { sayfaBasligi: 'Üye ol', form: {}, hatalar: {}, donus: guvenliDonus(req.query.donus, '') });
});

router.post('/kayit', async (req, res) => {
  const form = {
    ad_soyad: String(req.body.ad_soyad || '').trim().replace(/\s+/g, ' '),
    eposta: epostaNormal(req.body.eposta),
    bulten: req.body.bulten === '1'
  };
  const sifre = String(req.body.sifre || '');
  const sifre2 = String(req.body.sifre_tekrar || '');
  const hatalar = {};
  if (form.ad_soyad.length < 3 || form.ad_soyad.length > 100) hatalar.ad_soyad = 'Ad soyad 3-100 karakter olmalıdır.';
  else if (!/^[a-zçğıöşüâîû.'\- ]+$/i.test(form.ad_soyad) || !form.ad_soyad.includes(' ')) hatalar.ad_soyad = 'Adınızı ve soyadınızı harflerle, aralarında boşluk bırakarak yazın.';
  const epostaSorunu = await epostaHatasi(form.eposta);
  if (epostaSorunu) hatalar.eposta = epostaSorunu;
  const sifreSorunu = sifreHatasi(sifre);
  if (sifreSorunu) hatalar.sifre = sifreSorunu;
  else if (sifre !== sifre2) hatalar.sifre_tekrar = 'Şifreler eşleşmiyor.';
  if (!hatalar.eposta) {
    const [[var_]] = await db.query('SELECT id FROM kullanicilar WHERE eposta = ?', [form.eposta]);
    if (var_) hatalar.eposta = 'Bu e-posta adresiyle zaten bir hesap var.';
  }
  if (req.body.kosullar !== '1') hatalar.kosullar = 'Devam etmek için üyelik sözleşmesini ve KVKK aydınlatma metnini onaylayın.';
  if (Object.keys(hatalar).length) return res.status(422).render('kayit', { sayfaBasligi: 'Üye ol', form, hatalar, donus: guvenliDonus(req.body.donus, '') });

  const hash = await bcrypt.hash(sifre, 10);
  const [sonuc] = await db.query(
    "INSERT INTO kullanicilar (ad_soyad, eposta, sifre_hash, rol, son_giris) VALUES (?, ?, ?, 'musteri', NOW())",
    [form.ad_soyad, form.eposta, hash]);
  if (form.bulten) await db.query('INSERT IGNORE INTO bulten_aboneleri (eposta) VALUES (?)', [form.eposta]);
  await oturumAc(req, { id: sonuc.insertId, ad_soyad: form.ad_soyad, eposta: form.eposta, rol: 'musteri' });
  mesaj(req, 'basari', 'Üyeliğiniz oluşturuldu. CompMarkt\'a hoş geldiniz!');
  res.redirect(guvenliDonus(req.body.donus, '/'));
});

// ---------- Çıkış ----------
router.post('/cikis', (req, res) => {
  const eskiId = req.sessionID;
  req.session.regenerate(() => {
    db.query('DELETE FROM online_kullanicilar WHERE oturum_id = ?', [eskiId]).catch(() => {});
    onbellegiSifirla();
    mesaj(req, 'basari', 'Çıkış yaptınız. Yine bekleriz!');
    res.redirect('/');
  });
});

// Formlarda canlı e-posta kontrolü: biçim + alan adının e-posta alıp almadığı (DNS/MX). Hesap varlığını açığa çıkarmaz.
router.post('/eposta-kontrol', async (req, res) => {
  res.json({ hata: await epostaHatasi(epostaNormal(req.body.eposta)) });
});

// ---------- Hesabım ----------
async function hesapBilgisi(id) {
  const [[k]] = await db.query('SELECT id, ad_soyad, eposta, rol, olusturma, son_giris FROM kullanicilar WHERE id = ?', [id]);
  return k;
}

router.get('/hesabim', girisGerekli, async (req, res) => {
  const id = req.session.kullanici.id;
  const k = await hesapBilgisi(id);
  const [sorular] = await db.query(
    `SELECT s.soru, s.cevap, s.olusturma, s.cevap_tarihi, u.ad AS urun_ad, u.slug AS urun_slug
       FROM sorular s JOIN urunler u ON u.id = s.urun_id WHERE s.kullanici_id = ? ORDER BY s.olusturma DESC`, [id]);
  const [siparisler] = await db.query(
    `SELECT s.siparis_no, s.toplam, s.durum, s.olusturma, COUNT(k.id) AS kalem, SUM(k.adet) AS adet
       FROM siparisler s JOIN siparis_kalemleri k ON k.siparis_id = s.id
      WHERE s.kullanici_id = ? GROUP BY s.id ORDER BY s.olusturma DESC LIMIT 3`, [id]);
  const [[{ siparisSayisi }]] = await db.query('SELECT COUNT(*) AS siparisSayisi FROM siparisler WHERE kullanici_id = ?', [id]);
  const [[{ favoriSayisi }]] = await db.query('SELECT COUNT(*) AS favoriSayisi FROM favoriler WHERE kullanici_id = ?', [id]);
  res.render('hesabim', { sayfaBasligi: 'Hesabım', hesapSekme: 'ozet', hesap: k, sorular, siparisler, siparisSayisi, favoriSayisi, DURUMLAR });
});

// ---------- Profil ve şifre ----------
router.get('/hesabim/profil', girisGerekli, async (req, res) => {
  const k = await hesapBilgisi(req.session.kullanici.id);
  res.render('hesap-profil', { sayfaBasligi: 'Profil ve şifre', hesapSekme: 'profil', hesap: k, form: k, hatalar: {}, sifreHatalari: {} });
});

router.post('/hesabim/profil', girisGerekli, async (req, res) => {
  const k = await hesapBilgisi(req.session.kullanici.id);
  const form = { ad_soyad: String(req.body.ad_soyad || '').trim().replace(/\s+/g, ' '), eposta: epostaNormal(req.body.eposta) };
  const hatalar = {};
  if (form.ad_soyad.length < 3 || form.ad_soyad.length > 100 || !form.ad_soyad.includes(' ')) hatalar.ad_soyad = 'Adınızı ve soyadınızı yazın (3-100 karakter).';
  if (form.eposta !== k.eposta) {
    const sorun = await epostaHatasi(form.eposta);
    if (sorun) hatalar.eposta = sorun;
    else {
      const [[var_]] = await db.query('SELECT id FROM kullanicilar WHERE eposta = ? AND id <> ?', [form.eposta, k.id]);
      if (var_) hatalar.eposta = 'Bu e-posta adresi başka bir hesapta kullanılıyor.';
    }
    // E-posta değişikliği mevcut şifreyle onaylanır
    if (!hatalar.eposta) {
      const [[s]] = await db.query('SELECT sifre_hash FROM kullanicilar WHERE id = ?', [k.id]);
      if (!(await bcrypt.compare(String(req.body.mevcut_sifre || ''), s.sifre_hash))) hatalar.mevcut_sifre = 'E-postayı değiştirmek için mevcut şifrenizi doğru girin.';
    }
  }
  if (Object.keys(hatalar).length) {
    return res.status(422).render('hesap-profil', { sayfaBasligi: 'Profil ve şifre', hesapSekme: 'profil', hesap: k, form, hatalar, sifreHatalari: {} });
  }
  await db.query('UPDATE kullanicilar SET ad_soyad = ?, eposta = ? WHERE id = ?', [form.ad_soyad, form.eposta, k.id]);
  req.session.kullanici.ad = form.ad_soyad;
  req.session.kullanici.eposta = form.eposta;
  mesaj(req, 'basari', 'Profil bilgileriniz güncellendi.');
  res.redirect('/hesabim/profil');
});

router.post('/hesabim/sifre', girisGerekli, async (req, res) => {
  const k = await hesapBilgisi(req.session.kullanici.id);
  const [[s]] = await db.query('SELECT sifre_hash FROM kullanicilar WHERE id = ?', [k.id]);
  const mevcut = String(req.body.mevcut_sifre || '');
  const yeni = String(req.body.yeni_sifre || '');
  const sifreHatalari = {};
  if (!(await bcrypt.compare(mevcut, s.sifre_hash))) sifreHatalari.mevcut_sifre = 'Mevcut şifreniz hatalı.';
  const sorun = sifreHatasi(yeni);
  if (sorun) sifreHatalari.yeni_sifre = sorun;
  else if (yeni !== String(req.body.yeni_sifre_tekrar || '')) sifreHatalari.yeni_sifre_tekrar = 'Yeni şifreler eşleşmiyor.';
  else if (yeni === mevcut) sifreHatalari.yeni_sifre = 'Yeni şifre mevcut şifreden farklı olmalıdır.';
  if (Object.keys(sifreHatalari).length) {
    return res.status(422).render('hesap-profil', { sayfaBasligi: 'Profil ve şifre', hesapSekme: 'profil', hesap: k, form: k, hatalar: {}, sifreHatalari, sifreAcik: true });
  }
  await db.query('UPDATE kullanicilar SET sifre_hash = ? WHERE id = ?', [await bcrypt.hash(yeni, 10), k.id]);
  // Diğer cihazlardaki açık oturumlar kapatılır (bu oturum hariç)
  await db.query("DELETE FROM oturumlar WHERE oturum_id <> ? AND veri LIKE ?", [req.sessionID, `%"kullanici":{"id":${Number(k.id)},%`]);
  mesaj(req, 'basari', 'Şifreniz değiştirildi. Diğer cihazlardaki oturumlarınız kapatıldı.');
  res.redirect('/hesabim/profil');
});

// ---------- Siparişlerim ----------
router.get('/hesabim/siparisler', girisGerekli, async (req, res) => {
  const [siparisler] = await db.query(
    `SELECT s.id, s.siparis_no, s.toplam, s.durum, s.olusturma, s.odeme, s.teslimat, SUM(k.adet) AS adet
       FROM siparisler s JOIN siparis_kalemleri k ON k.siparis_id = s.id
      WHERE s.kullanici_id = ? GROUP BY s.id ORDER BY s.olusturma DESC`, [req.session.kullanici.id]);
  const idler = siparisler.map(s => s.id);
  const [kalemler] = idler.length
    ? await db.query('SELECT siparis_id, urun_ad, urun_slug, resim, adet FROM siparis_kalemleri WHERE siparis_id IN (?) ORDER BY id', [idler])
    : [[]];
  for (const s of siparisler) s.kalemler = kalemler.filter(k => k.siparis_id === s.id);
  res.render('hesap-siparisler', { sayfaBasligi: 'Siparişlerim', hesapSekme: 'siparisler', siparisler, DURUMLAR });
});

router.get('/hesabim/siparisler/:no', girisGerekli, async (req, res, next) => {
  const [[siparis]] = await db.query('SELECT * FROM siparisler WHERE siparis_no = ? AND kullanici_id = ?', [req.params.no, req.session.kullanici.id]);
  if (!siparis) return next();
  const [kalemler] = await db.query('SELECT * FROM siparis_kalemleri WHERE siparis_id = ? ORDER BY id', [siparis.id]);
  res.render('hesap-siparis', { sayfaBasligi: `Sipariş ${siparis.siparis_no}`, hesapSekme: 'siparisler', siparis, kalemler, DURUMLAR });
});

router.post('/hesabim/siparisler/:no/iptal', girisGerekli, async (req, res) => {
  const [[siparis]] = await db.query('SELECT id, siparis_no, durum FROM siparisler WHERE siparis_no = ? AND kullanici_id = ?', [req.params.no, req.session.kullanici.id]);
  if (!siparis) { mesaj(req, 'hata', 'Sipariş bulunamadı.'); return res.redirect('/hesabim/siparisler'); }
  if (siparis.durum !== 'alindi') {
    mesaj(req, 'hata', 'Bu sipariş hazırlanmaya başladığı için iptal edilemiyor. Teslim aldıktan sonra iade talebi oluşturabilirsiniz.');
  } else {
    await siparisIptal(siparis.id);
    mesaj(req, 'basari', `${siparis.siparis_no} numaralı siparişiniz iptal edildi. Ödemeniz varsa 3-7 iş günü içinde iade edilir.`);
  }
  res.redirect(`/hesabim/siparisler/${encodeURIComponent(siparis.siparis_no)}`);
});

// ---------- Favoriler ----------
router.get('/hesabim/favoriler', girisGerekli, async (req, res) => {
  const [urunler] = await db.query(
    `SELECT u.id, u.ad, u.slug, u.marka, u.fiyat, u.eski_fiyat, u.stok, u.resim, u.kisa_aciklama, u.one_cikanlar,
            k.ad AS kategori_ad, k.slug AS kategori_slug, k.ikon, k.parca_turu
       FROM favoriler f JOIN urunler u ON u.id = f.urun_id JOIN kategoriler k ON k.id = u.kategori_id
      WHERE f.kullanici_id = ? AND u.aktif = 1 ORDER BY f.olusturma DESC`, [req.session.kullanici.id]);
  res.render('hesap-favoriler', { sayfaBasligi: 'Favorilerim', hesapSekme: 'favoriler', urunler });
});

// Favoriye ekle / çıkar (aç-kapa). JavaScript ile çağrılırsa JSON döner, aksi halde geri yönlendirir.
router.post('/favori/:id', async (req, res) => {
  const json = (req.get('accept') || '').includes('application/json');
  if (!req.session.kullanici) {
    if (json) return res.status(401).json({ giris: true, adres: '/giris?donus=' + encodeURIComponent(geriAdres(req)) });
    mesaj(req, 'uyari', 'Favorilere eklemek için giriş yapın.');
    return res.redirect('/giris?donus=' + encodeURIComponent(geriAdres(req)));
  }
  const urunId = Number.parseInt(req.params.id, 10);
  const [[urun]] = Number.isInteger(urunId) ? await db.query('SELECT id, ad FROM urunler WHERE id = ? AND aktif = 1', [urunId]) : [[null]];
  if (!urun) {
    if (json) return res.status(404).json({ hata: 'Ürün bulunamadı.' });
    mesaj(req, 'hata', 'Ürün bulunamadı.');
    return res.redirect(geriAdres(req));
  }
  const kid = req.session.kullanici.id;
  const [sonuc] = await db.query('DELETE FROM favoriler WHERE kullanici_id = ? AND urun_id = ?', [kid, urun.id]);
  const eklendi = sonuc.affectedRows === 0;
  if (eklendi) await db.query('INSERT IGNORE INTO favoriler (kullanici_id, urun_id) VALUES (?, ?)', [kid, urun.id]);
  const [[{ adet }]] = await db.query('SELECT COUNT(*) AS adet FROM favoriler WHERE kullanici_id = ?', [kid]);
  if (json) return res.json({ eklendi, adet });
  mesaj(req, 'basari', eklendi ? `"${urun.ad}" favorilerine eklendi.` : `"${urun.ad}" favorilerinden çıkarıldı.`);
  res.redirect(guvenliDonus(req.body.donus, geriAdres(req)));
});

module.exports = router;
