/* ==== STAGE (технический запуск three.js r186; этот блок не редактировать, сцена — ниже метки /STAGE) ==== */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* createStage(host, opts) -> stage
   opts: fov, near, far, cameraPosition [x,y,z], exposure, shadows (bool), env (false = без окружения), envIntensity, maxDpr, background
   stage: THREE, scene, camera, renderer, canvas, pointer {x,y,sx,sy,inside,down}, progress 0..1 (путь блока через экран),
          still (true при «уменьшить движение»: рисуется один кадр, t = 0), width, height,
          onTick(fn(dt, t)), onResize(fn(w, h)), onDrag(fn(dx, dy, e)), invalidate(), frame(object, {fill, dir, target}),
          loadTexture(url) -> Promise<Texture|null>, dispose() */
export function createStage(host, o = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: o.background == null, powerPreference: 'high-performance' });
  let dpr = Math.min(window.devicePixelRatio || 1, o.maxDpr || (coarse ? 1.75 : 2));
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = o.exposure == null ? 1 : o.exposure;
  if (o.shadows) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; }

  const scene = new THREE.Scene();
  if (o.background != null) scene.background = new THREE.Color(o.background);
  const camera = new THREE.PerspectiveCamera(o.fov || 35, 1, o.near || 0.1, o.far || 200);
  const cp = o.cameraPosition || [0, 0, 6];
  camera.position.set(cp[0], cp[1], cp[2]);
  camera.lookAt(0, 0, 0);

  if (o.env !== false) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    scene.environmentIntensity = o.envIntensity == null ? 0.9 : o.envIntensity;
    if (room.dispose) room.dispose();
    pmrem.dispose();
  }

  const tickFns = [], resizeFns = [], dragFns = [];
  const pointer = { x: 0, y: 0, sx: 0, sy: 0, inside: false, down: false };
  const stage = { THREE, scene, camera, renderer, canvas, host, pointer, progress: 0.5, still: reduce.matches, width: 1, height: 1 };

  let elapsed = 0, last = 0, running = false, visible = false, disposed = false, frames = 0, pending = false, slowAcc = 0, slowN = 0;

  const updateProgress = () => {
    const r = host.getBoundingClientRect(), vh = window.innerHeight || 1;
    stage.progress = Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)));
  };
  const draw = (dt) => {
    pointer.sx += (pointer.x - pointer.sx) * Math.min(1, dt * 6 || 1);
    pointer.sy += (pointer.y - pointer.sy) * Math.min(1, dt * 6 || 1);
    updateProgress();
    for (const f of tickFns) f(dt, elapsed);
    renderer.render(scene, camera);
    if (!frames++) host.classList.add('is-live');
  };
  const loop = (ms) => {
    const now = ms / 1000;
    const dt = last ? Math.min(0.05, Math.max(0, now - last)) : 0.016;
    last = now; elapsed += dt;
    draw(dt);
    if (dpr > 1 && frames > 20) { slowAcc += dt; if (++slowN >= 60) { if (slowAcc / slowN > 1 / 30) { dpr = Math.max(1, dpr - 0.5); renderer.setPixelRatio(dpr); renderer.setSize(stage.width, stage.height, false); } slowAcc = 0; slowN = 0; } }
  };
  const start = () => { if (running || disposed || reduce.matches) return; running = true; last = 0; renderer.setAnimationLoop(loop); };
  const stop = () => { if (!running) return; running = false; renderer.setAnimationLoop(null); };
  const sync = () => { if (visible && document.visibilityState === 'visible') { if (reduce.matches) stage.invalidate(); else start(); } else stop(); };
  stage.invalidate = () => {
    if (running || pending || disposed) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; if (!disposed && !running) draw(0); });
  };

  const fit = () => {
    const r = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (w === stage.width && h === stage.height) return;
    stage.width = w; stage.height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    for (const f of resizeFns) f(w, h);
    stage.invalidate();
  };
  const ro = new ResizeObserver(fit);
  ro.observe(host);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { rootMargin: '80px 0px' });
  io.observe(host);
  const onVis = () => sync();
  document.addEventListener('visibilitychange', onVis);
  const onReduce = () => { stage.still = reduce.matches; stop(); sync(); };
  reduce.addEventListener('change', onReduce);

  const toLocal = (e) => {
    const r = host.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    pointer.y = -(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1);
  };
  let px = 0, py = 0;
  const onMove = (e) => {
    toLocal(e); pointer.inside = true;
    if (pointer.down && dragFns.length) { const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY; for (const f of dragFns) f(dx, dy, e); }
    stage.invalidate();
  };
  const onDown = (e) => { pointer.down = true; px = e.clientX; py = e.clientY; toLocal(e); if (dragFns.length && canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch { /* указатель уже отпущен */ } } };
  const onUp = () => { pointer.down = false; };
  const onLeave = () => { pointer.inside = false; pointer.down = false; pointer.x = 0; pointer.y = 0; stage.invalidate(); };
  host.addEventListener('pointermove', onMove, { passive: true });
  host.addEventListener('pointerdown', onDown, { passive: true });
  host.addEventListener('pointerup', onUp, { passive: true });
  host.addEventListener('pointercancel', onUp, { passive: true });
  host.addEventListener('pointerleave', onLeave, { passive: true });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); host.classList.remove('is-live'); host.classList.add('is-fallback'); });

  stage.onTick = (f) => { tickFns.push(f); return stage; };
  stage.onResize = (f) => { resizeFns.push(f); if (stage.width > 1) f(stage.width, stage.height); return stage; };
  stage.onDrag = (f) => { dragFns.push(f); canvas.style.cursor = 'grab'; return stage; };

  /* поставить камеру так, чтобы объект целиком помещался и на узком, и на широком холсте */
  stage.frame = (obj, { fill = 0.86, dir = null, target = null } = {}) => {
    const sph = new THREE.Box3().setFromObject(obj).getBoundingSphere(new THREE.Sphere());
    const c = target ? new THREE.Vector3(target[0], target[1], target[2]) : sph.center.clone();
    const v = THREE.MathUtils.degToRad(camera.fov), h = 2 * Math.atan(Math.tan(v / 2) * camera.aspect);
    const dist = sph.radius / Math.sin(Math.min(v, h) / 2) / fill;
    const d = dir ? new THREE.Vector3(dir[0], dir[1], dir[2]) : camera.position.clone().sub(c);
    if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
    camera.position.copy(c).addScaledVector(d.normalize(), dist);
    camera.lookAt(c);
    camera.near = Math.max(0.05, dist - sph.radius * 4);
    camera.far = dist + sph.radius * 8;
    camera.updateProjectionMatrix();
    stage.invalidate();
    return dist;
  };

  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  stage.loadTexture = (url, { srgb = true } = {}) => new Promise((resolve) => {
    loader.load(url, (t) => {
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      stage.invalidate();
      resolve(t);
    }, undefined, () => resolve(null));
  });

  stage.dispose = () => {
    if (disposed) return;
    disposed = true; stop();
    ro.disconnect(); io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    reduce.removeEventListener('change', onReduce);
    scene.traverse((ob) => {
      if (ob.geometry) ob.geometry.dispose();
      const ms = ob.material ? (Array.isArray(ob.material) ? ob.material : [ob.material]) : [];
      for (const m of ms) { for (const val of Object.values(m)) if (val && val.isTexture) val.dispose(); m.dispose(); }
    });
    if (scene.environment) scene.environment.dispose();
    renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    host.classList.remove('is-live');
  };

  fit();
  return stage;
}
/* ==== /STAGE ==== */

import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const C = { paper: 0xfbf6ea, card: 0xf2e3c4, cardEdge: 0xe4d2ad, ink: 0x1d2433, tab: 0xb5533c, done: 0x3d6b55, sand: 0xc7b999, slate: 0x68748c };
const PX = 400;                       /* точек холста на единицу сцены */
const PAGE_W = 2.2, PAGE_D = 3, TOP = .225;
const ROW0 = 176, ROW = 142;          /* разметка недели на странице, в точках */
const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function canvasTexture(w, h, paint, renderer) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  paint(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.repaint = (fn) => { fn(g, w, h); t.needsUpdate = true; };
  return t;
}
function hole(g, x, y) {
  g.fillStyle = '#6f6a60';
  g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill();
}
const RINGS = [-1.2, -.92, -.64, .64, .92, 1.2];

function paintRuled(g, w, h) {
  g.fillStyle = '#fffcf4'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#cfc6b3';
  for (let y = 170; y < h - 30; y += 62) g.fillRect(40, y, w - 130, 3);
  g.fillStyle = '#c98270'; g.fillRect(118, 40, 3, h - 80);
  RINGS.forEach((z) => hole(g, w - 65, (z + PAGE_D / 2) * PX));
}
function paintWeek(iso) {
  const p = iso ? iso.split('-').map(Number) : null;
  const d = p ? new Date(p[0], p[1] - 1, p[2]) : new Date();
  const day = (d.getDay() + 6) % 7;
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
  return (g, w, h) => {
    g.fillStyle = '#fffcf4'; g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle';
    g.fillStyle = '#1d2433'; g.font = '400 74px "PT Serif", Georgia, serif';
    const month = mon.toLocaleDateString('ru-RU', { month: 'long' });
    g.fillText(month[0].toUpperCase() + month.slice(1), 130, 98);
    for (let i = 0; i < 7; i++) {
      const y = ROW0 + ROW * i, dd = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
      if (iso && i === day) { g.fillStyle = '#f1dcd2'; g.fillRect(120, y, w - 160, ROW); }
      g.fillStyle = i ? '#cfc6b3' : '#1d2433'; g.fillRect(120, y, w - 160, i ? 3 : 5);
      g.fillStyle = '#1d2433'; g.font = '400 70px "PT Serif", Georgia, serif';
      g.fillText(String(dd.getDate()), 140, y + ROW / 2 + 4);
      g.fillStyle = '#4d525f'; g.font = '400 54px "PT Sans", Arial, sans-serif';
      g.fillText(DAYS[i], 250, y + ROW / 2 + 8);
    }
    RINGS.forEach((z) => hole(g, 65, (z + PAGE_D / 2) * PX));
  };
}
function paintStrip(text) {
  return (g, w, h) => {
    g.fillStyle = '#b5533c'; g.fillRect(0, 0, w, h);
    if (!text) return;
    g.fillStyle = '#fffdf9'; g.textBaseline = 'middle';
    g.font = '700 58px "PT Sans", Arial, sans-serif';
    g.fillText(text, 34, h / 2 + 3, w - 60);
  };
}

function clipGeometry() {
  const pts = [];
  const arc = (cx, cy, r, a0, a1) => { for (let i = 0; i <= 10; i++) { const a = a0 + (a1 - a0) * i / 10; pts.push(new THREE.Vector3(cx + r * Math.cos(a), 0, cy + r * Math.sin(a))); } };
  const P = Math.PI;
  pts.push(new THREE.Vector3(-.1, 0, -.12));
  arc(0, .2, .1, P, 0);
  arc(-.025, -.26, .125, 0, -P);
  arc(0, .27, .15, P, 0);
  pts.push(new THREE.Vector3(.15, 0, -.16));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 140, .014, 8);
}

export async function mount(host, name) {
  const stage = createStage(host, { fov: 26, shadows: true, envIntensity: .4 });
  const { scene, camera, renderer } = stage;
  renderer.toneMapping = THREE.NoToneMapping; /* цвета палитры без сдвига в оранжевый */
  try { await Promise.all([document.fonts.load('400 40px "PT Serif"', 'Декабрь 12'), document.fonts.load('400 40px "PT Sans"', 'Пн'), document.fonts.load('700 40px "PT Sans"', 'Документы')]); } catch { /* останется запасной шрифт */ }

  const desk = new THREE.Group();
  scene.add(desk);
  const mat = (color, roughness = .85, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const M = {
    paper: mat(C.paper), card: mat(C.card), cardEdge: mat(C.cardEdge), edge: mat(0xe6dcc8), ink: mat(C.ink, .55), tab: mat(C.tab, .7), done: mat(C.done, .6),
    line: mat(0x46506a, .9), steel: mat(0xd5d8dc, .24, 1), lacquer: new THREE.MeshPhysicalMaterial({ color: C.ink, roughness: .28, clearcoat: .8, clearcoatRoughness: .2 }),
  };
  const put = (geo, material, x, y, z, parent = desk) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  /* свет и стол */
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9cdb6, .45));
  const sun = new THREE.DirectionalLight(0xfff6ea, 1.5);
  sun.position.set(-4.5, 7.5, -1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -4.6, right: 4.6, top: 4.6, bottom: -4.6, near: 1, far: 18 });
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .012; sun.shadow.radius = 5;
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ color: 0x3a3020, opacity: .26 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);

  /* планер: обложка, блоки страниц, верхние листы */
  put(new RoundedBoxGeometry(4.86, .06, 3.3, 4, .03), M.ink, 0, .032, 0);
  const layer = new RoundedBoxGeometry(PAGE_W, .018, PAGE_D, 2, .006);
  for (let i = 0; i < 7; i++) {
    const y = .074 + i * .0235, j = (i * 37 % 5 - 2) * .004;
    put(layer, i % 2 ? M.edge : M.paper, -1.2 + j, y, j);
    put(layer, i % 2 ? M.edge : M.paper, 1.2 - j, y, -j);
  }
  const ruled = canvasTexture(PAGE_W * PX, PAGE_D * PX, paintRuled, renderer);
  const weekTex = canvasTexture(PAGE_W * PX, PAGE_D * PX, paintWeek(''), renderer);
  const page = (texture, x, curl) => {
    const g = new THREE.PlaneGeometry(PAGE_W, PAGE_D, 28, 36);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = Math.max(0, (-p.getX(i) * curl / (PAGE_W / 2) + p.getZ(i) / (PAGE_D / 2) - 1.05) / .95);
      p.setY(i, k * k * .3);
    }
    g.computeVertexNormals();
    return put(g, new THREE.MeshStandardMaterial({ map: texture, roughness: .9, side: THREE.DoubleSide }), x, TOP + .003, 0);
  };
  page(ruled, -1.2, 1);
  page(weekTex, 1.2, -.55);

  /* кольца */
  const ring = new THREE.TorusGeometry(.215, .026, 14, 48);
  const rings = new THREE.InstancedMesh(ring, M.steel, RINGS.length);
  RINGS.forEach((z, i) => rings.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, .2, z)));
  rings.castShadow = true; desk.add(rings);
  put(new RoundedBoxGeometry(.13, .05, 2.9, 3, .02), M.steel, 0, .075, 0);

  /* закладки-разделители */
  const tabShape = new THREE.Shape();
  const tw = .34, th = .42, tr = .09;
  tabShape.moveTo(0, -th / 2); tabShape.lineTo(tw - tr, -th / 2); tabShape.quadraticCurveTo(tw, -th / 2, tw, -th / 2 + tr);
  tabShape.lineTo(tw, th / 2 - tr); tabShape.quadraticCurveTo(tw, th / 2, tw - tr, th / 2); tabShape.lineTo(0, th / 2); tabShape.closePath();
  const tabGeo = new THREE.ExtrudeGeometry(tabShape, { depth: .014, bevelEnabled: false, curveSegments: 8 });
  tabGeo.rotateX(-Math.PI / 2);
  const sheetGeo = new THREE.BoxGeometry(PAGE_W - .1, .006, PAGE_D - .02);
  const base = [new THREE.Color(C.sand), new THREE.Color(C.slate)], hot = new THREE.Color(C.tab);
  const tabs = Array.from({ length: 6 }, (_, i) => {
    const g = new THREE.Group(), m = mat(C.sand, .7);
    m.color.copy(base[i % 2]);
    put(sheetGeo, m, 1.24, 0, 0, g);
    put(tabGeo, m, 2.28, -.007, -1.2 + i * .48, g);
    g.position.y = .2 - i * .0235;
    desk.add(g);
    return { g, m, k: 0, to: 0, base: base[i % 2] };
  });

  /* флажок срока */
  const flag = new THREE.Group();
  put(new THREE.CylinderGeometry(.016, .016, .62, 12), M.steel, 0, .31, 0, flag);
  put(new THREE.CylinderGeometry(.075, .085, .03, 24), M.steel, 0, .015, 0, flag);
  const pen3 = new THREE.Shape(); pen3.moveTo(0, 0); pen3.lineTo(.42, -.13); pen3.lineTo(0, -.27); pen3.closePath();
  put(new THREE.ExtrudeGeometry(pen3, { depth: .016, bevelEnabled: true, bevelSize: .006, bevelThickness: .004, bevelSegments: 2 }), M.tab, .012, .6, -.008, flag);
  desk.add(flag);

  /* карточка-задача */
  const cardGeo = new RoundedBoxGeometry(1.62, .02, 1.12, 3, .009);
  const card = new THREE.Group();
  put(cardGeo, M.card, 0, 0, 0, card);
  const stripTex = canvasTexture(800, 104, paintStrip(''), renderer);
  const strip = put(new THREE.PlaneGeometry(1.6, .208).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: stripTex, roughness: .8 }), 0, .0125, -.45, card);
  strip.castShadow = false;
  const faint = mat(0xd3c19b, .9);
  const lines = [1.36, 1.2, 1.32, .84, 1.28, .6].map((w, i) => {
    const z = -.215 + i * .13;
    put(new THREE.PlaneGeometry(1.42, .009).rotateX(-Math.PI / 2), faint, 0, .0115, z + .035, card).castShadow = false;
    const ln = put(new THREE.PlaneGeometry(w, .036).rotateX(-Math.PI / 2).translate(w / 2, 0, 0), M.line, -.71, .0125, z, card);
    ln.castShadow = false;
    return ln;
  });
  const ck = new THREE.Shape();
  [[-.17, .02], [-.11, .08], [-.04, .01], [.13, .19], [.19, .13], [-.04, -.11]].forEach(([x, y], i) => (i ? ck.lineTo(x, y) : ck.moveTo(x, y)));
  ck.closePath();
  const mark = put(new THREE.ExtrudeGeometry(ck, { depth: .03, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2 }).rotateX(-Math.PI / 2), M.done, .52, .02, .3, card);
  mark.scale.setScalar(1.35);
  desk.add(card);

  /* стопка «передано» */
  const STACK = new THREE.Vector3(1.42, 0, 2.42);
  for (let i = 0; i < 6; i++) put(cardGeo, i % 2 ? M.card : M.cardEdge, STACK.x + Math.sin(i * 2.4) * .035, .012 + i * .022, STACK.z + Math.cos(i * 1.7) * .03).rotation.y = -.1 + Math.sin(i * 1.9) * .06;

  /* ручка */
  const pen = new THREE.Group();
  const prof = (arr) => new THREE.LatheGeometry(arr.map(([r, y]) => new THREE.Vector2(r, y)), 36);
  put(prof([[0, -1.02], [.07, -1.01], [.084, -.96], [.088, -.2], [.088, .02]]), M.lacquer, 0, 0, 0, pen);
  put(prof([[.088, .02], [.094, .025], [.094, .085], [.088, .09]]), M.steel, 0, 0, 0, pen);
  put(prof([[.086, .09], [.082, .5], [.066, .78]]), M.lacquer, 0, 0, 0, pen);
  put(prof([[.066, .78], [.06, .8], [.022, 1], [.01, 1.06], [0, 1.065]]), M.steel, 0, 0, 0, pen);
  put(new RoundedBoxGeometry(.045, .62, .02, 2, .008), M.steel, 0, -.62, .11, pen);
  put(new RoundedBoxGeometry(.045, .05, .05, 2, .01), M.steel, 0, -.9, .095, pen);
  pen.rotation.set(Math.PI / 2, 0, 0);
  const penBox = new THREE.Group(); penBox.add(pen);
  pen.rotation.set(-Math.PI / 2, 0, 0);
  penBox.rotation.y = -1.36; penBox.position.set(-1.35, .096, 2.12);
  desk.add(penBox);

  /* скрепки */
  const clip = clipGeometry();
  [[-.1, 2.62, .5], [-.62, 2.78, -1.1], [-1.5, 2.72, 1.9]].forEach(([x, z, r], i) => { put(clip, i === 1 ? M.tab : M.steel, x, .016, z).rotation.y = r; });

  desk.position.z = -.62;

  /* камера: подгоняем по точкам предметов, чтобы всё входило и на узком экране */
  const box = [];
  for (const [x, y, z] of [[-2.45, .05, -1.65], [2.9, .2, -1.4], [2.9, .2, 1.4], [-2.45, .05, 1.65], [2.3, .1, 3.0], [-2.4, .1, 2.6], [-1.6, 0, 3.0], [1.9, .9, -1.2]]) box.push(new THREE.Vector3(x, y, z - .62));
  const dir = new THREE.Vector3(-.3, 1.5, 1.22).normalize();
  const target = new THREE.Vector3(), v = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
  stage.onResize(() => {
    target.set(.1, 0, 0);
    let dist = 12;
    for (let n = 0; n < 14; n++) {
      camera.position.copy(target).addScaledVector(dir, dist);
      camera.lookAt(target); camera.updateMatrixWorld();
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of box) { v.copy(p).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist;
      side.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
      target.addScaledVector(side, (x0 + x1) / 2 * half * camera.aspect).addScaledVector(up, (y0 + y1) / 2 * half);
      dist *= Math.max(x1 - x0, y1 - y0) / 2 / .93;
    }
    stage.invalidate();
  });

  /* состояние */
  const S = { fill: 0, fillTo: 0, sent: 0, sentTo: 0, flag: 0, flagTo: 0, flagZ: 0, flagZTo: 0, spin: 0, spinTo: 0, tilt: 0 };
  const rowZ = (i) => -PAGE_D / 2 + (ROW0 + ROW * (i + .5)) / PX;
  const setDate = (iso) => {
    weekTex.repaint(paintWeek(iso));
    S.flagTo = iso ? 1 : 0;
    if (iso) {
      const p = iso.split('-').map(Number);
      S.flagZTo = rowZ((new Date(p[0], p[1] - 1, p[2]).getDay() + 6) % 7);
      if (S.flag < .05) S.flagZ = S.flagZTo;
    }
    stage.invalidate();
  };
  const setCategory = (i, label) => {
    tabs.forEach((t, n) => { t.to = n === i ? 1 : 0; });
    stripTex.repaint(paintStrip(label));
    stage.invalidate();
  };
  if (name === 'hero') {
    const d = new Date(); d.setDate(d.getDate() + 2);
    setDate(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
    setCategory(2, '');
    S.fillTo = .5;
  }

  const HOME = new THREE.Vector3(-1.2, TOP + .035, .12), LAND = new THREE.Vector3(STACK.x, .146, STACK.z);
  const smooth = (x) => x * x * (3 - 2 * x);
  stage.onDrag((dx) => { S.spinTo = Math.max(-.7, Math.min(.7, S.spinTo + dx * .006)); });
  stage.onTick((dt) => {
    const still = stage.still;
    const ease = (from, to, k) => (still ? to : from + (to - from) * (1 - Math.exp(-k * dt)));
    S.fill = ease(S.fill, still ? 1 : S.fillTo, 3.2);
    S.sent = still ? S.sentTo : S.sent + Math.sign(S.sentTo - S.sent) * Math.min(Math.abs(S.sentTo - S.sent), dt / 1.1);
    S.flag = ease(S.flag, S.flagTo, 6);
    S.flagZ = ease(S.flagZ, S.flagZTo, 7);
    if (!stage.pointer.down) S.spinTo = ease(S.spinTo, 0, .7);
    S.spin = ease(S.spin, S.spinTo, 8);

    for (const t of tabs) {
      t.k = ease(t.k, t.to, 6);
      t.g.position.x = t.k * .26;
      t.m.color.copy(t.base).lerp(hot, t.k);
    }
    lines.forEach((ln, i) => {
      const k = Math.min(1, Math.max(0, S.fill * lines.length - i));
      ln.visible = k > .004; ln.scale.x = Math.max(.004, k);
    });
    flag.visible = S.flag > .01;
    flag.scale.setScalar(Math.max(.01, S.flag));
    flag.position.set(1.62, TOP + .004 + (1 - S.flag) * .9 + Math.min(.4, Math.abs(S.flagZTo - S.flagZ) * .5), S.flagZ);

    const m = smooth(S.sent);
    card.position.lerpVectors(HOME, LAND, m);
    card.position.y += Math.sin(m * Math.PI) * 1.1;
    card.rotation.set(Math.sin(m * Math.PI) * .3, .13 - m * .19, 0);
    const mk = smooth(Math.min(1, Math.max(0, (S.sent - .8) / .2)));
    mark.visible = mk > .01; mark.scale.setScalar(Math.max(.01, mk * 1.35));

    const drift = name === 'hero' && !still ? (stage.progress - .5) * .22 : 0;
    desk.rotation.y = S.spin + (still ? 0 : stage.pointer.sx * .07) + drift;
    desk.rotation.x = still ? 0 : Math.max(0, stage.pointer.sy) * .025;
  });

  return {
    setFill(k) { S.fillTo = k; stage.invalidate(); },
    setCategory, setDate,
    setSent(on) { S.sentTo = on ? 1 : 0; stage.invalidate(); },
    dispose() { stage.dispose(); },
  };
}
