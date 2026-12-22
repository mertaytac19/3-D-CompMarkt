// CompMarkt - PC bileşenleri e-ticaret sitesi
// Node.js + Express 5 + EJS + MySQL (mysql2)
const fs = require('fs');
const path = require('path');
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const csrf = require('csurf');
const multer = require('multer');

const config = require('./config');
const db = require('./db');
const yardimci = require('./utils/yardimci');
const sayac = require('./middleware/sayac');
const { ortakVeriler, ortakVerileriYukle } = require('./middleware/ortak');
const { YuklemeHatasi } = require('./middleware/yukleme');
const MysqlOturumDeposu = require('./services/oturum-deposu');
const { gerekirseGuncelle } = require('./services/sema');

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');

// Görünümlerde kullanılabilen yardımcılar ve varsayılan değerler
Object.assign(app.locals, yardimci, {
  siteAdi: config.siteAdi,
  siteUrl: config.siteUrl,
  config,
  // CSS/JS önbellek kırıcı: dosya her değiştiğinde adres de değişir (/css/site.css?v=...)
  varlik: yol => {
    try { return `${yol}?v=${fs.statSync(path.join(__dirname, 'public', yol)).mtimeMs.toString(36).replace('.', '')}`; } catch { return yol; }
  },
  kategoriler: [],
  favoriler: [],
  kullanici: null,
  sepetOzet: { kalemler: [], adet: 0, araToplam: 0, kargo: 0, toplam: 0, kalanUcretsiz: config.ucretsizKargoLimiti },
  istatistik: { toplam: 0, bugun: 0, online: 1, onlineUye: 0 },
  csrfToken: '',
  mesaj: null,
  aktifYol: '/',
  aramaQ: '',
  sayfaBasligi: '',
  sayfaAciklamasi: ''
});

// Temel güvenlik başlıkları
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'same-origin' });
  next();
});

// Statik dosyalar (Bootstrap, ikonlar, Three.js ve yazı tipi node_modules'tan sunulur: internetsiz çalışır)
const uzunOnbellek = { maxAge: '7d' };
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
app.use('/vendor/bootstrap', express.static(path.join(__dirname, 'node_modules/bootstrap/dist'), uzunOnbellek));
app.use('/vendor/bootstrap-icons', express.static(path.join(__dirname, 'node_modules/bootstrap-icons/font'), uzunOnbellek));
app.use('/vendor/three/build', express.static(path.join(__dirname, 'node_modules/three/build'), uzunOnbellek));
app.use('/vendor/three/addons', express.static(path.join(__dirname, 'node_modules/three/examples/jsm'), uzunOnbellek));
app.use('/vendor/fonts', express.static(path.join(__dirname, 'node_modules/@fontsource/barlow-condensed'), uzunOnbellek));

app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cookieParser());
app.use(session({
  name: 'compmarkt.sid',
  secret: config.oturumAnahtari,
  store: new MysqlOturumDeposu(db), // oturumlar MySQL'de: sunucu yeniden başlasa da giriş ve sepet korunur
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 7 }
}));

// CSRF koruması: GET dışındaki tüm isteklerde _csrf token'ı zorunlu.
// Normal formlar token'ı gizli alanda, dosya yükleme formları form adresinde (?_csrf=) gönderir.
app.use(csrf());

app.use(sayac);
app.use(ortakVeriler);

app.use('/', require('./routes/magaza'));
app.use('/', require('./routes/sepet'));
app.use('/', require('./routes/hesap'));
app.use('/', require('./routes/siparis'));
app.use('/', require('./routes/icerik'));
app.use('/', require('./routes/kurumsal'));
app.use('/admin', require('./routes/admin'));

// 404
app.use((req, res) => {
  res.status(404).render('404', { sayfaBasligi: 'Sayfa bulunamadı' });
});

// Hata yakalayıcı
app.use(async (err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof multer.MulterError || err instanceof YuklemeHatasi) {
    const metin = err.code === 'LIMIT_FILE_SIZE'
      ? `Görsel en fazla ${config.yukleme.maxMB} MB olabilir.`
      : err instanceof YuklemeHatasi ? err.message : 'Dosya yüklenemedi: ' + err.message;
    yardimci.mesaj(req, 'hata', metin);
    return res.redirect(yardimci.geriAdres(req, '/admin'));
  }

  let kod = 500;
  let baslik = 'Beklenmeyen bir hata oluştu';
  let aciklama = 'İsteğiniz işlenirken bir sorun oluştu. Lütfen biraz sonra tekrar deneyin.';
  if (err.code === 'EBADCSRFTOKEN') {
    kod = 403;
    baslik = 'Güvenlik doğrulaması başarısız (CSRF)';
    aciklama = 'Formun güvenlik anahtarı eksik, geçersiz ya da süresi dolmuş. Sayfayı yenileyip işlemi tekrar deneyin.';
  } else if (err.code === 'ECONNREFUSED' || err.code === 'ER_BAD_DB_ERROR') {
    baslik = 'Veritabanına bağlanılamadı';
    aciklama = 'MySQL çalışmıyor ya da "compmarkt" veritabanı yüklenmemiş. XAMPP\'ten MySQL\'i başlatıp "npm run db" komutunu çalıştırın.';
    console.error('[veritabani]', err.message);
  } else {
    console.error(err);
  }
  try { await ortakVerileriYukle(req, res); } catch { /* veritabanı yoksa varsayılanlarla devam */ }
  res.status(kod).render('hata', { sayfaBasligi: baslik, kod, baslik, aciklama });
});

app.listen(config.port, async () => {
  console.log(`CompMarkt çalışıyor: ${config.siteUrl}`);
  try {
    await db.query('SELECT 1 FROM urunler LIMIT 1');
    console.log('Veritabanı bağlantısı tamam.');
    await gerekirseGuncelle(db); // eski veritabanına yeni tabloları ve ürünleri ekler (veri silmez)
  } catch (e) {
    console.warn('UYARI: Veritabanına bağlanılamadı ->', e.message);
    console.warn('XAMPP\'te MySQL\'i başlatın ve "npm run db" ile veritabanını yükleyin.');
  }
});
