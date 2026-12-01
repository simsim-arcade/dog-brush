// 빠진 털: 빗에 엉겨 붙는 뭉치, 바닥에 쌓이는 털 더미, 공중에 날리는 털 부스러기
import * as THREE from 'three';
import { furMaterial, SEG, mulberry } from './fur.js';
import { undercoatColor } from './dog.js';
import { PAD } from './brush.js';

const s2l = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

function strandGeo(count) {
  const g = new THREE.InstancedBufferGeometry();
  const t = [], idx = [];
  for (let i = 0; i <= SEG; i++) t.push(i / SEG, -1, i / SEG, 1);
  for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 2));
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((SEG + 1) * 2 * 3), 3));
  g.setIndex(idx);
  g.instanceCount = 0;
  return g;
}

// 털 덩어리 (가닥 k번째 뿌리를 rootFn(k/N) 로 정함 → 앞에서부터 보이면 점점 자라는 덩어리)
function blob(count, uniforms, rootFn, { len = [0.012, 0.022], seed = 3, light = false, tangle = [0.75, 1] } = {}) {
  const rng = mulberry(seed);
  const root = new Float32Array(count * 3), norm = new Float32Array(count * 3), col = new Float32Array(count * 3);
  const info = new Float32Array(count * 4), state = new Float32Array(count * 4), clump = new Float32Array(count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    rootFn(i / count, rng, p, n);
    root.set([p.x, p.y, p.z], i * 3); norm.set([n.x, n.y, n.z], i * 3);
    d.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).cross(n).normalize();
    state.set([d.x, d.y, d.z, tangle[0] + rng() * (tangle[1] - tangle[0])], i * 4);
    const c = undercoatColor(light ? 0.3 + rng() * 0.7 : rng());  // 빠지는 털은 속털이라 밝은 색
    col.set([s2l(c[0]), s2l(c[1]), s2l(c[2])], i * 3);
    info.set([len[0] + rng() * (len[1] - len[0]), 0.0007 * (0.7 + rng() * 0.6), rng(), 1.1], i * 4);
  }
  const g = strandGeo(count);
  g.setAttribute('aRoot', new THREE.InstancedBufferAttribute(root, 3));
  g.setAttribute('aNorm', new THREE.InstancedBufferAttribute(norm, 3));
  g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3));
  g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4));
  g.setAttribute('aState', new THREE.InstancedBufferAttribute(state, 4));
  g.setAttribute('aClump', new THREE.InstancedBufferAttribute(clump, 3));
  // 몸 변형은 끔 (같은 조명 유니폼만 공유)
  const u = { ...uniforms, uBreath: { value: 0 }, uWag: { value: 0 }, uTailLift: { value: 0 }, uKick: { value: 0 }, uHead: { value: 0 }, uEar: { value: 0 }, uGravity: { value: new THREE.Vector3(0, -0.1, 0) } };
  const mesh = new THREE.Mesh(g, furMaterial(u));
  mesh.frustumCulled = false;
  mesh.userData.light = light; mesh.userData.seed = seed;
  return mesh;
}

// 견종이 바뀌면 털 뭉치 색도 그 아이 속털 색으로
export function recolorBlob(mesh) {
  const a = mesh.geometry.attributes.aCol, rng = mulberry(mesh.userData.seed * 7 + 1);
  for (let i = 0; i < a.count; i++) { const c = undercoatColor(mesh.userData.light ? 0.3 + rng() * 0.7 : rng()); a.setXYZ(i, s2l(c[0]), s2l(c[1]), s2l(c[2])); }
  a.needsUpdate = true;
}

// 빗 핀 사이에 엉겨 붙는 털: 얇게 깔렸다가 점점 두툼해짐 (빗 좌표: 핀 끝 y=0, 쿠션 y≈0.012)
export const BRUSH_CAP = 3600;   // 빗이 꽉 차는 가닥 수 (빠진 털 가닥 기준)
export function brushClump(uniforms, N = 7000) {
  // 핀 사이에 펠트처럼 뭉친 털 덩어리의 겉면에서 털이 삐죽삐죽 (찰수록 덩어리가 커짐)
  // main 의 펠트 크기와 같은 식: 반지름 (w/2·(0.8+0.3f), 0.0015+0.009f, d/2·(0.8+0.3f)), 가운데 y = 0.011 - 0.6·ry
  return blob(N, uniforms, (f, rng, p, n) => {
    const rx = PAD.w * 0.5 * (0.8 + f * 0.3), ry = 0.0015 + f * 0.009, rz = PAD.d * 0.5 * (0.8 + f * 0.3);
    if (rng() < 0.75) {
      // 핀 끝 쪽 넓은 면: 타원 안에 고르게
      const r = Math.sqrt(rng()), a = rng() * Math.PI * 2, u = r * Math.cos(a), v = r * Math.sin(a);
      p.set(u * rx, 0.011 - ry * 0.6 - ry * Math.sqrt(Math.max(0, 1 - r * r)), v * rz);
      n.set(u * 0.6, -1, v * 0.6).normalize();
    } else {
      const a = rng() * Math.PI * 2, e = Math.acos(rng() * 2 - 1);
      n.set(Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a));
      if (n.y > 0.3) n.y = -n.y; // 쿠션 쪽(위)은 가려지니 아래쪽에 몰기
      p.set(n.x * rx, 0.011 - ry * 0.6 + n.y * ry, n.z * rz);
      n.set(n.x / rx, n.y / ry, n.z / rz).normalize();
    }
    n.x += (rng() - 0.5) * 0.8; n.z += (rng() - 0.5) * 0.8; n.normalize();
  }, { len: [0.014, 0.03], seed: 11, light: true, tangle: [0.0, 0.35] });
}

// 바닥 털 더미: 반구가 커지는 모양 (반지름 r(f))
export const PILE_MAX = 30000;   // 다 쌓였을 때 가닥 수
export function pileRadius(f) { return 0.03 + Math.sqrt(f) * 0.09; }
// 울퉁불퉁한 털 뭉치 모양 (방향마다 반지름이 조금씩 다름)
export const lump = (x, y, z) => 1 + 0.12 * Math.sin(x * 5.1 + z * 2.3) * Math.cos(z * 4.3 - y * 1.7) + 0.06 * Math.sin(x * 11 + y * 7 + z * 9);
export function furPile(uniforms, N = 26000) {
  return blob(N, uniforms, (f, rng, p, n) => {
    const a = rng() * Math.PI * 2, e = Math.acos(Math.pow(rng(), 0.8)) * 0.97; // 위쪽 반구
    n.set(Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a));
    const r = pileRadius(f) * lump(n.x, n.y, n.z) * (0.86 + rng() * 0.12);
    p.set(n.x * r * 1.15, n.y * r * 0.66, n.z * r);
    n.y += 0.25; n.normalize();
  }, { len: [0.018, 0.04], seed: 29 });
}

// ── 날리는 털 부스러기 (점 스프라이트) ──
function wispTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, r0 = Math.random() * 14;
    x.strokeStyle = `rgba(255,${235 + Math.random() * 20 | 0},${200 + Math.random() * 40 | 0},${0.35 + Math.random() * 0.5})`;
    x.lineWidth = 0.8 + Math.random() * 1.2;
    x.beginPath();
    const sx = 64 + Math.cos(a) * r0, sy = 64 + Math.sin(a) * r0;
    x.moveTo(sx, sy);
    const L = 25 + Math.random() * 30, b = a + (Math.random() - 0.5) * 2;
    x.quadraticCurveTo(sx + Math.cos(b) * L * 0.6, sy + Math.sin(b) * L * 0.6, sx + Math.cos(a + (Math.random() - 0.5)) * L, sy + Math.sin(a + (Math.random() - 0.5)) * L);
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Wisps {
  constructor(max = 500) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);   // 0 = 없음
    this.landed = new Uint8Array(max);
    this.rot = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: wispTexture() }, uScale: { value: 600 }, uTint: { value: new THREE.Color(0.95, 0.8, 0.6) } },
      vertexShader: `attribute float aSize; attribute float aRot; varying float vRot;
        uniform float uScale;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uScale / -mv.z; vRot = aRot; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 uTint; varying float vRot;
        void main(){ vec2 c = gl_PointCoord - 0.5; float s = sin(vRot), co = cos(vRot); c = mat2(co,-s,s,co) * c + 0.5;
          vec4 t = texture2D(map, c); if (t.a < 0.04) discard; gl_FragColor = vec4(t.rgb * uTint, t.a * 0.9);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.next = 0;
  }
  // 털 한 줌이 공중으로
  spawn(p, v, size = 0.02) {
    let i = -1;
    for (let k = 0; k < this.max; k++) { const j = (this.next + k) % this.max; if (this.life[j] <= 0) { i = j; break; } }
    if (i < 0) { i = this.next; }
    this.next = (i + 1) % this.max;
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3);
    this.size[i] = size * (0.6 + Math.random() * 0.8); this.life[i] = 1; this.landed[i] = 0; this.rot[i] = Math.random() * 6.28;
  }
  update(dt, t, floorY = (x, z) => 0.008) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      if (this.landed[i]) { this.life[i] -= dt / 240; if (this.life[i] <= 0) this.size[i] = 0; continue; }
      const k = i * 3;
      // 공기 저항 큰 털: 천천히 하늘하늘 떨어짐
      this.vel[k] += Math.sin(t * 1.3 + i) * 0.02 * dt;
      this.vel[k + 2] += Math.cos(t * 1.1 + i * 1.7) * 0.02 * dt;
      this.vel[k + 1] -= 0.25 * dt;
      const drag = Math.exp(-dt * 3.2);
      this.vel[k] *= drag; this.vel[k + 1] *= drag; this.vel[k + 2] *= drag;
      this.vel[k + 1] = Math.max(this.vel[k + 1], -0.06);
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      this.rot[i] += this.vel[k] * dt * 20;
      const fy = floorY(this.pos[k], this.pos[k + 2]);
      if (this.pos[k + 1] < fy) { this.pos[k + 1] = fy; this.landed[i] = 1; }
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aRot.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.size.fill(0); }
}

// 펠트처럼 눌린 털 뭉치 표면 (빗에 낀 털 · 털 더미 속)
let feltTex = null;
export function feltTexture() {
  if (feltTex) return feltTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#d9b98c'; x.fillRect(0, 0, 256, 256);
  x.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const px = Math.random() * 256, py = Math.random() * 256, a = Math.random() * Math.PI * 2, L = 6 + Math.random() * 22;
    const l = 70 + Math.random() * 25;
    x.strokeStyle = `hsla(${32 + Math.random() * 10}, ${45 + Math.random() * 20}%, ${l}%, ${0.25 + Math.random() * 0.5})`;
    x.lineWidth = 0.6 + Math.random() * 0.9;
    x.beginPath(); x.moveTo(px, py);
    x.quadraticCurveTo(px + Math.cos(a + 0.8) * L * 0.5, py + Math.sin(a + 0.8) * L * 0.5, px + Math.cos(a) * L, py + Math.sin(a) * L);
    x.stroke();
  }
  feltTex = new THREE.CanvasTexture(c);
  feltTex.colorSpace = THREE.SRGBColorSpace;
  feltTex.wrapS = feltTex.wrapT = THREE.RepeatWrapping;
  return feltTex;
}
export function feltMat(color = 0xf2e2c8, lumpy = false) {
  const g = new THREE.SphereGeometry(1, 48, 24);
  if (lumpy) {
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); const k = lump(x, y, z); P.setXYZ(i, x * k, y * k, z * k); }
    g.computeVertexNormals();
  }
  const m = new THREE.MeshStandardMaterial({ map: feltTexture(), bumpMap: feltTexture(), bumpScale: 1.5, roughness: 1, color, envMapIntensity: 0.5 });
  m.map.repeat.set(2, 2);
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
