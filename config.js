// CompMarkt ayarları. Ortam değişkenleriyle değiştirilebilir (ör. DB_PASS=... npm start).
module.exports = {
  port: Number(process.env.PORT) || 3000,
  siteAdi: 'CompMarkt',
  siteUrl: process.env.SITE_URL || 'http://localhost:3000',

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'compmarkt'
  },

  oturumAnahtari: process.env.SESSION_SECRET || 'compmarkt-ders-projesi-2026-gizli-anahtar',
  hatirlaGun: 30,               // "Beni hatırla" e-posta çerezinin süresi
  onlineDakika: 5,              // Online kullanıcı penceresi
  ucretsizKargoLimiti: 2000,    // TL
  kargoUcreti: 99.9,            // TL

  yukleme: {
    maxMB: 3,
    turler: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
  }
};
