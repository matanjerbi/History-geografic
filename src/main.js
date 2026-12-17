import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import * as S from './shaders.js';
import { SpaceAudio } from './audio.js';
import { initStory } from './story.js';

const $ = id => document.getElementById(id);
// Check WebGL with a throwaway context, and release it right away so it doesn't use up one of the browser's slots
const hasWebGL = () => {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch { return false; }
};
function glFail(lost) {
  const box = $('progress-text');
  box.innerHTML = `${lost ? 'התצוגה התלת־ממדית נפלה (הדפדפן עצר את כרטיס המסך).' : 'הדפדפן לא מאפשר כרגע תצוגה תלת־ממדית (WebGL).'}
    <div class="gl-help">לרוב זה זמני: הדפדפן חוסם תלת־ממד אחרי שכרטיס המסך עמוס. סגרו כרטיסיות פתוחות (במיוחד של אתרים תלת־ממדיים), ואם לא עוזר, סגרו את Chrome לגמרי ופתחו מחדש.</div>
    <button class="pill-btn gold gl-retry" onclick="location.reload()">↻ נסה שוב</button>`;
  document.getElementById('intro')?.classList.add('gl-failed');
}
if (!hasWebGL()) {
  glFail(false);
  throw new Error('WebGL not available');
}
const TEST = new URLSearchParams(location.search).has('test');
const isMobile = matchMedia('(max-width: 760px)').matches;
const audio = new SpaceAudio();
const DEG = Math.PI / 180;

// =====================================================================
// Scene
// =====================================================================
const canvas = $('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, preserveDrawingBuffer: TEST, powerPreference: isMobile ? 'default' : 'high-performance' });
} catch (e) { glFail(false); throw e; }
// If the GPU drops the context (memory pressure on phones), don't freeze — tell the user and offer a reload
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); glFail(true); const i = $('intro'); i.classList.remove('gone'); i.style.display = ''; i.style.opacity = 1; i.style.zIndex = 100; });
canvas.addEventListener('webglcontextrestored', () => location.reload());
const DPR = Math.min(devicePixelRatio || 1, isMobile ? 1.5 : 2);
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x03040a, 1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.01, 200);
camera.position.set(0, 2, 9);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 1.22;
controls.maxDistance = 7;
controls.rotateSpeed = 0.45;
controls.zoomSpeed = 0.7;
controls.enabled = false;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new ShaderPass(S.sanitizeShader));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.5, 0.35);
composer.addPass(bloom);
const finalPass = new ShaderPass(S.finalShader);
composer.addPass(finalPass);
composer.addPass(new OutputPass());

const sunDir = new THREE.Vector3();
const U = { uTime: { value: 0 }, uPR: { value: DPR }, uYear: { value: -3000 }, uCam: { value: camera.position } };

// =====================================================================
// Geo helpers
// =====================================================================
const toVec = (lat, lon, r = 1) => new THREE.Vector3(r * Math.cos(lat * DEG) * Math.cos(lon * DEG), r * Math.sin(lat * DEG), -r * Math.cos(lat * DEG) * Math.sin(lon * DEG));
const toLatLon = v => { const n = v.clone().normalize(); return [Math.asin(n.y) / DEG, Math.atan2(-n.z, n.x) / DEG]; };
function fmtYear(y, short = false) {
  y = Math.round(y);
  if (y < 0) return `${Math.abs(y).toLocaleString('he-IL')} ${short ? 'לפנה״ס' : 'לפני הספירה'}`;
  if (y === 0) return '1 לספירה';
  return y < 1000 ? `${y} לספירה` : String(y);
}
function eraOf(y) {
  if (y < -1200) return 'תקופת הברונזה';
  if (y < -500) return 'תקופת הברזל';
  if (y < 476) return 'העת העתיקה הקלאסית';
  if (y < 1000) return 'ימי הביניים המוקדמים';
  if (y < 1453) return 'ימי הביניים';
  if (y < 1789) return 'העת החדשה המוקדמת';
  if (y < 1914) return 'עידן האימפריות';
  if (y < 1946) return 'עידן מלחמות העולם';
  return 'העידן המודרני';
}
const CULTURE_RE = /hunter|gatherer|nomad|tribe|culture|farmer|peoples|pastoral|fichers|foraging|cultures|Mesolithic|Neolithic|Bronze Age|chiefdom|city-states|states and|kingdoms and|minor/i;
// Names of peoples and language families that the dataset paints as large areas but that were never states
const PEOPLES_RE = /^(Bantu|Bantu peoples|Khoisan|Semites|Dravidians|Austronesians|Papuans?|Papu|Malays?|Berbers|Celts|Slavs|Slavonic tribes|Slavic tribes|Germanic tribes|Balts|Baltic tribes|Finns|Sami|Saami|Samis|Sámi|Inuit|Inupiaq|Inupiat|Thule|Dorset|Arabs|Bedouins|Tungus|Tungusic Tribes|Siberians|Turcik tribes|Mon-Khmer|Tibeto-Burmanese|Malagasy|Vazimba|Paleo-Koreans|Cushites|Oromo|Azandes|Mandes|Tuaregs|Iranian pastoralists|Vedic Aryans|Proto-.*|Aboriginal.*|Archaic .*|Andronovo|Afanasevo|Karasuk culture|Yamnaya culture|Kurykans|Donghu tribes|Yuezhi|Ainu|Maori|Maoris|Māori|Quechua|Aymara.*|Tupis|Charrúa|Taino|Lokono.*|Yanomami|Cree|Apache|Navajo|Hopi|Pueblos|Comanche|Cherokee|Iroquois|Huron|Algonquin|Shoshoni|Ute|Crow|Kiowa|Arapaho|Osage|Natchez|Delaware|Shawnee|Illinois|Pomo|Athabaskan|Athabascan|Assiniboin|Mardu|Wiradjuri|Koryaks|Chukchi|Nenets|Nganasan|Khanty|Komi|Mari|Mordvinians|Permians|Karelians|Veps|Chuds|Ests|Curonians|Kryvichs|Severians|Polyanians|Polanes|Bashkirs|Beja people|Bega|Blemmyes|Frisians|Norsemen|Northmen|Anatolian tribes)$/i;
const NATION_RE = /\(|\/|[^\u0000-\u024F\s'’ʼ.,\-]/; // e.g. 'Wallmapu (Mapuche)', 'Anishinabewaki ᐊᓂᔑᓈᐯᐗᑭ'
const STATE_WORD_RE = /Empire|Kingdom|Caliphate|Khanate|Sultanate|Japan|Hungary|Triple Alliance|Viceroyalty|Confedera|States|Colon|Spanish|Portug|British|French|Dutch|Danish|Russian|Florida|Brazil|Louisiana|Quebec|Canada|Mexic|United|Republic|Guian|Guyana|Surinam|Rupert|New |Peru|Granada|Plata|Argentin|Chile|Colombia|Venezuela|Bolivia|Paraguay|Uruguay|Ecuador|Greenland|Newfoundland|Muisca|Chimú|Hawai|Cuba|Haiti|Jamaica|Panama|Costa|Nicaragua|Honduras|Salvador|Guatemala|Belize|Texas|Alaska|Dominic|Puerto|Bahamas|Trinidad|Territor|Province/;
// In the Americas the dataset draws hundreds of Native nations as separate polygons; they are peoples, not states
const isAmericanNation = f => f.l && f.l[0] < -30 && f.l[0] > -170 && !STATE_WORD_RE.test(f.n) && !CULTURE_RE.test(f.n);
const isPeople = f => PEOPLES_RE.test(f.n) || (NATION_RE.test(f.n) && !STATE_WORD_RE.test(f.n)) || isAmericanNation(f);
const isCulture = f => CULTURE_RE.test(f.n) || CULTURE_RE.test(f.s) || isPeople(f);
// Where the dataset paints a group earlier or wider than it really was
const ANACHRONISM = {
  'Bantu': { before: -1500, note: 'שימו לב: בשנה הזו דוברי שפות הבנטו עדיין חיו בעיקר באזור קמרון וניגריה של היום. ההתפשטות שלהם על פני מרכז, מזרח ודרום אפריקה התרחשה בהדרגה, בערך לפני 4,000 עד 2,000 שנה, והגיעה לדרום אפריקה רק בסביבות שנת 1000 לספירה. המאגר מציג כאן את התפרוסת המאוחרת שלהם.' },
  'Bantu peoples': { before: -1500, note: 'שימו לב: בשנה הזו דוברי שפות הבנטו עדיין חיו בעיקר באזור קמרון וניגריה של היום. ההתפשטות שלהם על פני מרכז, מזרח ודרום אפריקה התרחשה בהדרגה, בערך לפני 4,000 עד 2,000 שנה, והגיעה לדרום אפריקה רק בסביבות שנת 1000 לספירה. המאגר מציג כאן את התפרוסת המאוחרת שלהם.' }
};

// stable colours per polity (colonies share the colour of their ruler)
const ICONIC = {
  'Roman Empire': '#d4473a', 'Roman Republic': '#d4473a', 'Western Roman Empire': '#d4473a', 'Eastern Roman Empire': '#9b59b6', 'Byzantine Empire': '#9b59b6',
  'Ottoman Empire': '#2fb36b', 'Ottoman Sultanate': '#2fb36b', 'Mongol Empire': '#f0a030', 'Great Khanate': '#f0a030', 'Golden Horde': '#e9b949', 'Khanate of the Golden Horde': '#e9b949',
  'United Kingdom': '#ff5c8a', 'UK': '#ff5c8a', 'United Kingdom of Great Britain and Ireland': '#ff5c8a', 'British Raj': '#ff5c8a', 'England': '#ff5c8a',
  'France': '#4a7dff', 'Kingdom of France': '#4a7dff', 'Spain': '#ffd23f', 'Spanish Habsburg': '#ffd23f', 'Portugal': '#27c4a0',
  'Russian Empire': '#c0566f', 'Russia': '#c0566f', 'USSR': '#e04848', 'United States': '#5aa9ff', 'USA': '#5aa9ff', 'United States of America': '#5aa9ff',
  'Achaemenid Empire': '#e67e22', 'Empire of Alexander': '#3fb0e0', 'Seleucid Kingdom': '#3fb0e0', 'Ptolemaic Kingdom': '#e8c27a', 'Egypt': '#e8c27a',
  'Abbasid Caliphate': '#1fa37a', 'Umayyad Caliphate': '#14a085', 'Qing Empire': '#f1c40f', 'Han Empire': '#e74c3c', 'Ming Empire': '#e74c3c', 'Ming Chinese Empire': '#e74c3c', 'Tang Empire': '#e74c3c', 'China': '#e74c3c',
  'Holy Roman Empire': '#c9a227', 'German Empire': '#8e8e9e', 'Germany': '#8e8e9e', 'Netherlands': '#ff8c42', 'Japan': '#ff6f91', 'Empire of Japan': '#ff6f91', 'Inca Empire': '#ffb03b', 'Aztec Empire': '#4ecdc4'
};
const polColor = new Map();
function colorFor(f) {
  const key = f.s || f.n;
  if (polColor.has(key)) return polColor.get(key);
  let c;
  if (ICONIC[key]) c = new THREE.Color(ICONIC[key]);
  else {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    const u = (h >>> 0) / 4294967296;
    c = new THREE.Color().setHSL(u, 0.55 + ((h >>> 8) & 255) / 255 * 0.2, 0.55);
  }
  polColor.set(key, c);
  return c;
}

// =====================================================================
// Data
// =====================================================================
const D = { years: [], names: [], events: [], cities: [], snaps: new Map(), loading: new Map() };
async function getJSON(url) { const r = await fetch(url); if (!r.ok) throw new Error(url); return r.json(); }
function loadSnap(y) {
  if (D.snaps.has(y)) return Promise.resolve(D.snaps.get(y));
  if (D.loading.has(y)) return D.loading.get(y);
  const p = getJSON(`/data/b/${y}.json`).then(d => { D.snaps.set(y, d); D.loading.delete(y); return d; });
  D.loading.set(y, p);
  return p;
}

// =====================================================================
// Political textures (equirectangular canvases)
// =====================================================================
const TEX_W = isMobile ? 2048 : 4096, TEX_H = TEX_W / 2;
const texCache = new Map(); // year -> CanvasTexture
function drawFeature(ctx, f, W, H, fill, stroke, lw) {
  ctx.beginPath();
  for (const poly of f.g) {
    for (const ring of poly) {
      // unwrap longitudes so rings crossing the antimeridian stay continuous
      let prev = ring[0][0], off = 0;
      const pts = ring.map(([lon, lat]) => {
        let x = lon + off;
        if (x - prev > 180) { off -= 360; x -= 360; } else if (x - prev < -180) { off += 360; x += 360; }
        prev = x;
        return [(x + 180) / 360 * W, (90 - lat) / 180 * H];
      });
      for (const shift of [0, -W, W]) {
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + shift, y) : ctx.moveTo(x + shift, y)));
        ctx.closePath();
      }
    }
  }
  if (fill) { ctx.fillStyle = fill; ctx.fill('evenodd'); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function buildTexture(snap) {
  if (texCache.has(snap.year)) return texCache.get(snap.year);
  const cv = document.createElement('canvas');
  cv.width = TEX_W; cv.height = TEX_H;
  const ctx = cv.getContext('2d');
  ctx.lineJoin = 'round';
  const s = TEX_W / 4096;
  // fills (largest first so small states sit on top)
  for (const f of snap.f) {
    if (!f.n) continue;
    const c = colorFor(f), cult = isCulture(f);
    const a = cult ? 0.18 : 0.44;
    const cc = cult ? c.clone().lerp(new THREE.Color('#bfb6a0'), 0.6) : c;
    drawFeature(ctx, f, TEX_W, TEX_H, `rgba(${cc.r * 255 | 0},${cc.g * 255 | 0},${cc.b * 255 | 0},${a})`, null, 0);
  }
  // glowing borders of states
  ctx.shadowBlur = 4 * s;
  for (const f of snap.f) {
    if (!f.n || isCulture(f)) continue;
    const c = colorFor(f).clone().lerp(new THREE.Color('#fff6dc'), 0.45);
    const col = `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},0.95)`;
    ctx.shadowColor = col;
    drawFeature(ctx, f, TEX_W, TEX_H, null, col, 1.8 * s);
  }
  ctx.shadowBlur = 0;
  for (const f of snap.f) {
    if (!f.n || !isCulture(f)) continue;
    ctx.setLineDash([4 * s, 5 * s]);
    drawFeature(ctx, f, TEX_W, TEX_H, null, 'rgba(230,220,195,0.35)', 1 * s);
  }
  ctx.setLineDash([]);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = isMobile ? 4 : renderer.capabilities.getMaxAnisotropy();
  tex.generateMipmaps = true;
  texCache.set(snap.year, tex);
  // keep GPU memory bounded
  const KEEP = isMobile ? 3 : 4;
  if (texCache.size > KEEP) {
    for (const [y, t] of texCache) {
      if (y !== T.a && y !== T.b && y !== snap.year) { t.dispose(); texCache.delete(y); if (texCache.size <= KEEP) break; }
    }
  }
  return tex;
}
const blankTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blankTex.needsUpdate = true;

// selection highlight texture
const selCanvas = document.createElement('canvas');
selCanvas.width = 2048; selCanvas.height = 1024;
const selTex = new THREE.CanvasTexture(selCanvas);

// =====================================================================
// Build world
// =====================================================================
let globe, globeMat, atmo, cityPts;
async function buildWorld(onProgress) {
  const loader = new THREE.TextureLoader();
  const load = url => new Promise((res, rej) => loader.load(url, t => { onProgress(); res(t); }, undefined, rej));
  const [day, night, topo, water] = await Promise.all([load(isMobile ? '/tex/m-earth-blue-marble.jpg' : '/tex/earth-blue-marble.jpg'), load(isMobile ? '/tex/m-earth-night.jpg' : '/tex/earth-night.jpg'), load('/tex/earth-topology.png'), load('/tex/earth-water.png')]);
  day.colorSpace = THREE.SRGBColorSpace; night.colorSpace = THREE.SRGBColorSpace;
  [day, night, topo, water].forEach(t => { t.anisotropy = isMobile ? 4 : renderer.capabilities.getMaxAnisotropy(); });
  globeMat = new THREE.ShaderMaterial({
    uniforms: {
      uDay: { value: day }, uNight: { value: night }, uTopo: { value: topo }, uWater: { value: water },
      uPolA: { value: blankTex }, uPolB: { value: blankTex }, uSel: { value: selTex }, uMix: { value: 0 }, uLights: { value: 0 },
      uPolAlpha: { value: 0 }, uSelOn: { value: 0 }, uSelColor: { value: new THREE.Color('#fff') }, uTime: U.uTime,
      uSun: { value: sunDir }, uCam: U.uCam, uTopoTexel: { value: new THREE.Vector2(1 / 2048, 1 / 1024) },
      uRevOn: { value: 0 }, uRevCenter: { value: new THREE.Vector3(1, 0, 0) }, uRevAngle: { value: 0 },
      uZone: { value: blankTex }, uZoneOn: { value: 0 }, uZoneCenter: { value: new THREE.Vector3(1, 0, 0) }, uZoneAngle: { value: 0 }, uDimBase: { value: 1 }
    },
    vertexShader: S.globeVert, fragmentShader: S.globeFrag
  });
  globe = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 128), globeMat);
  scene.add(globe);

  atmo = new THREE.Mesh(new THREE.SphereGeometry(1.045, 96, 64), new THREE.ShaderMaterial({
    uniforms: { uCam: U.uCam, uSun: { value: sunDir } }, vertexShader: S.atmoVert, fragmentShader: S.atmoFrag,
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  scene.add(atmo);

  // starfield
  const n = 7000, p = new Float32Array(n * 3), sz = new Float32Array(n), sd = new Float32Array(n), c = new Float32Array(n * 3);
  const tints = ['#ffffff', '#cfe0ff', '#ffe6c4', '#e6dcff'].map(x => new THREE.Color(x));
  for (let i = 0; i < n; i++) {
    new THREE.Vector3().randomDirection().multiplyScalar(60 + Math.random() * 40).toArray(p, i * 3);
    sz[i] = Math.random() < 0.97 ? 0.8 + Math.random() * 1.5 : 2.4 + Math.random() * 2.4;
    sd[i] = Math.random();
    tints[i % 4].clone().multiplyScalar(0.45 + Math.random() * 0.55).toArray(c, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
  g.setAttribute('aColor', new THREE.BufferAttribute(c, 3));
  scene.add(new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: S.starVert, fragmentShader: S.starFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));

  // cities
  const m = D.cities.length;
  const cp = new Float32Array(m * 3), cf = new Float32Array(m), cs = new Float32Array(m);
  D.cities.forEach(([, found, lat, lon], i) => { toVec(lat, lon, 1.003).toArray(cp, i * 3); cf[i] = found; cs[i] = Math.random(); });
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.BufferAttribute(cp, 3));
  cg.setAttribute('aFound', new THREE.BufferAttribute(cf, 1));
  cg.setAttribute('aSeed', new THREE.BufferAttribute(cs, 1));
  cityPts = new THREE.Points(cg, new THREE.ShaderMaterial({ uniforms: U, vertexShader: S.cityVert, fragmentShader: S.cityFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  cityPts.frustumCulled = false;
  scene.add(cityPts);
}

// =====================================================================
// Time
// =====================================================================
const T = { year: -3000, a: null, b: null, mix: 0, playing: false, speed: 1, slow: 1, snapIdx: 0, lastLabelSnap: null };
const SY = () => D.years.map(y => y.year);
function snapIndexFor(y) {
  const ys = D.years;
  let i = 0;
  while (i < ys.length - 1 && ys[i + 1].year <= y) i++;
  return i;
}
function yearToPos(y) {
  const ys = D.years, n = ys.length;
  if (y <= ys[0].year) return 0;
  if (y >= ys[n - 1].year) return 1;
  const i = snapIndexFor(y);
  const y0 = ys[i].year, y1 = ys[i + 1].year;
  return (i + (y - y0) / (y1 - y0)) / (n - 1);
}
function posToYear(p) {
  const ys = D.years, n = ys.length;
  const f = Math.max(0, Math.min(1, p)) * (n - 1);
  const i = Math.min(n - 2, Math.floor(f));
  return ys[i].year + (ys[i + 1].year - ys[i].year) * (f - i);
}

let pendingTex = false;
function setYear(y, { fromPlay = false } = {}) {
  if (T.locked) return;
  const ys = D.years;
  y = Math.max(ys[0].year, Math.min(ys[ys.length - 1].year, y));
  const prev = T.year;
  T.year = y;
  U.uYear.value = y;
  const i = snapIndexFor(y);
  T.snapIdx = i;
  const ya = ys[i].year, yb = ys[Math.min(i + 1, ys.length - 1)].year;
  const t = yb > ya ? (y - ya) / (yb - ya) : 0;
  T.mix = THREE.MathUtils.smoothstep(t, 0.78, 1.0);
  if (T.a !== ya || T.b !== yb) {
    T.a = ya; T.b = yb;
    ensureTextures();
  }
  globeMat.uniforms.uMix.value = T.mix;
  // city lights: industrial era onwards
  globeMat.uniforms.uLights.value = THREE.MathUtils.smoothstep(y, 1850, 2010) * 0.95;
  updateHUD();
  updateTrack();
  if (fromPlay) checkEvents(prev, y);
  if (G.selRegion && !fromPlay) refreshSelection();
}
async function ensureTextures() {
  const a = T.a, b = T.b;
  const [sa, sb] = await Promise.all([loadSnap(a), loadSnap(b)]);
  if (T.a !== a || T.b !== b) return;
  globeMat.uniforms.uPolA.value = buildTexture(sa);
  globeMat.uniforms.uPolB.value = b === a ? globeMat.uniforms.uPolA.value : buildTexture(sb);
  // prefetch the next snapshot
  const ni = D.years.findIndex(x => x.year === b) + 1;
  if (ni > 0 && ni < D.years.length) loadSnap(D.years[ni].year);
}
const curSnap = () => D.snaps.get(T.mix > 0.5 ? T.b : T.a) || D.snaps.get(T.a);

function updateHUD() {
  const y = T.year;
  const yt = fmtYear(y);
  if ($('year').dataset.v !== yt) { $('year').textContent = yt; $('year').dataset.v = yt; }
  const era = eraOf(y);
  if ($('era').textContent !== era) $('era').textContent = era;
  const sn = curSnap();
  if (sn && $('year-sub').dataset.s !== String(sn.year)) {
    $('year-sub').dataset.s = sn.year;
    const states = sn.f.filter(f => f.n && !isCulture(f)).length;
    $('year-sub').textContent = `${states} ממלכות ומדינות על המפה`;
  }
}

// =====================================================================
// Timeline UI
// =====================================================================
const CAT = {
  empire: { c: '#e8c27a', i: '👑', n: 'אימפריות ושלטון' }, war: { c: '#ff6b6b', i: '⚔️', n: 'מלחמות' }, culture: { c: '#c39bff', i: '🏛️', n: 'תרבות' },
  faith: { c: '#7fd1ff', i: '🕯️', n: 'דת' }, science: { c: '#5eead4', i: '🔭', n: 'מדע וטכנולוגיה' }, explore: { c: '#ffa94d', i: '🧭', n: 'מסעות וגילויים' }
};
function buildTrack() {
  const ticks = $('track-ticks');
  const W = $('track').clientWidth || 800;
  let lastX = -999;
  // RTL: the past is on the right
  D.years.forEach(({ year }) => {
    const x = (1 - yearToPos(year)) * W;
    if (Math.abs(x - lastX) < (isMobile ? 70 : 58)) return;
    lastX = x;
    const el = document.createElement('div');
    el.className = 'tick';
    el.style.left = x + 'px';
    el.textContent = year < 0 ? `${-year} לפנה״ס` : String(year);
    ticks.appendChild(el);
  });
  const ev = $('track-events');
  D.events.forEach((e, k) => {
    const el = document.createElement('div');
    el.className = 'tev';
    el.style.left = ((1 - yearToPos(e.y)) * 100) + '%';
    el.style.top = (4 + (k % 3) * 6) + 'px';
    el.style.setProperty('--c', CAT[e.c].c);
    el.title = `${e.t} · ${fmtYear(e.y, true)}`;
    ev.appendChild(el);
  });
}
function updateTrack() {
  const p = yearToPos(T.year);
  $('thumb').style.left = ((1 - p) * 100) + '%';
  $('track-fill').style.width = (p * 100) + '%';
  $('track-fill').style.marginLeft = ((1 - p) * 100) + '%';
}
function wireTrack() {
  const track = $('track');
  let drag = false;
  const at = e => {
    const r = track.getBoundingClientRect();
    const p = 1 - (e.clientX - r.left) / r.width;
    setYear(posToYear(p));
  };
  track.addEventListener('pointerdown', e => { drag = true; track.setPointerCapture(e.pointerId); pause(); at(e); audio.whoosh(0.6); });
  track.addEventListener('pointermove', e => { if (drag) at(e); });
  track.addEventListener('pointerup', () => { drag = false; });
  track.addEventListener('pointercancel', () => { drag = false; });
}
function play() {
  if (T.year >= D.years[D.years.length - 1].year - 0.5) setYear(D.years[0].year);
  T.playing = true;
  $('play-btn').classList.add('playing');
  G.lastInteraction = 0;
}
function pause() { T.playing = false; $('play-btn').classList.remove('playing'); }

// advance time: every snapshot interval takes the same screen time
function tickTime(dt) {
  if (!T.playing) return;
  const ys = D.years;
  const i = T.snapIdx;
  if (i >= ys.length - 1) { pause(); return; }
  const span = ys[i + 1].year - ys[i].year;
  const secPerInterval = 3.4;
  const dy = span / secPerInterval * dt * T.speed * T.slow;
  setYear(T.year + dy, { fromPlay: true });
  if (T.year >= ys[ys.length - 1].year) { pause(); toast('הגעת להווה ✦ גרור את הזמן או לחץ על מקום בעולם'); }
}

// =====================================================================
// Events
// =====================================================================
const markerEls = [];
function buildMarkers() {
  const layer = $('markers');
  D.events.forEach((e, k) => {
    const el = document.createElement('div');
    el.className = 'marker';
    el.style.setProperty('--c', CAT[e.c].c);
    el.innerHTML = `<div class="ring"></div><div class="ring r2"></div><div class="core"></div><div class="ico">${CAT[e.c].i}</div>`;
    el.style.opacity = 0;
    el.onclick = ev => { ev.stopPropagation(); openEvent(e); };
    el.onmouseenter = () => showTip(`${e.t}<small>${fmtYear(e.y)}</small>`, el);
    el.onmouseleave = hideTip;
    layer.appendChild(el);
    markerEls.push({ el, e, v: toVec(e.lat, e.lon, 1.004) });
  });
}
function eventWindow() {
  const ys = D.years, i = T.snapIdx;
  const span = (ys[Math.min(i + 1, ys.length - 1)].year - ys[i].year) || 50;
  return Math.max(12, span * 0.6);
}
function checkEvents(prev, y) {
  for (const { e, el } of markerEls) {
    if (prev < e.y && y >= e.y) {
      el.classList.add('hot');
      setTimeout(() => el.classList.remove('hot'), 4000);
      showEventToast(e);
    }
  }
}
let toastTimer, slowTimer;
function showEventToast(e) {
  const t = $('event-toast');
  t.style.setProperty('--accent', CAT[e.c].c);
  t.innerHTML = `<div class="et-k">${CAT[e.c].i} ${fmtYear(e.y)} · ${CAT[e.c].n}</div><div class="et-t">${esc(e.t)}</div><div class="et-d">${esc(e.d)}</div>`;
  t.onclick = () => { pause(); openEvent(e); };
  t.classList.add('show');
  audio.chime(Object.keys(CAT).indexOf(e.c) * 2, true);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 5200);
  // give the viewer time to read: slow the clock while the card is up
  T.slow = 0.18;
  clearTimeout(slowTimer);
  slowTimer = setTimeout(() => { T.slow = 1; }, 3800);
  if (G.cinematic) flyToLatLon(e.lat, e.lon, isMobile ? 3.6 : 2.9, 2200);
}

// =====================================================================
// Camera flights
// =====================================================================
let flight = null;
function flyToLatLon(lat, lon, dist = 2.4, ms = 2400) {
  const from = camera.position.clone();
  const fromDir = from.clone().normalize(), fromDist = from.length();
  // aim slightly north of the point so the place sits a bit below the year HUD
  const toDir = toVec(lat - 6, lon).normalize();
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion().setFromUnitVectors(fromDir, toDir);
  flight = { t0: performance.now(), ms, fromDir, fromDist, toDist: dist, q0, q1 };
  if (fromDir.angleTo(toDir) > 0.4) audio.whoosh(ms / 1000);
  return new Promise(r => (flight.resolve = r));
}
function runFlight(now) {
  if (!flight) return;
  const k = Math.min(1, (now - flight.t0) / flight.ms);
  const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const q = new THREE.Quaternion().slerpQuaternions(flight.q0, flight.q1, e);
  const dir = flight.fromDir.clone().applyQuaternion(q);
  // lift away from the globe mid-flight on long hops
  const ang = flight.fromDir.angleTo(flight.fromDir.clone().applyQuaternion(flight.q1));
  const lift = Math.sin(e * Math.PI) * Math.min(1.2, ang * 0.6);
  camera.position.copy(dir.multiplyScalar(THREE.MathUtils.lerp(flight.fromDist, flight.toDist, e) + lift));
  camera.lookAt(0, 0, 0);
  if (k >= 1) { const r = flight.resolve; flight = null; r?.(); }
}

// =====================================================================
// Labels
// =====================================================================
const labelLayer = $('labels');
const labelPool = [];
const cityLabelPool = [];
const _v = new THREE.Vector3(), _n = new THREE.Vector3();
let labelsOn = true;
function getLabel(pool, k, cls) {
  if (!pool[k]) { const el = document.createElement('div'); el.className = cls; labelLayer.appendChild(el); pool[k] = { el, key: null, cls: '' }; }
  return pool[k];
}
function project(v) {
  _v.copy(v).project(camera);
  return [(_v.x + 1) / 2 * innerWidth, (1 - _v.y) / 2 * innerHeight];
}
function facing(v) { _n.copy(v).normalize(); return _n.dot(_v.copy(camera.position).sub(v).normalize()); }

let labelFrame = 0, placedLabels = [];
function updateLabels() {
  const camDist = camera.position.length();
  const focal = innerHeight / 2 / Math.tan(camera.fov * DEG / 2);
  const sn = curSnap();
  if (!labelsOn || !sn || !G.introDone) { labelPool.forEach(l => (l.el.style.opacity = 0)); }
  else {
    if (labelFrame++ % 3 === 0 || T.lastLabelSnap !== sn.year) {
      T.lastLabelSnap = sn.year;
      placedLabels = [];
      const boxes = [];
      const limit = isMobile ? 18 : 34;
      for (const f of sn.f) {
        if (!f.n) continue;
        if (placedLabels.length >= limit) break;
        const v = toVec(f.l[1], f.l[0], 1.0);
        const fc = facing(v);
        if (fc < 0.25) continue;
        const ang = Math.sqrt(f.a) / 6371;
        const px = ang * focal / Math.max(0.05, camDist - 1);
        const cult = isCulture(f);
        let fs = Math.min(cult ? 15 : 30, px * 0.11) * (0.6 + 0.4 * fc);
        const sel = G.selRegion && G.selRegion.n === f.n;
        if (sel) fs = Math.max(fs, 16);
        if (fs < 10.5) continue;
        const [sx, sy] = project(v);
        const name = f.h || f.n;
        const w = name.length * fs * 0.52 + 10, h = fs * 1.2;
        const box = [sx - w / 2, sy - h / 2, sx + w / 2, sy + h / 2];
        if (!sel && boxes.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
        boxes.push(box);
        placedLabels.push({ f, v, fs, cult, sel, name });
      }
    }
    let k = 0;
    for (const L of placedLabels) {
      const [sx, sy] = project(L.v);
      const fc = facing(L.v);
      const P = getLabel(labelPool, k++, 'plabel');
      if (P.key !== L.f.n) { P.el.textContent = L.name; P.key = L.f.n; P.el.style.setProperty('--c', '#' + colorFor(L.f).getHexString()); }
      const cls = 'plabel' + (L.cult ? ' culture' : '') + (L.sel ? ' sel' : '');
      if (P.cls !== cls) { P.el.className = cls; P.cls = cls; }
      P.el.style.fontSize = L.fs.toFixed(1) + 'px';
      P.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%)`;
      P.el.style.opacity = Math.min(1, (fc - 0.25) * 4).toFixed(2);
    }
    for (; k < labelPool.length; k++) labelPool[k].el.style.opacity = 0;
  }
  // city labels when zoomed in
  let c = 0;
  if (G.introDone && labelsOn && camDist < 2.3) {
    for (const [name, found, lat, lon] of D.cities) {
      if (T.year < found) continue;
      const v = toVec(lat, lon, 1.003);
      const fc = facing(v);
      if (fc < 0.3) continue;
      const [sx, sy] = project(v);
      if (sx < -50 || sx > innerWidth + 50 || sy < -20 || sy > innerHeight + 20) continue;
      const P = getLabel(cityLabelPool, c++, 'clabel');
      if (P.key !== name) { P.el.textContent = name; P.key = name; }
      P.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-100%, -50%) translateX(-6px)`;
      P.el.style.opacity = (Math.min(1, (2.3 - camDist) * 3) * Math.min(1, (fc - 0.3) * 4)).toFixed(2);
    }
  }
  for (; c < cityLabelPool.length; c++) cityLabelPool[c].el.style.opacity = 0;

  // event markers
  const win = eventWindow();
  for (const M of markerEls) {
    const dy = T.year - M.e.y;
    const vis = dy >= -win * 0.15 && dy <= win;
    const fc = facing(M.v);
    if (!G.introDone || !vis || fc < 0.15) { if (M.el.style.opacity !== '0') M.el.style.opacity = 0; M.el.style.pointerEvents = 'none'; continue; }
    const [sx, sy] = project(M.v);
    M.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
    M.el.style.opacity = Math.min(1, (fc - 0.15) * 4).toFixed(2);
    M.el.style.pointerEvents = 'auto';
  }
}

// =====================================================================
// Picking regions
// =====================================================================
const ray = new THREE.Raycaster();
function pickLatLon(cx, cy) {
  ray.setFromCamera(new THREE.Vector2(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1), camera);
  const hit = ray.intersectObject(globe, false)[0];
  return hit ? toLatLon(hit.point) : null;
}
function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function featureAt(snap, lat, lon) {
  if (!snap) return null;
  let best = null;
  for (const f of snap.f) {
    if (!f.n) continue;
    for (const poly of f.g) {
      for (const L of [lon, lon - 360, lon + 360]) {
        if (inRing(L, lat, poly[0]) && !poly.slice(1).some(h => inRing(L, lat, h))) {
          // prefer the smallest containing feature (most specific)
          if (!best || f.a < best.a) best = f;
        }
      }
    }
  }
  return best;
}
function drawSelection(f) {
  const ctx = selCanvas.getContext('2d');
  ctx.clearRect(0, 0, selCanvas.width, selCanvas.height);
  if (f) drawFeature(ctx, f, selCanvas.width, selCanvas.height, '#fff', '#fff', 3);
  selTex.needsUpdate = true;
}
function refreshSelection() {
  const sn = curSnap();
  if (!sn || !G.selPoint) return;
  const f = featureAt(sn, G.selPoint[0], G.selPoint[1]);
  if (f !== G.selRegion) {
    G.selRegion = f;
    drawSelection(f);
    if (f) globeMat.uniforms.uSelColor.value.copy(colorFor(f)).lerp(new THREE.Color('#fff'), 0.4);
  }
}

// =====================================================================
// Cards
// =====================================================================
const G = { introDone: false, cinematic: true, selRegion: null, selPoint: null, lastInteraction: 0 };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const summaries = new Map();
const summaryOf = (t, lang = 'he') => fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/` + encodeURIComponent(t.replace(/ /g, '_')))
  .then(r => (r.ok ? r.json() : null)).then(j => (j && j.type !== 'disambiguation' ? Object.assign(j, { lang }) : null)).catch(() => null);
async function searchWiki(q, hint = '') {
  try {
    const url = 'https://he.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*&srlimit=8&srsearch=' + encodeURIComponent(q + (hint ? ' ' + hint : ''));
    const j = await (await fetch(url)).json();
    const hits = (j.query?.search || []).map(h => h.title).filter(t => !/\(פירושונים\)/.test(t));
    // only accept a title that is really the same name (e.g. "בנטו" → "בנטו (עמים)"), never a loose full-text hit
    const norm = x => x.replace(/\s*\(.*\)\s*/g, '').replace(/^ה/, '').replace(/ים$|ות$/, '').trim();
    const nq = norm(q);
    const ranked = hits.filter(t => t.startsWith(q) || norm(t) === nq);
    for (const t of ranked.slice(0, 3)) { const s = await summaryOf(t); if (s) return s; }
  } catch { /* offline or blocked */ }
  return null;
}
// English names whose main English article is about something else (a county, a profession, a river…)
const EN_BAD = new Set(['Thai', 'Oxus', 'Miller', 'Porter', 'Dorset', 'Thule', 'Pagan', 'Kent', 'Essex', 'Cycladic', 'Kasi', 'Malla', 'Kuru', 'Avanti', 'Vatsa', 'Kosala', 'Boe', 'Copena', 'Goodall Focus', 'Maan', 'Wu', 'Yue', 'Han', 'Liao', 'Qin', 'Saba', 'Beaker', 'Puri', 'Uru', 'Qom', 'Rama', 'Nasa', 'Erie', 'Yana', 'Shasta', 'Nawa', 'Deni', 'Hoti', 'Kolla', 'Leco', 'Chalon', 'Pasto', 'Pech', 'Kriol', 'Maká', 'Awá', 'Wari', 'Delaware', 'Huron', 'Chinook', 'Georgia', 'Congo', 'Punjab', 'Bengal', 'Gujarat', 'Sind', 'minor states', 'city-states', 'Islamic states']);
// 'Wallmapu (Mapuche)' → 'Mapuche'; 'Anishinabewaki ᐊᓂᔑᓈᐯᐗᑭ' → 'Anishinabewaki'
const enName = n => { const m = n.match(/\(([^)]+)\)/); let x = m ? m[1].split(/[\/,]/)[0] : n.split('/')[0]; x = x.replace(/[^\u0000-\u024F\s'’.\-]/g, '').replace(/\s+/g, ' ').trim(); return x === 'Anishinabewaki' ? 'Anishinaabe' : x; };
async function enToHe(en) {
  if (!en || EN_BAD.has(en)) return null;
  try {
    const u = 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', origin: '*', redirects: '1', prop: 'langlinks|pageprops', lllang: 'he', ppprop: 'disambiguation', titles: en });
    const j = await (await fetch(u)).json();
    const pg = Object.values(j.query?.pages || {})[0];
    if (!pg || pg.missing !== undefined || pg.pageprops?.disambiguation !== undefined) return null;
    if (pg.langlinks?.[0]) { const s = await summaryOf(pg.langlinks[0]['*']); if (s) return s; }
    return summaryOf(pg.title, 'en');
  } catch { return null; }
}
// Lookup chain: exact Hebrew title → Hebrew article linked from English Wikipedia → English summary → Hebrew search
function wiki(title, { hint = '', en = '' } = {}) {
  if (!title && !en) return Promise.resolve(null);
  const key = (title || '') + '|' + hint + '|' + en;
  if (summaries.has(key)) return summaries.get(key);
  const p = (async () => {
    if (title) { const s = await summaryOf(title); if (s) return s; }
    const viaEn = await enToHe(en);
    if (viaEn && viaEn.lang === 'he') return viaEn;
    if (title) { const s = await searchWiki(title, hint); if (s) return s; }
    return viaEn;
  })();
  summaries.set(key, p);
  return p;
}
function openCard({ accent, kicker, title, sub, text, wikiTitle, wikiHint = '', wikiEn = '', note = '', actions = '', extra = '' }) {
  document.documentElement.style.setProperty('--accent', accent);
  $('card-kicker').innerHTML = kicker;
  $('card-title').textContent = title;
  $('card-sub').innerHTML = sub || '';
  $('card-text').innerHTML = text ? esc(text) : '<div class="skeleton"></div><div class="skeleton" style="width:88%"></div><div class="skeleton" style="width:72%"></div>';
  $('card-actions').innerHTML = actions;
  $('card-extra').innerHTML = extra;
  $('card-text').dir = 'rtl'; $('wiki-en-tag')?.remove();
  $('card-note').innerHTML = note;
  $('card-note').style.display = note ? 'block' : 'none';
  const hero = $('card-hero');
  hero.classList.remove('has'); hero.style.backgroundImage = '';
  $('card').classList.add('open');
  $('card').scrollTop = 0;
  const token = Symbol();
  G.cardToken = token;
  wiki(wikiTitle, { hint: wikiHint, en: wikiEn }).then(s => {
    if (G.cardToken !== token) return;
    if (s) {
      if (!text) $('card-text').textContent = s.extract && s.extract.length > 560 ? s.extract.slice(0, s.extract.lastIndexOf(' ', 540)) + '…' : (s.extract || '');
      const img = s.originalimage?.source || s.thumbnail?.source;
      if (img) {
        const src = s.thumbnail?.source ? s.thumbnail.source.replace(/\/(\d+)px-/, '/640px-') : img;
        const pre = new Image();
        pre.onload = () => { if (G.cardToken === token) { hero.style.backgroundImage = `url("${src}")`; hero.classList.add('has'); } };
        pre.src = src;
      }
      const isEn = s.lang === 'en';
      if (isEn && !text) { $('card-text').dir = 'ltr'; $('card-text').insertAdjacentHTML('beforebegin', '<div class="wiki-en-tag" id="wiki-en-tag">אין ערך בעברית · תקציר מוויקיפדיה האנגלית</div>'); }
      const link = `<a class="pill-btn" target="_blank" rel="noopener" href="https://${s.lang}.wikipedia.org/wiki/${encodeURIComponent(s.title.replace(/ /g, '_'))}">${isEn ? 'Wikipedia (EN)' : 'קרא בוויקיפדיה'} ↗</a>`;
      $('card-actions').insertAdjacentHTML('afterbegin', link);
    } else {
      if (!text) $('card-text').textContent = 'לא נמצא תקציר אוטומטי בוויקיפדיה העברית.';
      const q = wikiTitle ? wikiTitle + (wikiHint ? ' ' + wikiHint : '') : wikiEn;
      if (q) $('card-actions').insertAdjacentHTML('afterbegin', `<a class="pill-btn" target="_blank" rel="noopener" href="https://${wikiTitle ? 'he' : 'en'}.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}">חפש בוויקיפדיה ↗</a>`);
    }
  });
}
function closeCard() {
  $('card').classList.remove('open');
  G.selRegion = null; G.selPoint = null; drawSelection(null);
  globeMat.uniforms.uSelOn.value = 0;
}
function openEvent(e) {
  pause();
  G.selPoint = null; G.selRegion = null; drawSelection(null);
  globeMat.uniforms.uSelOn.value = 0;
  if (Math.abs(T.year - e.y) > 1) setYear(e.y);
  flyToLatLon(e.lat, e.lon, isMobile ? 2.8 : 2.2, 1800);
  openCard({
    accent: CAT[e.c].c, kicker: `${CAT[e.c].i} ${CAT[e.c].n}`, title: e.t,
    sub: `${fmtYear(e.y)} · ${eraOf(e.y)}`, text: e.d, wikiTitle: e.w
  });
}
const AREA = a => a >= 1e6 ? `כ־${(a / 1e6).toFixed(1)} מיליון קמ״ר` : `כ־${Math.round(a / 1000).toLocaleString('he-IL')} אלף קמ״ר`;
const PREC = ['', 'גבולות משוערים', 'גבולות מבוססים', 'גבולות מוכרים בחוק הבין־לאומי'];
async function openRegion(lat, lon) {
  pause();
  await Promise.all([loadSnap(T.a), loadSnap(T.b)]);
  const sn = curSnap();
  const f = featureAt(sn, lat, lon);
  if (!f) { closeCard(); return; }
  G.selPoint = [lat, lon]; G.selRegion = f;
  drawSelection(f);
  const col = colorFor(f).clone().lerp(new THREE.Color('#fff'), 0.25);
  globeMat.uniforms.uSelColor.value.copy(col);
  tweenU(globeMat.uniforms.uSelOn, 1, 500);
  audio.chime(3, false);
  const cult = isCulture(f);
  const ruler = f.s && f.s !== f.n ? `<br/>תחת שלטון: <b>${esc(f.hs || f.s)}</b>` : '';
  const wikiTitle = (f.h || '').replace(/\s*\(.*\)\s*/g, '').replace(/^ה(?=[א-ת])(?=עמים|שבטים)/, '') || null;
  const people = isPeople(f);
  let note = '';
  if (cult) note = `<b>${people ? 'קבוצת עמים, לא מדינה.' : 'אזור תרבות, לא מדינה.'}</b> ${people ? 'השם מתאר עמים רבים שחלקו משפחת שפות או מוצא משותף, ולא שלטון אחד.' : 'השטח מסמן אזור שבו חיו קהילות עם אורח חיים דומה (ציידים, נוודים, חקלאים), ולא ממלכה מאורגנת.'} הגבולות כאן משוערים מאוד.`;
  const ana = ANACHRONISM[f.n];
  if (ana && sn.year < ana.before) note += `<div class="note-warn">⚠️ ${ana.note}</div>`;
  openCard({
    accent: '#' + col.getHexString(), kicker: cult ? (people ? '🧭 קבוצת עמים' : '🌾 אזור תרבות') : '👑 ממלכה ומדינה', title: f.h || f.n,
    sub: `${f.h ? esc(f.n) + ' · ' : ''}${fmtYear(sn.year)}${ruler}<br/>${AREA(f.a)} · ${PREC[f.b] || ''}`,
    wikiTitle, wikiHint: people ? 'עמים' : '', wikiEn: enName(f.n), note,
    actions: `<button class="pill-btn gold" id="hist-btn">⏳ מה היה כאן לאורך ההיסטוריה?</button>`
  });
  $('hist-btn').onclick = () => placeHistory(lat, lon);
}

async function placeHistory(lat, lon) {
  const box = $('card-extra');
  box.innerHTML = `<div class="sec-title">ההיסטוריה של המקום</div><div class="skeleton"></div><div class="skeleton" style="width:80%"></div>`;
  $('hist-btn').disabled = true;
  await Promise.all(D.years.map(y => loadSnap(y.year)));
  const items = [];
  for (const { year } of D.years) {
    const f = featureAt(D.snaps.get(year), lat, lon);
    const key = f ? (f.h || f.n) : '—';
    if (!items.length || items[items.length - 1].key !== key) items.push({ key, y0: year, y1: year, f });
    else items[items.length - 1].y1 = year;
  }
  box.innerHTML = `<div class="sec-title">ההיסטוריה של המקום · ${items.length} תקופות</div><div class="hist">` + items.map((it, k) => {
    const c = it.f ? '#' + colorFor(it.f).getHexString() : '#555';
    const cur = T.year >= it.y0 && (k === items.length - 1 || T.year < items[k + 1].y0);
    return `<div class="hist-item${cur ? ' cur' : ''}" data-y="${it.y0}" style="--c:${c};animation-delay:${k * 0.04}s"><div class="hist-yr">${fmtYear(it.y0, true)}${it.y1 !== it.y0 ? ' – ' + fmtYear(it.y1, true) : ''}</div><div class="hist-nm">${esc(it.key === '—' ? 'אין מידע' : it.key)}</div></div>`;
  }).join('') + '</div>';
  box.querySelectorAll('.hist-item').forEach(el => el.onclick = () => {
    setYear(Number(el.dataset.y) + 0.01);
    box.querySelectorAll('.hist-item').forEach(x => x.classList.toggle('cur', x === el));
    audio.whoosh(0.8);
  });
}

// =====================================================================
// Search
// =====================================================================
function wireSearch() {
  const input = $('search'), list = $('search-results');
  let items = [], active = 0;
  const norm = s => s.toLowerCase().replace(/[״"]/g, '"').replace(/[׳']/g, "'");
  const render = () => {
    const q = norm(input.value.trim());
    if (!q) { list.classList.remove('open'); return; }
    const ev = D.events.filter(e => norm(e.t).includes(q)).slice(0, 5).map(e => ({ type: 'e', e }));
    const nm = D.names.filter(n => norm(n[0]).includes(q) || norm(n[1]).includes(q)).slice(0, 7).map(n => ({ type: 'n', n }));
    const ct = D.cities.filter(c => norm(c[0]).includes(q)).slice(0, 4).map(c => ({ type: 'c', c }));
    items = [...nm, ...ev, ...ct];
    if (!items.length) { list.innerHTML = '<div class="dd-sec">לא נמצא</div>'; list.classList.add('open'); return; }
    let html = '', sec = '';
    items.forEach((it, k) => {
      const s = it.type === 'n' ? 'ממלכות ותרבויות' : it.type === 'e' ? 'אירועים' : 'ערים';
      if (s !== sec) { html += `<div class="dd-sec">${s}</div>`; sec = s; }
      if (it.type === 'n') html += `<div class="dd-item${k === active ? ' active' : ''}" data-k="${k}"><span class="ico">👑</span>${esc(it.n[0])}<span class="yr">${fmtYear(it.n[2], true)} – ${fmtYear(it.n[3], true)}</span></div>`;
      else if (it.type === 'e') html += `<div class="dd-item${k === active ? ' active' : ''}" data-k="${k}"><span class="ico">${CAT[it.e.c].i}</span>${esc(it.e.t)}<span class="yr">${fmtYear(it.e.y, true)}</span></div>`;
      else html += `<div class="dd-item${k === active ? ' active' : ''}" data-k="${k}"><span class="ico">📍</span>${esc(it.c[0])}<span class="yr">נוסדה ${fmtYear(it.c[1], true)}</span></div>`;
    });
    list.innerHTML = html;
    list.classList.add('open');
  };
  const pick = it => {
    input.value = ''; input.blur(); list.classList.remove('open');
    if (it.type === 'e') openEvent(it.e);
    else if (it.type === 'c') { pause(); if (T.year < it.c[1]) setYear(it.c[1] + 30); flyToLatLon(it.c[2], it.c[3], 1.7, 2000).then(() => openRegion(it.c[2], it.c[3])); }
    else { pause(); const [, , , , best, lon, lat] = it.n; setYear(best + 0.01); setTimeout(() => flyToLatLon(lat, lon, 2.3, 2000).then(() => openRegion(lat, lon)), 200); }
  };
  input.addEventListener('input', () => { active = 0; render(); });
  input.addEventListener('focus', render);
  input.addEventListener('blur', () => setTimeout(() => list.classList.remove('open'), 160));
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { active = Math.min(active + 1, items.length - 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { active = Math.max(active - 1, 0); render(); e.preventDefault(); }
    else if (e.key === 'Enter' && items[active]) pick(items[active]);
  });
  list.addEventListener('mousedown', e => { const el = e.target.closest('.dd-item'); if (el) { e.preventDefault(); pick(items[Number(el.dataset.k)]); } });
}

// =====================================================================
// Misc UI
// =====================================================================
let toastT;
function toast(msg, ms = 4500) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }
const tip = $('tooltip');
function showTip(html, el) { tip.innerHTML = html; const r = el.getBoundingClientRect(); tip.style.transform = `translate(${r.left + r.width / 2 - tip.offsetWidth / 2}px, ${r.top - tip.offsetHeight - 10}px)`; tip.classList.add('show'); }
function hideTip() { tip.classList.remove('show'); }
const tweens = new Set();
function tweenU(u, to, ms) { const from = u.value, t0 = performance.now(); tweens.add(now => { const k = Math.min(1, (now - t0) / ms); u.value = from + (to - from) * (1 - Math.pow(1 - k, 3)); return k >= 1; }); }

function wireUI() {
  $('play-btn').onclick = () => (T.playing ? pause() : play());
  const speeds = [1, 2, 4, 0.5];
  $('speed-btn').onclick = () => { T.speed = speeds[(speeds.indexOf(T.speed) + 1) % speeds.length]; $('speed-btn').textContent = '×' + T.speed; };
  $('cine-btn').onclick = () => { G.cinematic = !G.cinematic; $('cine-btn').classList.toggle('on', G.cinematic); toast(G.cinematic ? 'מצב קולנועי: המצלמה תטוס לאירועים' : 'מצב קולנועי כבוי: המצלמה נשארת במקום', 2600); };
  $('labels-btn').onclick = () => { labelsOn = !labelsOn; $('labels-btn').classList.toggle('on', labelsOn); };
  $('sound-btn').onclick = () => { const on = audio.toggle(); $('sound-btn').classList.toggle('off', !on); };
  $('card-close').onclick = closeCard;
  wireTrack();
  wireSearch();
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); T.playing ? pause() : play(); }
    if (e.key === 'ArrowLeft') setYear(T.year + Math.max(5, (D.years[Math.min(T.snapIdx + 1, D.years.length - 1)].year - D.years[T.snapIdx].year) / 8));
    if (e.key === 'ArrowRight') setYear(T.year - Math.max(5, (D.years[Math.min(T.snapIdx + 1, D.years.length - 1)].year - D.years[T.snapIdx].year) / 8));
    if (e.key === 'Escape') closeCard();
  });
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; canvas.classList.add('dragging'); G.lastInteraction = performance.now(); flight = null; });
  addEventListener('pointerup', e => {
    canvas.classList.remove('dragging');
    if (down && e.target === canvas && !document.body.classList.contains('story') && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) {
      const ll = pickLatLon(e.clientX, e.clientY);
      if (ll) openRegion(ll[0], ll[1]); else closeCard();
    }
    down = null;
  });
  // hover tooltip with the region name
  let hoverT = 0;
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || down || !G.introDone || document.body.classList.contains('story')) { hideTip(); return; }
    const now = performance.now();
    if (now - hoverT < 70) return;
    hoverT = now;
    const ll = pickLatLon(e.clientX, e.clientY);
    const f = ll && featureAt(curSnap(), ll[0], ll[1]);
    canvas.classList.toggle('pointing', !!f);
    if (f) {
      tip.innerHTML = `${esc(f.h || f.n)}${f.s && f.s !== f.n ? `<small>תחת ${esc(f.hs || f.s)}</small>` : ''}`;
      tip.style.transform = `translate(${e.clientX - tip.offsetWidth - 14}px, ${e.clientY + 16}px)`;
      tip.classList.add('show');
    } else hideTip();
  });
  canvas.addEventListener('pointerleave', hideTip);
}

// =====================================================================
// Loop
// =====================================================================
let lastT = performance.now();
let story = null;
function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  U.uTime.value += dt;
  finalPass.uniforms.uTime.value = U.uTime.value;
  for (const t of tweens) if (t(now)) tweens.delete(t);
  tickTime(dt);
  const storyOwnsCamera = story?.update(now);
  if (storyOwnsCamera) { /* story drives the camera */ }
  else if (flight) runFlight(now);
  else {
    controls.rotateSpeed = 0.18 + 0.3 * (camera.position.length() - 1);
    // slow idle drift when nobody touches the globe
    controls.autoRotate = G.introDone && !T.playing && now - G.lastInteraction > 20000 && !$('card').classList.contains('open');
    controls.autoRotateSpeed = 0.25;
    controls.update();
  }
  // key light follows the camera (from the upper left) so the visible side is always lit
  sunDir.copy(camera.position).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.75).add(new THREE.Vector3(0, 0.5, 0)).normalize();
  updateLabels();
  composer.render();
  if (!TEST) requestAnimationFrame(frame);
}
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  bloom.setSize(innerWidth / 2, innerHeight / 2);
  $('track-ticks').innerHTML = ''; $('track-events').innerHTML = '';
  buildTrack(); updateTrack();
});

// =====================================================================
// Boot
// =====================================================================
async function enter() {
  audio.init();
  $('intro').classList.add('gone');
  const camStart = camera.position.clone();
  const end = toVec(28, 30, isMobile ? 4.6 : 3.55); // above the Mediterranean, cradle of the first empires
  const t0 = performance.now();
  await new Promise(res => {
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 4200);
      const e = 1 - Math.pow(1 - k, 3);
      const p = camStart.clone().lerp(end, e);
      const ang = (1 - e) * 1.6;
      p.applyAxisAngle(new THREE.Vector3(0, 1, 0), ang);
      camera.position.copy(p);
      camera.lookAt(0, 0, 0);
      globeMat.uniforms.uPolAlpha.value = e;
      if (k < 1) requestAnimationFrame(step); else res();
    };
    step();
  });
  G.introDone = true;
  controls.enabled = true;
  document.body.classList.add('show-ui');
  setTimeout(() => story.openGallery(), 900);
}

(async function boot() {
  try {
    let done = 0;
    const total = 7;
    const prog = () => { done++; $('progress-bar').style.width = (done / total * 100) + '%'; };
    const [yrs, ev] = await Promise.all([getJSON('/data/years.json').then(r => { prog(); return r; }), getJSON('/data/events.json').then(r => { prog(); return r; })]);
    D.years = yrs.years; D.names = yrs.names; D.events = ev.events.sort((a, b) => a.y - b.y); D.cities = ev.cities;
    await buildWorld(prog);
    await loadSnap(D.years[0].year); prog();
    buildTrack(); buildMarkers(); wireUI();
    story = initStory({ scene, camera, controls, globeMat, U, T, D, G, loadSnap, buildTexture, toVec, fmtYear, eraOf, audio, isMobile, setYear, pause, toast, closeCard,
      tweenU: (u, to, ms) => tweenU(u, to, ms) });
    setYear(D.years[0].year);
    await ensureTextures();
    $('progress-text').textContent = 'העולם מוכן';
    const btn = $('enter-btn');
    btn.disabled = false; btn.classList.add('ready');
    btn.onclick = enter;
    frame();
    window.__tm = { composer, renderer, scene, globeMat, story, T, G, D, setYear, frame, camera, controls, flyToLatLon, openRegion, openEvent, play, pause, enterNow: () => { $('intro').style.display = 'none'; G.introDone = true; controls.enabled = true; document.body.classList.add('show-ui'); globeMat.uniforms.uPolAlpha.value = 1; } };
  } catch (e) {
    console.error(e);
    $('progress-text').textContent = 'משהו השתבש בטעינה. נסה לרענן.';
  }
})();
