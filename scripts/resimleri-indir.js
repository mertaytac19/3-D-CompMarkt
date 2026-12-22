// Ürün fotoğraflarını MediaMarkt görsel sunucusundan indirir.
// npm install sırasında (postinstall) otomatik çalışır, elle çalıştırmak için: npm run resimler
// İnternet yoksa kurulumu bozmaz; site görseli olmayan ürünlerde kategori ikonu gösterir.
const fs = require('fs');
const path = require('path');

const LISTE = path.join(__dirname, 'urun-gorselleri.json');
const HEDEF = path.join(__dirname, '..', 'public', 'uploads', 'products');
const CDN = 'https://assets.mmsrg.com/isr/166325/c1/-/';
const PARAMETRE = '?x=800&y=800&format=jpg&quality=85&sp=yes&strip=yes&trim=yes&ex=800&ey=800&align=center&resizesource&unsharp=0.5x0.5';

async function indir(asset, dosya) {
  const hedef = path.join(HEDEF, dosya);
  if (fs.existsSync(hedef) && fs.statSync(hedef).size > 1000) return 'var';
  const kontrol = new AbortController();
  const zamanAsimi = setTimeout(() => kontrol.abort(), 20000);
  try {
    const yanit = await fetch(CDN + asset + PARAMETRE, { signal: kontrol.signal, headers: { 'user-agent': 'Mozilla/5.0 CompMarkt-ders-projesi' } });
    if (!yanit.ok) throw new Error('HTTP ' + yanit.status);
    const veri = Buffer.from(await yanit.arrayBuffer());
    if (veri.length < 1000 || veri[0] !== 0xff || veri[1] !== 0xd8) throw new Error('JPEG değil');
    fs.writeFileSync(hedef, veri);
    return 'indi';
  } finally {
    clearTimeout(zamanAsimi);
  }
}

(async () => {
  if (!fs.existsSync(LISTE)) { console.log('[resimler] urun-gorselleri.json bulunamadı, atlanıyor.'); return; }
  const liste = JSON.parse(fs.readFileSync(LISTE, 'utf8'));
  fs.mkdirSync(HEDEF, { recursive: true });

  const isler = [];
  for (const [slug, assetler] of Object.entries(liste)) {
    assetler.forEach((asset, i) => isler.push({ asset, dosya: i === 0 ? `${slug}.jpg` : `${slug}-${i + 1}.jpg` }));
  }

  const sayac = { indi: 0, var: 0, hata: 0 };
  let sira = 0;
  async function isci() {
    while (sira < isler.length) {
      const is = isler[sira++];
      try { sayac[await indir(is.asset, is.dosya)]++; }
      catch (e) { sayac.hata++; if (sayac.hata <= 3) console.log(`[resimler] ${is.dosya} indirilemedi: ${e.message}`); }
    }
  }
  await Promise.all([isci(), isci(), isci(), isci()]);
  console.log(`[resimler] ${isler.length} görsel: ${sayac.indi} indirildi, ${sayac.var} zaten vardı, ${sayac.hata} hata.`);
  if (sayac.hata) console.log('[resimler] İnternet bağlantısını kontrol edip "npm run resimler" ile tekrar deneyebilirsiniz.');
})().catch(e => console.log('[resimler] Atlandı:', e.message));
