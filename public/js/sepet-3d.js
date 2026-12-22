// CompMarkt 3D Sepet: sepetteki parçalar sanal kasada (Three.js, harici model dosyası yok)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const veri = JSON.parse(document.getElementById('sepet3dVeri').textContent);
const kutu = document.getElementById('sahne');
const yukleniyor = document.getElementById('sahneYukleniyor');
const panel = document.getElementById('bilgiPanel');
const hareketAzalt = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Ölçüler (cm). X: kasanın önü (-) / arkası (+), Y: yukarı, Z: cam panel (+) ----------
const L = 46, H = 48, W = 22, PANEL = 0.6;
const ARKA_X = L / 2 - 3.5;            // anakartın arka (I/O) kenarı
const UST_Y = H / 2 - 4;               // anakartın üst kenarı
const KART_Z = -W / 2 + PANEL + 1.4;   // anakartın arka yüzü (vida ayakları üzerinde)
const KART_KAL = 0.25;
const Z0 = KART_Z + KART_KAL;          // anakartın ön yüzeyi
const bx = rx => ARKA_X - rx;          // anakart üzerindeki konum -> dünya X
const by = ty => UST_Y - ty;           // anakart üzerindeki konum -> dünya Y
const CPU_X = bx(11), CPU_Y = by(8);
const SIRA = ['kasa', 'anakart', 'cpu', 'sogutucu', 'ram', 'gpu', 'ssd', 'psu'];
const CEVRE = ['monitor', 'klavye', 'mouse', 'kulaklik'];
// Masa: kasa sağda, monitör + klavye + mouse solda, kulaklık standı en solda (cm)
const MASA_Y = -H / 2 - 1.1;                       // masa üst yüzeyi (kasa ayaklarının altı)
const MASA = { x1: -124, x2: 34, z1: -24, z2: 38 };
const MON_X = -66, KLAVYE_Z = 22;

const kacis = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tl = n => '₺' + Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function webglVar() {
  try { const c = document.createElement('canvas'); return Boolean(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

function hataGoster(metin) {
  yukleniyor.innerHTML = `<i class="bi bi-exclamation-triangle fs-2 text-danger"></i><span>${kacis(metin)}</span>`;
}

if (!webglVar()) {
  hataGoster('Tarayıcınız 3D görünümü (WebGL) desteklemiyor. Parça listesi ve uyumluluk kontrolü yandaki panelde.');
} else {
  try {
    await Promise.race([document.fonts.load('italic 800 64px "Barlow Condensed"'), new Promise(r => setTimeout(r, 1500))]);
  } catch { /* yazı tipi yüklenemezse yedek font kullanılır */ }
  try { baslat(); } catch (e) { console.error(e); hataGoster('3D sahne başlatılamadı.'); }
}

function baslat() {
  // ---------- Renderer, sahne, kamera ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(kutu.clientWidth, kutu.clientHeight);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  kutu.prepend(renderer.domElement);

  const etiketRenderer = new CSS2DRenderer();
  etiketRenderer.setSize(kutu.clientWidth, kutu.clientHeight);
  Object.assign(etiketRenderer.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '1' });
  kutu.appendChild(etiketRenderer.domElement);

  const sahne = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  sahne.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  sahne.environmentIntensity = 0.7;

  const kamera = new THREE.PerspectiveCamera(38, kutu.clientWidth / kutu.clientHeight, 1, 800);
  const kontroller = new OrbitControls(kamera, renderer.domElement);
  Object.assign(kontroller, {
    enableDamping: true, dampingFactor: 0.08, minDistance: 30, maxDistance: 560,
    maxPolarAngle: Math.PI * 0.64, autoRotateSpeed: 1.4, screenSpacePanning: true
  });

  // ---------- Işıklar ve zemin ----------
  sahne.add(new THREE.HemisphereLight(0xffffff, 0xd9dbe0, 1.1));
  const gunes = new THREE.DirectionalLight(0xffffff, 1.9);
  gunes.position.set(-65, 75, 60);
  gunes.target.position.set(-40, MASA_Y, 4);
  sahne.add(gunes.target);
  gunes.castShadow = true;
  gunes.shadow.mapSize.set(2048, 2048);
  Object.assign(gunes.shadow.camera, { left: -105, right: 105, top: 90, bottom: -90, near: 10, far: 260 });
  gunes.shadow.bias = -0.0004;
  gunes.shadow.normalBias = 0.03;
  sahne.add(gunes);
  const icIsik = new THREE.PointLight(0xffffff, 900, 80, 2);
  icIsik.position.set(-8, 14, 7);
  sahne.add(icIsik);
  const dolgu = new THREE.DirectionalLight(0xffffff, 1.4); // kamera tarafından gölgesiz dolgu ışığı
  dolgu.position.set(-30, 12, 80);
  sahne.add(dolgu);

  // ---------- Yardımcılar ----------
  const maks = renderer.capabilities.getMaxAnisotropy();
  const mat = (renk, o = {}) => new THREE.MeshStandardMaterial({ color: renk, roughness: 0.6, metalness: 0.15, ...o });

  // ---------- Masa (tıklanamaz dekor) ----------
  {
    const mg = (MASA.x2 - MASA.x1), md = (MASA.z2 - MASA.z1);
    const ust = new THREE.Mesh(new RoundedBoxGeometry(mg, 3, md, 3, 1.2), mat(0xdedcd8, { roughness: 0.85, metalness: 0 }));
    ust.position.set((MASA.x1 + MASA.x2) / 2, MASA_Y - 1.5, (MASA.z1 + MASA.z2) / 2);
    ust.receiveShadow = true;
    sahne.add(ust);
    // Masa matı: klavye ve mouse altında koyu, kenarı kırmızı dikişli
    const mat1 = new THREE.Mesh(new RoundedBoxGeometry(78, 0.3, 22, 2, 0.14), mat(0x1f2023, { roughness: 0.95 }));
    mat1.position.set(MON_X + 4, MASA_Y + 0.15, KLAVYE_Z);
    mat1.receiveShadow = true;
    sahne.add(mat1);
    const dikis = new THREE.Mesh(new THREE.BoxGeometry(77, 0.32, 21), mat(0xb30000, { roughness: 0.7 }));
    dikis.position.copy(mat1.position);
    dikis.scale.set(1, 1, 1);
    const ic = new THREE.Mesh(new THREE.BoxGeometry(76.2, 0.34, 20.2), mat(0x1f2023, { roughness: 0.95 }));
    ic.position.copy(mat1.position);
    ic.receiveShadow = true;
    sahne.add(dikis, ic);
    // Masa kenarında ince koyu bant (masa kalınlığı belli olsun)
    const kenar = new THREE.Mesh(new RoundedBoxGeometry(mg - 0.4, 0.5, md - 0.4, 2, 0.2), mat(0xb9b7b3, { roughness: 0.9 }));
    kenar.position.set(ust.position.x, MASA_Y - 3.1, ust.position.z);
    sahne.add(kenar);
  }
  const isikMat = renk => { const m = new THREE.MeshStandardMaterial({ color: renk, emissive: renk, emissiveIntensity: 1.1, roughness: 0.4 }); m.userData.isik = true; return m; };

  function kutuMesh(gen, yuk, der, malzeme, x, y, z, yuvarlak = 0) {
    const geo = yuvarlak ? new RoundedBoxGeometry(gen, yuk, der, 2, Math.min(yuvarlak, Math.min(gen, yuk, der) / 2 - 0.01)) : new THREE.BoxGeometry(gen, yuk, der);
    const m = new THREE.Mesh(geo, malzeme);
    m.position.set(x, y, z);
    return m;
  }

  // BoxGeometry yüz sırası: +X, -X, +Y, -Y, +Z, -Z
  function yuzluKutu(gen, yuk, der, govde, yuzler) {
    const sira = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
    return new THREE.Mesh(new THREE.BoxGeometry(gen, yuk, der), sira.map(s => yuzler[s] || govde));
  }

  function yaziDokusu(satirlar, { gen = 512, yuk = 128, zemin = '#1d1e21', renk = '#ffffff', boyut = 64, cizgi = null, dondur = false } = {}) {
    const c = document.createElement('canvas');
    c.width = gen; c.height = yuk;
    const x = c.getContext('2d');
    x.fillStyle = zemin; x.fillRect(0, 0, gen, yuk);
    if (cizgi) { x.fillStyle = cizgi; x.fillRect(0, yuk * 0.9, gen, yuk * 0.1); }
    const liste = [].concat(satirlar).filter(Boolean);
    x.fillStyle = renk; x.textAlign = 'center'; x.textBaseline = 'middle';
    liste.forEach((s, i) => {
      const ana = i === 0;
      x.font = ana ? `italic 800 ${boyut}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif` : `700 ${Math.round(boyut * 0.42)}px system-ui, Arial, sans-serif`;
      x.globalAlpha = ana ? 1 : 0.72;
      const yy = liste.length === 1 ? yuk * 0.5 : (ana ? yuk * 0.42 : yuk * 0.76);
      x.fillText(String(s), gen / 2, yy, gen * 0.88);
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maks;
    if (dondur) { t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; }
    return t;
  }
  const yaziMat = (doku, o = {}) => new THREE.MeshStandardMaterial({ map: doku, roughness: 0.5, metalness: 0.3, ...o });

  // Fan: ekseni yerel Z. Çerçevesiz fanlar ekran kartı için.
  const pervaneler = [];
  function fan(cap = 12, { cerceve = 0x1b1c1f, kanat = 0x26272b, halka = null, kal = 2.5, hiz = 7 } = {}) {
    const g = new THREE.Group();
    const h = cap / 2;
    if (cerceve !== null) {
      const s = new THREE.Shape();
      s.moveTo(-h, -h); s.lineTo(h, -h); s.lineTo(h, h); s.lineTo(-h, h); s.lineTo(-h, -h);
      const delik = new THREE.Path();
      delik.absarc(0, 0, h - 0.4, 0, Math.PI * 2, true);
      s.holes.push(delik);
      const geo = new THREE.ExtrudeGeometry(s, { depth: kal, bevelEnabled: false, curveSegments: 36 });
      geo.translate(0, 0, -kal / 2);
      g.add(new THREE.Mesh(geo, mat(cerceve, { roughness: 0.75 })));
    }
    const rotor = new THREE.Group();
    const gobek = new THREE.Mesh(new THREE.CylinderGeometry(cap * 0.14, cap * 0.14, kal * 0.7, 28), mat(kanat, { roughness: 0.45 }));
    gobek.rotation.x = Math.PI / 2;
    rotor.add(gobek);
    const kanatUz = h - cap * 0.14 - 0.5;
    const kanatGeo = new THREE.BoxGeometry(kanatUz, cap * 0.21, 0.12);
    kanatGeo.translate(kanatUz / 2 + cap * 0.13, 0, 0);
    const kanatMat = mat(kanat, { roughness: 0.4, side: THREE.DoubleSide });
    for (let i = 0; i < 7; i++) {
      const k = new THREE.Mesh(kanatGeo, kanatMat);
      k.rotation.z = (i * Math.PI * 2) / 7;
      k.rotateX(0.5);
      rotor.add(k);
    }
    rotor.userData.hiz = hiz;
    pervaneler.push(rotor);
    g.add(rotor);
    if (halka) g.add(new THREE.Mesh(new THREE.TorusGeometry(h - 0.45, 0.16, 8, 56), isikMat(halka)));
    return g;
  }

  // ---------- Parça grupları ----------
  const gruplar = {};
  const tiklanabilir = [];
  const hayaletMat = new THREE.MeshBasicMaterial({ color: 0xdf0000, transparent: true, opacity: 0.06, depthWrite: false });
  const hayaletCizgi = new THREE.LineBasicMaterial({ color: 0xdf0000, transparent: true, opacity: 0.42 });

  const KAMERA_YONU = new THREE.Vector3(-0.58, 0.3, 0.76).normalize();
  const EKRAN_SAG = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), KAMERA_YONU).normalize();
  // Parçalara ayırma ofseti: kameraya doğru 'disari', ekranda 'sag' ve 'yukari' kadar
  const ofs = (disari, sag, yukari) => KAMERA_YONU.clone().multiplyScalar(disari).addScaledVector(EKRAN_SAG, sag).add(new THREE.Vector3(0, yukari, 0));
  const ilk = tur => veri.parcalar.find(p => p.tur === tur) || null;
  const hepsi = tur => veri.parcalar.filter(p => p.tur === tur);

  function grup(tur, ofset) {
    const g = new THREE.Group();
    const parca = ilk(tur);
    g.userData = { tur, parca, hayalet: !parca, ofset: Array.isArray(ofset) ? new THREE.Vector3(...ofset) : ofset, malzemeler: [] };
    return g;
  }

  function hayaletYap(g) {
    const hm = hayaletMat.clone(), hc = hayaletCizgi.clone();
    g.userData.hayaletMalz = [hm, hc];
    const meshler = [];
    g.traverse(o => { if (o.isMesh) meshler.push(o); });
    for (const m of meshler) {
      m.material = hm;
      const kenar = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), hc);
      kenar.raycast = () => {};
      m.add(kenar);
    }
  }

  function etiketNoktasi(tur, b) {
    if (tur === 'kasa') return new THREE.Vector3(b.min.x + 8, b.min.y - 3, b.max.z);
    if (tur === 'anakart') return new THREE.Vector3(b.min.x + 5, b.min.y + 3, b.max.z);
    return new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y + 1.2, b.max.z);
  }

  function sonlandir(g) {
    const { tur, hayalet } = g.userData;
    if (hayalet) hayaletYap(g);
    g.traverse(o => {
      if (!o.isMesh) return;
      if (!hayalet) {
        o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
        g.userData.malzemeler.push(...[].concat(o.material));
        if (!o.userData.cam) { o.castShadow = true; o.receiveShadow = true; }
      }
      if (!o.userData.cam) tiklanabilir.push(o);
    });
    const b = new THREE.Box3().setFromObject(g);
    const d = document.createElement('div');
    d.className = 'etiket-3d' + (hayalet ? ' hayalet' : '');
    d.textContent = !hayalet ? veri.turler[tur] : CEVRE.includes(tur) ? `+ ${veri.turler[tur]} ekle` : `Eksik: ${veri.turler[tur]}`;
    const etiket = new CSS2DObject(d);
    etiket.position.copy(etiketNoktasi(tur, b));
    g.add(etiket);
    g.userData.etiket = etiket;
    gruplar[tur] = g;
    sahne.add(g);
  }

  // --- Kasa: sepetteki kasanın tasarımı (MSI Forge, NZXT H9, HYTE Y70, Rampage Azza ya da genel model) ---
  const kasaP = ilk('kasa');
  const STIL = kasaP ? kasaP.stil || 'genel' : 'genel';
  const CIFT = Boolean(kasaP && kasaP.ciftHazne);   // çift odacık: güç kaynağı anakart tepsisinin arkasında
  const ARKA_D = CIFT ? 9 : 0;                     // arka odacığın derinliği
  const siviSogutma = Boolean(ilk('sogutucu') && ilk('sogutucu').sivi); // radyatör üstteyse kasa üst fanları çizilmez

  // Ön panel deliği dokusu (alphaMap): beyaz = dolu, siyah = delik
  function delikDokusu(tur, tekrarX, tekrarY) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128);
    x.fillStyle = '#000';
    if (tur === 'kare') {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) x.fillRect(i * 32 + 5, j * 32 + 5, 22, 22);
    } else { // altıgen/yuvarlak delikli mesh
      for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
        x.beginPath(); x.arc(i * 32 + (j % 2 ? 16 : 0), j * 32, 12, 0, Math.PI * 2); x.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(tekrarX, tekrarY);
    return t;
  }

  // HYTE Y70 Touch: kasanın önündeki dikey dokunmatik ekranın görüntüsü
  function dokunmatikEkranDokusu() {
    const c = document.createElement('canvas');
    c.width = 320; c.height = 1100;
    const x = c.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 0, 1100);
    gr.addColorStop(0, '#1a1b20'); gr.addColorStop(1, '#0b0b0d');
    x.fillStyle = gr; x.fillRect(0, 0, 320, 1100);
    x.fillStyle = '#df0000'; x.fillRect(0, 0, 320, 12);
    x.textAlign = 'center'; x.fillStyle = '#fff';
    x.font = 'italic 800 64px "Barlow Condensed", Arial, sans-serif';
    x.fillText('10:09', 160, 120);
    x.globalAlpha = 0.6; x.font = '700 24px system-ui, Arial, sans-serif';
    x.fillText('CompMarkt', 160, 160);
    const satir = (y, ad, deger, oran) => {
      x.globalAlpha = 0.7; x.font = '700 26px system-ui, Arial, sans-serif'; x.fillText(ad, 160, y);
      x.globalAlpha = 1; x.font = 'italic 800 80px "Barlow Condensed", Arial, sans-serif'; x.fillText(deger, 160, y + 80);
      x.fillStyle = '#2a2b30'; x.fillRect(40, y + 104, 240, 14);
      x.fillStyle = '#df0000'; x.fillRect(40, y + 104, 240 * oran, 14);
      x.fillStyle = '#fff';
    };
    satir(270, 'CPU', '48°C', 0.42);
    satir(480, 'GPU', '57°C', 0.55);
    satir(690, 'FPS', '240', 0.8);
    x.globalAlpha = 0.55; x.font = '700 22px system-ui, Arial, sans-serif'; x.fillText('HYTE Y70 Touch', 160, 1040);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  {
    const g = grup('kasa', [0, 0, 0]);
    const p = g.userData.parca;
    const beyaz = Boolean(p && p.beyaz);
    const kirmizi = STIL === 'y70';
    const D = W + ARKA_D, ZM = -ARKA_D / 2;        // toplam derinlik ve derinlik merkezi
    const govde = mat(kirmizi ? 0xb0080d : beyaz ? 0xf0f0f0 : 0x1c1d20, { roughness: kirmizi ? 0.38 : 0.5, metalness: 0.35 });
    const icYuz = mat(beyaz ? 0xe4e4e4 : kirmizi ? 0x2c2d31 : 0x45484e, { roughness: 0.8 });
    const siyahPanel = mat(0x1c1d20, { roughness: 0.5, metalness: 0.35 });
    const yanPanel = kirmizi ? siyahPanel : govde;                 // arka panel ve arka odacık kapağı
    const ortu = mat(beyaz ? 0xf6f6f6 : 0x3d4046, { roughness: 0.55, metalness: 0.3 });
    const camMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.12, depthWrite: false });
    const camEkle = m => { m.userData.cam = true; m.raycast = () => {}; g.add(m); return m; };
    const ucOnFan = ['forge', 'azza'].includes(STIL);
    const argb = STIL === 'h9' ? 0xffffff : 0xff2a2a;  // ARGB halkalar: beyaz kasada beyaz, diğerlerinde kırmızı
    const fanRenk = {
      cerceve: beyaz ? 0xf4f4f4 : 0x18191b, kanat: beyaz ? 0xfafafa : 0x232428,
      halka: p && (p.rgb || ['forge', 'azza', 'h9'].includes(STIL)) ? argb : null, hiz: 6
    };

    g.add(kutuMesh(L, H, PANEL, icYuz, 0, 0, -W / 2 + PANEL / 2));                    // anakart tepsisi
    g.add(kutuMesh(L, PANEL, D, govde, 0, H / 2 - PANEL / 2, ZM, 0.25));              // üst
    g.add(kutuMesh(L, PANEL, D, govde, 0, -H / 2 + PANEL / 2, ZM, 0.25));             // alt
    g.add(kutuMesh(PANEL, H, D, yanPanel, L / 2 - PANEL / 2, 0, ZM));                 // arka
    if (CIFT) g.add(kutuMesh(L, H, PANEL, yanPanel, 0, 0, -W / 2 - ARKA_D + PANEL / 2)); // arka odacığın kapağı
    if (kirmizi) g.add(kutuMesh(L - PANEL * 2, 0.12, D - 1.2, siyahPanel, 0, -H / 2 + PANEL + 0.06, ZM)); // siyah taban kaplaması
    for (let i = 0; i < 7; i++) {                                                     // PCIe yuva kapakları
      g.add(kutuMesh(0.2, 1.4, 11, mat(beyaz ? 0xdedede : 0x2b2c30, { metalness: 0.6 }), L / 2 - PANEL - 0.1, by(17.8) - i * 2.03, Z0 + 6.6));
    }
    g.add(kutuMesh(0.2, 4.4, 15.6, mat(0x0d0d0e), L / 2 - PANEL - 0.1, by(6.5), -W / 2 + PANEL + 0.5 + 1.5)); // arka I/O boşluğu

    // Ön panel
    if (STIL === 'forge' || STIL === 'azza') {
      // Delikli mesh ön panel (Forge: yuvarlak delik, Azza: kare ızgara); arkasındaki ARGB fanlar görünür
      const cerceveMat = mat(0x16171a, { roughness: 0.5, metalness: 0.4 });
      const meshMat = mat(0x202125, { roughness: 0.6, metalness: 0.4, side: THREE.DoubleSide, alphaTest: 0.5,
        alphaMap: delikDokusu(STIL === 'azza' ? 'kare' : 'yuvarlak', (D - 3) / (STIL === 'azza' ? 3.2 : 2.4), (H - 3) / (STIL === 'azza' ? 3.2 : 2.4)) });
      const on = new THREE.Mesh(new THREE.PlaneGeometry(D - 3, H - 3), meshMat);
      on.rotation.y = -Math.PI / 2;
      on.position.set(-L / 2 - 0.35, 0, ZM);
      g.add(on);
      const ox = -L / 2 - 0.1;
      g.add(kutuMesh(1.4, 1.6, D, cerceveMat, ox, H / 2 - 0.8, ZM));
      g.add(kutuMesh(1.4, 1.6, D, cerceveMat, ox, -H / 2 + 0.8, ZM));
      g.add(kutuMesh(1.4, H, 1.6, cerceveMat, ox, 0, ZM - D / 2 + 0.8));
      g.add(kutuMesh(1.4, H, 1.6, cerceveMat, ox, 0, ZM + D / 2 - 0.8));
      if (STIL === 'forge') { // Forge'un önündeki çapraz "V" hatları
        for (const s of [-1, 1]) {
          const v = kutuMesh(0.6, 26, 1.2, cerceveMat, ox - 0.5, s * 9, ZM);
          v.rotation.x = s * 0.5;
          g.add(v);
        }
      }
    } else if (STIL === 'h9' || STIL === 'panoramik') {
      // Panoramik ön cam (köşe direği yok), üstte ve altta ince çerçeve
      if (p) camEkle(kutuMesh(0.3, H - 1.4, D - 0.6, camMat.clone(), -L / 2 + 0.15, 0, ZM));
      g.add(kutuMesh(1.4, 0.8, D, govde, -L / 2 + 0.7, H / 2 - 0.4, ZM));
      g.add(kutuMesh(1.4, 0.8, D, govde, -L / 2 + 0.7, -H / 2 + 0.4, ZM));
    } else if (STIL === 'y70') {
      // Kırmızı üst/alt bant, ön cam ve yan cama bakan köşede dikey dokunmatik ekran (ürün görselindeki gibi)
      const ekranGen = 12, bant = 2.4;
      const camGen = D - ekranGen - 1;
      if (p) camEkle(kutuMesh(0.3, H - bant * 2, camGen, camMat.clone(), -L / 2 + 0.15, 0, ZM - D / 2 + camGen / 2));
      g.add(kutuMesh(1.2, H, 1.4, siyahPanel, -L / 2 + 0.6, 0, ZM - D / 2 + 0.7));
      for (const yy of [1, -1]) g.add(kutuMesh(1.4, bant, D, govde, -L / 2 + 0.7, yy * (H / 2 - bant / 2), ZM, 0.3));
      const ekranDoku = dokunmatikEkranDokusu();
      const ekranYuz = new THREE.MeshStandardMaterial({ map: ekranDoku, emissive: 0xffffff, emissiveMap: ekranDoku, emissiveIntensity: 0.9, roughness: 0.25 });
      ekranYuz.userData.isik = true;
      const ekran = yuzluKutu(0.7, H - bant * 2, ekranGen, mat(0x0b0b0d, { roughness: 0.3 }), { nx: ekranYuz });
      ekran.position.set(-L / 2 + 0.45, 0, W / 2 - ekranGen / 2);
      g.add(ekran);
    } else {
      g.add(kutuMesh(PANEL * 2, H, D, govde, -L / 2 + PANEL, 0, ZM, 0.3));            // düz ön panel
    }

    // Güç kaynağı örtüsü (tek odacıklı kasalarda). Üç ön fanlı kasalarda öne kadar uzanmaz.
    if (!CIFT) {
      const bas = ucOnFan ? -L / 2 + 5.2 : -L / 2 + PANEL * 1.5, son = L / 2 - PANEL * 1.5;
      g.add(kutuMesh(son - bas, 0.5, W - PANEL, ortu, (bas + son) / 2, -H / 2 + 11, PANEL / 2 - 0.3));
      const yb = ucOnFan ? -L / 2 + 5.2 : -L / 2 + PANEL * 2, ys = yb + (ucOnFan ? 23 : 27);
      g.add(kutuMesh(ys - yb, 10.5, 0.5, ortu, (yb + ys) / 2, -H / 2 + PANEL + 5.1, W / 2 - 1.3));
    }

    // Ayaklar
    const ayakMat = mat(0x111111, { roughness: 0.9 });
    if (STIL === 'azza') {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        g.add(kutuMesh(4.5, 1.1, 3.2, mat(0x8d9096, { metalness: 0.7, roughness: 0.35 }), sx * (L / 2 - 4), -H / 2 - 0.55, ZM + sz * (D / 2 - 2.6), 0.25));
      }
    } else if (STIL === 'forge') {
      for (const sx of [-1, 1]) {
        const a = kutuMesh(3.2, 1.1, D - 1, ayakMat, sx * (L / 2 - 3.5), -H / 2 - 0.55, ZM, 0.3);
        a.rotation.z = sx * 0.06;
        g.add(a);
      }
    } else if (STIL === 'h9' || STIL === 'y70' || STIL === 'panoramik') {
      for (const sz of [-1, 1]) g.add(kutuMesh(L - 5, 1.1, 2.6, kirmizi ? govde : ayakMat, 0, -H / 2 - 0.55, ZM + sz * (D / 2 - 2.2), 0.3));
    } else {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        g.add(kutuMesh(5, 1.1, 2.6, ayakMat, sx * (L / 2 - 4.5), -H / 2 - 0.55, sz * (W / 2 - 2.6), 0.3));
      }
    }

    // Fanlar
    const fanEkle = (x, y, z, eksen) => {
      const f = fan(12, fanRenk);
      if (eksen === 'x') f.rotation.y = Math.PI / 2;
      else if (eksen === 'y') f.rotation.x = Math.PI / 2;
      f.position.set(x, y, z);
      g.add(f);
    };
    const onX = -L / 2 + PANEL * 2 + 1.4;
    if (ucOnFan) [12.6, 0.4, -11.8].forEach(y => fanEkle(onX, y, 0, 'x'));
    else if (STIL === 'genel') [12.5, -0.5].forEach(y => fanEkle(onX, y, 0, 'x'));
    if (STIL !== 'y70') fanEkle(L / 2 - PANEL - 1.4, 13, 0, 'x');                     // arka fan
    if (STIL === 'h9') [-14, -1.5, 11].forEach(x => fanEkle(x, -H / 2 + PANEL + 1.4, 0.4, 'y')); // alt fanlar
    if (!siviSogutma && ['forge', 'h9', 'y70'].includes(STIL)) {
      (STIL === 'forge' ? [-12, 1] : [-14, -1.5, 11]).forEach(x => fanEkle(x, H / 2 - PANEL - 1.4, 1, 'y')); // üst fanlar
    }

    // Yan cam
    if (p) {
      const cam = camEkle(kutuMesh(L - 0.4, H - 0.4, 0.3, camMat, 0, 0, W / 2 - 0.15));
      g.userData.cam = cam;
      const cerceve = mat(kirmizi ? 0xb0080d : beyaz ? 0xe9e9e9 : 0x141416, { roughness: 0.6 });
      const bantY = kirmizi ? 2.4 : 1.2;
      const kenarlar = [[L, bantY, 0, H / 2 - bantY / 2, cerceve], [L, bantY, 0, -H / 2 + bantY / 2, cerceve], [1.2, H, L / 2 - 0.6, 0, kirmizi ? siyahPanel : cerceve]];
      if (!['h9', 'y70', 'panoramik'].includes(STIL)) kenarlar.push([1.2, H, -L / 2 + 0.6, 0, cerceve]); // panoramikte ön köşe direği yok
      for (const [gen, yuk, x, y, m] of kenarlar) camEkle(kutuMesh(gen, yuk, 0.32, m, x, y, W / 2 - 0.15));
    }
    sonlandir(g);
  }

  // --- Anakart ---
  let yuvalar = [16.8, 17.8, 18.9, 19.9];
  {
    const g = grup('anakart', ofs(5, 0, 0));
    const p = g.userData.parca;
    const mikro = Boolean(p && p.mikro);
    const beyaz = Boolean(p && p.beyaz);
    const bw = 24.4, bh = mikro ? 24.4 : 30.5;
    const pcb = mat(beyaz ? 0xd9d9db : 0x23262c, { roughness: 0.65 });
    const sogutucu = mat(beyaz ? 0xf2f2f2 : 0xa3a8b0, { roughness: 0.3, metalness: 0.75 });
    const plastik = mat(beyaz ? 0xfafafa : 0x101113, { roughness: 0.6 });
    const plastik2 = mat(beyaz ? 0xcfcfcf : 0x3a3c41, { roughness: 0.6 });
    g.add(kutuMesh(bw, bh, KART_KAL, pcb, bx(bw / 2), by(bh / 2), KART_Z + KART_KAL / 2));
    const ust = (rx1, rx2, ty1, ty2, h, m, r = 0) =>
      g.add(kutuMesh(rx2 - rx1, ty2 - ty1, h, m, bx((rx1 + rx2) / 2), by((ty1 + ty2) / 2), Z0 + h / 2, r));
    ust(0, 3.6, 1, 12, 3.4, sogutucu, 0.35);          // arka I/O kapağı
    ust(4.2, 14.5, 0.8, 3.2, 2.4, sogutucu, 0.3);     // VRM (üst)
    ust(4.2, 6.4, 3.2, 12.5, 2.4, sogutucu, 0.3);     // VRM (yan)
    ust(8.3, 13.7, 5.3, 10.7, 0.5, mat(0x8d9097, { metalness: 0.85, roughness: 0.3 })); // soket
    yuvalar = mikro ? [16.8, 18.9] : [16.8, 17.8, 18.9, 19.9];
    yuvalar.forEach((rx, i) => ust(rx - 0.35, rx + 0.35, 1.5, 15, 0.8, i % 2 ? plastik : plastik2));
    ust(23, 24.2, 5, 11, 1.4, plastik);               // 24 pin güç girişi
    ust(4.6, 5.4, 14.4, 16.2, 0.5, plastik);          // M.2 yuvası
    const pcie = ty => ust(1.2, 10.2, ty - 0.35, ty + 0.35, 1.1, mat(beyaz ? 0xeeeeee : 0x2c2e33, { metalness: 0.65, roughness: 0.3 }));
    pcie(17.8);
    pcie(mikro ? 22.6 : 25.8);
    ust(14, 21, bh - 9, bh - 3.5, 1.2, sogutucu, 0.3); // yonga seti
    sonlandir(g);
  }

  // --- İşlemci ---
  {
    const g = grup('cpu', ofs(18, -12, 7));
    const p = g.userData.parca;
    const intel = p && p.etiket === 'INTEL';
    const alt = p ? (intel ? (p.ad.match(/core ultra \d+|core i\d/i) || ['CORE'])[0] : (p.ad.match(/ryzen \d+/i) || ['RYZEN'])[0]).toUpperCase() : 'CPU';
    g.add(kutuMesh(4.4, 4.4, 0.25, mat(0x1d5c34, { roughness: 0.6 }), CPU_X, CPU_Y, Z0 + 0.5 + 0.125));
    const ihs = yuzluKutu(3.7, 3.7, 0.4, mat(0xbfc2c8, { metalness: 0.9, roughness: 0.25 }), {
      pz: yaziMat(yaziDokusu([intel ? 'intel' : 'AMD', alt], { gen: 256, yuk: 256, zemin: '#c3c6cc', renk: '#1d1d1f', boyut: 84 }), { metalness: 0.8, roughness: 0.28 })
    });
    ihs.position.set(CPU_X, CPU_Y, Z0 + 0.75 + 0.2);
    g.add(ihs);
    sonlandir(g);
  }

  // --- İşlemci soğutucu (hava veya sıvı) ---
  {
    const p = ilk('sogutucu');
    const sivi = Boolean(p && p.sivi);
    const g = grup('sogutucu', sivi ? ofs(24, -4, 12) : ofs(30, 2, 15));
    const beyaz = Boolean(p && p.beyaz);
    const marka = (p ? p.marka : 'SOĞUTUCU').toUpperCase();
    const bakir = mat(0xc27b48, { metalness: 0.9, roughness: 0.28 });
    if (!sivi) {
      g.add(kutuMesh(4.4, 4.4, 1.3, bakir, CPU_X, CPU_Y, Z0 + 1.15 + 0.65, 0.2));
      for (const dy of [-3, -1, 1, 3]) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 15.2, 12), bakir);
        c.rotation.x = Math.PI / 2;
        c.position.set(CPU_X, CPU_Y + dy, Z0 + 2.2 + 7.6);
        g.add(c);
      }
      const finMat = mat(beyaz ? 0xf3f3f3 : 0x2c2e32, { metalness: 0.7, roughness: 0.35 });
      const finGeo = new THREE.BoxGeometry(5.2, 12.6, 0.12);
      if (!p) g.add(kutuMesh(5.2, 12.6, 33 * 0.36, finMat, CPU_X, CPU_Y, Z0 + 4.4 + 16 * 0.36)); // hayalet: tek blok
      else for (let i = 0; i < 33; i++) {
        const m = new THREE.Mesh(finGeo, finMat);
        m.position.set(CPU_X, CPU_Y, Z0 + 4.4 + i * 0.36);
        g.add(m);
      }
      const kapak = yuzluKutu(5.6, 13, 0.5, mat(beyaz ? 0xffffff : 0x18191b, { metalness: 0.5, roughness: 0.4 }), {
        pz: yaziMat(yaziDokusu(marka, { gen: 512, yuk: 220, zemin: beyaz ? '#ffffff' : '#18191b', renk: beyaz ? '#1d1d1f' : '#e9e9e9', boyut: 96, dondur: true }))
      });
      kapak.position.set(CPU_X, CPU_Y, Z0 + 4.4 + 33 * 0.36 + 0.2);
      g.add(kapak);
      const f = fan(12, { cerceve: beyaz ? 0xf5f5f5 : 0x17181a, kanat: beyaz ? 0xffffff : 0x202124, halka: p && /rgb/i.test(p.ad) ? 0xffffff : null, hiz: 9 });
      f.rotation.y = Math.PI / 2;
      f.position.set(CPU_X - 2.6 - 1.35, CPU_Y, Z0 + 4.4 + 6);
      g.add(f);
    } else {
      const rad = p.radyator || 240;
      const fanCap = rad === 280 ? 14 : 12;
      const adet = Math.max(1, Math.round(rad / (fanCap * 10)));
      const radUz = adet * fanCap + 3;
      const pompa = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.5, 3.2, 48), [
        mat(beyaz ? 0xf2f2f2 : 0x1a1b1e, { metalness: 0.5, roughness: 0.35 }),
        yaziMat(yaziDokusu(marka, { gen: 256, yuk: 256, zemin: beyaz ? '#f2f2f2' : '#111214', renk: beyaz ? '#1d1d1f' : '#ffffff', boyut: 56 }), { roughness: 0.2 }),
        mat(0x111111)
      ]);
      pompa.rotation.x = Math.PI / 2;
      pompa.position.set(CPU_X, CPU_Y, Z0 + 1.15 + 1.6);
      g.add(pompa);
      const ry = H / 2 - PANEL - 0.3 - 1.4, rz = 1.5;
      const rx = -L / 2 + PANEL * 2 + 0.5 + radUz / 2;
      g.add(kutuMesh(radUz, 2.8, 12.4, mat(beyaz ? 0xe8e8e8 : 0x1b1c1f, { metalness: 0.6, roughness: 0.5 }), rx, ry, rz, 0.3));
      for (let i = 0; i < adet; i++) {
        const f = fan(fanCap, { cerceve: beyaz ? 0xf5f5f5 : 0x17181a, kanat: beyaz ? 0xffffff : 0x202124, halka: /rgb/i.test(p.ad) ? 0xffffff : null, hiz: 8 });
        f.rotation.x = Math.PI / 2;
        f.position.set(rx - radUz / 2 + 1.5 + fanCap / 2 + i * fanCap, ry - 1.4 - 1.3, rz);
        g.add(f);
      }
      const hortumMat = mat(0x141414, { roughness: 0.85 });
      for (const s of [-1, 1]) {
        const egri = new THREE.CatmullRomCurve3([
          new THREE.Vector3(CPU_X - 3.2, CPU_Y + s * 1.2, Z0 + 2.6),
          new THREE.Vector3(CPU_X - 6.5, CPU_Y + 2 + s * 1.2, Z0 + 5.5),
          new THREE.Vector3(CPU_X - 5, ry - 5.5, rz + 2 + s * 1.6),
          new THREE.Vector3(rx + radUz / 2 - 1.4, ry - 1.2, rz + s * 2.4)
        ]);
        g.add(new THREE.Mesh(new THREE.TubeGeometry(egri, 48, 0.55, 10, false), hortumMat));
      }
    }
    sonlandir(g);
  }

  // --- RAM (modül sayısı kadar çubuk, doğru yuva sırasıyla) ---
  {
    // Ayrık görünümde RAM eskiden kasanın soluna fazla kayıyordu. Artık kasa hizasında kalır:
    // hava soğutmada işlemcinin sol üstünde; sıvı soğutmada radyatör üstü kapattığı için ön panelin önünde.
    const g = grup('ram', siviSogutma ? ofs(20, -17, -2) : ofs(20, -15, 18));
    const ramlar = hepsi('ram');
    const cubuklar = [];
    for (const r of ramlar) for (let i = 0; i < (r.modul || 1) * r.adet; i++) cubuklar.push(r);
    if (!ramlar.length) cubuklar.push(null, null);
    const doluSira = yuvalar.length === 4 ? [1, 3, 0, 2] : [0, 1];
    cubuklar.slice(0, yuvalar.length).forEach((r, i) => {
      const beyaz = Boolean(r && /white|beyaz/i.test(r.ad));
      const rgb = Boolean(r && r.rgb);
      const yuk = rgb ? 4 : 3.4;
      const govde = mat(beyaz ? 0xf1f1f1 : 0x1e1f22, { metalness: 0.6, roughness: 0.33 });
      const yazi = yaziMat(yaziDokusu([(r ? r.marka : 'RAM').toUpperCase(), r && r.bellekTipi[0]], {
        gen: 512, yuk: 140, zemin: beyaz ? '#f1f1f1' : '#1e1f22', renk: beyaz ? '#1d1d1f' : '#e4e4e4', boyut: 70, dondur: true
      }), { metalness: 0.55, roughness: 0.35 });
      const m = yuzluKutu(0.75, 13.3, yuk, govde, { px: yazi, nx: yazi });
      const x = bx(yuvalar[doluSira[i]]);
      m.position.set(x, by(8.25), Z0 + 0.8 + yuk / 2);
      g.add(m);
      if (rgb) {
        const isik = isikMat(0xfff1f1);
        isik.emissiveIntensity = 0.7;
        g.add(kutuMesh(0.55, 13, 0.45, isik, x, by(8.25), Z0 + 0.8 + yuk + 0.2));
      }
    });
    sonlandir(g);
  }

  // --- Ekran kartı ---
  {
    const g = grup('gpu', ofs(26, 4, -13));
    const p = g.userData.parca;
    const fanSay = p ? p.fan : 2;
    const uz = fanSay === 3 ? 30.4 : 24, kal = fanSay === 3 ? 5.6 : 4.4, yuk = 12.6;
    const arka = L / 2 - PANEL - 0.2;
    const x = arka - 1 - uz / 2, yUst = by(17.8) + 0.6, y = yUst - kal / 2, z = Z0 + 0.4 + yuk / 2;
    const beyaz = Boolean(p && /white|beyaz/i.test(p.ad));
    const govde = mat(beyaz ? 0xededed : 0x2c2e33, { metalness: 0.55, roughness: 0.38 });
    const arkaPlaka = mat(beyaz ? 0xf7f7f7 : 0x151618, { metalness: 0.7, roughness: 0.35 });
    const etiket = yaziMat(yaziDokusu([p ? p.etiket : 'EKRAN KARTI', p ? p.marka.toUpperCase() : null], {
      gen: 1024, yuk: Math.round(1024 * kal / uz), zemin: beyaz ? '#ededed' : '#2c2e33', renk: beyaz ? '#1d1d1f' : '#ffffff', boyut: Math.round(1024 * kal / uz * 0.55), cizgi: '#df0000'
    }), { metalness: 0.45, roughness: 0.4 });
    const ana = yuzluKutu(uz, kal - 0.3, yuk, govde, { pz: etiket, py: arkaPlaka });
    ana.position.set(x, y - 0.15, z);
    g.add(ana);
    g.add(kutuMesh(uz, 0.3, yuk, arkaPlaka, x, yUst - 0.15, z));                                   // arka plaka
    g.add(kutuMesh(0.15, kal + 1, 12, mat(0xb9bcc2, { metalness: 0.9, roughness: 0.3 }), arka, y, Z0 + 6.6)); // braket
    g.add(kutuMesh(2.2, 1, 1.4, mat(0x111111), x + uz / 2 - 6, yUst + 0.5, z + yuk / 2 - 1));        // güç girişi
    const fanCap = Math.min(9.6, (uz - 1.5) / fanSay);
    for (let i = 0; i < fanSay; i++) {
      const f = fan(fanCap - 0.4, { cerceve: null, kanat: beyaz ? 0xfdfdfd : 0x1d1e21, halka: null, kal: 1, hiz: 10 });
      f.rotation.x = Math.PI / 2;
      f.position.set(x - uz / 2 + 0.75 + fanCap / 2 + i * fanCap, y - kal / 2 - 0.05, z);
      g.add(f);
    }
    if (STIL === 'y70') {
      // HYTE Y70: ekran kartı dikey montajlı, fanları yan cama bakar
      const ic = new THREE.Group();
      ic.add(...[...g.children]);
      ic.rotation.x = -Math.PI / 2;
      // döndürme (x, y, z) -> (x, z, -y); kart alt yarıda, fan yüzü camdan ~3 cm içeride
      ic.position.set(0, -6 - z, W / 2 - 3.45 + yUst - kal);
      g.add(ic);
    }
    sonlandir(g);
  }

  // --- SSD (M.2) ---
  {
    const g = grup('ssd', ofs(24, -13, -7));
    const ssdler = [];
    for (const s of hepsi('ssd')) for (let i = 0; i < s.adet; i++) ssdler.push(s);
    if (!ssdler.length) ssdler.push(null);
    const yerler = yuvalar.length === 4 ? [15.3, 22] : [15.3];
    ssdler.slice(0, yerler.length).forEach((s, i) => {
      const etiket = yaziMat(yaziDokusu([s ? s.marka.toUpperCase() : 'M.2 SSD', 'NVMe'], { gen: 512, yuk: 140, zemin: '#141518', renk: '#ffffff', boyut: 70 }));
      const m = yuzluKutu(8, 2.2, 0.18, mat(0x141518), { pz: etiket });
      m.position.set(bx(9.4), by(yerler[i]), Z0 + 0.45);
      g.add(m);
    });
    sonlandir(g);
  }

  // --- Güç kaynağı ---
  {
    // Çift odacıklı kasada güç kaynağı önde-solda durur; ekran kartıyla üst üste binmesin diye sola-öne çıkar
    const g = grup('psu', CIFT ? ofs(24, -4, -2) : ofs(20, 18, -6));
    const p = g.userData.parca;
    const govde = mat(0x1b1c1f, { metalness: 0.5, roughness: 0.42 });
    // Çift odacıklı kasada güç kaynağı anakart tepsisinin arkasında dik durur
    const [pg, py, pd] = CIFT ? [15, 14, 8.4] : [15, 8.6, 14];
    const yuz = yaziMat(yaziDokusu([p && p.guc ? `${p.guc} W` : 'PSU', p ? p.marka.toUpperCase() : null], { gen: 512, yuk: Math.round(512 * py / pg), zemin: '#1b1c1f', renk: '#ffffff', boyut: CIFT ? 150 : 120, cizgi: '#df0000' }));
    const m = yuzluKutu(pg, py, pd, govde, { pz: yuz });
    const x = CIFT ? -L / 2 + PANEL * 2 + 9 : L / 2 - PANEL - 0.3 - 7.5;
    const y = -H / 2 + PANEL + 0.2 + py / 2;
    const z = CIFT ? -W / 2 - ARKA_D / 2 : -W / 2 + PANEL + 1 + 7;
    m.position.set(x, y, z);
    g.add(m);
    for (let i = 0; i < 3; i++) g.add(kutuMesh(0.4, 1.4, 2.2, mat(0x0c0c0d), x + (CIFT ? 7.7 : -7.7), y + 2 - i * 2.1, z + pd / 2 - 1.2));
    sonlandir(g);
  }

  // ======================================================================
  // ÇEVRE BİRİMLERİ (masanın üzerinde; parçalara ayırınca yerinde kalır)
  // ======================================================================
  const kablo = (g, noktalar, renk = 0x161616) => {
    const egri = new THREE.CatmullRomCurve3(noktalar.map(n => new THREE.Vector3(...n)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(egri, 40, 0.22, 6, false), mat(renk, { roughness: 0.8 })));
  };

  // Monitör ekranındaki görüntü: CompMarkt duvar kağıdı + model bilgisi
  function monitorDokusu(p) {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 576;
    const x = c.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 1024, 576);
    gr.addColorStop(0, '#1b1c20'); gr.addColorStop(1, '#0c0c0e');
    x.fillStyle = gr; x.fillRect(0, 0, 1024, 576);
    x.save(); x.transform(1, 0, -0.25, 1, 0, 0);            // sitedeki eğik kırmızı şerit
    x.fillStyle = '#b30000'; x.fillRect(700, 0, 300, 576);
    x.fillStyle = '#df0000'; x.fillRect(760, 0, 160, 576);
    x.restore();
    x.textAlign = 'left'; x.fillStyle = '#ffffff';
    x.font = 'italic 800 120px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    x.fillText('Comp', 70, 250);
    const w = x.measureText('Comp').width;
    x.fillStyle = '#df0000'; x.fillText('Markt', 70 + w, 250);
    x.fillStyle = '#ffffff'; x.globalAlpha = 0.85;
    x.font = '700 40px system-ui, Arial, sans-serif';
    x.fillText(p ? p.model : 'Monitör', 74, 340, 560);
    x.globalAlpha = 0.6; x.font = '600 32px system-ui, Arial, sans-serif';
    x.fillText(p ? [p.inc ? `${String(p.inc).replace('.', ',')}"` : '', p.hz ? `${p.hz} Hz` : '', p.cozunurluk].filter(Boolean).join(' · ') : '', 74, 392, 560);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maks;
    return t;
  }

  // --- Monitör ---
  {
    const g = grup('monitor', [0, 0, 0]);
    const p = g.userData.parca;
    const beyaz = Boolean(p && p.beyaz);
    const inc = p ? p.inc || 27 : 27;
    const kavisli = Boolean(p && p.kavisli);
    const kosegen = inc * 2.54;
    const eg = kosegen * 16 / Math.hypot(16, 9), ey = kosegen * 9 / Math.hypot(16, 9);
    const cer = 0.9;                                   // çerçeve kalınlığı
    const govde = mat(beyaz ? 0xf2f2f2 : 0x1c1d20, { roughness: 0.45, metalness: 0.25 });
    const altY = MASA_Y + 11.5, merkezY = altY + ey / 2 + cer, ekranZ = -8;
    // Ayak: V tabanı + boyun
    const taban = kutuMesh(26, 0.9, 17, govde, MON_X, MASA_Y + 0.45, ekranZ - 3.5, 0.4);
    g.add(taban);
    g.add(kutuMesh(4.2, ey * 0.62 + 8, 2.2, govde, MON_X, MASA_Y + (ey * 0.62 + 8) / 2, ekranZ - 4.2, 0.6));
    const doku = monitorDokusu(p);
    const ekranMat = new THREE.MeshStandardMaterial({ map: doku, emissive: 0xffffff, emissiveMap: doku, emissiveIntensity: p ? 0.75 : 0, roughness: 0.25, side: THREE.DoubleSide });
    ekranMat.userData.isik = true;
    if (!kavisli) {
      g.add(kutuMesh(eg + cer * 2, ey + cer * 2, 1.6, govde, MON_X, merkezY, ekranZ - 0.8, 0.3));     // panel gövdesi
      g.add(kutuMesh(eg * 0.55, ey * 0.55, 3.2, govde, MON_X, merkezY - 1, ekranZ - 2.6, 1));         // arka çıkıntı
      const ekran = new THREE.Mesh(new THREE.PlaneGeometry(eg, ey), ekranMat);
      ekran.position.set(MON_X, merkezY, ekranZ + 0.02);
      g.add(ekran);
    } else {
      // Kavisli (1500R): silindir parçası, izleyici eğrilik merkezine yakın
      const R = 150, aci = eg / R, aciC = (eg + cer * 2) / R;
      const merkezZ = ekranZ + R;
      const ekranGeo = new THREE.CylinderGeometry(R, R, ey, 48, 1, true, Math.PI - aci / 2, aci);
      doku.wrapS = THREE.RepeatWrapping; doku.repeat.x = -1;           // içten bakıldığı için ayna düzeltmesi
      const ekran = new THREE.Mesh(ekranGeo, ekranMat);
      ekran.position.set(MON_X, merkezY, merkezZ);
      g.add(ekran);
      // Arka kabuk: açık uçlu silindir dilimi (kapaklı olsa merkezden dev bir dilim çizilir)
      const kabukMat = govde.clone();
      kabukMat.side = THREE.DoubleSide;
      for (const [r, yuk] of [[R + 0.25, ey + cer * 2], [R + 1.6, ey + cer * 2]]) {
        const kabuk = new THREE.Mesh(new THREE.CylinderGeometry(r, r, yuk, 48, 1, true, Math.PI - aciC / 2, aciC), kabukMat);
        kabuk.position.set(MON_X, merkezY, merkezZ);
        g.add(kabuk);
      }
      // Üst, alt ve yan kenarlar kabuğu kapatır
      for (const yy of [-1, 1]) {
        const kenar = new THREE.Mesh(new THREE.RingGeometry(R + 0.25, R + 1.6, 48, 1, -Math.PI / 2 - aciC / 2, aciC), kabukMat);   // halka açısı = π/2 - silindir açısı
        kenar.rotation.x = Math.PI / 2;
        kenar.position.set(MON_X, merkezY + yy * (ey / 2 + cer), merkezZ);
        g.add(kenar);
      }
      g.add(kutuMesh(eg * 0.5, ey * 0.5, 3, govde, MON_X, merkezY - 1, ekranZ - 3.4, 1));
    }
    // Alt çerçevede küçük kırmızı güç ışığı
    const led = kutuMesh(0.8, 0.25, 0.2, isikMat(0xff2a2a), MON_X + eg / 2 - 3, merkezY - ey / 2 - cer / 2, ekranZ + (kavisli ? -0.6 : 0.05));
    if (p) g.add(led);
    sonlandir(g);
  }

  // --- Klavye (tam boy / TKL / %60) ---
  let klavyeSag = MON_X + 22;
  {
    const g = grup('klavye', [0, 0, 0]);
    const p = g.userData.parca;
    const boyut = p ? p.boyut || 'tam' : 'tam';
    const beyaz = Boolean(p && p.beyaz);
    const U = 1.9;
    // Tuş listesi: [x, satır, genişlik, yükseklik] (birim: 1u)
    const tuslar = [];
    const satir = (r, x0, genislikler) => { let x = x0; for (const w of genislikler) { if (w > 0) tuslar.push([x, r, w, 1]); x += Math.abs(w); } };
    const ana = [[1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2], [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5],
      [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.25], [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.75], [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25]];
    const ilkSatir = boyut === '60' ? 0 : 1.5;
    ana.forEach((s, i) => satir(ilkSatir + i, 0, s));
    if (boyut !== '60') {
      satir(0, 0, [1, -1, 1, 1, 1, 1, -0.5, 1, 1, 1, 1, -0.5, 1, 1, 1, 1]);   // F tuşları (eksi = boşluk)
      const nx = 15.25;
      satir(0, nx, [1, 1, 1]); satir(1.5, nx, [1, 1, 1]); satir(2.5, nx, [1, 1, 1]);
      satir(4.5, nx + 1, [1]); satir(5.5, nx, [1, 1, 1]);                      // ok tuşları
      if (boyut === 'tam') {
        const px = 18.5;
        satir(1.5, px, [1, 1, 1, 1]); satir(2.5, px, [1, 1, 1]); satir(3.5, px, [1, 1, 1]); satir(4.5, px, [1, 1, 1]); satir(5.5, px, [2, 1]);
        tuslar.push([px + 3, 2.5, 1, 2], [px + 3, 4.5, 1, 2]);              // + ve Enter (iki satır)
      }
    }
    const genU = Math.max(...tuslar.map(t => t[0] + t[2])), derU = Math.max(...tuslar.map(t => t[1] + t[3]));
    const kg = genU * U + 1.4, kd = derU * U + 1.4;
    const kx = MON_X + 2, kz = KLAVYE_Z;
    klavyeSag = kx + kg / 2;
    const tabanY = MASA_Y + 0.3;
    const kasaMat = mat(beyaz ? 0xf3f3f3 : 0x18191b, { roughness: 0.5, metalness: 0.3 });
    g.add(kutuMesh(kg, 1.8, kd, kasaMat, kx, tabanY + 0.9, kz, 0.5));
    if (p) {
      if (p.rgb) { // tuşların arasından sızan RGB ışık
        const isik = isikMat(0xff2a2a);
        isik.emissiveIntensity = 0.55;
        g.add(kutuMesh(kg - 1.2, 0.08, kd - 1.2, isik, kx, tabanY + 1.84, kz));
      }
      const tusGeo = new RoundedBoxGeometry(1, 1, 1, 1, 0.12);
      const tusMat = mat(beyaz ? 0xfbfbfb : 0x232428, { roughness: 0.55, metalness: 0.05 });
      const im = new THREE.InstancedMesh(tusGeo, tusMat, tuslar.length);
      const m4 = new THREE.Matrix4();
      tuslar.forEach(([tx, ty, tw, th], i) => {
        const cx = kx - kg / 2 + 0.7 + (tx + tw / 2) * U, cz = kz - kd / 2 + 0.7 + (ty + th / 2) * U;
        m4.compose(new THREE.Vector3(cx, tabanY + 2.35, cz), new THREE.Quaternion(), new THREE.Vector3(tw * U - 0.3, 1.1, th * U - 0.3));
        im.setMatrixAt(i, m4);
      });
      g.add(im);
      if (!p.kablosuz) kablo(g, [[kx - kg / 2 + 4, tabanY + 1, kz - kd / 2], [kx - kg / 2 + 3, MASA_Y + 0.25, kz - kd / 2 - 4], [kx - 12, MASA_Y + 0.25, -14], [MON_X - 4, MASA_Y + 0.25, -20]]);
    }
    sonlandir(g);
  }

  // --- Mouse ---
  {
    const g = grup('mouse', [0, 0, 0]);
    const p = g.userData.parca;
    const beyaz = Boolean(p && p.beyaz);
    const mx = klavyeSag + 9, mz = KLAVYE_Z + 1, my = MASA_Y + 0.3;
    const govde = mat(beyaz ? 0xf6f6f6 : 0x17181a, { roughness: 0.4, metalness: 0.15 });
    if (p) {
      const kabuk = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), govde);
      kabuk.scale.set(3.2, 3.8, 6);
      kabuk.position.set(mx, my, mz);
      g.add(kabuk);
      g.add(kutuMesh(6.6, 0.5, 12.2, mat(0x101010, { roughness: 0.9 }), mx, my + 0.25, mz, 0.25));          // taban
      g.add(kutuMesh(0.12, 0.6, 4.2, mat(beyaz ? 0xcfcfcf : 0x050505), mx, my + 3.55, mz - 3.2));          // tuş ayrımı
      const teker = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.65, 20), mat(0x2b2c30, { roughness: 0.7 }));
      teker.rotation.z = Math.PI / 2;
      teker.position.set(mx, my + 3.55, mz - 2.8);
      g.add(teker);
      const logo = new THREE.Mesh(new THREE.CircleGeometry(0.7, 24), isikMat(0xff2a2a));
      logo.rotation.x = -Math.PI / 2 + 0.55;
      logo.position.set(mx, my + 2.7, mz + 3.9);
      g.add(logo);
      if (!p.kablosuz) kablo(g, [[mx, my + 0.6, mz - 6], [mx, my + 0.1, mz - 11], [mx - 6, MASA_Y + 0.25, -10], [MON_X + 6, MASA_Y + 0.25, -20]]);
    } else {
      g.add(kutuMesh(6.4, 3.6, 12, govde, mx, my + 1.8, mz, 1.6));   // hayalet: sade kutu
    }
    sonlandir(g);
  }

  // --- Kulaklık (stand üzerinde) ---
  {
    const g = grup('kulaklik', [0, 0, 0]);
    const p = g.userData.parca;
    const beyaz = Boolean(p && p.beyaz);
    const sx = -108, sz = -4;
    const standMat = mat(0x2a2b2f, { metalness: 0.6, roughness: 0.35 });
    const ustY = MASA_Y + 27;
    const tabanS = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6, 1.1, 40), standMat);
    tabanS.position.set(sx, MASA_Y + 0.55, sz);
    g.add(tabanS);
    const direk = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 26, 20), standMat);
    direk.position.set(sx, MASA_Y + 13.5, sz);
    g.add(direk);
    g.add(kutuMesh(7.5, 1.2, 3, standMat, sx, ustY, sz, 0.5));
    const kulak = new THREE.Group();
    const govde = mat(beyaz ? 0xf4f4f4 : 0x1a1b1e, { roughness: 0.5, metalness: 0.2 });
    const yastik = mat(beyaz ? 0xe2e2e2 : 0x2a2b2f, { roughness: 0.95 });
    const r = 8.6;
    const kemer = new THREE.Mesh(new THREE.TorusGeometry(r, 1.05, 14, 48, Math.PI), govde);
    kulak.add(kemer);
    for (const s of [-1, 1]) {
      kulak.add(kutuMesh(1.3, 3.2, 1.6, govde, s * r, -1.4, 0, 0.3));                // çatal
      const kap = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 2.8, 36), govde);
      kap.rotation.z = Math.PI / 2;
      kap.position.set(s * (r + 0.4), -6.2, 0);
      kulak.add(kap);
      const ped = new THREE.Mesh(new THREE.TorusGeometry(3.4, 1.2, 12, 32), yastik);
      ped.rotation.y = Math.PI / 2;
      ped.position.set(s * (r - 1.4), -6.2, 0);
      kulak.add(ped);
      if (p) {
        const halka = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.18, 8, 40), isikMat(beyaz ? 0xffffff : 0xff2a2a));
        halka.rotation.y = Math.PI / 2;
        halka.position.set(s * (r + 1.85), -6.2, 0);
        kulak.add(halka);
      }
    }
    if (p && p.mikrofon) {
      const egri = new THREE.CatmullRomCurve3([new THREE.Vector3(-r - 1.4, -7.5, 1.5), new THREE.Vector3(-r - 1.8, -10.5, 5), new THREE.Vector3(-r + 1, -12, 8.5)]);
      kulak.add(new THREE.Mesh(new THREE.TubeGeometry(egri, 24, 0.35, 8, false), govde));
    }
    kulak.rotation.y = 0.45;
    kulak.position.set(sx, ustY + 0.6 - r + 1.05, sz);
    g.add(kulak);
    sonlandir(g);
  }

  // ---------- Görünüm durumları ----------
  const cevreVar = CEVRE.some(t => ilk(t));
  let odak = cevreVar ? 'masa' : 'kasa';
  const MASA_YONU = new THREE.Vector3(-0.28, 0.4, 0.87).normalize();
  let ayrik = false, ayrikT = 0, eksikGoster = true, uzerinde = null, secili = null, kameraAnim = null, gorunur = true;

  function gorunum(ayrikMi) {
    if (odak === 'masa' && !ayrikMi) {
      // Masanın tamamı: kulaklık standından kasaya kadar
      const hedef = new THREE.Vector3(-46, -3, 6);
      return { hedef, konum: hedef.clone().addScaledVector(MASA_YONU, 162 * Math.max(1, 1.6 / kamera.aspect)) };
    }
    const hedef = ayrikMi ? KAMERA_YONU.clone().multiplyScalar(12).add(new THREE.Vector3(0, 7, 0)) : new THREE.Vector3(0, -1, 0);
    const mesafe = (ayrikMi ? 156 : 98) * Math.max(1, 1.35 / kamera.aspect);
    return { hedef, konum: hedef.clone().addScaledVector(KAMERA_YONU, mesafe) };
  }

  const bas = gorunum(false);
  kontroller.target.copy(bas.hedef);
  if (hareketAzalt) kamera.position.copy(bas.konum);
  else { kamera.position.copy(bas.hedef.clone().add(new THREE.Vector3(-0.75, 0.5, 0.45).normalize().multiplyScalar(odak === 'masa' ? 330 : 190))); kameraAnim = bas; }
  kontroller.addEventListener('start', () => { kameraAnim = null; });

  function vurgula(g, seviye) {
    if (g.userData.hayalet) {
      const [hm, hc] = g.userData.hayaletMalz;
      hm.opacity = [0.06, 0.14, 0.2][seviye];
      hc.opacity = [0.42, 0.8, 1][seviye];
      return;
    }
    const renk = [0x000000, 0x260000, 0x4a0000][seviye];
    for (const m of g.userData.malzemeler) if (m.emissive && !m.userData.isik && !m.transparent) m.emissive.setHex(renk);
  }
  function vurgulariGuncelle() {
    for (const g of Object.values(gruplar)) vurgula(g, g === secili ? 2 : g === uzerinde ? 1 : 0);
    document.querySelectorAll('.sistem-satir').forEach(s => s.classList.toggle('secili', Boolean(secili) && s.dataset.tur === secili.userData.tur));
    etiketleriGuncelle();
  }

  function etiketleriGuncelle() {
    for (const g of Object.values(gruplar)) {
      const { hayalet, etiket } = g.userData;
      // Parçalara ayırırken masadaki çevre birimleri gizlenir, kasanın parçaları rahat görünsün
      g.visible = (!hayalet || eksikGoster) && !(CEVRE.includes(g.userData.tur) && ayrikT > 0.08);
      // Çevre birimlerinin etiketi masa görünümünde, kasa parçalarınınki parçalara ayırınca görünür
      const kendi = CEVRE.includes(g.userData.tur) ? odak === 'masa' && ayrikT < 0.4 : ayrikT > 0.6;
      etiket.visible = g.visible && (kendi || g === uzerinde || g === secili);
    }
  }

  // ---------- Bilgi paneli ----------
  function paneliGoster(g) {
    const { tur, hayalet } = g.userData;
    const turAd = veri.turler[tur];
    let html = `<div class="bp-ust"><span class="bp-tur">${kacis(turAd)}</span><button type="button" class="bp-kapat" aria-label="Kapat">&times;</button></div>`;
    if (!hayalet) {
      const liste = hepsi(tur);
      const p = liste[0];
      html += p.resim ? `<div class="bp-gorsel"><img src="${kacis(p.resim)}" alt="${kacis(p.ad)}"></div>` : '';
      html += `<div class="bp-govde"><h3>${kacis(p.ad)}</h3>`;
      if (p.ozet && p.ozet.length) html += `<ul>${p.ozet.map(o => `<li>${kacis(o)}</li>`).join('')}</ul>`;
      html += `<div class="d-flex justify-content-between align-items-center mb-3"><span class="small text-secondary">${p.adet} adet</span><strong>${tl(p.fiyat * p.adet)}</strong></div>`;
      if (liste.length > 1) html += `<p class="small text-secondary">Sepette ${liste.length} farklı ${kacis(turAd.toLocaleLowerCase('tr'))} var, ilki gösteriliyor.</p>`;
      html += `<a class="btn btn-koyu btn-sm w-100" href="${kacis(p.url)}">Ürün sayfasına git <i class="bi bi-arrow-right"></i></a></div>`;
    } else {
      const o = veri.oneriler.find(x => x.tur === tur);
      const cevre = CEVRE.includes(tur);
      html += `<div class="bp-govde pt-2"><div class="bp-eksik"><i class="bi bi-${cevre ? 'plus-circle' : 'exclamation-circle'}"></i> Sepetinde ${kacis(turAd.toLocaleLowerCase('tr'))} yok${cevre ? ' (isteğe bağlı)' : ''}.</div>`;
      if (o) {
        html += `<div class="small text-secondary mb-1">${cevre ? 'Masana yakışacak önerimiz:' : 'Sistemine uyumlu önerimiz:'}</div>`;
        html += o.resim ? `<div class="bp-gorsel" style="height:110px"><img src="${kacis(o.resim)}" alt="${kacis(o.ad)}"></div>` : '';
        html += `<h3>${kacis(o.ad)}</h3><div class="mb-3"><strong>${tl(o.fiyat)}</strong></div>
          <form action="/sepet/ekle" method="post">
            <input type="hidden" name="_csrf" value="${kacis(veri.csrf)}">
            <input type="hidden" name="urun_id" value="${Number(o.id)}">
            <input type="hidden" name="donus" value="/sepet/3d">
            <button class="btn btn-cm btn-sm w-100" type="submit"><i class="bi bi-cart-plus"></i> Sepete ekle</button>
          </form>
          <a class="btn btn-cizgi btn-sm w-100 mt-2" href="/kategori/${kacis(o.kategoriSlug)}">Tüm seçenekler</a>`;
      }
      html += '</div>';
    }
    panel.innerHTML = html;
    panel.hidden = false;
    panel.querySelector('.bp-kapat').addEventListener('click', () => sec(null));
  }

  function sec(g) {
    secili = g;
    if (g) paneliGoster(g); else panel.hidden = true;
    vurgulariGuncelle();
  }

  // ---------- Fare / dokunma ----------
  const isin = new THREE.Raycaster();
  const fare = new THREE.Vector2();
  function grupBul(e) {
    const r = renderer.domElement.getBoundingClientRect();
    fare.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    isin.setFromCamera(fare, kamera);
    const hedefler = tiklanabilir.filter(m => { let o = m; while (o) { if (!o.visible) return false; o = o.parent; } return true; });
    for (const v of isin.intersectObjects(hedefler, false)) {
      let o = v.object;
      while (o && !o.userData.tur) o = o.parent;
      if (o) return o;
    }
    return null;
  }
  let basla = null;
  renderer.domElement.addEventListener('pointerdown', e => { basla = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!basla || Math.hypot(e.clientX - basla.x, e.clientY - basla.y) > 6) return;
    sec(grupBul(e));
  });
  let fareBekliyor = false;
  renderer.domElement.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || fareBekliyor) return;
    fareBekliyor = true;
    requestAnimationFrame(() => {
      fareBekliyor = false;
      const g = grupBul(e);
      if (g !== uzerinde) { uzerinde = g; vurgulariGuncelle(); }
      renderer.domElement.style.cursor = g ? 'pointer' : 'grab';
    });
  });
  renderer.domElement.addEventListener('pointerleave', () => { uzerinde = null; vurgulariGuncelle(); });

  // ---------- Düğmeler ----------
  const btnAyir = document.getElementById('btnAyir');
  const btnEksik = document.getElementById('btnEksik');
  const btnDondur = document.getElementById('btnDondur');
  const btnOdak = document.getElementById('btnOdak');
  function ayrikAyarla(deger) {
    ayrik = deger;
    btnAyir.setAttribute('aria-pressed', String(ayrik));
    btnAyir.querySelector('span').textContent = ayrik ? 'Birleştir' : 'Parçalara ayır';
    btnAyir.querySelector('i').className = ayrik ? 'bi bi-arrows-collapse-vertical' : 'bi bi-arrows-expand-vertical';
  }
  function odakAyarla(yeni) {
    odak = yeni;
    if (btnOdak) {
      btnOdak.setAttribute('aria-pressed', String(odak === 'masa'));
      btnOdak.classList.toggle('aktif', odak === 'masa');
    }
    etiketleriGuncelle();
  }
  btnAyir.addEventListener('click', () => {
    ayrikAyarla(!ayrik);
    if (ayrik && odak === 'masa') odakAyarla('kasa');   // parçalara ayırırken kameraya kasa yaklaşır
    kameraAnim = gorunum(ayrik);
  });
  if (btnOdak) {
    odakAyarla(odak);
    btnOdak.addEventListener('click', () => {
      if (ayrik) ayrikAyarla(false);
      odakAyarla(odak === 'masa' ? 'kasa' : 'masa');
      kameraAnim = gorunum(ayrik);
    });
  }
  btnEksik.addEventListener('click', () => {
    eksikGoster = !eksikGoster;
    btnEksik.classList.toggle('aktif', eksikGoster);
    btnEksik.setAttribute('aria-pressed', String(eksikGoster));
    if (!eksikGoster && secili && secili.userData.hayalet) sec(null);
    etiketleriGuncelle();
  });
  btnDondur.addEventListener('click', () => {
    kontroller.autoRotate = !kontroller.autoRotate;
    btnDondur.classList.toggle('aktif', kontroller.autoRotate);
    btnDondur.setAttribute('aria-pressed', String(kontroller.autoRotate));
  });
  document.getElementById('btnSifirla').addEventListener('click', () => { kameraAnim = gorunum(ayrik); });
  document.querySelectorAll('.sistem-satir').forEach(s => s.addEventListener('click', () => {
    const g = gruplar[s.dataset.tur];
    if (!g) return;
    if (g.userData.hayalet && !eksikGoster) btnEksik.click();
    if (CEVRE.includes(s.dataset.tur) && (odak !== 'masa' || ayrik)) {   // çevre birimi seçilince masaya dön
      ayrikAyarla(false);
      odakAyarla('masa');
      kameraAnim = gorunum(false);
    }
    sec(g);
    if (window.innerWidth < 1200) kutu.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));

  // ---------- Boyut ve döngü ----------
  function boyutla() {
    const w = kutu.clientWidth, h = kutu.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    etiketRenderer.setSize(w, h);
    kamera.aspect = w / h;
    kamera.updateProjectionMatrix();
  }
  new ResizeObserver(boyutla).observe(kutu);
  new IntersectionObserver(([g]) => { gorunur = g.isIntersecting; }).observe(kutu);

  etiketleriGuncelle();
  let onceki = performance.now();
  function dongu(simdi) {
    requestAnimationFrame(dongu);
    const dt = Math.min(0.05, (simdi - onceki) / 1000);
    onceki = simdi;
    if (!gorunur) return;
    const eskiT = ayrikT;
    ayrikT += ((ayrik ? 1 : 0) - ayrikT) * (1 - Math.exp(-dt * (hareketAzalt ? 30 : 4.5)));
    if (Math.abs(ayrikT - eskiT) > 1e-5 || Math.abs(ayrikT - (ayrik ? 1 : 0)) > 1e-3) {
      for (const g of Object.values(gruplar)) g.position.copy(g.userData.ofset).multiplyScalar(ayrikT);
      const cam = gruplar.kasa.userData.cam;
      if (cam) { cam.position.z = W / 2 - 0.15 + ayrikT * 14; cam.material.opacity = 0.12 * (1 - ayrikT); cam.visible = ayrikT < 0.97; }
      etiketleriGuncelle();
    }
    if (!hareketAzalt) for (const r of pervaneler) r.rotation.z += dt * r.userData.hiz;
    if (kameraAnim) {
      const k = 1 - Math.exp(-dt * 3.2);
      kamera.position.lerp(kameraAnim.konum, k);
      kontroller.target.lerp(kameraAnim.hedef, k);
      if (kamera.position.distanceTo(kameraAnim.konum) < 0.05) kameraAnim = null;
    }
    kontroller.update(dt);
    renderer.render(sahne, kamera);
    etiketRenderer.render(sahne, kamera);
  }
  requestAnimationFrame(dongu);
  requestAnimationFrame(() => yukleniyor.classList.add('bitti'));
}
