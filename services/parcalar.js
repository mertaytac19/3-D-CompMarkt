// 3D sepet için parça verisi ve basit uyumluluk kontrolleri
const { jsonDizi } = require('../utils/yardimci');

const TURLER = {
  kasa: 'Kasa', anakart: 'Anakart', cpu: 'İşlemci', sogutucu: 'İşlemci soğutucu',
  ram: 'RAM', gpu: 'Ekran kartı', ssd: 'SSD', psu: 'Güç kaynağı'
};
// Çevre birimleri: 3D sahnede masanın üzerinde gösterilir, "sistem tamam" sayımına girmez
const CEVRE_TURLERI = { monitor: 'Monitör', klavye: 'Klavye', mouse: 'Mouse', kulaklik: 'Kulaklık' };

function ozellikHaritasi(urun) {
  const harita = {};
  for (const o of jsonDizi(urun.ozellikler)) if (o && o.ad) harita[String(o.ad).toLocaleLowerCase('tr')] = String(o.deger ?? '');
  return harita;
}

function sayi(metin) {
  const m = String(metin || '').replace(/(\d)[.](\d{3})/g, '$1$2').replace(',', '.').match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function soket(metin) {
  const s = String(metin || '').toUpperCase().replace(/\s|SOKET/g, '');
  if (s.includes('AM5')) return 'AM5';
  if (s.includes('AM4')) return 'AM4';
  const m = s.match(/LGA(\d{4})/);
  return m ? 'LGA' + m[1] : null;
}

function bellekTipi(metin) {
  const m = String(metin || '').toUpperCase().match(/DDR\d/g);
  return m ? [...new Set(m)] : [];
}

function parcaOlustur(k) {
  const o = ozellikHaritasi(k);
  const ad = k.ad;
  const p = {
    id: k.id, ad, marka: k.marka, fiyat: k.fiyat, adet: k.adet, resim: k.resim,
    url: `/urun/${k.slug}`, tur: k.parca_turu, kategori: k.kategori_ad, ikon: k.ikon,
    ozet: jsonDizi(k.one_cikanlar).slice(0, 3)
  };
  const beyaz = /beyaz|white/i.test(ad + ' ' + (o['renk'] || '')) || / W( |$)/.test(ad);
  switch (k.parca_turu) {
    case 'gpu':
      p.onerilenGuc = sayi(o['önerilen güç kaynağı']);
      p.fan = /3x|üç fan|triple|prime/i.test(ad + ' ' + (o['soğutma'] || '')) || /5070 ti|5080|5090/i.test(ad) ? 3 : 2;
      p.etiket = (ad.match(/(RTX\s?\d{4}(?:\s?Ti)?|RX\s?\d{4}(?:\s?XT)?)/i) || [ad])[0].toUpperCase();
      break;
    case 'cpu':
      p.soket = soket(o['soket']);
      p.bellekDestegi = bellekTipi(o['bellek desteği']);
      p.kutusuz = /kutusuz|tray/i.test(ad + (o['paket'] || ''));
      p.etiket = /intel/i.test(k.marka) ? 'INTEL' : 'AMD';
      break;
    case 'anakart':
      p.soket = soket(o['soket'] || ad);
      p.bellekTipi = bellekTipi(o['bellek tipi'] || ad);
      p.yuva = sayi(o['bellek yuvası']) || (/m-?atx|matx|micro/i.test(ad + (o['form faktörü'] || '')) ? 2 : 4);
      p.mikro = /m-?atx|matx|micro/i.test(ad + (o['form faktörü'] || ''));
      p.beyaz = beyaz;
      break;
    case 'ram': {
      p.bellekTipi = bellekTipi(o['bellek tipi'] || ad);
      const modul = String(o['kapasite'] || ad).match(/\((\d+)\s*x/i);
      p.modul = modul ? Number(modul[1]) : 1;
      p.rgb = /rgb/i.test(ad);
      break;
    }
    case 'psu':
      p.guc = sayi(o['güç']) || sayi((ad.match(/(\d{3,4})\s?W/i) || [])[1]);
      break;
    case 'kasa': {
      // 3D'de sepetteki kasanın kendi tasarımı çizilir
      const metin = ad + ' ' + (o['tip'] || '');
      p.beyaz = beyaz;
      p.stil = /forge/i.test(ad) ? 'forge' : /\bh9\b|nzxt/i.test(ad) ? 'h9' : /y70|y60|hyte/i.test(ad) ? 'y70' : /azza/i.test(ad) ? 'azza'
        : /panoramik|çift odac/i.test(metin) ? 'panoramik' : 'genel';
      p.ciftHazne = ['h9', 'y70'].includes(p.stil) || /çift odac|dual chamber/i.test(metin);
      p.rgb = /rgb/i.test(ad + ' ' + (o['dahil fanlar'] || '') + ' ' + (o['aydınlatma'] || ''));
      break;
    }
    case 'monitor': {
      const boyutMetni = o['ekran boyutu'] || (ad.match(/(\d+(?:[.,]\d)?)\s*inç/i) || [])[0];
      p.inc = sayi(boyutMetni) || 27;
      p.kavisli = /kavisli|curved|\d{4}R\b/i.test(ad + ' ' + (o['ekran tipi'] || ''));
      p.hz = sayi(o['yenileme hızı']) || sayi((ad.match(/(\d{2,3})\s*Hz/i) || [])[1]);
      p.cozunurluk = (String(o['çözünürlük'] || ad).match(/4K|UHD|QHD|WQHD|Full HD|FHD/i) || [''])[0].toUpperCase().replace('FHD', 'FULL HD');
      p.model = ad.split(' ').filter((k, i, d) => !d.slice(0, i + 1).some(x => /inç|^\d+([.,]\d+)?$/i.test(x))).slice(0, 4).join(' ');
      p.beyaz = beyaz;
      break;
    }
    case 'klavye':
      p.boyut = /%\s?60|60\s?%/.test(ad + ' ' + (o['klavye boyutu'] || '')) ? '60' : /tkl|tenkeyless|%\s?80/i.test(ad + ' ' + (o['klavye boyutu'] || '')) ? 'tkl' : 'tam';
      p.rgb = /rgb/i.test(ad + ' ' + (o['aydınlatma'] || ''));
      p.kablosuz = /kablosuz|wireless|lightspeed/i.test(ad + ' ' + (o['bağlantı'] || ''));
      p.beyaz = beyaz;
      break;
    case 'mouse':
      p.kablosuz = /kablosuz|wireless|lightspeed/i.test(ad + ' ' + (o['bağlantı'] || ''));
      p.beyaz = beyaz;
      break;
    case 'kulaklik':
      p.kablosuz = /kablosuz|wireless|lightspeed/i.test(ad + ' ' + (o['bağlantı'] || ''));
      p.mikrofon = /var|evet|dahili|çıkarılabilir/i.test(o['mikrofon'] || '') || /mikrofon/i.test(ad);
      p.beyaz = beyaz;
      break;
    case 'sogutucu':
      p.sivi = /sıvı|sivi|liquid|aio/i.test(ad + ' ' + (o['tip'] || ''));
      p.radyator = sayi(o['radyatör']) || (p.sivi ? 240 : null);
      p.beyaz = beyaz;
      break;
  }
  return p;
}

function sepet3dVerisi(kalemler) {
  const parcalar = kalemler.map(parcaOlustur);
  const ilk = tur => parcalar.find(p => p.tur === tur);
  const say = tur => parcalar.filter(p => p.tur === tur).reduce((t, p) => t + p.adet, 0);
  const kontroller = [];
  const ekle = (durum, metin) => kontroller.push({ durum, metin });

  const cpu = ilk('cpu'), anakart = ilk('anakart'), gpu = ilk('gpu'), psu = ilk('psu');
  const ramlar = parcalar.filter(p => p.tur === 'ram');

  if (cpu && anakart && cpu.soket && anakart.soket) {
    if (cpu.soket === anakart.soket) ekle('ok', `İşlemci ve anakart soketi uyumlu (${cpu.soket}).`);
    else ekle('hata', `İşlemci soketi (${cpu.soket}) anakart soketiyle (${anakart.soket}) uyumsuz.`);
  }
  for (const ram of ramlar) {
    const tip = ram.bellekTipi[0];
    if (anakart && tip && anakart.bellekTipi.length) {
      if (anakart.bellekTipi.includes(tip)) ekle('ok', `${tip} bellek anakartla uyumlu.`);
      else ekle('hata', `${ram.marka} bellek ${tip}, anakart ise yalnızca ${anakart.bellekTipi.join('/')} destekliyor.`);
    } else if (!anakart && cpu && tip && cpu.bellekDestegi.length && !cpu.bellekDestegi.includes(tip)) {
      ekle('hata', `İşlemci ${cpu.bellekDestegi.join('/')} bellek destekliyor, sepetteki bellek ${tip}.`);
    }
  }
  const modulSayisi = ramlar.reduce((t, r) => t + r.modul * r.adet, 0);
  if (anakart && modulSayisi > anakart.yuva) ekle('hata', `Toplam ${modulSayisi} bellek modülü var, anakartta ${anakart.yuva} yuva bulunuyor.`);
  if (gpu && psu && gpu.onerilenGuc && psu.guc) {
    if (psu.guc >= gpu.onerilenGuc) ekle('ok', `Güç kaynağı (${psu.guc} W) ekran kartı için yeterli (önerilen ${gpu.onerilenGuc} W).`);
    else ekle('uyari', `Güç kaynağı (${psu.guc} W) ekran kartı için önerilen ${gpu.onerilenGuc} W'ın altında.`);
  }
  if (cpu && !ilk('sogutucu')) ekle('uyari', 'Sepette işlemci soğutucusu yok. Bu işlemciyle birlikte kutudan soğutucu gelmeyebilir.');
  for (const tur of ['cpu', 'anakart', 'psu', 'kasa']) {
    if (say(tur) > 1) ekle('uyari', `Sepette birden fazla ${TURLER[tur].toLocaleLowerCase('tr')} var; 3D görünümde ilki gösteriliyor.`);
  }

  const eksikler = Object.keys(TURLER).filter(t => !ilk(t)).map(t => ({ tur: t, ad: TURLER[t] }));
  const cevreEksikler = Object.keys(CEVRE_TURLERI).filter(t => !ilk(t)).map(t => ({ tur: t, ad: CEVRE_TURLERI[t] }));
  return { parcalar, kontroller, eksikler, cevreEksikler };
}

// Sepette olmayan her parça türü için, sepetteki parçalarla uyumlu bir öneri seçer.
// adaylar: popülerlik sırasına göre gelen stoktaki ürünler (ozellikler ve parca_turu dahil)
// cevre: true ise yalnızca çevre birimleri (monitör, klavye, mouse, kulaklık) önerilir; kasa beyazsa beyaz olanlar tercih edilir
function onerileriSec(mevcut, adaylar, { cevre = false } = {}) {
  const adayParcalar = adaylar.map(a => ({ satir: a, p: parcaOlustur({ ...a, adet: 1 }) }));
  const secim = {};
  const sec = (tur, uygun = () => true) => {
    const varolan = mevcut.find(p => p.tur === tur);
    if (varolan) return varolan;
    const bulunan = adayParcalar.find(a => a.p.tur === tur && uygun(a.p)) || adayParcalar.find(a => a.p.tur === tur);
    if (!bulunan) return null;
    secim[tur] = bulunan.satir;
    return bulunan.p;
  };

  if (cevre) {
    const kasa = mevcut.find(p => p.tur === 'kasa');
    const renkUyar = p => !kasa || Boolean(p.beyaz) === Boolean(kasa.beyaz);
    for (const tur of Object.keys(CEVRE_TURLERI)) sec(tur, renkUyar);
    return Object.keys(CEVRE_TURLERI).filter(t => secim[t]).map(t => secim[t]);
  }
  const ilkAnakart = mevcut.find(p => p.tur === 'anakart');
  const cpu = sec('cpu', p => !ilkAnakart || p.soket === ilkAnakart.soket);
  const anakart = sec('anakart', p => !cpu || p.soket === cpu.soket);
  sec('sogutucu');
  sec('ram', p => {
    const tip = p.bellekTipi[0];
    if (anakart && anakart.bellekTipi.length) return anakart.bellekTipi.includes(tip) && p.modul <= anakart.yuva;
    return !cpu || !cpu.bellekDestegi.length || cpu.bellekDestegi.includes(tip);
  });
  const gpu = sec('gpu');
  sec('ssd');
  sec('psu', p => !gpu || !gpu.onerilenGuc || (p.guc && p.guc >= gpu.onerilenGuc));
  sec('kasa');
  return Object.keys(TURLER).filter(t => secim[t]).map(t => secim[t]);
}

module.exports = { sepet3dVerisi, onerileriSec, TURLER, CEVRE_TURLERI };
