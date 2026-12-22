// Giriş ve rol kontrolleri
const db = require('../db');
const { mesaj, geriAdres } = require('../utils/yardimci');

function girisAdresi(req) {
  const donus = req.method === 'GET' ? req.originalUrl : geriAdres(req);
  return '/giris?donus=' + encodeURIComponent(donus);
}

function girisGerekli(req, res, next) {
  if (req.session.kullanici) return next();
  mesaj(req, 'uyari', 'Bu işlem için önce giriş yapmalısınız.');
  res.redirect(girisAdresi(req));
}

// Rol her istekte veritabanından tekrar okunur: yetkisi alınan kullanıcı oturumu açık olsa bile panele giremez.
// Giriş yapmamış ziyaretçi yönetici giriş sayfasına (/giris/admin) gider. Müşteri hesabına panel "yok" gibi görünür (404):
// sitede panele bağlantı olmadığı gibi, adresin varlığı da müşterilere belli edilmez.
async function adminGerekli(req, res, next) {
  const oturum = req.session.kullanici;
  if (!oturum) return res.redirect('/giris/admin');
  const [[k]] = await db.query('SELECT id, ad_soyad, eposta, rol FROM kullanicilar WHERE id = ?', [oturum.id]);
  if (!k) {
    delete req.session.kullanici;
    return res.redirect('/giris/admin');
  }
  req.session.kullanici = { id: k.id, ad: k.ad_soyad, eposta: k.eposta, rol: k.rol };
  res.locals.kullanici = req.session.kullanici;
  if (k.rol !== 'admin') return res.status(404).render('404', { sayfaBasligi: 'Sayfa bulunamadı' });
  next();
}

module.exports = { girisGerekli, adminGerekli };
