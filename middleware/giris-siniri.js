// Kaba kuvvet (brute force) koruması: aynı IP + e-posta ile 15 dakikada 5 hatalı giriş denemesinden sonra
// giriş 10 dakika kilitlenir. Ayrıca tek IP'den 15 dakikada 30 hatalı deneme sınırı vardır.
// Bellekte tutulur (sunucu yeniden başlarsa sayaçlar sıfırlanır); ders projesi için yeterlidir.
const PENCERE = 15 * 60 * 1000;
const KILIT = 10 * 60 * 1000;
const HESAP_LIMIT = 5;
const IP_LIMIT = 30;

const kayitlar = new Map(); // anahtar -> { sayi, ilk, kilitBitis }

function kayit(anahtar) {
  const simdi = Date.now();
  let k = kayitlar.get(anahtar);
  if (!k || (simdi - k.ilk > PENCERE && (!k.kilitBitis || k.kilitBitis < simdi))) {
    k = { sayi: 0, ilk: simdi, kilitBitis: 0 };
    kayitlar.set(anahtar, k);
  }
  return k;
}

const anahtarlar = (ip, eposta) => [`h:${ip}|${eposta}`, `ip:${ip}`];

// Kilitliyse kalan dakika, değilse 0
function kilitDurumu(ip, eposta) {
  const simdi = Date.now();
  for (const a of anahtarlar(ip, eposta)) {
    const k = kayitlar.get(a);
    if (k && k.kilitBitis > simdi) return Math.ceil((k.kilitBitis - simdi) / 60000);
  }
  return 0;
}

function hataliDeneme(ip, eposta) {
  const [hesap, ipAnahtar] = anahtarlar(ip, eposta).map(kayit);
  hesap.sayi++;
  ipAnahtar.sayi++;
  if (hesap.sayi >= HESAP_LIMIT) hesap.kilitBitis = Date.now() + KILIT;
  if (ipAnahtar.sayi >= IP_LIMIT) ipAnahtar.kilitBitis = Date.now() + KILIT;
  return Math.max(0, HESAP_LIMIT - hesap.sayi); // kalan hak
}

function basariliGiris(ip, eposta) {
  kayitlar.delete(anahtarlar(ip, eposta)[0]);
}

// Eski kayıtları ara ara temizle
setInterval(() => {
  const simdi = Date.now();
  for (const [a, k] of kayitlar) if (simdi - k.ilk > PENCERE && k.kilitBitis < simdi) kayitlar.delete(a);
}, 5 * 60 * 1000).unref();

module.exports = { kilitDurumu, hataliDeneme, basariliGiris, HESAP_LIMIT };
