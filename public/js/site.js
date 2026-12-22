// CompMarkt - sayfa etkileşimleri (bağımlılıksız)
(function () {
  'use strict';
  const $ = (s, k) => (k || document).querySelector(s);
  const $$ = (s, k) => Array.from((k || document).querySelectorAll(s));

  // --- Bildirimler: 5 sn sonra kendiliğinden kapanır ---
  $$('.bildirim').forEach(b => {
    const kapat = () => { b.classList.add('gizle'); setTimeout(() => b.parentElement && b.parentElement.remove(), 300); };
    const kapatBtn = $('.kapat', b);
    if (kapatBtn) kapatBtn.addEventListener('click', kapat);
    setTimeout(kapat, b.classList.contains('bildirim-hata') ? 8000 : 5000);
  });

  // --- Silme vb. işlemler için onay ---
  document.addEventListener('submit', e => {
    const mesaj = e.target.getAttribute('data-onay');
    if (mesaj && !window.confirm(mesaj)) e.preventDefault();
  });

  // --- Yatay kaydırıcı okları ---
  $$('[data-kaydir]').forEach(btn => btn.addEventListener('click', () => {
    const iz = document.getElementById(btn.dataset.hedef);
    if (iz) iz.scrollBy({ left: Number(btn.dataset.kaydir) * iz.clientWidth * 0.8, behavior: 'smooth' });
  }));

  // --- Haftanın fırsatları geri sayımı (pazar 23:59'a kadar) ---
  const sayac = $('[data-geri-sayim]');
  if (sayac) {
    const son = new Date();
    son.setDate(son.getDate() + ((7 - son.getDay()) % 7));
    son.setHours(23, 59, 59, 0);
    const iki = n => String(n).padStart(2, '0');
    const guncelle = () => {
      const kalan = Math.max(0, son - Date.now());
      $('[data-g]', sayac).textContent = iki(Math.floor(kalan / 864e5));
      $('[data-s]', sayac).textContent = iki(Math.floor(kalan / 36e5) % 24);
      $('[data-d]', sayac).textContent = iki(Math.floor(kalan / 6e4) % 60);
    };
    guncelle();
    setInterval(guncelle, 30000);
  }

  // --- Adet seçici (+ / -) ---
  $$('.adet-secici').forEach(kutu => {
    const girdi = $('input', kutu);
    const min = Number(girdi.min || 1), max = Number(girdi.max || 10);
    $$('button[data-adim]', kutu).forEach(b => b.addEventListener('click', () => {
      const yeni = Math.min(max, Math.max(min, (Number(girdi.value) || min) + Number(b.dataset.adim)));
      girdi.value = yeni;
      girdi.dispatchEvent(new Event('change', { bubbles: true }));
    }));
  });
  // Sepette adet değişince formu otomatik gönder
  $$('form[data-oto-gonder]').forEach(f => f.addEventListener('change', () => f.requestSubmit ? f.requestSubmit() : f.submit()));

  // --- Ürün galerisi ---
  const ana = $('.ana-gorsel');
  if (ana) {
    const anaImg = $('img', ana);
    $$('.kucuk').forEach(k => k.addEventListener('click', () => {
      $$('.kucuk').forEach(x => x.classList.remove('aktif'));
      k.classList.add('aktif');
      if (anaImg) { anaImg.src = k.dataset.buyuk; ana.classList.remove('yakin'); }
    }));
    ana.addEventListener('click', () => ana.classList.toggle('yakin'));
    ana.addEventListener('mousemove', e => {
      if (!ana.classList.contains('yakin') || !anaImg) return;
      const r = ana.getBoundingClientRect();
      anaImg.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
    });
  }

  // --- Ürün sekmeleri: #soru-cevap gibi bağlantılar ilgili sekmeyi açar ve oraya kaydırır ---
  const sekmeAc = (ad, kaydir) => {
    if (!window.bootstrap || !ad) return false;
    const sekme = $(`[data-bs-target="#${ad}-panel"]`);
    if (!sekme) return false;
    bootstrap.Tab.getOrCreateInstance(sekme).show();
    if (kaydir) {
      const hedef = sekme.closest('.urun-sekmeler') || sekme;
      const ust = (($('.kategori-cubugu') || {}).offsetHeight || 0) + 12;
      setTimeout(() => window.scrollTo({ top: hedef.getBoundingClientRect().top + window.scrollY - ust, behavior: 'smooth' }), 60);
    }
    return true;
  };
  if (location.hash) sekmeAc(location.hash.slice(1), true);
  window.addEventListener('hashchange', () => sekmeAc(location.hash.slice(1), true));
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-sekme-ac], a[href^="#"]');
    if (!a) return;
    const ad = a.dataset.sekmeAc || (a.getAttribute('href') || '').slice(1);
    if (ad && $(`[data-bs-target="#${ad}-panel"]`)) {
      e.preventDefault();
      history.replaceState(null, '', '#' + ad);
      sekmeAc(ad, true);
    }
  });

  // --- Şifre göster / gizle ---
  $$('.sifre-alani .goster').forEach(b => b.addEventListener('click', () => {
    const g = $('input', b.parentElement);
    const gizli = g.type === 'password';
    g.type = gizli ? 'text' : 'password';
    b.innerHTML = `<i class="bi bi-eye${gizli ? '-slash' : ''}"></i>`;
    b.setAttribute('aria-label', gizli ? 'Şifreyi gizle' : 'Şifreyi göster');
  }));

  // --- Galeri filtresi: mobilde yatay kayan çip listesinde seçili kategoriyi görünür yap ---
  const galeriFiltre = $('.galeri-filtre');
  const aktifCip = galeriFiltre && $('a.aktif', galeriFiltre);
  if (aktifCip && galeriFiltre.scrollWidth > galeriFiltre.clientWidth) {
    galeriFiltre.scrollLeft = aktifCip.offsetLeft - galeriFiltre.offsetLeft - (galeriFiltre.clientWidth - aktifCip.offsetWidth) / 2;
  }

  // --- Galeri ışık kutusu ---
  const modalEl = $('#isikKutusu');
  if (modalEl && window.bootstrap) {
    const ogeler = $$('.galeri-oge');
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    let aktif = 0;
    const goster = i => {
      aktif = (i + ogeler.length) % ogeler.length;
      const o = ogeler[aktif];
      $('#ikResim').src = o.dataset.buyuk;
      $('#ikResim').alt = o.dataset.baslik;
      $('#ikBaslik').textContent = o.dataset.baslik;
      $('#ikAciklama').textContent = o.dataset.aciklama || '';
      const urunLink = $('#ikUrun');
      if (urunLink) { urunLink.hidden = !o.dataset.url; urunLink.href = o.dataset.url || '#'; }
      if ($('#ikFiyat')) $('#ikFiyat').textContent = o.dataset.fiyat || '';
      $('#ikSayac').textContent = `${aktif + 1} / ${ogeler.length}`;
    };
    ogeler.forEach((o, i) => o.addEventListener('click', () => { goster(i); modal.show(); }));
    $('.ik-onceki', modalEl).addEventListener('click', () => goster(aktif - 1));
    $('.ik-sonraki', modalEl).addEventListener('click', () => goster(aktif + 1));
    modalEl.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft') goster(aktif - 1);
      if (e.key === 'ArrowRight') goster(aktif + 1);
    });
  }

  // --- Kategori filtresi: seçim değişince listeyi yenile ---
  $$('form[data-filtre] input[type=checkbox], form[data-filtre] select').forEach(g =>
    g.addEventListener('change', () => g.form.requestSubmit ? g.form.requestSubmit() : g.form.submit()));

  // =====================================================================
  // E-posta: yazarken / alandan çıkınca anında kontrol (sunucudaki kuralların aynısı)
  // =====================================================================
  const YAZIM = { 'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com',
    'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmail.comm': 'gmail.com', 'gmail.com.tr': 'gmail.com',
    'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmai.com': 'hotmail.com',
    'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com', 'yahoo.con': 'yahoo.com', 'yaho.com': 'yahoo.com', 'icloud.con': 'icloud.com' };
  function epostaHatasi(deger, siki) {
    const e = String(deger || '').trim().toLowerCase();
    if (!e) return 'E-posta adresi gerekli.';
    if (/\s/.test(e)) return 'E-posta adresinde boşluk olamaz.';
    if (/[çğıöşü]/i.test(e)) return 'E-posta adresinde Türkçe karakter (ç, ğ, ı, ö, ş, ü) kullanılamaz.';
    const p = e.split('@');
    if (p.length !== 2) return 'E-posta adresi tek bir "@" işareti içermelidir (ör. ad@ornek.com).';
    const [yerel, alan] = p;
    if (!/^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?$/.test(yerel) || yerel.includes('..')) return 'E-posta adresinin "@" öncesi geçersiz.';
    const parcalar = alan.split('.');
    if (parcalar.length < 2 || !parcalar.every(x => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x))) return 'E-posta adresinin alan adı geçersiz (ör. gmail.com).';
    if (!/^[a-z]{2,24}$/.test(parcalar[parcalar.length - 1])) return 'E-posta adresinin uzantısı geçersiz (ör. .com, .com.tr).';
    if (YAZIM[alan]) return `"${alan}" yazımı hatalı görünüyor. "${yerel}@${YAZIM[alan]}" mi demek istediniz?`;
    if (!siki) return null;
    const temel = yerel.split('+')[0];
    if ((alan === 'gmail.com' || alan === 'googlemail.com')) {
      if (!/^[a-z0-9.]+$/.test(temel)) return 'Gmail adresleri yalnızca harf, rakam ve nokta içerebilir.';
      const n = temel.replace(/\./g, '').length;
      if (n < 6 || n > 30) return 'Gmail kullanıcı adları 6-30 karakter uzunluğunda olur. Adresi kontrol edin.';
    }
    return null;
  }
  const geriBildirim = girdi => {
    let fb = girdi.parentElement.querySelector('.invalid-feedback');
    if (!fb) fb = (girdi.closest('form') || document).querySelector('.eposta-uyari');
    return fb;
  };
  const alanIsaretle = (girdi, hata) => {
    const fb = geriBildirim(girdi);
    girdi.classList.toggle('is-invalid', Boolean(hata));
    girdi.classList.toggle('is-valid', !hata && girdi.value.trim() !== '' && girdi.dataset.epostaDenetle !== 'giris');
    girdi.setAttribute('aria-invalid', hata ? 'true' : 'false');
    if (fb) { fb.textContent = hata || ''; fb.classList.toggle('d-block', Boolean(hata)); }
  };
  // Alan adının gerçekten e-posta alıp almadığını sunucu (DNS/MX) ile kontrol et
  const mxSonuc = new Map();
  async function alanAdiKontrol(girdi) {
    const e = girdi.value.trim().toLowerCase();
    const form = girdi.closest('form');
    const token = form && form.querySelector('input[name=_csrf]');
    if (!token || girdi.dataset.epostaDenetle === 'giris' || !e.includes('@')) return;
    if (girdi.dataset.ilk && girdi.dataset.ilk === e) return;
    let hata = mxSonuc.get(e);
    if (hata === undefined) {
      try {
        const yanit = await fetch('/eposta-kontrol', { method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams({ _csrf: token.value, eposta: e }) });
        if (!yanit.ok) return;
        hata = (await yanit.json()).hata || null;
        mxSonuc.set(e, hata);
      } catch { return; }
    }
    if (girdi.value.trim().toLowerCase() === e) alanIsaretle(girdi, hata);
  }
  $$('[data-eposta-denetle]').forEach(girdi => {
    const siki = girdi.dataset.epostaDenetle !== 'giris';
    const denetle = () => { const h = epostaHatasi(girdi.value, siki); alanIsaretle(girdi, h); return h; };
    girdi.addEventListener('blur', () => { if (girdi.value.trim()) { girdi.dataset.dokunuldu = '1'; if (!denetle()) alanAdiKontrol(girdi); } });
    girdi.addEventListener('input', () => { if (girdi.dataset.dokunuldu) denetle(); });
    // Profil: e-posta değişirse mevcut şifre alanını göster
    const sifreKutu = girdi.dataset.ilk !== undefined && $('[data-eposta-sifre]');
    if (sifreKutu) girdi.addEventListener('input', () => { sifreKutu.hidden = girdi.value.trim().toLowerCase() === girdi.dataset.ilk; });
  });
  // Gönderirken: hatalı e-posta varsa formu durdur ve alana odaklan
  $$('form').forEach(form => form.addEventListener('submit', e => {
    const hatali = $$('[data-eposta-denetle]', form).find(g => {
      const h = epostaHatasi(g.value, g.dataset.epostaDenetle !== 'giris');
      alanIsaretle(g, h);
      return h || g.classList.contains('is-invalid');
    });
    if (hatali) { e.preventDefault(); e.stopImmediatePropagation(); hatali.focus(); return; }
    const kilit = form.querySelector('[data-gonder-kilit]');
    if (kilit) { kilit.disabled = true; kilit.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>İşleniyor...'; }
  }));

  // --- Şifre gücü göstergesi ---
  $$('[data-sifre-guc]').forEach(g => {
    const kutu = g.closest('.mb-3') || g.parentElement;
    const cubuk = $('.sifre-guc span', kutu);
    const ipucu = $('[data-sifre-ipucu]', kutu);
    g.addEventListener('input', () => {
      const v = g.value;
      let puan = 0;
      if (v.length >= 8) puan++;
      if (v.length >= 12) puan++;
      if (/[a-zçğıöşü]/i.test(v) && /\d/.test(v)) puan++;
      if (/[A-ZÇĞİÖŞÜ]/.test(v) && /[a-zçğıöşü]/.test(v)) puan++;
      if (/[^\wçğıöşüÇĞİÖŞÜ]/.test(v)) puan++;
      const gecerli = v.length >= 8 && /[a-zçğıöşü]/i.test(v) && /\d/.test(v);
      const seviye = !v ? 0 : (!gecerli ? 1 : Math.min(4, puan));
      if (cubuk) { cubuk.style.width = (seviye * 25) + '%'; cubuk.dataset.seviye = seviye; }
      if (ipucu) ipucu.textContent = !v ? 'En az 8 karakter, harf ve rakam' : (!gecerli ? 'Zayıf: en az 8 karakter, harf ve rakam kullan' : ['', 'Zayıf', 'Orta', 'İyi', 'Güçlü'][seviye] + ' şifre');
    });
  });

  // --- Karakter sayacı (textarea[data-sayac]) ---
  $$('textarea[data-sayac]').forEach(t => {
    const s = document.createElement('div');
    s.className = 'form-text text-end';
    t.parentElement.appendChild(s);
    const yaz = () => { s.textContent = `${t.value.length} / ${t.dataset.sayac}`; };
    t.addEventListener('input', yaz); yaz();
  });

  // =====================================================================
  // Favoriler: sayfa yenilenmeden kalbe bas
  // =====================================================================
  document.addEventListener('submit', async e => {
    const form = e.target.closest('.favori-form');
    if (!form || e.defaultPrevented) return;
    e.preventDefault();
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      const yanit = await fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams(new FormData(form)) });
      const veri = await yanit.json().catch(() => ({}));
      if (yanit.status === 401 && veri.adres) { location.href = veri.adres; return; }
      if (!yanit.ok) throw new Error(veri.hata || 'İşlem yapılamadı');
      const ekli = veri.eklendi;
      btn.classList.toggle('aktif', ekli);
      btn.setAttribute('aria-pressed', String(ekli));
      const ikon = btn.querySelector('i');
      ikon.className = 'bi bi-heart' + (ekli ? '-fill' : '') + (ikon.classList.contains('me-1') ? ' me-1' : '');
      const yazi = btn.querySelector('span');
      if (yazi) yazi.textContent = ekli ? 'Favorilerimde' : 'Favorilere ekle';
      else { btn.title = ekli ? 'Favorilerden çıkar' : 'Favorilere ekle'; btn.setAttribute('aria-label', btn.title); }
      btn.classList.remove('vurus'); void btn.offsetWidth; btn.classList.add('vurus');
      $$('[data-favori-sayi]').forEach(x => { x.textContent = veri.adet; x.hidden = !veri.adet; });
      if (!ekli && location.pathname === '/hesabim/favoriler') {
        const kart = form.closest('.urun-kart');
        if (kart) { kart.style.transition = 'opacity .25s, transform .25s'; kart.style.opacity = '0'; kart.style.transform = 'scale(.96)'; setTimeout(() => kart.remove(), 260); }
      }
    } catch (hata) {
      form.submit();
    } finally {
      btn.disabled = false;
    }
  });

  // =====================================================================
  // Ödeme sayfası
  // =====================================================================
  const odeme = $('#odemeFormu');
  if (odeme) {
    const paraTl = n => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const toplamKutu = $('[data-ozet-toplam]');
    const ara = Number(toplamKutu.dataset.ara);
    const guncelle = () => {
      const odemeSecim = ($('input[name=odeme]:checked', odeme) || {}).value;
      $$('[data-odeme-panel]', odeme).forEach(p => { p.hidden = p.dataset.odemePanel !== odemeSecim; });
      const teslimat = $('input[name=teslimat]:checked', odeme);
      const kargo = teslimat ? Number(teslimat.dataset.kargo) : 0;
      $('[data-ozet-kargo]').innerHTML = kargo ? '₺' + paraTl(kargo) : '<strong class="text-success">Ücretsiz</strong>';
      const [tam, kurus] = paraTl(ara + kargo).split(',');
      toplamKutu.innerHTML = `<span class="fiyat fiyat-orta"><span class="fiyat-tl">₺</span>${tam}<span class="fiyat-kurus">,${kurus}</span></span>`;
      // Mağazadan teslimde kapıda ödeme olmaz
      const kapida = $('input[name=odeme][value=kapida]', odeme);
      const magaza = teslimat && teslimat.value === 'magaza';
      kapida.disabled = magaza;
      kapida.closest('.secim-kart').classList.toggle('pasif', magaza);
      if (magaza && kapida.checked) { $('input[name=odeme][value=kart]', odeme).checked = true; guncelle(); }
    };
    odeme.addEventListener('change', e => { if (e.target.name === 'odeme' || e.target.name === 'teslimat') guncelle(); });
    guncelle();

    const kartNo = $('[data-kart-no]');
    const tur = $('.kart-turu');
    const turBul = n => /^4/.test(n) ? 'VISA' : /^(5[1-5]|2[2-7])/.test(n) ? 'MASTERCARD' : /^9792/.test(n) ? 'TROY' : /^3[47]/.test(n) ? 'AMEX' : '';
    kartNo.addEventListener('input', () => {
      const r = kartNo.value.replace(/\D/g, '').slice(0, 19);
      kartNo.value = r.replace(/(\d{4})(?=\d)/g, '$1 ');
      tur.textContent = turBul(r);
    });
    const skt = $('[data-kart-skt]');
    skt.addEventListener('input', e => {
      let r = skt.value.replace(/\D/g, '').slice(0, 4);
      if (r.length >= 3 || (r.length === 2 && e.inputType !== 'deleteContentBackward')) r = r.slice(0, 2) + '/' + r.slice(2);
      skt.value = r;
    });
    $$('[data-test-kart]').forEach(b => b.addEventListener('click', () => {
      kartNo.value = b.dataset.testKart; kartNo.dispatchEvent(new Event('input'));
      const y = new Date(); skt.value = String(y.getMonth() + 1).padStart(2, '0') + '/' + String((y.getFullYear() + 3) % 100).padStart(2, '0');
      $('#kart_cvv').value = '123';
      const ad = $('#kart_ad'); if (!ad.value) ad.value = ($('#ad_soyad').value || '').toLocaleUpperCase('tr-TR');
    }));
    const tel = $('[data-telefon]');
    tel.addEventListener('blur', () => {
      let r = tel.value.replace(/\D/g, '');
      if (r.startsWith('90')) r = r.slice(2);
      if (r.length === 10 && r[0] === '5') r = '0' + r;
      if (/^05\d{9}$/.test(r)) tel.value = `${r.slice(0, 4)} ${r.slice(4, 7)} ${r.slice(7, 9)} ${r.slice(9)}`;
    });
  }

  // =====================================================================
  // Çerez bildirimi (KVKK): seçim yapılana kadar gösterilir
  // =====================================================================
  const cerez = $('#cerezBildirimi');
  const cerezOku = () => { try { return localStorage.getItem('cm_cerez'); } catch { return 'yok'; } };
  if (cerez && !cerezOku()) cerez.hidden = false;
  $$('[data-cerez]').forEach(b => b.addEventListener('click', () => {
    try { localStorage.setItem('cm_cerez', b.dataset.cerez + '|' + new Date().toISOString().slice(0, 10)); } catch { /* gizli sekme */ }
    cerez.classList.add('kapaniyor');
    setTimeout(() => { cerez.hidden = true; }, 250);
  }));
  $$('[data-cerez-sifirla]').forEach(b => b.addEventListener('click', () => {
    try { localStorage.removeItem('cm_cerez'); } catch { /* yok */ }
    if (cerez) { cerez.classList.remove('kapaniyor'); cerez.hidden = false; }
  }));
})();
