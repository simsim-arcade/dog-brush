// 보송보송 빗질 — 누워 있는 강아지(보리 · 장군 · 누룽지)의 엉킨 털을 결 따라 빗어 주는 1인칭 힐링 게임
// 점수 없음. 털이 정리되는 걸 보고, 빗에 털이 모이는 걸 떼어 내고, 강아지가 좋아하는 걸 보는 게임
import * as THREE from 'three';
import { setRenderer } from './assets.js';
import { loadDog, makeDeformUniforms, LANDMARK, BREEDS, BREED_KEYS, setBreed, undercoatColor } from './dog.js';
import { Coat, SurfaceSampler } from './fur.js';
import { buildRoom, KEY_DIR, KEY_COLOR } from './scene.js';
import { buildBrush } from './brush.js';
import { brushClump, BRUSH_CAP, furPile, PILE_MAX, pileRadius, Wisps, feltMat, recolorBlob } from './fluff.js';
import { Hand } from './hand.js';
import { PAD } from './brush.js';
import { AudioEngine } from './audio.js';
import { t, setLang, onLang, applyStatic, setVars, callName } from './i18n.js';

const params = new URLSearchParams(location.search);
const debug = params.has('debug');
const isTouch = matchMedia('(pointer: coarse)').matches;
const quality = isTouch
  ? { shadow: 1024, pixelRatio: 1.6, hdr: 'assets/env/lythwood_1k.hdr', coat: 110000, loose: 9000 }
  : { shadow: 2048, pixelRatio: 2, hdr: 'assets/env/lythwood_1k.hdr', coat: 320000, loose: 24000 };
if (params.has('coat')) quality.coat = +params.get('coat');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// ── 렌더러 · 씬 ──
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // radius 로 가장자리를 보드랍게
setRenderer(renderer);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(isTouch ? 58 : 50, innerWidth / innerHeight, 0.02, 60);

const deform = makeDeformUniforms();
const furUniforms = {
  ...deform,
  uTime: { value: 0 },
  uGravity: { value: new THREE.Vector3(0, -0.35, 0) },
  uKeyDir: { value: KEY_DIR.clone() },
  uKeyCol: { value: new THREE.Vector3(KEY_COLOR.r, KEY_COLOR.g, KEY_COLOR.b).multiplyScalar(0.95) },
  uSky: { value: new THREE.Vector3(0.36, 0.32, 0.27) },
  uGround: { value: new THREE.Vector3(0.16, 0.12, 0.09) },
  uFillDir: { value: new THREE.Vector3(0.6, 0.4, -0.6).normalize() },
  uFillCol: { value: new THREE.Vector3(0.1, 0.1, 0.12) },
};

// ── 상태 ──
const TARGET0 = new THREE.Vector3(0.03, 0.06, -0.2);
const cam = { yaw: 3.05, pitch: 0.86, dist: 1.0, yawT: 3.05, pitchT: 0.86, distT: 1.0, target: TARGET0.clone(), focus: TARGET0.clone() };
const LIM = { yaw: [1.85, 4.35], pitch: [0.42, 1.35], dist: [0.36, 1.25] };
// 가로 화면: 배 쪽에서 비스듬히 / 세로 화면(폰): 꼬리 쪽 위에서 내려다봐서 강아지가 세로로 길게
let portrait = null;
function fitView(reset) {
  const p = innerWidth / innerHeight < 0.85;
  if (p === portrait && !reset) return;
  portrait = p;
  const v = p ? { yaw: 4.71, pitch: 1.25, dist: 1.4, lim: [3.55, 5.85], max: 1.7 } : { yaw: 3.05, pitch: 0.86, dist: 1.0, lim: [1.85, 4.35], max: 1.25 };
  LIM.yaw = v.lim; LIM.dist[1] = v.max;
  cam.yaw = cam.yawT = v.yaw; cam.pitch = cam.pitchT = v.pitch; cam.dist = cam.distT = v.dist;
}
fitView(true);
// 시점 처음으로
function resetView() {
  const y = cam.yaw, p = cam.pitch, d = cam.dist;
  fitView(true);
  cam.yawT = cam.yaw; cam.pitchT = cam.pitch; cam.distT = cam.dist;
  cam.yaw = y; cam.pitch = p; cam.dist = d; cam.vy = cam.vp = 0;
  cam.focus.copy(TARGET0);
  document.getElementById('viewBtn').classList.remove('on');
}
function showResetBtn() { document.getElementById('viewBtn').classList.add('on'); }
const pointer = { x: 0, y: 0, down: false, mode: null, id: null, over: false, moved: 0 };
const touches = new Map();
let pinch = null;
const game = {
  started: false, done: false,
  load: 0, collected: 0, pile: 0,
  comfort: 0, wagPhase: 0, wagAmp: 0.06, kickDrive: 0, kickPhase: 0, kickAmp: 0, lastThump: 0,
  breathPhase: 0, breathAmp: 1, sighTimer: 0, sighCool: 8, earT: 0, earTimer: 5, head: 0,
  against: 0, againstCool: 0, sweetShown: false, fullShown: false,
  g0: 0, flying: null, puppy: 0,
};
const brush = { pos: new THREE.Vector3(0.3, 0.25, 0), quat: new THREE.Quaternion(), hit: null, contact: false, last: null, speed: 0, tangle: 0, press: 0 };

let dog, coat, loose, brushObj, clump, pile, wisps, room, hand, audio = null, ready = false;
let breedKey = BREED_KEYS.includes(params.get('dog')) ? params.get('dog') : (localStorage.getItem('bori-dog') in BREEDS ? localStorage.getItem('bori-dog') : 'bori');
let sampler = null, loadingBreed = null;
let heightGrid = null;
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const ui = {
  hud: document.getElementById('hud'), hint: document.getElementById('hint'), toast: document.getElementById('toast'),
  pct: document.getElementById('pct'), bar: document.getElementById('bar'), grams: document.getElementById('grams'),
  clean: document.getElementById('cleanBtn'), cleanLabel: document.querySelector('#cleanBtn [data-i18n]'), load: document.getElementById('load'), loadFill: document.getElementById('loadFill'),
  intro: document.getElementById('intro'), start: document.getElementById('startBtn'),
  done: document.getElementById('done'), doneBody: document.getElementById('doneBody'),
};

// ── 불러오기 ──
async function init() {
  applyStatic();
  ui.start.textContent = t('loading');
  room = await buildRoom(scene, renderer, quality);
  scene.add(camera); // 손이 카메라에 붙어 있음

  brushObj = buildBrush();
  scene.add(brushObj.group);
  clump = brushClump(furUniforms, isTouch ? 3500 : 7000);
  brushObj.tilt.add(clump);
  clump.userData.felt = feltMat(0xf2e2c8, true); // 빗 핀 사이 털 뭉치 자리 (위치 계산용, 보이지 않음 — 털 가닥만으로 충분히 북슬북슬)
  clump.userData.felt.material.visible = false;
  brushObj.tilt.add(clump.userData.felt);

  pile = furPile(furUniforms, isTouch ? 12000 : 26000);
  scene.add(pile);
  pile.add(makePuppyFace());
  pile.userData.core = feltMat(0xb48a5c, true); // 털 더미 속 (가닥 아래 채움, 짙게 → 털 사이가 깊어 보임)
  pile.add(pile.userData.core);

  wisps = new Wisps(isTouch ? 260 : 520);
  scene.add(wisps.points);
  hand = await Hand.load(camera);
  await loadBreed(breedKey);
}

// 강아지 바꾸기: 몸 · 털 · 빠질 털을 새로 만들고 상태 초기화
async function loadBreed(key) {
  loadingBreed = key;
  const b = setBreed(key);
  const d = await loadDog(b, deform);
  if (loadingBreed !== key) { d.geometry.dispose(); d.mesh.material.dispose(); return; } // 그 사이 다른 아이를 고름
  if (dog) { scene.remove(dog.mesh); dog.geometry.dispose(); dog.mesh.material.dispose(); dog.map.dispose(); }
  if (coat) { scene.remove(coat.mesh); coat.dispose(); }
  if (loose) { scene.remove(loose.mesh); loose.dispose(); }
  dog = d;
  scene.add(dog.mesh);
  sampler = new SurfaceSampler(dog.geometry);
  coat = new Coat({ sampler, sample: dog.sample, count: quality.coat, uniforms: furUniforms });
  coat.messUp(1);
  scene.add(coat.mesh);
  loose = new Coat({ sampler, sample: dog.sample, count: quality.loose, uniforms: furUniforms, loose: true, seed: 99 });
  loose.messUp(2);
  scene.add(loose.mesh);
  if (perf.level < 4) coat.setDensity(perf.level);
  buildHeightGrid();
  // 털 뭉치 · 털 더미도 이 아이 속털 색으로
  recolorBlob(clump); recolorBlob(pile);
  const u = undercoatColor(0.6);
  clump.userData.felt.material.color.setRGB(u[0] * 0.95, u[1] * 0.92, u[2] * 0.88, THREE.SRGBColorSpace);
  pile.userData.core.material.color.setRGB(u[0] * 0.72, u[1] * 0.66, u[2] * 0.6, THREE.SRGBColorSpace);
  pile.position.set(b.pilePos[0], 0.009, b.pilePos[1]);
  breedKey = key;
  localStorage.setItem('bori-dog', key);
  Object.assign(game, { done: false, collected: 0, pile: 0, load: 0, comfort: 0, fullShown: false, sweetShown: false, puppy: 0 });
  game.g0 = coat.groomed;
  if (wisps) wisps.clear();
  loadingBreed = null;
}

// 털 더미에 붙일 눈 · 코 (다 빗으면 털 강아지가 됨)
function makePuppyFace() {
  const g = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: 0x0d0907, roughness: 0.15, envMapIntensity: 1.4 });
  // 반지름 0.12 털 더미 표면 기준, 위에서 내려다봐도 보이게 조금 높이 (털 사이로 살짝 튀어나오게)
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 16, 12), black);
    eye.position.set(0.094, 0.068, s * 0.03);
    g.add(eye);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.013, 16, 12), black);
  nose.scale.set(0.8, 0.72, 1);
  nose.position.set(0.13, 0.047, 0);
  g.add(nose);
  g.visible = false;
  g.name = 'face';
  return g;
}

// 강아지 몸 높이 지도 (날리던 털이 어디에 내려앉는지)
function buildHeightGrid() {
  const P = dog.geometry.attributes.position.array;
  const C = 0.015, x0 = -0.5, z0 = -1.0, nx = 64, nz = 100;
  const h = new Float32Array(nx * nz);
  for (let i = 0; i < P.length; i += 3) {
    const ix = Math.floor((P[i] - x0) / C), iz = Math.floor((P[i + 2] - z0) / C);
    if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
    h[iz * nx + ix] = Math.max(h[iz * nx + ix], P[i + 1]);
  }
  heightGrid = (x, z) => {
    const ix = Math.floor((x - x0) / C), iz = Math.floor((z - z0) / C);
    if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) return 0.009;
    return Math.max(0.009, h[iz * nx + ix] + 0.012);
  };
}

// ── 카메라 ──
const camDir = new THREE.Vector3();
function updateCamera(dt) {
  // 손을 떼도 살짝 미끄러지듯 이어서 돎
  if (!(pointer.down && pointer.mode === 'look') && (Math.abs(cam.vy || 0) > 1e-4 || Math.abs(cam.vp || 0) > 1e-4)) {
    cam.yawT = clamp(cam.yawT + cam.vy * dt, ...LIM.yaw); cam.pitchT = clamp(cam.pitchT + cam.vp * dt, ...LIM.pitch);
    const f = Math.exp(-6 * dt); cam.vy *= f; cam.vp *= f;
  }
  // 키보드
  if (keys.size && game.started && !game.clean) {
    const r = 1.4 * dt;
    if (keys.has('ArrowLeft') || keys.has('a')) cam.yawT = clamp(cam.yawT - r, ...LIM.yaw);
    if (keys.has('ArrowRight') || keys.has('d')) cam.yawT = clamp(cam.yawT + r, ...LIM.yaw);
    if (keys.has('ArrowUp') || keys.has('w')) cam.pitchT = clamp(cam.pitchT + r * 0.7, ...LIM.pitch);
    if (keys.has('ArrowDown') || keys.has('s')) cam.pitchT = clamp(cam.pitchT - r * 0.7, ...LIM.pitch);
    if (keys.has('q') || keys.has('-')) cam.distT = clamp(cam.distT * Math.exp(dt * 1.2), ...LIM.dist);
    if (keys.has('e') || keys.has('=') || keys.has('+')) cam.distT = clamp(cam.distT * Math.exp(-dt * 1.2), ...LIM.dist);
    showResetBtn();
  }
  cam.yaw = damp(cam.yaw, cam.yawT, 8, dt);
  cam.pitch = damp(cam.pitch, cam.pitchT, 8, dt);
  cam.dist = damp(cam.dist, cam.distT, 6, dt);
  // 가까이 갈수록 보고 있던 곳으로 시선이 옮겨 감
  const z = 1 - (cam.dist - LIM.dist[0]) / (LIM.dist[1] - LIM.dist[0]);
  cam.target.lerpVectors(TARGET0, cam.focus, clamp(z * 1.15, 0, 1));
  camDir.set(Math.cos(cam.pitch) * Math.cos(cam.yaw), Math.sin(cam.pitch), Math.cos(cam.pitch) * Math.sin(cam.yaw));
  camera.position.copy(cam.target).addScaledVector(camDir, cam.dist);
  camera.position.y += Math.sin(game.breathPhase * 0.5) * 0.002; // 손에 든 시점처럼 아주 살짝
  camera.lookAt(cam.target);
  if (window.__camOverride) { const o = window.__camOverride; camera.position.fromArray(o[0]); camera.lookAt(...o[1]); }
  camera.updateMatrixWorld();
}

// ── 레이캐스트 ──
const nA = new THREE.Vector3(), nB = new THREE.Vector3(), nC = new THREE.Vector3();
function castPointer(x, y) {
  ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObject(dog.mesh, false)[0];
  if (hit) {
    // 면 법선은 각져서, 정점 법선을 섞어 부드럽게
    const N = dog.geometry.attributes.normal;
    nA.fromBufferAttribute(N, hit.face.a); nB.fromBufferAttribute(N, hit.face.b); nC.fromBufferAttribute(N, hit.face.c);
    const vn = nA.add(nB).add(nC);
    const normal = vn.lengthSq() > 0.1 ? vn.clone().normalize() : hit.face.normal.clone();
    return { point: hit.point, normal, dog: true };
  }
  const floorHit = raycaster.intersectObject(room.blanket, false)[0] || raycaster.intersectObject(room.floor, false)[0];
  if (floorHit) return { point: floorHit.point, normal: new THREE.Vector3(0, 1, 0), dog: false };
  return null;
}

// ── 입력 ──
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  if (!game.started) return;
  canvas.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) {
    // 두 손가락: 확대 · 둘러보기
    const [a, b] = [...touches.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: cam.distT, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    pointer.down = false; pointer.mode = null; brush.contact = false; brush.last = null;
    return;
  }
  pointer.x = e.clientX; pointer.y = e.clientY;
  if (game.clean) { pointer.down = true; pointer.id = e.pointerId; pointer.mode = 'clean'; cleanDown(); if (audio) audio.resume(); return; }
  pointer.down = true; pointer.id = e.pointerId; pointer.moved = 0;
  const hit = castPointer(e.clientX, e.clientY);
  // 오른쪽·가운데 버튼, Shift+드래그는 강아지 위에서도 둘러보기
  pointer.mode = (hit && hit.dog && e.button === 0 && !e.shiftKey) ? 'brush' : 'look';
  cam.vy = 0; cam.vp = 0;
  if (pointer.mode === 'brush' && e.pointerType !== 'mouse') brush.pos.copy(hit.point).addScaledVector(hit.normal, 0.024); // 손가락 위치로 바로
  if (pointer.mode === 'look') canvas.classList.add('dragging');
  brush.last = null;
  if (audio) audio.resume();
});
canvas.addEventListener('pointermove', e => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && touches.size >= 2) {
    const [a, b] = [...touches.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    cam.distT = clamp(pinch.dist * pinch.d / d, ...LIM.dist);
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    cam.yawT = clamp(cam.yawT + (cx - pinch.cx) * 0.004, ...LIM.yaw); showResetBtn();
    cam.pitchT = clamp(cam.pitchT + (cy - pinch.cy) * 0.004, ...LIM.pitch);
    pinch.cx = cx; pinch.cy = cy;
    const hit = castPointer(cx, cy); if (hit && hit.dog) cam.focus.copy(hit.point);
    return;
  }
  const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.over = true;
  if (game.clean) return;
  if (pointer.down && pointer.mode === 'look' && e.pointerId === pointer.id) {
    // 강아지를 잡고 돌리는 느낌 (오른쪽으로 끌면 강아지가 오른쪽으로 돌아감)
    const k = 2.5 / Math.max(700, Math.min(innerWidth, innerHeight * 1.6));
    cam.yawT = clamp(cam.yawT + dx * k, ...LIM.yaw);
    cam.pitchT = clamp(cam.pitchT + dy * k * 0.8, ...LIM.pitch);
    cam.vy = damp(cam.vy || 0, dx * k * 35, 20, 1 / 60); cam.vp = damp(cam.vp || 0, dy * k * 28, 20, 1 / 60);
    showResetBtn();
  }
  pointer.moved += Math.abs(dx) + Math.abs(dy);
});
const endPointer = e => {
  touches.delete(e.pointerId);
  if (touches.size < 2) pinch = null;
  if (e.pointerId === pointer.id) {
    if (pointer.mode === 'clean') cleanUp();
    pointer.down = false; pointer.mode = null; brush.contact = false; brush.last = null; canvas.classList.remove('dragging');
  }
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') pointer.over = false; });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (!game.started || game.clean) return;
  cam.distT = clamp(cam.distT * Math.exp(clamp(e.deltaY, -60, 60) * 0.0016), ...LIM.dist);
  const hit = castPointer(e.clientX, e.clientY);
  if (hit && hit.dog && e.deltaY < 0) cam.focus.lerp(hit.point, 0.35);
  showResetBtn();
}, { passive: false });
const keys = new Set();
addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
addEventListener('blur', () => keys.clear());
canvas.addEventListener('dblclick', e => { if (!game.started || game.clean) return; const hit = castPointer(e.clientX, e.clientY); if (!hit || !hit.dog) resetView(); });
addEventListener('keydown', e => {
  if (!game.started) return;
  if (!e.metaKey && !e.ctrlKey) keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  if (e.key === 'r' || e.key === 'R') resetView();
  if (e.key === 'c' || e.key === 'C' || e.key === ' ') { e.preventDefault(); cleanBrush(); }
  if (e.key === 'Escape' && game.clean && game.clean.phase !== 'grab') endClean();
});

// ── 빗 ──
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4();
const up = new THREE.Vector3(), fwd = new THREE.Vector3(), side = new THREE.Vector3();
const stroke = new THREE.Vector3();
const smoothN = new THREE.Vector3(0, 1, 0);
const UP = new THREE.Vector3(0, 1, 0);

function updateBrush(dt) {
  if (game.clean) { canvas.classList.remove('brush'); if (audio) audio.brush(0, 0, false, dt); return; }
  let hit = (pointer.over || pointer.down) ? castPointer(pointer.x, pointer.y) : null;
  if (window.__brushAt) hit = { point: new THREE.Vector3(...window.__brushAt), normal: UP, dog: false };
  brush.hit = hit;
  const pressing = pointer.down && pointer.mode === 'brush';
  brush.press = damp(brush.press, pressing && hit && hit.dog ? 1 : 0, 18, dt);
  let targetPos;
  if (hit) {
    smoothN.lerp(hit.normal, 1 - Math.exp(-14 * dt)).normalize();
    // 핀 끝이 털 속으로: 누르면 가라앉고, 떼면 털 위로 떠 있음
    const lift = hit.dog ? THREE.MathUtils.lerp(0.024, 0.004, brush.press) : 0.03;
    targetPos = tmpV.copy(hit.point).addScaledVector(smoothN, lift);
  } else {
    raycaster.setFromCamera(ndc.set((pointer.x / innerWidth) * 2 - 1, -(pointer.y / innerHeight) * 2 + 1), camera);
    targetPos = tmpV.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, cam.dist * 0.75);
    smoothN.lerp(UP, 1 - Math.exp(-6 * dt)).normalize();
  }
  brush.pos.x = damp(brush.pos.x, targetPos.x, 30, dt);
  brush.pos.y = damp(brush.pos.y, targetPos.y, 30, dt);
  brush.pos.z = damp(brush.pos.z, targetPos.z, 30, dt);
  // 방향: 핀은 털 쪽, 손잡이는 나(카메라) 쪽
  up.copy(smoothN);
  fwd.copy(camera.position).sub(brush.pos); fwd.addScaledVector(up, -fwd.dot(up));
  if (fwd.lengthSq() < 1e-6) fwd.set(1, 0, 0);
  fwd.normalize();
  side.crossVectors(up, fwd).normalize();
  tmpM.makeBasis(side, up, fwd);
  tmpQ.setFromRotationMatrix(tmpM);
  brush.quat.slerp(tmpQ, 1 - Math.exp(-16 * dt));
  brushObj.group.position.copy(brush.pos);
  brushObj.group.quaternion.copy(brush.quat);
  // 터치: 손가락을 댄 동안만 빗이 보임
  if (isTouch) brushObj.group.visible = pointer.down && pointer.mode === 'brush' || game.load > 0 && brush.touchHold > 0;
  brush.touchHold = pointer.down && pointer.mode === 'brush' ? 1.2 : Math.max(0, (brush.touchHold || 0) - dt);
  // 빗질 방향으로 살짝 끌리듯 기울기
  const lean = brush.contact ? clamp(brush.speed * 0.6, 0, 0.25) : 0;
  brushObj.tilt.rotation.x = damp(brushObj.tilt.rotation.x, -0.12 - lean * Math.sign(stroke.dot(fwd) || 1), 10, dt);
  brushObj.tilt.rotation.z = damp(brushObj.tilt.rotation.z, brush.contact ? clamp(stroke.dot(side) * -0.2, -0.2, 0.2) : 0, 10, dt);
  canvas.classList.toggle('brush', !!(hit && hit.dog) && !(pointer.down && pointer.mode === 'look'));

  // 털에 닿아 움직인 만큼 빗질
  brush.contact = !!(pressing && hit && hit.dog);
  let moved = 0;
  if (brush.contact) {
    const c = hit.point;
    if (brush.last) {
      stroke.copy(c).sub(brush.last);
      moved = stroke.length();
      if (moved > 0.12) moved = 0; // 순간 이동은 무시
    }
    brush.last = c.clone();
    if (moved > 0.0004) {
      stroke.normalize();
      groomAt(c, hit.normal, moved, dt);
    }
  } else brush.last = null;
  brush.speed = damp(brush.speed, moved / Math.max(dt, 1e-3), 12, dt);
  if (audio) audio.brush(brush.speed, brush.tangle, brush.contact, dt);
}

function groomAt(c, n, moved, dt) {
  const amount = clamp(moved * 26, 0, 0.9);
  const r = coat.brush(c, stroke, 0.036, amount);
  brush.tangle = damp(brush.tangle, r.tangle, 10, dt);
  // 빠질 털: 빗이 꽉 차면 더는 안 붙음
  if (game.load < BRUSH_CAP) {
    const got = loose.pluck(c, stroke, 0.038, amount, null);
    if (got) {
      game.load = Math.min(BRUSH_CAP, game.load + got);
      game.collected += got;
      if (audio) audio.pluck(got);
      if (Math.random() < 0.35 + got * 0.02) {
        wisps.spawn(c.clone().addScaledVector(n, 0.025), new THREE.Vector3(rand(-0.05, 0.05), rand(0.04, 0.12), rand(-0.05, 0.05)), rand(0.012, 0.024));
      }
    }
  }
  // 엉킨 털을 세게 빗으면 털 부스러기가 날림
  if (r.tangle > 0.4 && Math.random() < amount * 0.6) {
    wisps.spawn(c.clone().addScaledVector(n, 0.02), new THREE.Vector3(rand(-0.04, 0.04), rand(0.05, 0.1), rand(-0.04, 0.04)), rand(0.008, 0.015));
  }
  // 반응: 결 따라 빗으면 기분 좋아짐
  if (r.count > 0) {
    if (r.along > 0.1) game.comfort = clamp(game.comfort + dt * 0.35 * r.along, 0, 1);
    if (r.along < -0.35) game.against += dt; else game.against = Math.max(0, game.against - dt * 0.5);
  }
  // 배 · 가슴 = 뒷다리 버둥 지점
  const sweet = Math.min(c.distanceTo(LANDMARK.belly), c.distanceTo(LANDMARK.chest));
  if (sweet < 0.085) game.kickDrive = 1;
  if (c.distanceTo(LANDMARK.ear) < 0.1 && Math.random() < dt * 2) game.earT = 1;
}

// ── 손으로 털 떼기 ──
// 털 떼기를 누르면 빗을 눈앞으로 들어 올리고, 오른손이 나옴.
// 털 뭉치를 꾹 집어서 당기면 쭉 늘어나다가 뜯어지고, 놓으면 털 더미로 던짐
const HOLD = new THREE.Vector3(-0.045, -0.05, -0.3);   // 카메라 앞, 살짝 왼쪽 아래
const TEAR = 0.065;                                     // 이만큼 당기면 뜯어짐 (m)
const camRight = new THREE.Vector3(), camUp = new THREE.Vector3(), camFwd = new THREE.Vector3();
const clumpCenter = new THREE.Vector3(), handTarget = new THREE.Vector3(), planePt = new THREE.Vector3();
const pullPlane = new THREE.Plane();

function cleanBrush() {
  if (game.clean) { endClean(); return; }
  if (game.load < 40 || game.flying || !game.started) return;
  game.clean = { phase: 'raise', t: 0, pull: new THREE.Vector3(), grab: null, pulled: null, base: null, crack: 0 };
  pointer.down = false; brush.contact = false; brush.last = null;
  ui.hint.textContent = t(isTouch ? 'pullHintTouch' : 'pullHint'); ui.hint.classList.remove('fade');
  clearTimeout(hintTimer);
  if (audio) audio.burst({ dur: 0.25, freq: 1200, q: 0.6, gain: 0.08, attack: 0.05 });
}

function endClean() {
  const c = game.clean;
  if (!c) return;
  if (c.pulled && !c.torn) { scene.remove(c.pulled); disposeTree(c.pulled); game.hideLoad = false; }
  game.clean = null;
  ui.hint.classList.add('fade');
}

function disposeTree(o) { o.traverse(m => { if (m.isMesh && m.userData.ownGeo) m.geometry.dispose(); }); }

// 포인터가 가리키는 곳을 털 뭉치 높이의 평면 위로
function pointerOnPlane(out) {
  ndc.set((pointer.x / innerWidth) * 2 - 1, -(pointer.y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray.intersectPlane(pullPlane, out);
}

function cleanDown() {
  const c = game.clean;
  if (!c || c.phase !== 'ready') return;
  // 털 뭉치 근처를 눌렀을 때만 집음 (화면 거리)
  const sp = clumpCenter.clone().project(camera);
  const sx = (sp.x + 1) / 2 * innerWidth, sy = (1 - sp.y) / 2 * innerHeight;
  if (Math.hypot(pointer.x - sx, pointer.y - sy) > Math.max(110, innerWidth * 0.12)) return;
  c.phase = 'grab'; c.t = 0; c.torn = false;
  c.grab = pointerOnPlane(new THREE.Vector3()) || clumpCenter.clone();
  c.pull.set(0, 0, 0);
  // 빗의 털 뭉치를 복사해서 손에 쥘 덩어리로 (원래 것은 숨김)
  const g = new THREE.Group();
  const m1 = new THREE.Mesh(clump.geometry.clone(), clump.material); m1.frustumCulled = false; m1.userData.ownGeo = true;
  const m2 = new THREE.Mesh(clump.userData.felt.geometry, clump.userData.felt.material);
  m2.position.copy(clump.userData.felt.position); m2.scale.copy(clump.userData.felt.scale);
  g.add(m1, m2);
  brushObj.tilt.updateMatrixWorld();
  brushObj.tilt.matrixWorld.decompose(g.position, g.quaternion, g.scale);
  scene.add(g);
  c.pulled = g; c.base = g.position.clone();
  game.hideLoad = true;
  if (audio) audio.pluck(2);
}

function cleanUp() {
  const c = game.clean;
  if (!c || c.phase !== 'grab') return;
  if (c.torn) {
    // 털 더미로 휙
    const to = pile.position.clone().add(new THREE.Vector3(0, pileRadius(Math.min(1, (game.pile + c.amount) / PILE_MAX)) * 0.55, 0));
    game.flying = { obj: c.pulled, from: c.pulled.position.clone(), to, t: 0, amount: c.amount };
    c.pulled = null;
    c.phase = 'leave'; c.t = 0;
    if (audio) audio.burst({ dur: 0.18, freq: 900, q: 0.6, gain: 0.12, attack: 0.03 });
  } else {
    // 덜 당겼으면 제자리로
    scene.remove(c.pulled); disposeTree(c.pulled); c.pulled = null;
    game.hideLoad = false;
    c.phase = 'ready';
    ui.hint.textContent = t('pullMore'); ui.hint.classList.remove('fade');
  }
}

function updateClean(dt) {
  const c = game.clean;
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
  camera.getWorldDirection(camFwd);
  if (c) {
    c.t += dt;
    if (c.phase === 'raise' && c.t > 0.45) { c.phase = 'ready'; c.t = 0; }
    // 빗: 눈앞에 들고, 핀(털 뭉치)이 나를 보게
    const target = camera.localToWorld(HOLD.clone());
    brush.pos.lerp(target, 1 - Math.exp(-10 * dt));
    up.copy(camFwd).addScaledVector(camUp, 0.25).normalize();
    fwd.copy(camUp).multiplyScalar(-0.75).addScaledVector(camRight, -0.55); fwd.addScaledVector(up, -fwd.dot(up)).normalize();
    side.crossVectors(up, fwd).normalize();
    tmpM.makeBasis(side, up, fwd);
    tmpQ.setFromRotationMatrix(tmpM);
    brush.quat.slerp(tmpQ, 1 - Math.exp(-10 * dt));
    brushObj.group.position.copy(brush.pos);
    brushObj.group.quaternion.copy(brush.quat);
    brushObj.group.visible = true;
    brushObj.tilt.rotation.set(0, 0, 0);
  }
  clump.userData.felt.getWorldPosition(clumpCenter);
  pullPlane.setFromNormalAndCoplanarPoint(camFwd, clumpCenter);

  let show = false, pinchK = 0;
  if (c && (c.phase === 'raise' || c.phase === 'ready')) {
    show = c.phase === 'ready' || c.t > 0.2;
    // 털 뭉치 앞에서 손가락을 벌리고 대기, 포인터 쪽으로 살짝 따라감
    handTarget.copy(clumpCenter).addScaledVector(camRight, 0.05).addScaledVector(camUp, -0.03).addScaledVector(camFwd, -0.025);
    if (pointerOnPlane(planePt)) { const d = planePt.sub(clumpCenter); if (d.length() > 0.06) d.setLength(0.06); handTarget.addScaledVector(d, 0.6); }
  } else if (c && c.phase === 'grab') {
    show = true; pinchK = 1;
    if (pointerOnPlane(planePt)) c.pull.copy(planePt).sub(c.grab);
    // 당기는 쪽은 화면 앞쪽으로도 살짝 (손이 빗에서 멀어지게)
    const dist = c.pull.length();
    handTarget.copy(clumpCenter).addScaledVector(camFwd, -0.012).add(c.pull);
    if (!c.torn) {
      const k = clamp(dist / TEAR, 0, 1);
      // 쭉 늘어남: 빗에 붙은 채로 손 쪽으로 끌려 나옴
      c.pulled.position.copy(c.base).addScaledVector(c.pull, 0.55 * k);
      c.pulled.scale.setScalar(1 + 0.18 * k);
      const dd = Math.max(0, dist - c.crack);
      if (dd > 0.006) { c.crack = dist; if (audio) audio.burst({ dur: 0.04, freq: rand(2500, 6000), q: 2, gain: 0.07 + k * 0.08 }); if (Math.random() < 0.5) wisps.spawn(clumpCenter.clone().addScaledVector(c.pull, 0.5), new THREE.Vector3(rand(-0.03, 0.03), rand(0.01, 0.05), rand(-0.03, 0.03)), rand(0.01, 0.018)); }
      if (dist > TEAR) {
        // 뜯어짐!
        c.torn = true; c.amount = game.load;
        game.load = 0; game.fullShown = false; game.hideLoad = false;
        if (audio) audio.puff();
        for (let i = 0; i < 7; i++) wisps.spawn(clumpCenter.clone(), new THREE.Vector3(rand(-0.06, 0.06), rand(0.02, 0.1), rand(-0.06, 0.06)), rand(0.012, 0.025));
        ui.hint.textContent = t('tossHint');
        c.handOff = c.pulled.position.clone().sub(handTarget);
      }
    } else {
      // 손에 쥔 채로 따라옴
      c.pulled.position.copy(handTarget).add(c.handOff);
      c.pulled.scale.setScalar(1.12);
    }
  } else if (c && c.phase === 'leave') {
    show = c.t < 0.25; pinchK = 0;
    handTarget.copy(clumpCenter).addScaledVector(camRight, 0.08).add(c.pull);
    if (c.t > 0.55) { game.clean = null; ui.hint.classList.add('fade'); }
  }
  hand.pinchT = damp(hand.pinchT || 0, pinchK, 16, dt);
  hand.pose(hand.pinchT);
  hand.update(dt, handTarget.lengthSq() ? handTarget : clumpCenter, show);
}

function updateFlying(dt) {
  const f = game.flying;
  if (!f) return;
  f.t += dt / 0.75;
  const k = clamp(f.t, 0, 1), e = k * k * (3 - 2 * k);
  f.obj.position.lerpVectors(f.from, f.to, e);
  f.obj.position.y += Math.sin(k * Math.PI) * 0.14;
  f.obj.rotation.z += dt * 6;
  f.obj.scale.setScalar(1 - 0.3 * k);
  if (k >= 1) {
    scene.remove(f.obj); disposeTree(f.obj);
    game.pile += f.amount;
    if (audio) audio.plop();
    game.flying = null;
  }
}

// ── 강아지 반응 ──
let lastWagSign = 0;
function updateDog(dt) {
  game.comfort = Math.max(0, game.comfort - dt * (brush.contact ? 0.02 : 0.05));
  // 숨: 기분 좋으면 느리고 깊게
  game.breathPhase += dt * (1.55 - game.comfort * 0.45);
  game.breathAmp = damp(game.breathAmp, 1 + game.comfort * 0.35, 1, dt);
  if (game.sighTimer > 0) game.sighTimer -= dt;
  game.sighCool -= dt;
  if (game.sighCool <= 0 && game.comfort > 0.55) {
    game.sighCool = rand(14, 24); game.sighTimer = 2.2;
    if (audio) audio.sigh();
    toast(t('happy', nameVars()), 2200);
  }
  const sighBoost = game.sighTimer > 0 ? 1 + Math.sin((2.2 - game.sighTimer) / 2.2 * Math.PI) * 1.2 : 1;
  deform.uBreath.value = Math.sin(game.breathPhase) * game.breathAmp * sighBoost;
  if (audio) audio.breathe(Math.cos(game.breathPhase), clamp(1.3 - cam.dist, 0.2, 1));

  // 꼬리: 기분 따라 살랑 → 붕붕
  game.wagAmp = damp(game.wagAmp, 0.05 + game.comfort * 0.38, 2, dt);
  game.wagPhase += dt * (3 + game.comfort * 7);
  deform.uWag.value = Math.sin(game.wagPhase) * game.wagAmp;
  deform.uTailLift.value = game.comfort * 0.3;
  const sgn = Math.sign(Math.cos(game.wagPhase));
  if (sgn !== lastWagSign) { lastWagSign = sgn; if (audio && game.wagAmp > 0.2) audio.tailSwish(game.wagAmp); }

  // 뒷다리 버둥 (배를 빗어 주면)
  game.kickDrive = Math.max(0, game.kickDrive - dt * (brush.contact ? 1.2 : 2));
  game.kickAmp = damp(game.kickAmp, game.kickDrive > 0.3 ? 0.28 : 0, 6, dt);
  game.kickPhase += dt * 15;
  deform.uKick.value = Math.max(0, Math.sin(game.kickPhase)) * game.kickAmp * 1.4 - game.kickAmp * 0.2;
  if (game.kickAmp > 0.08) {
    if (!game.sweetShown) { game.sweetShown = true; toast(t('sweet'), 2400); }
    const cyc = Math.floor(game.kickPhase / (Math.PI * 2));
    if (cyc !== game.lastThump) { game.lastThump = cyc; if (audio) audio.thump(game.kickAmp / 0.28); }
  }

  // 고개 · 귀
  game.head = damp(game.head, -game.comfort * 0.045, 1.5, dt);
  deform.uHead.value = game.head + Math.sin(game.breathPhase) * 0.004;
  game.earTimer -= dt;
  if (game.earTimer <= 0) { game.earTimer = rand(4, 11); game.earT = 1; }
  game.earT = Math.max(0, game.earT - dt * 3);
  deform.uEar.value = Math.sin(game.earT * Math.PI * 3) * game.earT;

  // 결 반대로 오래 빗으면 알려 줌
  game.againstCool -= dt;
  if (game.against > 0.7 && game.againstCool <= 0) { game.againstCool = 25; toast(t('against'), 3800); game.earT = 1; }
}

// ── 털 더미 ──
function updatePile(dt, time) {
  const f = Math.min(1, game.pile / PILE_MAX);
  pile.geometry.instanceCount = Math.round(pile.geometry.attributes.aRoot.count * f);
  const face = pile.getObjectByName('face');
  // 다 빗으면 털 더미가 강아지가 됨
  game.puppy = damp(game.puppy, game.done ? 1 : 0, 2, dt);
  face.visible = game.puppy > 0.05;
  face.scale.setScalar(Math.max(0.001, game.puppy) * pileRadius(f) / 0.12);
  // 털 강아지 얼굴은 나를 보게
  const dx = camera.position.x - pile.position.x, dz = camera.position.z - pile.position.z;
  pile.rotation.y = damp(pile.rotation.y, Math.atan2(-dz, dx), 3, dt);
  pile.scale.y = 1 + game.puppy * Math.sin(time * 9) * 0.04;
  const lf = game.hideLoad ? 0 : Math.min(1, game.load / BRUSH_CAP);
  clump.geometry.instanceCount = Math.round(clump.geometry.attributes.aRoot.count * lf);
  const felt = clump.userData.felt;
  felt.visible = lf > 0.02;
  // 털 가닥이 겉에 오도록 속 덩어리는 조금 작게
  felt.scale.set(PAD.w * 0.5 * (0.8 + lf * 0.3) * 0.74, (0.0015 + lf * 0.009) * 0.7, PAD.d * 0.5 * (0.8 + lf * 0.3) * 0.74);
  felt.position.y = 0.011 - (0.0015 + lf * 0.009) * 0.6;
  const core = pile.userData.core;
  core.visible = f > 0.002;
  const R = pileRadius(f) * 0.84;
  core.scale.set(R * 1.15, R * 0.64, R);
}

// ── UI ──
let toastTimer = 0;
function toast(msg, ms = 2600) {
  ui.toast.textContent = msg; ui.toast.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => ui.toast.classList.remove('show'), ms);
}
let hintTimer = 0;
function showHint() {
  ui.hint.textContent = t(isTouch ? 'hintTouch' : 'hintDesktop');
  ui.hint.classList.remove('fade');
  clearTimeout(hintTimer); hintTimer = setTimeout(() => ui.hint.classList.add('fade'), 9000);
}
function progress() {
  const goal = game.g0 + (1 - game.g0) * BREEDS[breedKey].goal;
  const g = clamp((coat.groomed - game.g0) / (goal - game.g0), 0, 1);
  const l = clamp(game.collected / (loose.count * 0.78), 0, 1);
  return clamp(g * 0.7 + l * 0.3, 0, 1);
}
const grams = () => Math.round(game.collected / loose.count * 110);
let uiTimer = 0;
function updateUI(dt) {
  uiTimer -= dt;
  if (uiTimer > 0) return;
  uiTimer = 0.15;
  const p = progress();
  ui.pct.textContent = Math.floor(p * 100) + '%';
  ui.bar.style.width = (p * 100).toFixed(1) + '%';
  ui.grams.textContent = t('grams', { g: grams() });
  ui.clean.hidden = game.clean ? game.clean.phase === 'grab' || game.clean.phase === 'leave' : !(game.load > BRUSH_CAP * 0.35) || !!game.flying;
  ui.cleanLabel.textContent = t(game.clean ? 'back' : 'clean');
  ui.load.classList.toggle('on', game.load > 0);
  ui.loadFill.style.width = (game.load / BRUSH_CAP * 100).toFixed(0) + '%';
  if (game.load >= BRUSH_CAP * 0.98 && !game.fullShown) { game.fullShown = true; toast(t('full'), 3200); }
  if (!game.done && p >= 0.995) finish();
}

function finish() {
  game.done = true;
  if (audio) audio.chime();
  if (game.load > 40) { game.pile += game.load; game.load = 0; } // 빗에 남은 털도 털 더미로
  setTimeout(() => {
    ui.doneBody.innerHTML = t('doneBody', { g: grams() });
    setVars(nameVars()); applyStatic();
    ui.done.classList.remove('hide');
  }, 1400);
}

function restart() {
  ui.done.classList.add('hide');
  coat.messUp(1 + Math.floor(Math.random() * 1000));
  loose.messUp(2);
  Object.assign(game, { done: false, collected: 0, pile: 0, load: 0, comfort: 0, fullShown: false, sweetShown: false, puppy: 0 });
  game.g0 = coat.groomed;
  wisps.clear();
  if (game.clean) endClean();
}

// 강아지 고르기 (첫 화면)
const breedsEl = document.getElementById('breeds');
function dogName() { return t(`dogs.${breedKey}.name`); }
function nameVars() { return { name: dogName(), nameI: callName(dogName()) }; }
function renderBreeds() {
  setVars(nameVars());
  breedsEl.innerHTML = BREED_KEYS.map(k => `<button class="breed${k === breedKey ? ' on' : ''}${k === loadingBreed ? ' loading' : ''}" data-dog="${k}"><b>${t(`dogs.${k}.name`)}</b><span>${t(`dogs.${k}.breed`)}</span><small>${t(`dogs.${k}.note`)}</small></button>`).join('');
  applyStatic();
}
breedsEl.addEventListener('click', async e => {
  const b = e.target.closest('.breed');
  if (!b || !ready || b.dataset.dog === breedKey && !loadingBreed) return;
  const key = b.dataset.dog;
  ui.start.disabled = true; ui.start.textContent = t('loading');
  loadingBreed = key; renderBreeds();
  await loadBreed(key);
  if (loadingBreed) return;
  renderBreeds();
  ui.start.disabled = false; ui.start.textContent = t('start');
});
document.getElementById('otherBtn').addEventListener('click', () => {
  ui.done.classList.add('hide');
  game.started = false;
  ui.hud.hidden = true;
  ui.intro.classList.remove('hide');
  ui.start.textContent = t('start');
  renderBreeds();
});

ui.clean.addEventListener('click', () => cleanBrush());
document.getElementById('viewBtn').addEventListener('click', resetView);
document.getElementById('keepBtn').addEventListener('click', () => ui.done.classList.add('hide'));
document.getElementById('againBtn').addEventListener('click', restart);
document.querySelectorAll('.lang button').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));
onLang(() => {
  renderBreeds();
  if (ready && !game.started) ui.start.textContent = t('start');
  if (game.started) showHint();
  if (game.done) ui.doneBody.innerHTML = t('doneBody', { g: grams() });
});

ui.start.addEventListener('click', () => {
  if (!ready || loadingBreed) return;
  if (game.done || game.collected > 0) restart(); // 다른 아이로 다시 시작할 때
  game.started = true;
  ui.intro.classList.add('hide');
  ui.hud.hidden = false;
  try { audio = new AudioEngine(); audio.resume(); } catch (e) { audio = null; }
  pointer.x = innerWidth * 0.55; pointer.y = innerHeight * 0.55; pointer.over = !isTouch;
  showHint();
});

// ── 느린 기기: 처음 몇 초 프레임을 재서 털 밀도 · 해상도를 낮춤 ──
const perf = { t: 0, n: 0, level: 4, checks: 0 };
function watchPerf(raw) {
  if (!game.started || perf.checks >= 4 || document.hidden) return;
  perf.t += raw; perf.n++;
  if (perf.t < 2.5) return;
  const fps = perf.n / perf.t;
  perf.t = 0; perf.n = 0; perf.checks++;
  if (fps < 42 && perf.level > 1) {
    perf.level--;
    coat.setDensity(perf.level);
    if (perf.level <= 2) renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
  } else perf.checks = 4;
}

// ── 루프 ──
const clock = new THREE.Clock();
let time = 0;
function frame(fixedDt) {
  const raw = clock.getDelta();
  if (fixedDt === undefined) watchPerf(raw);
  const dt = fixedDt ?? Math.min(raw, 1 / 20);
  time += dt;
  furUniforms.uTime.value = time;
  updateCamera(dt);
  if (ready) {
    updateBrush(dt);
    updateClean(dt);
    updateDog(dt);
    updateFlying(dt);
    updatePile(dt, time);
    coat.flush();
    loose.flush();
    wisps.update(dt, time, heightGrid);
    if (game.started) updateUI(dt);
    if (audio) audio.update(dt);
  }
  if (!window.__norender) renderer.render(scene, camera);
}
// ?capture: 영상 녹화용 — 실시간 대신 __step(n, dt) 로 진행
const capture = params.has('capture');
function loop() { requestAnimationFrame(loop); if (!capture) frame(); }

addEventListener('resize', () => {
  fitView(false);
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
});

init().then(() => {
  ready = true;
  renderBreeds();
  if (params.has('density')) { perf.level = +params.get('density'); perf.checks = 4; coat.setDensity(perf.level); }
  ui.start.disabled = false;
  ui.start.textContent = t('start');
  if (debug || capture) {
    // 개발용: 화면 좌표로 빗질 흉내
    window.__start = () => ui.start.click();
    window.__step = (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) frame(dt); };
    window.__stroke = (x0, y0, x1, y1, steps = 30) => {
      pointer.over = true; pointer.x = x0; pointer.y = y0;
      const hit = castPointer(x0, y0);
      pointer.down = true; pointer.mode = hit && hit.dog ? 'brush' : 'look'; brush.last = null;
      for (let i = 0; i <= steps; i++) { pointer.x = x0 + (x1 - x0) * i / steps; pointer.y = y0 + (y1 - y0) * i / steps; frame(1 / 60); }
      pointer.down = false; brush.last = null; frame(1 / 60);
    };
    window.__hover = (x, y) => { pointer.over = true; pointer.x = x; pointer.y = y; for (let i = 0; i < 20; i++) frame(1 / 60); };
    Object.assign(window, { __scene: scene, __pick: (x, y) => { raycaster.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, -y / innerHeight * 2 + 1), camera); return raycaster.intersectObjects(scene.children, true).slice(0, 4).map(h => (h.object.name || h.object.type) + ":" + (h.object.parent && (h.object.parent.name || h.object.parent.type)) + ":" + h.object.visible + ":" + h.distance.toFixed(3)); }, __pointer: pointer, __cleanDown: cleanDown, __cleanUp: cleanUp, __clumpScreen: () => { const p = clumpCenter.clone().project(camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; }, __clump: () => clump, __pile: () => pile, __brush: () => brushObj, __game: game, __cam: cam, __coat: coat, __loose: loose, __progress: progress, __clean: cleanBrush, __finish: finish });
  }
  loop();
  window.__ready = true;
}).catch(e => {
  console.error(e);
  ui.start.textContent = t('loadFail');
});
