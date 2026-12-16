// Cinematic story player: chapters made of scenes with army arrows, battles, conquests and narration.
import * as THREE from 'three';
import { CHAPTERS as C1 } from './chapters.js';
import { CHAPTERS2 } from './chapters2.js';
import { CHAPTERS3 } from './chapters3.js';
import { CHAPTERS4 } from './chapters4.js';
const START = { alexander: -334, punic: -264, islam: 622, mongols: 1206, napoleon: 1796, ww2: 1939 };
const CHAPTERS = [...C1.map(c => ({ ...c, start: START[c.id] })), ...CHAPTERS2, ...CHAPTERS3, ...CHAPTERS4].sort((a, b) => a.start - b.start);
import * as S from './shaders.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initStory(ctx) {
  const { scene, camera, controls, globeMat, U, T, D, G, loadSnap, buildTexture, toVec, fmtYear, eraOf, audio, isMobile } = ctx;
  const DEG = Math.PI / 180;
  const layer = $('story-layer');

  // ===================================================================
  // State
  // ===================================================================
  const ST = {
    active: false, ch: null, chIndex: -1, sceneIndex: -1, clock: 0, playing: true, sceneDur: 10,
    objects: [], oldArrows: [], html: [], fired: new Set(), cam: null, camFlight: null, speechDone: true,
    narrate: false, shake: 0, displayYear: 0, yearAnim: null, snow: null, revAnim: null, zoneAnim: null, baseYear: null, revTo: null
  };

  const sideColor = side => new THREE.Color((ST.ch.sides[side] || ST.ch.sides.A).color);

  // ===================================================================
  // Geo helpers
  // ===================================================================
  const unit = (lat, lon) => toVec(lat, lon, 1).normalize();
  function greatCircle(a, b, n) {
    const va = unit(a[0], a[1]), vb = unit(b[0], b[1]);
    const ang = va.angleTo(vb);
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (ang < 1e-6) { out.push(va.clone()); continue; }
      const s = Math.sin(ang);
      out.push(va.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).add(vb.clone().multiplyScalar(Math.sin(t * ang) / s)));
    }
    return out;
  }
  const snapAtOrBefore = y => { let r = D.years[0].year; for (const s of D.years) if (s.year <= y + 0.001) r = s.year; return r; };

  // ===================================================================
  // Camera rig: look at a surface point from a height and tilt
  // ===================================================================
  function rigPose(c) {
    const P = unit(c.lat, c.lon);
    const up = P.clone();
    const north = new THREE.Vector3(0, 1, 0).sub(up.clone().multiplyScalar(up.y)).normalize();
    const th = (c.tilt ?? 0.5) * 1.05;
    const pos = P.clone().add(up.clone().multiplyScalar(Math.cos(th)).add(north.clone().multiplyScalar(-Math.sin(th))).multiplyScalar(c.dist));
    const camUp = north.clone().multiplyScalar(Math.cos(th)).add(up.clone().multiplyScalar(Math.sin(th))).normalize();
    // aim a little north of the point so the action sits in the upper-middle of the screen (subtitles sit below)
    return { P, pos, camUp };
  }
  function setCam(c) {
    const { P, pos, camUp } = rigPose(c);
    camera.position.copy(pos);
    camera.up.copy(camUp);
    camera.lookAt(P);
    ST.cam = { ...c };
  }
  function flyCam(to, ms = 2600) {
    const from = ST.cam || camFromCurrent();
    ST.camFlight = { t0: performance.now(), ms, from, to };
    const a = unit(from.lat, from.lon), b = unit(to.lat, to.lon);
    if (a.angleTo(b) > 0.15) audio.whoosh(ms / 1000);
  }
  function camFromCurrent() {
    const p = camera.position.clone();
    const lat = Math.asin(p.clone().normalize().y) / DEG, lon = Math.atan2(-p.z, p.x) / DEG;
    return { lat, lon, dist: p.length() - 1, tilt: 0 };
  }
  function runCam(now) {
    if (ST.camFlight) {
      const f = ST.camFlight;
      const k = Math.min(1, (now - f.t0) / f.ms);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const a = unit(f.from.lat, f.from.lon), b = unit(f.to.lat, f.to.lon);
      const ang = a.angleTo(b);
      const s = Math.sin(ang);
      const v = ang < 1e-5 ? b.clone() : a.clone().multiplyScalar(Math.sin((1 - e) * ang) / s).add(b.clone().multiplyScalar(Math.sin(e * ang) / s));
      const lat = Math.asin(v.y) / DEG, lon = Math.atan2(-v.z, v.x) / DEG;
      const hop = Math.sin(e * Math.PI) * Math.min(1.8, ang * 1.1);
      setCam({ lat, lon, dist: THREE.MathUtils.lerp(f.from.dist, f.to.dist, e) + hop, tilt: THREE.MathUtils.lerp(f.from.tilt ?? 0.5, f.to.tilt ?? 0.5, e) });
      if (k >= 1) ST.camFlight = null;
    } else if (ST.cam) {
      // very slow drift keeps the shot alive
      const c = { ...ST.cam };
      setCam(c);
      camera.position.applyAxisAngle(unit(c.lat, c.lon), Math.sin(U.uTime.value * 0.15) * 0.02);
      camera.lookAt(unit(c.lat, c.lon));
    }
    if (ST.shake > 0) {
      ST.shake = Math.max(0, ST.shake - 0.016 * 2.2);
      camera.position.add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(ST.shake * 0.004));
    }
  }

  // ===================================================================
  // Scene objects
  // ===================================================================
  function arrowRadius() { return 0.0022 + 0.004 * (ST.targetDist || 0.8); }

  function makeArrow(act) {
    const pts = [];
    for (let i = 0; i < act.path.length - 1; i++) {
      const seg = greatCircle(act.path[i], act.path[i + 1], 24);
      if (i) seg.shift();
      pts.push(...seg);
    }
    for (let i = pts.length - 1; i > 0; i--) if (pts[i].distanceTo(pts[i - 1]) < 1e-5) pts.splice(i, 1);
    if (pts.length < 2) pts.push(pts[0].clone().multiplyScalar(1.0001).add(new THREE.Vector3(1e-4, 0, 0)));
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
    // lift above the surface with a gentle arch along the route
    const lifted = pts.map((p, i) => p.clone().multiplyScalar(1.004 + Math.sin(i / (pts.length - 1) * Math.PI) * Math.min(0.02, len * 0.025)));
    const curve = new THREE.CatmullRomCurve3(lifted);
    const r = arrowRadius();
    const geo = new THREE.TubeGeometry(curve, Math.max(40, pts.length * 3), r, 10, false);
    const col = sideColor(act.side);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uProgress: { value: 0 }, uTime: U.uTime, uFade: { value: 1 }, uLen: { value: len }, uColor: { value: col } },
      vertexShader: S.arrowVert, fragmentShader: S.arrowFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 6;
    scene.add(mesh);
    const head = new THREE.Mesh(new THREE.ConeGeometry(r * 3.2, r * 8, 16), new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color('#fff'), 0.2), transparent: true, opacity: 0.9, depthWrite: false }));
    head.renderOrder = 7;
    head.visible = false;
    scene.add(head);
    let label = null;
    if (act.label) {
      label = document.createElement('div');
      label.className = 'army-chip';
      label.style.setProperty('--c', '#' + col.getHexString());
      const sd = ST.ch.sides[act.side];
      label.innerHTML = `<span class="ic">${sd?.icon || '⚔️'}</span>${esc(act.label)}`;
      layer.appendChild(label);
    }
    return { kind: 'arrow', act, mesh, head, curve, label, start: act.at, dur: act.dur };
  }
  function updateArrow(o, clock) {
    const k = THREE.MathUtils.clamp((clock - o.start) / o.dur, 0, 1);
    const e = 1 - Math.pow(1 - k, 1.6);
    o.mesh.material.uniforms.uProgress.value = e;
    o.head.visible = k > 0 && k < 1.02;
    if (k > 0) {
      const p = o.curve.getPointAt(Math.min(0.999, e));
      const tan = o.curve.getTangentAt(Math.min(0.999, e));
      o.head.position.copy(p);
      o.head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
      o.head.material.opacity = k >= 1 ? 0.85 : 1;
      if (o.label) placeHtml(o.label, p, k > 0 ? 1 : 0, 'chip');
    } else if (o.label) { o.label.style.opacity = 0; o.label.style.visibility = 'hidden'; }
  }

  function makeBattle(act, nuke = false) {
    const P = unit(act.lat, act.lon).multiplyScalar(1.003);
    const nrm = P.clone().normalize();
    const color = nuke ? new THREE.Color('#fff3c4') : new THREE.Color('#ff8a3d');
    const scale = (ST.targetDist || 0.8) * (nuke ? 2.2 : 1);
    // sparks
    const n = nuke ? 160 : 60;
    const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), size = new Float32Array(n), life = new Float32Array(n);
    const t1 = new THREE.Vector3().crossVectors(nrm, new THREE.Vector3(0, 1, 0)).normalize(), t2 = new THREE.Vector3().crossVectors(nrm, t1);
    for (let i = 0; i < n; i++) {
      P.toArray(pos, i * 3);
      const a = Math.random() * Math.PI * 2, r = Math.random() ** 0.6 * 0.035 * scale;
      const v = t1.clone().multiplyScalar(Math.cos(a) * r).add(t2.clone().multiplyScalar(Math.sin(a) * r)).add(nrm.clone().multiplyScalar(Math.random() * 0.02 * scale));
      v.toArray(vel, i * 3);
      size[i] = (1 + Math.random() * 2) * 0.018 * (nuke ? 2.2 : 1);
      life[i] = 0.6 + Math.random() * 1.2;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
    sg.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    sg.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
    const sparks = new THREE.Points(sg, new THREE.ShaderMaterial({
      uniforms: { uT: { value: -1 }, uPR: U.uPR, uScale: { value: 120 * Math.max(0.5, ST.targetDist || 0.8) }, uColor: { value: color }, uSmoke: { value: 0 } },
      vertexShader: S.fxVert, fragmentShader: S.fxFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    sparks.frustumCulled = false; sparks.renderOrder = 9;
    // smoke
    const m = nuke ? 70 : 34;
    const p2 = new Float32Array(m * 3), v2 = new Float32Array(m * 3), s2 = new Float32Array(m), l2 = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 0.012 * scale;
      P.clone().add(t1.clone().multiplyScalar(Math.cos(a) * r)).add(t2.clone().multiplyScalar(Math.sin(a) * r)).toArray(p2, i * 3);
      nrm.clone().multiplyScalar((0.012 + Math.random() * 0.025) * scale * (nuke ? 2.2 : 1)).add(t1.clone().multiplyScalar((Math.random() - 0.5) * 0.01 * scale)).toArray(v2, i * 3);
      s2[i] = (3 + Math.random() * 4) * 0.035 * (nuke ? 2 : 1);
      l2[i] = 2.5 + Math.random() * 2.5;
    }
    const smg = new THREE.BufferGeometry();
    smg.setAttribute('position', new THREE.BufferAttribute(p2, 3));
    smg.setAttribute('aVel', new THREE.BufferAttribute(v2, 3));
    smg.setAttribute('aSize', new THREE.BufferAttribute(s2, 1));
    smg.setAttribute('aLife', new THREE.BufferAttribute(l2, 1));
    const smoke = new THREE.Points(smg, new THREE.ShaderMaterial({
      uniforms: { uT: { value: -1 }, uPR: U.uPR, uScale: { value: 120 * Math.max(0.5, ST.targetDist || 0.8) }, uColor: { value: color }, uSmoke: { value: 1 } },
      vertexShader: S.fxVert, fragmentShader: S.fxFrag, transparent: true, depthWrite: false
    }));
    smoke.frustumCulled = false; smoke.renderOrder = 8;
    // shock ring lying on the surface
    const ringSize = 0.06 * scale * (nuke ? 1.8 : 1);
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(ringSize, ringSize), new THREE.ShaderMaterial({
      uniforms: { uT: { value: -1 }, uColor: { value: nuke ? new THREE.Color('#ffffff') : new THREE.Color('#ffc46b') } },
      vertexShader: S.ringVert, fragmentShader: S.ringFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    }));
    ring.position.copy(P);
    ring.lookAt(P.clone().multiplyScalar(2));
    ring.renderOrder = 9;
    scene.add(sparks, smoke, ring);
    // HTML card
    const card = document.createElement('div');
    card.className = 'battle-card' + (nuke ? ' nuke' : '');
    card.innerHTML = nuke
      ? `<div class="bc-t">☢️ ${esc(act.name)}</div><div class="bc-y">${esc(fmtYear(act.year))}</div>`
      : `<div class="bc-t">⚔️ ${esc(act.name)}</div><div class="bc-y">${esc(fmtYear(act.year))}</div><div class="bc-r">${esc(act.result || '')}</div>`;
    layer.appendChild(card);
    const swords = document.createElement('div');
    swords.className = 'battle-mark';
    swords.textContent = nuke ? '☢️' : '⚔️';
    layer.appendChild(swords);
    return { kind: 'battle', act, nuke, sparks, smoke, ring, card, swords, P, start: act.at, fired: false };
  }
  function updateBattle(o, clock) {
    const t = clock - o.start;
    o.sparks.material.uniforms.uT.value = t;
    o.smoke.material.uniforms.uT.value = t;
    o.ring.material.uniforms.uT.value = t / (o.nuke ? 2.4 : 1.4);
    if (t >= 0 && !o.fired) {
      o.fired = true;
      // older battle cards in this scene give way to the newest one
      for (const b of ST.objects) if (b !== o && b.kind === 'battle' && b.fired) b.superseded = true;
      ST.shake = o.nuke ? 1.6 : 0.8;
      audio.boom?.(o.nuke ? 2.2 : 1);
      if (o.nuke) flash();
    }
    const vis = t >= 0;
    placeHtml(o.card, o.P, vis && !o.superseded ? Math.min(1, t * 2) : 0, 'card');
    placeHtml(o.swords, o.P, vis ? Math.min(1, t * 2) : 0, 'mark');
  }

  function makePin(act) {
    const el = document.createElement('div');
    el.className = 'story-pin';
    const c = act.side ? '#' + sideColor(act.side).getHexString() : '#e8c27a';
    el.style.setProperty('--c', c);
    el.innerHTML = `<span class="dot"></span><span class="tx">${act.icon ? act.icon + ' ' : ''}${esc(act.text)}</span>`;
    layer.appendChild(el);
    return { kind: 'pin', act, el, P: unit(act.lat, act.lon).multiplyScalar(1.003), start: act.at };
  }
  function updatePin(o, clock) {
    const t = clock - o.start;
    placeHtml(o.el, o.P, t >= 0 ? Math.min(1, t * 2.5) : 0, 'pin');
  }

  // zones: draw polygons into an equirectangular canvas
  const zoneCanvas = document.createElement('canvas');
  zoneCanvas.width = 2048; zoneCanvas.height = 1024;
  const zoneTex = new THREE.CanvasTexture(zoneCanvas);
  zoneTex.colorSpace = THREE.SRGBColorSpace;
  function drawZone(act) {
    const ctx = zoneCanvas.getContext('2d');
    const W = zoneCanvas.width, H = zoneCanvas.height;
    const c = sideColor(act.side);
    const css = a => `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},${a})`;
    const path = () => {
      ctx.beginPath();
      for (const ring of [...act.rings, ...(act.holes || [])]) {
        ring.forEach(([lat, lon], i) => { const x = (lon + 180) / 360 * W, y = (90 - lat) / 180 * H; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.closePath();
      }
    };
    path();
    if (act.hatch) {
      ctx.save(); ctx.clip('evenodd');
      ctx.strokeStyle = css(0.75); ctx.lineWidth = 3;
      for (let x = -H; x < W; x += 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + H, H); ctx.stroke(); }
      ctx.restore();
    } else { ctx.fillStyle = css(0.62); ctx.fill('evenodd'); }
    path();
    ctx.strokeStyle = css(1); ctx.lineWidth = 3; ctx.stroke();
    zoneTex.needsUpdate = true;
  }
  function makeZone(act) {
    let label = null;
    if (act.label) {
      label = document.createElement('div');
      label.className = 'zone-label';
      label.style.setProperty('--c', '#' + sideColor(act.side).getHexString());
      label.textContent = act.label;
      layer.appendChild(label);
    }
    return { kind: 'zone', act, label, P: unit(...(act.labelAt || act.center)).multiplyScalar(1.004), start: act.at, dur: act.dur, drawn: false };
  }
  function updateZone(o, clock) {
    const k = THREE.MathUtils.clamp((clock - o.start) / o.dur, 0, 1);
    if (clock >= o.start && !o.drawn) {
      o.drawn = true;
      drawZone(o.act);
      globeMat.uniforms.uZone.value = zoneTex;
      globeMat.uniforms.uZoneCenter.value.copy(unit(...o.act.center));
      globeMat.uniforms.uZoneOn.value = 1;
      ctx.tweenU(globeMat.uniforms.uPolAlpha, 0.45, 800);
    }
    if (o.drawn) globeMat.uniforms.uZoneAngle.value = Math.max(globeMat.uniforms.uZoneAngle.value, (1 - Math.pow(1 - k, 2)) * 1.4 + 0.02);
    if (o.label) placeHtml(o.label, o.P, k > 0.6 ? Math.min(1, (k - 0.6) * 3) : 0, 'zone');
  }

  // conquest reveal over real snapshots
  async function prepareReveal(act) {
    const [a, b] = await Promise.all([loadSnap(act.from), loadSnap(act.to)]);
    return { a: buildTexture(a), b: buildTexture(b) };
  }
  function makeReveal(act) { return { kind: 'reveal', act, start: act.at, dur: act.dur, started: false, tex: null }; }
  function updateReveal(o, clock) {
    if (clock < o.start) return;
    if (!o.started) {
      o.started = true;
      prepareReveal(o.act).then(tex => {
        o.tex = tex;
        globeMat.uniforms.uPolA.value = tex.a;
        globeMat.uniforms.uPolB.value = tex.b;
        globeMat.uniforms.uRevCenter.value.copy(unit(...o.act.center));
        globeMat.uniforms.uRevAngle.value = 0;
        globeMat.uniforms.uRevOn.value = 1;
        T.a = o.act.from; T.b = o.act.to;
        ctx.tweenU(globeMat.uniforms.uPolAlpha, 1, 600);
        audio.whoosh(2.5);
      });
    }
    if (!o.tex) return;
    const k = THREE.MathUtils.clamp((clock - o.start) / o.dur, 0, 1);
    globeMat.uniforms.uRevAngle.value = (1 - Math.pow(1 - k, 1.8)) * 3.2;
    T.mix = k;
    if (k >= 1 && !o.done) {
      o.done = true;
      ST.baseYear = o.act.to;
      globeMat.uniforms.uRevOn.value = 0;
      globeMat.uniforms.uPolA.value = o.tex.b;
      globeMat.uniforms.uPolB.value = o.tex.b;
      globeMat.uniforms.uMix.value = 0;
      T.a = T.b = o.act.to; T.mix = 0;
    }
  }

  // snow overlay (Russian winter)
  function makeSnow(act) { return { kind: 'snow', act, start: act.at, dur: act.dur, on: false }; }
  function updateSnow(o, clock) {
    const on = clock >= o.start && clock <= o.start + o.dur;
    if (on !== o.on) { o.on = on; $('snow').classList.toggle('on', on); }
  }

  function flash() {
    const f = $('flash');
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  }

  // HTML anchored to a 3D point, hidden behind the globe
  const _v = new THREE.Vector3();
  function placeHtml(el, P, op, kind) {
    const camDir = _v.copy(camera.position).sub(P).normalize();
    const facing = P.clone().normalize().dot(camDir);
    _v.copy(P).project(camera);
    if (_v.z > 1 || facing < 0.05 || op <= 0) { el.style.opacity = 0; el.style.visibility = 'hidden'; return; }
    el.style.visibility = 'visible';
    const x = (_v.x + 1) / 2 * innerWidth, y = (1 - _v.y) / 2 * innerHeight;
    const off = kind === 'card' ? 'translate(-50%, calc(-100% - 26px))' : kind === 'chip' ? 'translate(-50%, calc(-100% - 14px))' : kind === 'pin' ? 'translate(-100%, -50%)' : 'translate(-50%, -50%)';
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${off}`;
    el.style.opacity = (op * Math.min(1, facing * 5)).toFixed(2);
  }

  // ===================================================================
  // Scene lifecycle
  // ===================================================================
  function clearScene({ keepTrails = true } = {}) {
    for (const o of ST.objects) {
      if (o.kind === 'arrow') {
        if (keepTrails) { o.mesh.material.uniforms.uFade.value = 0.28; o.mesh.material.uniforms.uProgress.value = 1; o.head.visible = false; ST.oldArrows.push(o); }
        else disposeArrow(o);
        o.label?.remove();
      } else if (o.kind === 'battle') {
        scene.remove(o.sparks, o.smoke, o.ring);
        o.sparks.geometry.dispose(); o.smoke.geometry.dispose(); o.ring.geometry.dispose();
        o.card.remove();
        if (keepTrails) { ST.oldMarks.push(o); o.swords.classList.add('old'); } else o.swords.remove();
      } else if (o.kind === 'pin') o.el.remove();
      else if (o.kind === 'zone') o.label?.remove();
    }
    ST.objects = [];
    $('snow').classList.remove('on');
    if (!keepTrails) {
      ST.oldArrows.forEach(disposeArrow); ST.oldArrows = [];
      ST.oldMarks.forEach(o => o.swords.remove()); ST.oldMarks = [];
    }
  }
  ST.oldMarks = [];
  function disposeArrow(o) { scene.remove(o.mesh, o.head); o.mesh.geometry.dispose(); o.head.geometry.dispose(); }

  async function setBase(year) {
    const s = snapAtOrBefore(year);
    ST.baseYear = s;
    const snap = await loadSnap(s);
    const tex = buildTexture(snap);
    globeMat.uniforms.uPolA.value = tex;
    globeMat.uniforms.uPolB.value = tex;
    globeMat.uniforms.uMix.value = 0;
    globeMat.uniforms.uRevOn.value = 0;
    T.a = T.b = s; T.mix = 0;
  }

  // base snapshot at the start of scene i = result of the latest reveal before it, else snapshot of the scene year
  function baseForScene(i) {
    let base = null;
    for (let k = 0; k < i; k++) for (const a of ST.ch.scenes[k].actions) if (a.a === 'reveal') base = a.to;
    const yr = ST.ch.scenes[i].year;
    return base !== null && base >= snapAtOrBefore(yr) - 0.01 ? base : snapAtOrBefore(Math.max(yr, ST.ch.base));
  }

  async function playScene(i) {
    const ch = ST.ch;
    if (i < 0 || i >= ch.scenes.length) return;
    const sc = ch.scenes[i];
    const firstOfJump = i !== ST.sceneIndex + 1;
    clearScene({ keepTrails: !firstOfJump });
    if (firstOfJump) {
      // rebuild trails of earlier scenes so the campaign route stays visible
      clearScene({ keepTrails: false });
      for (let k = 0; k < i; k++) for (const a of ch.scenes[k].actions) if (a.a === 'arrow' && (ST.targetDist = ch.scenes[k].cam.dist)) {
        const o = makeArrow(a); o.mesh.material.uniforms.uProgress.value = 1; o.mesh.material.uniforms.uFade.value = 0.28; o.head.visible = false; o.label?.remove(); ST.oldArrows.push(o);
      }
    }
    ST.sceneIndex = i;
    ST.clock = -2.6; // camera flight happens before the scene clock reaches 0
    globeMat.uniforms.uZoneOn.value = 0;
    globeMat.uniforms.uZoneAngle.value = 0;
    ctx.tweenU(globeMat.uniforms.uPolAlpha, 1, 600);
    // background map for this moment
    await setBase(baseForScene(i));
    if (ST.sceneIndex !== i) return;
    flyCam(sc.cam, 2600);
    ST.targetDist = sc.cam.dist;
    // build actions
    for (const a of sc.actions) {
      if (a.a === 'arrow') ST.objects.push(makeArrow(a));
      else if (a.a === 'battle') ST.objects.push(makeBattle(a));
      else if (a.a === 'nuke') ST.objects.push(makeBattle(a, true));
      else if (a.a === 'pin') ST.objects.push(makePin(a));
      else if (a.a === 'zone') ST.objects.push(makeZone(a));
      else if (a.a === 'reveal') ST.objects.push(makeReveal(a));
      else if (a.a === 'snow') ST.objects.push(makeSnow(a));
    }
    // timing
    const actEnd = Math.max(0, ...sc.actions.map(a => (a.at || 0) + (a.dur || 1.5)));
    const readTime = sc.text.length / 15 + 2;
    ST.sceneDur = Math.max(actEnd + 2.2, readTime, 9);
    // year
    animateYear(sc.year);
    // UI
    $('st-scene').textContent = sc.title;
    $('st-count').textContent = `${i + 1} / ${ch.scenes.length}`;
    renderDots();
    showSubtitle(sc.text);
    speak(sc.text);
  }

  function animateYear(to) {
    const from = ST.displayYear || to;
    const t0 = performance.now();
    ST.yearAnim = { from, to, t0, ms: 2200 };
  }
  function runYear(now) {
    if (!ST.yearAnim) return;
    const { from, to, t0, ms } = ST.yearAnim;
    const k = Math.min(1, (now - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    ST.displayYear = from + (to - from) * e;
    const y = Math.round(ST.displayYear);
    $('year').textContent = fmtYear(y);
    $('era').textContent = eraOf(y);
    T.year = y; U.uYear.value = y;
    globeMat.uniforms.uLights.value = THREE.MathUtils.smoothstep(y, 1850, 2010) * 0.95;
    if (k >= 1) ST.yearAnim = null;
  }

  // ===================================================================
  // Subtitles + narration
  // ===================================================================
  let typeTimer;
  function showSubtitle(text) {
    const el = $('st-text');
    clearInterval(typeTimer);
    el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
    const words = text.split(' ');
    el.innerHTML = words.map((w, k) => `<span style="animation-delay:${(0.6 + k * 0.045).toFixed(2)}s">${esc(w)} </span>`).join('');
  }
  let heVoice = null;
  function findVoice() {
    const vs = speechSynthesis?.getVoices?.() || [];
    heVoice = vs.find(v => /^he|^iw/i.test(v.lang)) || null;
    return heVoice;
  }
  if ('speechSynthesis' in window) { findVoice(); speechSynthesis.onvoiceschanged = findVoice; }
  function speak(text) {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    ST.speechDone = true;
    if (!ST.narrate || !heVoice) return;
    const u = new SpeechSynthesisUtterance(text);
    u.voice = heVoice; u.lang = heVoice.lang; u.rate = 1.02; u.pitch = 0.95;
    ST.speechDone = false;
    u.onend = u.onerror = () => { ST.speechDone = true; };
    speechSynthesis.speak(u);
  }

  // ===================================================================
  // UI
  // ===================================================================
  function renderDots() {
    const box = $('st-dots');
    box.innerHTML = ST.ch.scenes.map((s, k) => `<button class="st-dot${k === ST.sceneIndex ? ' cur' : ''}${k < ST.sceneIndex ? ' seen' : ''}" data-k="${k}" title="${esc(s.title)}"><span></span></button>`).join('');
    box.querySelectorAll('.st-dot').forEach(b => b.onclick = () => playScene(Number(b.dataset.k)));
  }
  function renderWarCard() {
    const ch = ST.ch, sd = ch.sides;
    const sides = Object.values(sd).map(s => `<div class="wc-side" style="--c:${s.color}"><span class="wc-ic">${s.icon}</span><div><b>${esc(s.name)}</b><small>${esc(s.leader)}</small></div></div>`).join('<div class="wc-vs">⚔️</div>');
    $('war-card').innerHTML = `
      <div class="wc-head"><span>${ch.emoji}</span> ${esc(ch.title)}<button id="wc-toggle" title="הסתר">–</button></div>
      <div class="wc-body">
        <div class="wc-sides">${sides}</div>
        <div class="wc-row"><span>🗓️</span><div><small>כמה זמן</small>${esc(ch.facts.duration)}</div></div>
        <div class="wc-row"><span>⚔️</span><div><small>מי נגד מי</small>${esc(ch.facts.who)}</div></div>
        <div class="wc-row"><span>👑</span><div><small>תוצאה</small>${esc(ch.facts.result)}</div></div>
        <div class="wc-row"><span>💡</span><div><small>למה זה חשוב</small>${esc(ch.facts.why)}</div></div>
      </div>`;
    $('wc-toggle').onclick = () => $('war-card').classList.toggle('min');
    if (isMobile) $('war-card').classList.add('min');
  }
  function setPlaying(p) {
    ST.playing = p;
    $('st-play').classList.toggle('playing', p);
    if (!p && 'speechSynthesis' in window) speechSynthesis.pause();
    if (p && 'speechSynthesis' in window) speechSynthesis.resume();
  }

  function buildGallery() {
    const g = $('gallery-grid');
    g.innerHTML = CHAPTERS.map((c, k) => `
      <button class="ch-card" data-k="${k}" style="--c:${c.sides.A.color};--c2:${c.sides.B.color};animation-delay:${0.1 + k * 0.07}s">
        <div class="ch-emoji">${c.emoji}</div>
        <div class="ch-num">פרק ${k + 1}</div>
        <div class="ch-title">${esc(c.title)}</div>
        <div class="ch-years">${esc(c.years)}</div>
        <div class="ch-teaser">${esc(c.teaser)}</div>
        <div class="ch-go">▶ צפה בפרק · ${c.scenes.length} סצנות</div>
      </button>`).join('');
    g.querySelectorAll('.ch-card').forEach(b => b.onclick = () => { closeGallery(); start(Number(b.dataset.k)); });
  }
  function openGallery() { if (ST.active) exit(false); $('gallery').classList.add('open'); ctx.pause(); }
  function closeGallery() { $('gallery').classList.remove('open'); }

  function wire() {
    buildGallery();
    $('st-play').onclick = () => setPlaying(!ST.playing);
    $('st-next').onclick = () => next();
    $('st-prev').onclick = () => playScene(Math.max(0, ST.sceneIndex - 1));
    $('st-exit').onclick = () => exit(true);
    $('st-voice').onclick = () => {
      if (!findVoice()) { ctx.toast('אין קול עברי זמין בדפדפן הזה. נסה ב־Chrome או במכשיר אחר.', 3500); return; }
      ST.narrate = !ST.narrate;
      $('st-voice').classList.toggle('on', ST.narrate);
      if (ST.narrate) speak(ST.ch.scenes[ST.sceneIndex].text); else speechSynthesis.cancel();
    };
    $('gallery-free').onclick = () => { closeGallery(); ctx.toast('מצב חקירה חופשית: גרור את הזמן ולחץ על כל מקום', 3500); };
    $('chapters-btn').onclick = openGallery;
    $('end-next').onclick = () => { $('end-card').classList.remove('open'); start((ST.chIndex + 1) % CHAPTERS.length); };
    $('end-again').onclick = () => { $('end-card').classList.remove('open'); start(ST.chIndex); };
    $('end-all').onclick = () => { $('end-card').classList.remove('open'); exit(false); openGallery(); };
    $('end-free').onclick = () => { $('end-card').classList.remove('open'); exit(true); };
    addEventListener('keydown', e => {
      if (!ST.active || e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') { e.preventDefault(); e.stopImmediatePropagation(); setPlaying(!ST.playing); }
      if (e.key === 'ArrowLeft') { e.stopImmediatePropagation(); next(); }
      if (e.key === 'ArrowRight') { e.stopImmediatePropagation(); playScene(Math.max(0, ST.sceneIndex - 1)); }
      if (e.key === 'Escape') exit(true);
    }, true);
  }

  function next() {
    if (ST.sceneIndex < ST.ch.scenes.length - 1) playScene(ST.sceneIndex + 1);
    else endChapter();
  }
  function endChapter() {
    setPlaying(false);
    const ch = ST.ch, nx = CHAPTERS[(ST.chIndex + 1) % CHAPTERS.length];
    $('end-body').innerHTML = `
      <div class="end-emoji">${ch.emoji}</div>
      <div class="end-k">סוף הפרק</div>
      <div class="end-t">${esc(ch.title)}</div>
      <div class="end-facts">
        <div><small>כמה זמן</small>${esc(ch.facts.duration)}</div>
        <div><small>תוצאה</small>${esc(ch.facts.result)}</div>
        <div><small>למה זה חשוב</small>${esc(ch.facts.why)}</div>
      </div>`;
    $('end-next').textContent = `▶ הפרק הבא: ${nx.title}`;
    $('end-card').classList.add('open');
    // pull back to see the whole region
    const c = ch.scenes[ch.scenes.length - 1].cam;
    flyCam({ lat: c.lat, lon: c.lon, dist: Math.max(1.5, c.dist + 0.8), tilt: 0.2 }, 3000);
  }

  async function start(k) {
    closeGallery();
    ST.chIndex = k;
    ST.ch = CHAPTERS[k];
    ST.active = true;
    ST.sceneIndex = -1;
    ST.displayYear = ST.ch.scenes[0].year;
    T.locked = true;
    ctx.pause();
    ctx.closeCard();
    document.body.classList.add('story');
    controls.enabled = false;
    ST.cam = camFromCurrent();
    renderWarCard();
    $('st-chapter').textContent = `פרק ${k + 1} · ${ST.ch.title}`;
    // title card
    const tc = $('title-card');
    tc.innerHTML = `<div class="tc-emoji">${ST.ch.emoji}</div><div class="tc-k">פרק ${k + 1}</div><div class="tc-t">${esc(ST.ch.title)}</div><div class="tc-y">${esc(ST.ch.years)}</div>`;
    tc.classList.remove('go'); void tc.offsetWidth; tc.classList.add('go');
    audio.chime(4, true);
    // preload snapshots used by the chapter
    const ys = new Set([ST.ch.base]);
    ST.ch.scenes.forEach((s, i) => { s.actions.forEach(a => { if (a.a === 'reveal') { ys.add(a.from); ys.add(a.to); } }); ys.add(snapAtOrBefore(s.year)); });
    await Promise.all([...ys].map(y => loadSnap(y)));
    setPlaying(true);
    playScene(0);
  }

  function exit(toFree) {
    if (!ST.active) return;
    ST.active = false;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    clearScene({ keepTrails: false });
    globeMat.uniforms.uZoneOn.value = 0;
    globeMat.uniforms.uRevOn.value = 0;
    globeMat.uniforms.uPolAlpha.value = 1;
    document.body.classList.remove('story');
    $('end-card').classList.remove('open');
    T.locked = false;
    T.a = T.b = null;
    ctx.setYear(Math.round(ST.displayYear || T.year));
    camera.up.set(0, 1, 0);
    controls.target.set(0, 0, 0);
    if (toFree) {
      const p = camera.position.clone().normalize().multiplyScalar(isMobile ? 4.4 : 3.4);
      const t0 = performance.now(), from = camera.position.clone();
      ST.exitAnim = { t0, from, to: p };
    } else controls.enabled = true;
  }

  // ===================================================================
  // Per-frame
  // ===================================================================
  let last = performance.now();
  function update(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (ST.exitAnim) {
      const k = Math.min(1, (now - ST.exitAnim.t0) / 1800);
      const e = 1 - Math.pow(1 - k, 3);
      camera.position.lerpVectors(ST.exitAnim.from, ST.exitAnim.to, e);
      camera.lookAt(0, 0, 0);
      if (k >= 1) { ST.exitAnim = null; controls.enabled = true; }
      return true;
    }
    if (!ST.active) return false;
    if (ST.playing && ST.sceneIndex >= 0) ST.clock += dt;
    runCam(now);
    runYear(now);
    const clock = ST.clock;
    for (const o of ST.objects) {
      if (o.kind === 'arrow') updateArrow(o, clock);
      else if (o.kind === 'battle') updateBattle(o, clock);
      else if (o.kind === 'pin') updatePin(o, clock);
      else if (o.kind === 'zone') updateZone(o, clock);
      else if (o.kind === 'reveal') updateReveal(o, clock);
      else if (o.kind === 'snow') updateSnow(o, clock);
    }
    for (const o of ST.oldMarks) placeHtml(o.swords, o.P, 0.55, 'mark');
    // scene progress bar
    const prog = THREE.MathUtils.clamp(clock / ST.sceneDur, 0, 1);
    $('st-progress').style.width = (prog * 100).toFixed(1) + '%';
    if (ST.playing && clock >= ST.sceneDur && ST.speechDone && ST.sceneIndex >= 0 && !$('end-card').classList.contains('open')) next();
    return true;
  }

  wire();
  async function debugSeek(ch, i, t) {
    if (!ST.active || ST.chIndex !== ch) await start(ch);
    $('title-card').classList.remove('go');
    await playScene(i);
    ST.camFlight = null; setCam(ST.ch.scenes[i].cam);
    ST.yearAnim = null; ST.displayYear = ST.ch.scenes[i].year; U.uYear.value = ST.displayYear; $('year').textContent = fmtYear(Math.round(ST.displayYear));
    ST.clock = t; setPlaying(false);
  }
  return { start, update, openGallery, debugSeek, get active() { return ST.active; }, CHAPTERS };
}
