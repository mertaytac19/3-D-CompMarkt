// Sipariş oluşturma, iptal ve durum güncelleme. Stok ve toplam tutar her zaman sunucuda, işlem (transaction) içinde hesaplanır.
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');

const DURUMLAR = {
  alindi: { ad: 'Sipariş alındı', ikon: 'receipt', sinif: 'durum-bekliyor' },
  hazirlaniyor: { ad: 'Hazırlanıyor', ikon: 'box-seam', sinif: 'durum-bekliyor' },
  kargoda: { ad: 'Kargoya verildi', ikon: 'truck', sinif: 'durum-acik' },
  teslim: { ad: 'Teslim edildi', ikon: 'check2-circle', sinif: 'durum-acik' },
  iptal: { ad: 'İptal edildi', ikon: 'x-circle', sinif: 'durum-kapali' }
};
const DURUM_SIRASI = ['alindi', 'hazirlaniyor', 'kargoda', 'teslim'];
const ODEMELER = { kart: 'Kredi / banka kartı', kapida: 'Kapıda ödeme', havale: 'Havale / EFT' };
const TESLIMATLAR = { kargo: 'Adrese teslim (kargo)', magaza: 'Mağazadan teslim al' };

class SiparisHatasi extends Error {}

// CM + YYAAGG + 4 rakam (ör. CM2612131234)
function siparisNoUret() {
  const g = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }).replace(/-/g, '').slice(2);
  return 'CM' + g + String(crypto.randomInt(0, 10000)).padStart(4, '0');
}

function kargoUcreti(araToplam, teslimat) {
  if (teslimat === 'magaza' || araToplam >= config.ucretsizKargoLimiti) return 0;
  return config.kargoUcreti;
}

// sepet: { urunId: adet }, bilgi: doğrulanmış müşteri/teslimat/ödeme alanları
async function siparisOlustur(sepet, bilgi, kullaniciId) {
  const idler = Object.keys(sepet).map(Number).filter(n => Number.isInteger(n) && n > 0);
  if (!idler.length) throw new SiparisHatasi('Sepetiniz boş.');
  const baglanti = await db.getConnection();
  try {
    await baglanti.beginTransaction();
    // Satırları kilitle: aynı anda verilen iki sipariş aynı stoğu düşemez
    const [urunler] = await baglanti.query(
      'SELECT id, ad, slug, fiyat, stok, resim, aktif FROM urunler WHERE id IN (?) ORDER BY id FOR UPDATE', [idler]);
    const kalemler = [];
    for (const id of idler) {
      const u = urunler.find(x => x.id === id);
      const adet = Math.max(1, Math.min(10, Number.parseInt(sepet[id], 10) || 1));
      if (!u || !u.aktif) throw new SiparisHatasi('Sepetinizdeki bir ürün artık satışta değil. Sepetinizi kontrol edin.');
      if (u.stok < adet) throw new SiparisHatasi(`"${u.ad}" için stokta ${Math.max(0, u.stok)} adet kaldı. Sepetinizdeki adedi güncelleyin.`);
      kalemler.push({ u, adet });
    }
    const araToplam = Math.round(kalemler.reduce((t, k) => t + k.u.fiyat * k.adet, 0) * 100) / 100;
    const kargo = kargoUcreti(araToplam, bilgi.teslimat);
    const toplam = Math.round((araToplam + kargo) * 100) / 100;

    let siparisId, siparisNo;
    for (let deneme = 0; deneme < 5 && !siparisId; deneme++) {
      siparisNo = siparisNoUret();
      try {
        const [s] = await baglanti.query(
          `INSERT INTO siparisler (siparis_no, kullanici_id, ad_soyad, eposta, telefon, il, ilce, adres, teslimat, odeme, kart_ozet, ara_toplam, kargo, toplam, siparis_notu)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [siparisNo, kullaniciId, bilgi.ad_soyad, bilgi.eposta, bilgi.telefon, bilgi.il, bilgi.ilce, bilgi.adres, bilgi.teslimat,
            bilgi.odeme, bilgi.kartOzet || null, araToplam, kargo, toplam, bilgi.siparis_notu || null]);
        siparisId = s.insertId;
      } catch (e) {
        if (e.code !== 'ER_DUP_ENTRY') throw e; // sipariş numarası çakıştıysa yeniden üret
      }
    }
    if (!siparisId) throw new Error('Sipariş numarası üretilemedi.');

    for (const { u, adet } of kalemler) {
      await baglanti.query(
        'INSERT INTO siparis_kalemleri (siparis_id, urun_id, urun_ad, urun_slug, resim, birim_fiyat, adet) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [siparisId, u.id, u.ad, u.slug, u.resim, u.fiyat, adet]);
      await baglanti.query('UPDATE urunler SET stok = stok - ? WHERE id = ?', [adet, u.id]);
    }
    await baglanti.commit();
    return { id: siparisId, siparisNo, toplam };
  } catch (e) {
    await baglanti.rollback();
    throw e;
  } finally {
    baglanti.release();
  }
}

// İptal: durumu "iptal" yapar ve ürünleri stoğa geri ekler (yalnızca bir kez)
async function siparisIptal(siparisId) {
  const baglanti = await db.getConnection();
  try {
    await baglanti.beginTransaction();
    const [[s]] = await baglanti.query('SELECT durum FROM siparisler WHERE id = ? FOR UPDATE', [siparisId]);
    if (!s || s.durum === 'iptal') { await baglanti.rollback(); return false; }
    const [kalemler] = await baglanti.query('SELECT urun_id, adet FROM siparis_kalemleri WHERE siparis_id = ?', [siparisId]);
    for (const k of kalemler) if (k.urun_id) await baglanti.query('UPDATE urunler SET stok = stok + ? WHERE id = ?', [k.adet, k.urun_id]);
    await baglanti.query("UPDATE siparisler SET durum = 'iptal' WHERE id = ?", [siparisId]);
    await baglanti.commit();
    return true;
  } catch (e) {
    await baglanti.rollback();
    throw e;
  } finally {
    baglanti.release();
  }
}

module.exports = { siparisOlustur, siparisIptal, kargoUcreti, SiparisHatasi, DURUMLAR, DURUM_SIRASI, ODEMELER, TESLIMATLAR };
