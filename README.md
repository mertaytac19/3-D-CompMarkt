# CompMarkt

Bilgisayar bileşenleri (ekran kartı, işlemci, anakart, RAM, SSD, güç kaynağı, kasa, soğutucu) ve çevre birimleri (monitör, klavye, mouse, kulaklık) satan bir e-ticaret sitesi.
Web Programlama dersi dönem projesidir. Node.js + Express + EJS + MySQL ile yazılmıştır.

> **Veri notu:** Ürün adları, fiyatları ve fotoğrafları 09.12.2026 tarihinde MediaMarkt Türkiye'den alınmıştır.
> Site yalnızca eğitim amaçlıdır, gerçek satış ve ödeme yapılmaz. Marka ve görsellerin hakları sahiplerine aittir.

## Kurulum

Gerekenler: **Node.js 18+** ve **XAMPP** (MySQL / MariaDB).

1. XAMPP Control Panel'i açın ve **MySQL** satırında **Start** düğmesine basın.
2. Proje klasöründe bir terminal açıp sırayla çalıştırın:

   ```powershell
   npm install
   ```
   ```powershell
   npm run db
   ```
   ```powershell
   npm start
   ```

3. Tarayıcıda **http://localhost:3000** adresini açın.

- `npm install`, bağımlılıklarla birlikte ürün fotoğraflarını da indirir. İnternet yoksa kurulum yine tamamlanır; görseli olmayan ürünlerde kategori ikonu gösterilir. İndirmeyi sonradan tekrar denemek için: `npm run resimler`.
- `npm run db`, `database/compmarkt.sql` dosyasını yükler. **Tabloları sıfırlar** ve örnek verileri yeniden ekler. İsterseniz aynı dosyayı phpMyAdmin'den **İçe aktar** ile de yükleyebilirsiniz.
- MySQL şifreniz boş değilse PowerShell'de: `$env:DB_PASS="sifreniz"; npm run db` (ve `npm start` için de aynısı). Diğer ayarlar: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_NAME`, `PORT`.
- Geliştirme sırasında `npm run dev` kod değiştikçe sunucuyu yeniden başlatır.
- **Eski bir kurulumu güncellemek için** `npm run db` gerekmez: `npm start` eksik tabloları (siparişler, favoriler, iletişim, bülten) ve çevre birimi ürünlerini kendisi ekler, mevcut hesaplara ve verilere dokunmaz. Elle çalıştırmak için: `npm run db:guncelle`.

## Test hesapları

| Rol | E-posta | Şifre |
|---|---|---|
| Yönetici | admin@compmarkt.com | admin123 |
| Müşteri | musteri@compmarkt.com | 123456 |

Yönetim paneli: **http://localhost:3000/giris/admin** adresinden girilir (`/admin` açılınca da buraya yönlendirir). Sitede panele giden bir bağlantı yoktur; müşteri hesabıyla girilmeye çalışılırsa reddedilir.

**Ödeme testi:** gerçek kart bilgisi girilmez, yalnızca herkese açık test kartları kabul edilir. Örnek: `4111 1111 1111 1111` (Visa), `5555 5555 5555 4444` (Mastercard), son kullanma ileri bir tarih (ör. 12/29), CVV `123`. Ödeme sayfasındaki "test kartını doldur" düğmeleri bunları otomatik yazar. Kart numarası veritabanına kaydedilmez; siparişte yalnızca "Visa •••• 1111" gibi bir özet tutulur.

## Değerlendirme kriterleri ve sitedeki karşılıkları

| Kriter | Nerede |
|---|---|
| HTML site haritası | `/site-haritasi` (alt menüde de bağlantısı var) |
| XML site haritası | `/sitemap.xml` (ürünler, kategoriler, haberler; `robots.txt` içinde bildirilir) |
| Ziyaretçi sayacı | Yönetim panosunda: toplam, bugün ve son 7 gün ziyaretçi, 7 günlük grafik. Her oturum günde bir kez sayılır. Müşteriler sayaçları görmez |
| Online kullanıcı sayısı | Yönetim panosunda canlı (15 sn'de bir yenilenir): son 5 dakikada sayfa açan ziyaretçi sayısı, üye/misafir ayrımı ve çevrimiçi üyelerin listesi |
| Haber / duyuru modülü | `/haberler`, `/haberler/:slug`. Panelden eklenir, düzenlenir, taslak olarak saklanabilir |
| Resim galerisi | `/galeri`: tüm ürün fotoğrafları (ana ve ek görseller, ~180 fotoğraf) ve panelden yüklenen "öne çıkan" görseller. Kategoriye göre filtre (`/galeri?kategori=monitor`), büyütme penceresi, klavye okları, pencereden ürüne gitme. Yeni ürün eklenince fotoğrafları galeride kendiliğinden görünür. Panelden çoklu yükleme |
| Yetkilendirmeli yönetim paneli | `/giris/admin` → `/admin`: ürün, kategori, haber, galeri, soru-cevap, sipariş (durum, kargo takip no, iptal), iletişim mesajları, bülten ve kullanıcı yönetimi |
| CSRF koruması | GET dışındaki tüm formlar `csurf` ile korunur. Token'sız istek **403** döner |
| Slugify URL'ler | `/urun/msi-geforce-rtx-5070-ti-16g-ventus-3x-oc-ekran-karti`. Türkçe karakterler dönüştürülür, aynı ad gelirse sonuna sayı eklenir |
| Tasarım | Bootstrap 5 + kendi teması, masaüstü / tablet / mobil uyumlu |
| Soru & cevap | Ürün sayfasındaki "Soru & Cevap" sekmesi (puan satırındaki bağlantı sekmeyi açıp oraya kaydırır). Üyeler soru sorar, yönetici panelden cevaplar. Cevaplanan tüm sorular: `/soru-cevap` |
| Ekstra: 3D sepet | `/sepet/3d`: sepetteki parçalar Three.js ile sanal bir kasada birleştirilir, uyumluluk (soket, RAM tipi, güç) kontrol edilir, eksik parçalar için uyumlu öneri sunulur. Kasa, sepetteki modele göre çizilir (MSI Forge, NZXT H9, HYTE Y70, Rampage Azza). Monitör (düz/kavisli), klavye (tam boy/TKL/%60), mouse ve kulaklık masanın üzerinde gösterilir; "Masa görünümü" düğmesiyle kasa ve masa arasında geçilir |
| Ekstra: sipariş akışı | `/odeme`: teslimat bilgileri (81 il), adrese/mağazaya teslim, kart/kapıda/havale. Stok işlem (transaction) içinde düşülür. `/hesabim/siparisler`: sipariş takibi, iptal (stok geri eklenir) |
| Ekstra: hesap | `/hesabim`: özet, siparişler, favoriler (kalp düğmesi), profil ve şifre değiştirme (şifre değişince diğer oturumlar kapanır) |
| Ekstra: kurumsal ve yasal sayfalar | Hakkımızda, iletişim formu, SSS, kargo, iade, garanti, KVKK aydınlatma metni, gizlilik ve çerez politikası, üyelik sözleşmesi, mesafeli satış sözleşmesi, ön bilgilendirme formu. Çerez bildirimi ve e-bülten (KVKK onaylı) |
| Ekstra: e-posta doğrulama | Kayıt, profil, iletişim ve bültende: biçim, Türkçe karakter, yazım hatası önerisi (ör. gmial.com → gmail.com), geçici e-posta servisleri, Gmail/Outlook kullanıcı adı kuralları ve alan adının e-posta alıp almadığı (DNS MX) kontrol edilir. Girişte biçim ve yazım hatası kontrolü yapılır. Hem tarayıcıda anında hem sunucuda |

## Güvenlik

- Şifreler **bcrypt** ile özetlenerek saklanır, düz metin tutulmaz.
- Tüm SQL sorguları parametrelidir (`?` yer tutucuları), SQL enjeksiyonuna kapalıdır.
- EJS çıktıları varsayılan olarak HTML-kaçışlıdır (XSS).
- Yönetici yetkisi her panel isteğinde veritabanından yeniden kontrol edilir. Kişi kendi yetkisini kaldıramaz, son yönetici silinemez.
- **Dosya yükleme (multer):** yalnızca JPG, PNG ve WEBP kabul edilir, dosya başına en fazla 3 MB. Dosya türü uzantıya göre değil, içeriğin ilk baytlarına bakılarak doğrulanır; geçersiz dosya diske yazılmaz. Dosya adları sunucuda yeniden üretilir.
- Giriş sonrası yönlendirmeler yalnızca site içi adreslere yapılır (açık yönlendirme engellenir).
- Girişte hatalı deneme sınırı vardır (kaba kuvvet denemelerine karşı). Yönetici girişi ayrı sayfadadır ve müşteri hesaplarını kabul etmez.
- Sipariş oluşturma tek bir veritabanı işleminde (transaction) yapılır; stok satırları kilitlenir, stok yetmezse sipariş oluşmaz.
- İletişim formunda bot tuzağı (gizli alan) vardır.
- Oturumlar MySQL'deki `oturumlar` tablosunda tutulur (`services/oturum-deposu.js`). Sunucu yeniden başlasa da giriş ve sepet korunur. Tarayıcıda yalnızca imzalı, `httpOnly` bir oturum kimliği çerezi bulunur. Girişte oturum kimliği yenilenir (oturum sabitleme saldırısına karşı), süresi dolan oturumlar otomatik silinir.

## Klasör yapısı

```
app.js                 Uygulama girişi, ara katmanlar, hata yakalayıcı
config.js              Ayarlar (port, veritabanı, yükleme sınırları)
db.js                  MySQL bağlantı havuzu
database/compmarkt.sql Tablolar ve örnek veriler
routes/                magaza, sepet, siparis (ödeme), hesap, icerik (haber/galeri/site haritası), kurumsal (yasal sayfalar, iletişim, bülten), admin
services/              sepet hesabı, sipariş, ziyaret istatistikleri, MySQL oturum deposu, 3D sepet parça/uyumluluk verisi, veritabanı güncellemesi (sema.js)
middleware/            yetki, yükleme (multer), ziyaret sayacı, ortak sayfa verileri
utils/                 slugify, doğrulama (e-posta, telefon, kart), il listesi ve yardımcı fonksiyonlar
views/                 EJS şablonları (views/admin: yönetim paneli)
public/                CSS, JS, yüklenen görseller (public/uploads)
scripts/               veritabanı kurulumu ve ürün görsellerini indirme
```

## Bilinen sınırlamalar

- `npm run db` tüm tabloları (oturumlar dahil) sıfırlar; komuttan sonra herkesin yeniden giriş yapması gerekir.
- Ödeme gerçek değildir: yalnızca test kartları kabul edilir, para çekilmez. Şirket bilgileri (adres, telefon) örnektir.
- E-posta gönderimi yoktur; sipariş onayı ve kargo durumu yalnızca sitede (Hesabım > Siparişlerim) gösterilir.
