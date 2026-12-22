// Türkçe karakterleri dönüştürerek URL dostu "slug" üretir.
// Örnek: "Güç Kaynağı 850W" -> "guc-kaynagi-850w"
const HARITA = {
  'ç': 'c', 'Ç': 'c', 'ğ': 'g', 'Ğ': 'g', 'ı': 'i', 'I': 'i', 'İ': 'i',
  'ö': 'o', 'Ö': 'o', 'ş': 's', 'Ş': 's', 'ü': 'u', 'Ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u'
};

function slugify(metin) {
  return String(metin || '')
    .replace(/[çÇğĞıIİöÖşŞüÜâîû]/g, h => HARITA[h])
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/&/g, ' ve ')
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180)
    .replace(/-+$/, '');
}

// Aynı slug tabloda varsa sonuna -2, -3 ... ekleyerek benzersiz yapar.
// haricId: düzenlenen kaydın kendi id'si (kendi slug'ıyla çakışmasın diye)
async function benzersizSlug(db, tablo, metin, haricId = null) {
  const izinli = ['urunler', 'kategoriler', 'haberler'];
  if (!izinli.includes(tablo)) throw new Error('Geçersiz tablo');
  const temel = slugify(metin) || 'icerik';
  let aday = temel;
  for (let i = 2; ; i++) {
    const [satirlar] = await db.query(`SELECT id FROM ${tablo} WHERE slug = ? AND id <> ? LIMIT 1`, [aday, haricId || 0]);
    if (!satirlar.length) return aday;
    aday = `${temel}-${i}`;
  }
}

module.exports = { slugify, benzersizSlug };
