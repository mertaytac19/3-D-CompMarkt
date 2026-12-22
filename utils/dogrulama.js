// Form doğrulama yardımcıları: e-posta, telefon, kart (test) numarası
const dns = require('dns').promises;

// E-posta biçimi: yerel kısım ASCII harf/rakam ve . _ % + - ; alan adı en az iki parçalı, uzantı yalnızca harf.
// Ardışık nokta, başta/sonda nokta ve tire ile başlayan/biten alan adı parçaları reddedilir.
const YEREL = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?$/i;
const ALAN_PARCASI = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

// Sık yapılan yazım hataları -> doğru alan adı
const YAZIM_HATALARI = {
  'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmail.comm': 'gmail.com', 'gmail.com.tr': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmai.com': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com', 'yahoo.con': 'yahoo.com', 'yaho.com': 'yahoo.com', 'icloud.con': 'icloud.com',
  'yandex.con': 'yandex.com', 'windowslive.con': 'windowslive.com'
};

// Geçici (tek kullanımlık) e-posta servisleri
const GECICI = new Set(['mailinator.com', 'yopmail.com', '10minutemail.com', 'guerrillamail.com', 'tempmail.com', 'temp-mail.org', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'dispostable.com']);

function epostaNormal(deger) {
  return String(deger || '').trim().toLowerCase();
}

// Biçim denetimi. Hata varsa Türkçe mesaj, yoksa null döner.
// siki: false -> temel yapı + bariz yazım hatası (girişte kullanılır; sağlayıcıya özel kurallar eski kayıtları engellemesin diye atlanır)
function epostaBicimHatasi(eposta, { siki = true } = {}) {
  const e = epostaNormal(eposta);
  if (!e) return 'E-posta adresi gerekli.';
  if (e.length > 150) return 'E-posta adresi en fazla 150 karakter olabilir.';
  if (/\s/.test(e)) return 'E-posta adresinde boşluk olamaz.';
  if (/[çğıöşü]/i.test(e)) return 'E-posta adresinde Türkçe karakter (ç, ğ, ı, ö, ş, ü) kullanılamaz.';
  const parca = e.split('@');
  if (parca.length !== 2) return 'E-posta adresi tek bir "@" işareti içermelidir (ör. ad@ornek.com).';
  const [yerel, alan] = parca;
  if (!yerel || !YEREL.test(yerel) || yerel.includes('..')) return 'E-posta adresinin "@" öncesi geçersiz.';
  const alanParcalari = alan.split('.');
  if (alanParcalari.length < 2 || !alanParcalari.every(p => ALAN_PARCASI.test(p))) return 'E-posta adresinin alan adı geçersiz (ör. gmail.com).';
  const uzanti = alanParcalari[alanParcalari.length - 1];
  if (!/^[a-z]{2,24}$/.test(uzanti)) return 'E-posta adresinin uzantısı geçersiz (ör. .com, .com.tr).';
  if (YAZIM_HATALARI[alan]) return `"${alan}" yazımı hatalı görünüyor. "${yerel}@${YAZIM_HATALARI[alan]}" mi demek istediniz?`;
  if (!siki) return null;
  if (GECICI.has(alan)) return 'Geçici e-posta servisleri kabul edilmiyor. Lütfen kalıcı bir adres girin.';
  // Büyük sağlayıcıların kendi kullanıcı adı kuralları
  const temel = yerel.split('+')[0];
  if (alan === 'gmail.com' || alan === 'googlemail.com') {
    const harfler = temel.replace(/\./g, '');
    if (!/^[a-z0-9.]+$/.test(temel)) return 'Gmail adresleri yalnızca harf, rakam ve nokta içerebilir.';
    if (harfler.length < 6 || harfler.length > 30) return 'Gmail kullanıcı adları 6-30 karakter uzunluğunda olur. Adresi kontrol edin.';
  }
  if (/^(hotmail|outlook|live|msn)\.(com|com\.tr)$/.test(alan) && !/^[a-z][a-z0-9._-]{0,63}$/.test(temel)) {
    return 'Outlook/Hotmail adresleri bir harfle başlamalı; yalnızca harf, rakam, nokta, alt çizgi ve tire içerebilir.';
  }
  return null;
}

// Alan adının e-posta alıp alamadığını DNS (MX) kaydıyla kontrol eder.
// İnternet yoksa ya da DNS yanıt vermezse kullanıcı engellenmez (true döner).
const mxOnbellek = new Map();
async function alanAdiEpostaAlir(alan) {
  if (mxOnbellek.has(alan)) return mxOnbellek.get(alan);
  const zamanAsimi = new Promise(cozum => setTimeout(() => cozum('zaman'), 2500));
  let sonuc = true;
  try {
    const mx = await Promise.race([dns.resolveMx(alan), zamanAsimi]);
    if (mx !== 'zaman') sonuc = Array.isArray(mx) && mx.some(k => k.exchange && k.exchange !== '.');
  } catch (e) {
    if (e.code === 'ENOTFOUND' || e.code === 'ENODATA') {
      // MX yoksa A kaydı olan alan adları da posta alabilir (RFC 5321)
      try { await dns.resolve4(alan); sonuc = true; } catch { sonuc = false; }
    } // ağ hatası (ECONNREFUSED, ETIMEOUT, ESERVFAIL): engelleme
  }
  if (mxOnbellek.size > 500) mxOnbellek.clear();
  mxOnbellek.set(alan, sonuc);
  return sonuc;
}

// Tam denetim: biçim + alan adı. Kayıt ve iletişim gibi yeni adres alınan yerlerde kullanılır.
async function epostaHatasi(eposta, { alanAdiKontrol = true } = {}) {
  const bicim = epostaBicimHatasi(eposta);
  if (bicim) return bicim;
  if (!alanAdiKontrol) return null;
  const alan = epostaNormal(eposta).split('@')[1];
  if (/\.(test|example|invalid|localhost)$/.test(alan) || alan === 'ornek.com' || alan === 'compmarkt.com') return null; // örnek/test adresleri
  if (!(await alanAdiEpostaAlir(alan))) return `"${alan}" alan adı e-posta almıyor. Adresi kontrol edin.`;
  return null;
}

// Türkiye cep / sabit telefon: 05xx xxx xx xx ya da +90 5xx ... -> "0532 123 45 67"
function telefonNormal(deger) {
  let r = String(deger || '').replace(/[^\d+]/g, '');
  if (r.startsWith('+90')) r = '0' + r.slice(3);
  else if (r.startsWith('90') && r.length === 12) r = '0' + r.slice(2);
  else if (r.length === 10 && !r.startsWith('0')) r = '0' + r;
  if (!/^0[2-5]\d{9}$/.test(r)) return null;
  return `${r.slice(0, 4)} ${r.slice(4, 7)} ${r.slice(7, 9)} ${r.slice(9)}`;
}

// Luhn algoritması (kart numarası sağlaması)
function luhn(numara) {
  let toplam = 0;
  for (let i = 0; i < numara.length; i++) {
    let d = Number(numara[numara.length - 1 - i]);
    if (i % 2) { d *= 2; if (d > 9) d -= 9; }
    toplam += d;
  }
  return toplam % 10 === 0;
}

function kartTuru(numara) {
  if (/^4/.test(numara)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(numara)) return 'Mastercard';
  if (/^9792/.test(numara)) return 'Troy';
  if (/^3[47]/.test(numara)) return 'Amex';
  return 'Kart';
}

module.exports = { epostaNormal, epostaBicimHatasi, epostaHatasi, alanAdiEpostaAlir, telefonNormal, luhn, kartTuru };
