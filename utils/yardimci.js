// Görünümlerde ve route'larda kullanılan küçük yardımcılar
const fs = require('fs');
const path = require('path');

const PUBLIC = path.join(__dirname, '..', 'public');

function kacis(metin) {
  return String(metin ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 32499.5 -> "32.499,50"
function tl(sayi) {
  return Number(sayi || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// MediaMarkt tarzı fiyat: tam sayıysa "32.499,-", kuruşluysa "74.192,70"
function fiyatHtml(sayi, sinif = '') {
  const n = Number(sayi || 0);
  const tam = Math.floor(n).toLocaleString('tr-TR');
  const kurus = Math.round((n - Math.floor(n)) * 100);
  const son = kurus ? ',' + String(kurus).padStart(2, '0') : ',–';
  return `<span class="fiyat ${sinif}"><span class="fiyat-tl">₺</span>${tam}<span class="fiyat-kurus">${son}</span></span>`;
}

function indirimYuzde(fiyat, eski) {
  if (!eski || eski <= fiyat) return 0;
  return Math.round((1 - fiyat / eski) * 100);
}

function tarih(t, saatli = false) {
  if (!t) return '';
  const d = t instanceof Date ? t : new Date(t);
  const secenek = { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' };
  if (saatli) Object.assign(secenek, { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleString('tr-TR', secenek);
}

function kisalt(metin, uzunluk = 120) {
  const m = String(metin || '');
  return m.length > uzunluk ? m.slice(0, uzunluk).replace(/\s+\S*$/, '') + '…' : m;
}

function jsonDizi(deger) {
  if (Array.isArray(deger)) return deger;
  try { const d = JSON.parse(deger || '[]'); return Array.isArray(d) ? d : []; } catch { return []; }
}

// Sadece /uploads/ altındaki dosyalar kontrol edilir
function gorselVar(yol) {
  if (!yol || !String(yol).startsWith('/uploads/')) return false;
  const tam = path.normalize(path.join(PUBLIC, yol));
  return tam.startsWith(path.join(PUBLIC, 'uploads')) && fs.existsSync(tam);
}

// Görsel dosyası yoksa (ör. internet olmadan kurulduysa) kategori ikonu gösterilir
function urunGorseli(yol, alt, ikon = 'box', sinif = '', lazy = true) {
  if (gorselVar(yol)) {
    return `<img src="${kacis(yol)}" alt="${kacis(alt)}" class="${kacis(sinif)}"${lazy ? ' loading="lazy"' : ''} decoding="async">`;
  }
  return `<div class="gorsel-yok ${kacis(sinif)}" role="img" aria-label="${kacis(alt)}"><i class="bi bi-${kacis(ikon)}"></i></div>`;
}

// Paragraflara bölünmüş güvenli metin (haber içeriği, açıklamalar)
function paragraflar(metin) {
  return String(metin || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p>${kacis(p).replace(/\n/g, '<br>')}</p>`).join('\n');
}

// Express 5'te res.redirect('back') kaldırıldı; güvenli geri dönüş
function geriAdres(req, varsayilan = '/') {
  const ref = req.get('Referrer') || '';
  try {
    const u = new URL(ref);
    if (u.host === req.get('host')) return u.pathname + u.search;
  } catch { /* geçersiz referrer */ }
  return varsayilan;
}

// Yalnızca site içi yönlendirmelere izin ver (açık yönlendirme açığına karşı)
function guvenliDonus(adres, varsayilan = '/') {
  return typeof adres === 'string' && /^\/(?!\/)/.test(adres) ? adres : varsayilan;
}

function mesaj(req, tur, metin) {
  req.session.mesaj = { tur, metin };
}

module.exports = { kacis, tl, fiyatHtml, indirimYuzde, tarih, kisalt, jsonDizi, gorselVar, urunGorseli, paragraflar, geriAdres, guvenliDonus, mesaj };
