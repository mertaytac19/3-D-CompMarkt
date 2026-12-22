// Görsel yükleme (multer). Dosyalar önce bellekte tutulur, içerik (imza baytları) doğrulandıktan sonra diske yazılır.
// Sadece JPG / PNG / WEBP ve en fazla config.yukleme.maxMB boyutunda dosyalar kabul edilir.
// CSRF: multipart formlar token'ı form adresinde (?_csrf=...) gönderir; doğrulama multer'dan ÖNCE yapılır.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');
const db = require('../db');
const { slugify } = require('../utils/slugify');

const UPLOADS = path.join(__dirname, '..', 'public', 'uploads');

const yukleyici = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.yukleme.maxMB * 1024 * 1024, files: 8, fields: 40 },
  fileFilter(req, dosya, cb) {
    if (!config.yukleme.turler[dosya.mimetype]) {
      req.dosyaHatasi = 'Sadece JPG, PNG veya WEBP formatında görsel yükleyebilirsiniz.';
      return cb(null, false);
    }
    cb(null, true);
  }
});

class YuklemeHatasi extends Error {}

// Dosyanın gerçekten görsel olup olmadığını ilk baytlarına bakarak anlar (uzantıya güvenilmez)
function turBul(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

// fileFilter yalnızca tarayıcının bildirdiği türe bakar. Bu ara katman multer'dan hemen sonra içeriği denetler:
// geçersiz dosyalar atılır ve req.dosyaHatasi ayarlanır; böylece form verisi kaybolmadan hata formda gösterilir.
function icerikDenetle(req, res, next) {
  const gecerli = d => {
    if (turBul(d.buffer)) return true;
    req.dosyaHatasi = `"${d.originalname}" geçerli bir görsel dosyası değil (JPG, PNG veya WEBP olmalı).`;
    return false;
  };
  if (req.file && !gecerli(req.file)) req.file = undefined;
  if (Array.isArray(req.files)) req.files = req.files.filter(gecerli);
  else if (req.files) {
    for (const alan of Object.keys(req.files)) {
      req.files[alan] = req.files[alan].filter(gecerli);
      if (!req.files[alan].length) delete req.files[alan];
    }
  }
  next();
}

async function gorselKaydet(dosya, klasor, adOnEki) {
  const tur = turBul(dosya.buffer);
  if (!tur) throw new YuklemeHatasi(`"${dosya.originalname}" geçerli bir görsel dosyası değil.`);
  const dizin = path.join(UPLOADS, klasor);
  await fs.promises.mkdir(dizin, { recursive: true });
  const ad = `${(slugify(adOnEki) || 'gorsel').slice(0, 60)}-${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}.${tur}`;
  await fs.promises.writeFile(path.join(dizin, ad), dosya.buffer);
  return `/uploads/${klasor}/${ad}`;
}

// Dosya başka bir kayıtta (ürün, ek görsel, haber, galeri) hâlâ kullanılıyorsa silinmez
async function gorselSil(yol) {
  if (!yol || !String(yol).startsWith('/uploads/')) return;
  const [[k]] = await db.query(
    `SELECT (SELECT COUNT(*) FROM urunler WHERE resim = ?) + (SELECT COUNT(*) FROM urun_resimleri WHERE dosya = ?)
          + (SELECT COUNT(*) FROM haberler WHERE resim = ?) + (SELECT COUNT(*) FROM galeri WHERE dosya = ?) AS adet`,
    [yol, yol, yol, yol]);
  if (Number(k.adet) > 0) return;
  const tam = path.normalize(path.join(UPLOADS, yol.replace(/^\/uploads\//, '')));
  if (!tam.startsWith(UPLOADS)) return;
  await fs.promises.unlink(tam).catch(() => {});
}

module.exports = { yukleyici, icerikDenetle, gorselKaydet, gorselSil, YuklemeHatasi };
