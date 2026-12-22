// CompMarkt yönetim paneli: slug önizleme ve görsel önizleme
(function () {
  'use strict';

  // Sunucudaki utils/slugify.js ile aynı kurallar (Türkçe karakterler, "+" -> "plus")
  const HARITA = { ç: 'c', ğ: 'g', ı: 'i', i: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
  function slugify(metin) {
    return String(metin || '')
      .replace(/[İI]/g, m => (m === 'İ' ? 'i' : 'ı'))
      .toLocaleLowerCase('tr')
      .replace(/[çğıiöşüâîû]/g, c => HARITA[c] || c)
      .replace(/\+/g, ' plus ')
      .replace(/[™®©]/g, '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 180)
      .replace(/-+$/g, '');
  }

  const kaynak = document.querySelector('[data-slug-kaynak]');
  const hedef = document.querySelector('[data-slug-hedef]');
  const onizleme = document.querySelector('[data-slug-onizleme]');
  if (kaynak && hedef && onizleme) {
    const guncelle = () => { onizleme.textContent = slugify(hedef.value.trim() || kaynak.value) || '…'; };
    kaynak.addEventListener('input', guncelle);
    hedef.addEventListener('input', guncelle);
    guncelle();
  }

  // Seçilen görsellerin küçük önizlemesi (dosya sunucuya gönderilmeden)
  document.querySelectorAll('input[type=file][data-onizleme]').forEach(girdi => {
    const kutu = document.getElementById(girdi.dataset.onizleme);
    const alan = girdi.closest('.yukleme-alani');
    girdi.addEventListener('change', () => {
      if (!kutu) return;
      kutu.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
      kutu.innerHTML = '';
      Array.from(girdi.files).slice(0, 8).forEach(f => {
        if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return;
        const img = document.createElement('img');
        img.src = URL.createObjectURL(f);
        img.alt = f.name;
        img.title = `${f.name} (${(f.size / 1048576).toFixed(1)} MB)`;
        kutu.appendChild(img);
      });
    });
    if (alan) {
      ['dragenter', 'dragover'].forEach(o => girdi.addEventListener(o, () => alan.classList.add('surukle')));
      ['dragleave', 'drop'].forEach(o => girdi.addEventListener(o, () => alan.classList.remove('surukle')));
    }
  });

  // --- Pano: ziyaretçi sayıları 15 saniyede bir canlı güncellenir ---
  if (document.querySelector('[data-canli-panel]')) {
    const yaz = (ad, deger) => document.querySelectorAll(`[data-canli="${ad}"]`).forEach(el => {
      const yeni = typeof deger === 'number' ? deger.toLocaleString('tr-TR') : deger;
      if (el.textContent !== yeni) {
        el.textContent = yeni;
        el.classList.remove('degisti'); void el.offsetWidth; el.classList.add('degisti');
        setTimeout(() => el.classList.remove('degisti'), 1200);
      }
    });
    const kacis = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const yenile = async () => {
      if (document.hidden) return;
      try {
        const y = await fetch('/admin/canli', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
        if (!y.ok) return;
        const v = await y.json();
        ['online', 'onlineUye', 'misafir', 'bugun', 'hafta', 'toplam'].forEach(k => yaz(k, v[k]));
        yaz('zaman', v.zaman);
        const liste = document.querySelector('[data-canli-liste]');
        if (liste) {
          liste.innerHTML = v.liste.length ? v.liste.map(o => `<li>
            <span class="avatar ${o.rol === 'admin' ? 'admin' : ''}" style="width:32px;height:32px;font-size:12px">${kacis(o.ad.charAt(0))}<span class="cevrimici"></span></span>
            <span class="metin"><strong>${kacis(o.ad)}</strong><span>${o.rol === 'admin' ? 'Yönetici' : (o.rol ? 'Üye' : 'Misafir')} · ${kacis(o.saat)}</span></span></li>`).join('')
            : '<li class="text-secondary">Kayıt yok.</li>';
        }
      } catch { /* bağlantı yoksa bir sonraki denemeyi bekle */ }
    };
    setInterval(yenile, 15000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) yenile(); });
  }

  // --- Sipariş durumu: iptal seçilirse onay iste ---
  const iptalBtn = document.querySelector('[data-onay-iptal]');
  if (iptalBtn) iptalBtn.form.addEventListener('submit', e => {
    const secili = iptalBtn.form.querySelector('input[name=durum]:checked');
    if (secili && secili.value === 'iptal' && !window.confirm('Sipariş iptal edilecek ve ürünler stoğa geri eklenecek. Bu işlem geri alınamaz. Devam edilsin mi?')) e.preventDefault();
  });
})();
