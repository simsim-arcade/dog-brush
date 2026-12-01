// 털: 몸 표면에 한 올 한 올 심은 가닥(instanced 리본)
// - 가닥마다 방향(결)과 엉킴 정도를 GPU 속성으로 가짐 → 빗질하면 그 자리 가닥만 바뀜
// - Kajiya-Kay 반사광: 결이 정리되면 윤기 띠가 한 방향으로 모여 반짝임
import * as THREE from 'three';
import { deformGLSL, B, strandColor, undercoatColor } from './dog.js';

export const SEG = 6;
const v3 = () => new THREE.Vector3();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const s2l = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

// ── 값 노이즈 (털 뭉침 · 가마 무늬) ──
function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v), w);
}
export const fbm = (x, y, z) => vnoise(x, y, z) * 0.55 + vnoise(x * 2.1 + 7, y * 2.1 + 3, z * 2.1 + 1) * 0.3 + vnoise(x * 4.3 + 2, y * 4.3 + 9, z * 4.3 + 5) * 0.15;

// ── 부위 판정 (견종 설정 B.lm 기준) ──
const tailDir = new WeakMap();
export function regionOf(p) {
  const L = B.lm, TB = L.tailBase;
  let ta = tailDir.get(B);
  if (!ta) tailDir.set(B, ta = new THREE.Vector2(L.tailTip.x - TB.x, L.tailTip.z - TB.z).normalize());
  const rx = p.x - TB.x, rz = p.z - TB.z;
  const along = rx * ta.x + rz * ta.y, perp = rx * -ta.y + rz * ta.x;
  const tail = smooth(-0.005, 0.05, along) * (1 - smooth(L.tailWidth, L.tailWidth + 0.03, Math.abs(perp))) * smooth(L.tailGate + 0.02, L.tailGate - 0.02, p.z);
  const head = smooth(...L.head.z, p.z) * smooth(...L.head.x, p.x);
  const muzzle = smooth(...L.muzzle, p.z) * head;
  const legs = (1 - tail) * (1 - head) * smooth(...L.legsX, p.x);
  const neck = (1 - head) * smooth(L.neckZ[0], L.neckZ[1], p.z) * (1 - smooth(L.neckZ[2], L.neckZ[3], p.z)) * (1 - legs);
  const belly = (1 - legs) * (1 - head) * (1 - tail) * smooth(...L.bellyX, p.x);
  const tailLen = Math.hypot(L.tailTip.x - TB.x, L.tailTip.z - TB.z);
  return { tail, head, muzzle, legs, neck, belly, along: along / tailLen, ta };
}

// 자연스러운 털 결 (머리→꼬리, 등→배, 다리는 발끝 쪽, 꼬리는 끝 쪽)
const fv = a => new THREE.Vector3(...a).normalize();
export function flowAt(p, n, out = v3()) {
  const r = regionOf(p), F = B.flow;
  const front = smooth(...B.lm.frontZ, p.z);
  out.set(0, 0, 0)
    .addScaledVector(fv(F.body), Math.max(0, 1 - r.tail - r.head - r.legs))
    .addScaledVector(fv(F.head), r.head)
    .addScaledVector(fv(F.front), r.legs * front)
    .addScaledVector(fv(F.hind), r.legs * (1 - front))
    .addScaledVector(new THREE.Vector3(r.ta.x, 0, r.ta.y), r.tail);
  out.y -= 0.35; // 아래로 처지는 경향
  out.addScaledVector(n, -out.dot(n));
  if (out.lengthSq() < 1e-6) out.set(0, 0, -1).addScaledVector(n, -n.z);
  return out.normalize();
}

// ── 셰이더 ──
const VERT = deform => /* glsl */`
${deform}
attribute vec2 aT;          // (0..1 뿌리→끝, 좌우 -1/1)
attribute vec3 aRoot;
attribute vec3 aNorm;
attribute vec3 aCol;
attribute vec4 aInfo;       // 길이, 굵기, 랜덤, 곱슬
attribute vec4 aState;      // 결 방향 xyz, 엉킴 w (흩날린 털: w = 남아 있는 정도)
attribute vec3 aClump;      // 이웃 털 뭉치 중심까지 (털끝이 모여 '가닥'이 됨)
uniform float uLoose;       // 1이면 빠질 털(속털 뭉치)
uniform float uTime;
uniform vec3 uGravity;
uniform float uWidthScale;
varying vec3 vCol;
varying vec3 vTan;
varying vec3 vN;
varying vec3 vPos;
varying float vT;
varying float vTg;
void main() {
  vec3 n = normalize(aNorm);
  float h = aInfo.z;
  float tg = uLoose > 0.5 ? 1.0 : aState.w;
  float L = aInfo.x * (uLoose > 0.5 ? aState.w : 1.0);
  vec3 d = aState.xyz - n * dot(aState.xyz, n);
  d = dot(d, d) > 1e-6 ? normalize(d) : normalize(cross(n, vec3(0.31, 0.9, 0.2)));
  vec3 b = normalize(cross(n, d));
  // 엉킨 털은 제멋대로 비틀림
  float tw = (h - 0.5) * 0.7 * tg;
  d = normalize(d * cos(tw) + b * sin(tw));
  b = normalize(cross(n, d));
  // 뿌리 각도: 정리된 털은 눕고, 엉킨 털은 섬
  float a0 = mix(1.12, 0.45, tg) + (fract(h * 13.7) - 0.5) * 0.35;
  float a1 = mix(1.5, 1.05, tg);
  float curl = aInfo.w * (0.25 + tg);
  int steps = int(aT.x * float(${SEG}) + 0.5);
  vec3 p = aRoot;
  vec3 tan = n;
  float ds = L / float(${SEG});
  for (int i = 0; i < ${SEG}; i++) {
    float u = (float(i) + 0.5) / float(${SEG});
    float a = mix(a0, a1, u);
    float wob = sin(u * 5.0 + h * 40.0) * curl;
    vec3 dd = normalize(d + b * wob + n * sin(u * 7.0 + h * 17.0) * curl * 0.5);
    tan = normalize(n * cos(a) + dd * sin(a) + uGravity * u * u);
    if (i < steps) p += tan * ds;
  }
  // 털끝을 뭉치 중심 쪽으로: 엉킬수록 굵은 뭉치
  float cl = mix(0.5, 0.9, tg) * aT.x * aT.x;
  p += aClump * cl;
  if (steps == 0) {
    float a = a0;
    tan = normalize(n * cos(a) + d * sin(a));
  }
  vec3 q = deformDog(p);
  vec3 q2 = deformDog(p + tan * 0.004);
  vec3 T = normalize(q2 - q);
  q.y = max(q.y, 0.0015);
  vec4 wp = modelMatrix * vec4(q, 1.0);
  vec3 V = normalize(cameraPosition - wp.xyz);
  vec3 side = cross(normalize(mat3(modelMatrix) * T), V);
  side = dot(side, side) > 1e-8 ? normalize(side) : b;
  float w = aInfo.y * uWidthScale * (1.0 - aT.x * 0.85);
  wp.xyz += side * aT.y * w * 0.5;
  vPos = wp.xyz;
  mat3 nm = mat3(modelMatrix);
  vTan = normalize(nm * T);
  vN = normalize(nm * (deformDog(aRoot + n * 0.01) - deformDog(aRoot)));
  vCol = aCol;
  vT = aT.x;
  vTg = tg;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */`
uniform vec3 uKeyDir;
uniform vec3 uKeyCol;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uFillDir;
uniform vec3 uFillCol;
uniform float uLoose;
varying vec3 vCol;
varying vec3 vTan;
varying vec3 vN;
varying vec3 vPos;
varying float vT;
varying float vTg;
float strandSpec(vec3 T, vec3 H, float e) { float th = dot(T, H); return pow(sqrt(max(0.0, 1.0 - th * th)), e); }
void main() {
  vec3 T = normalize(vTan);
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vPos);
  vec3 L = normalize(uKeyDir);
  float ndl = clamp(dot(N, L) * 0.55 + 0.45, 0.0, 1.0);
  float tl = dot(T, L);
  float kd = sqrt(max(0.0, 1.0 - tl * tl));
  // 뿌리 쪽은 그늘 (털 사이 그림자)
  float occ = mix(0.55, 1.0, smoothstep(0.0, 0.85, vT));
  vec3 base = vCol * mix(0.85, 1.05, vT) * mix(0.93, 1.0 + vT * 0.16, vTg); // 엉킨 털끝은 푸석하게 밝고, 정리된 털은 깊은 금색
  vec3 hemi = mix(uGround, uSky, N.y * 0.5 + 0.5);
  vec3 col = base * (uKeyCol * mix(ndl, kd * ndl, 0.45) + hemi + uFillCol * clamp(dot(N, normalize(uFillDir)) * 0.5 + 0.5, 0.0, 1.0)) * occ;
  // 두 겹 반사: 하얀 윤기 + 털색 윤기 (Marschner 흉내)
  vec3 H = normalize(L + V);
  float s1 = strandSpec(normalize(T + N * 0.1), H, 60.0);
  float s2 = strandSpec(normalize(T - N * 0.14), H, 22.0);
  float shine = mix(1.0, 0.35, vTg);
  col += uKeyCol * (s1 * 0.14 + s2 * 0.3 * base) * ndl * shine * smoothstep(0.1, 0.6, vT);
  // 털끝은 가늘게 사라지게 (부드러운 느낌, MSAA alpha-to-coverage)
  gl_FragColor = vec4(col, 1.0 - smoothstep(0.55, 1.0, vT) * 0.85);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function furMaterial(uniforms, loose = false, deform = deformGLSL()) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uLoose: { value: loose ? 1 : 0 }, uWidthScale: { value: 1 } },
    vertexShader: VERT(deform), fragmentShader: FRAG,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
  });
}

function strandGeometry(count) {
  const g = new THREE.InstancedBufferGeometry();
  const t = [], idx = [];
  for (let i = 0; i <= SEG; i++) { t.push(i / SEG, -1, i / SEG, 1); }
  for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 2));
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((SEG + 1) * 2 * 3), 3));
  g.setIndex(idx);
  g.instanceCount = count;
  return g;
}

// 표면에서 면적 비례로 점 뽑기
export class SurfaceSampler {
  constructor(geometry) {
    this.pos = geometry.attributes.position.array;
    this.nor = geometry.attributes.normal.array;
    this.uv = geometry.attributes.uv.array;
    this.index = geometry.index.array;
    const triCount = this.index.length / 3;
    this.cdf = new Float32Array(triCount);
    const a = v3(), b = v3(), c = v3();
    let sum = 0;
    for (let t = 0; t < triCount; t++) {
      a.fromArray(this.pos, this.index[t * 3] * 3); b.fromArray(this.pos, this.index[t * 3 + 1] * 3); c.fromArray(this.pos, this.index[t * 3 + 2] * 3);
      sum += b.sub(a).cross(c.sub(a)).length() * 0.5;
      this.cdf[t] = sum;
    }
    this.area = sum;
  }
  sample(rng, out) {
    const r = rng() * this.area;
    let lo = 0, hi = this.cdf.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.cdf[m] < r) lo = m + 1; else hi = m; }
    let u = rng(), v = rng();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v;
    const i0 = this.index[lo * 3], i1 = this.index[lo * 3 + 1], i2 = this.index[lo * 3 + 2];
    for (let k = 0; k < 3; k++) {
      out.p[k] = this.pos[i0 * 3 + k] * w + this.pos[i1 * 3 + k] * u + this.pos[i2 * 3 + k] * v;
      out.n[k] = this.nor[i0 * 3 + k] * w + this.nor[i1 * 3 + k] * u + this.nor[i2 * 3 + k] * v;
    }
    for (let k = 0; k < 2; k++) out.uv[k] = this.uv[i0 * 2 + k] * w + this.uv[i1 * 2 + k] * u + this.uv[i2 * 2 + k] * v;
    return out;
  }
}

export function mulberry(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function morton(x, y, z) {
  const spread = v => { v &= 0x3ff; v = (v | (v << 16)) & 0x030000FF; v = (v | (v << 8)) & 0x0300F00F; v = (v | (v << 4)) & 0x030C30C3; v = (v | (v << 2)) & 0x09249249; return v; };
  return (spread(x) | (spread(y) << 1) | (spread(z) << 2)) >>> 0;
}

// ── 몸 털 ──
export class Coat {
  constructor({ sampler, sample, count, uniforms, loose = false, seed = 7 }) {
    this.loose = loose;
    const rng = mulberry(seed);
    const s = { p: [0, 0, 0], n: [0, 0, 0], uv: [0, 0] };
    const P = v3(), N = v3(), F = v3();
    const roots = [], norms = [], cols = [], infos = [], flows = [], states = [], weights = [];
    let tries = 0;
    while (roots.length / 3 < count && tries < count * 8) {
      tries++;
      sampler.sample(rng, s);
      P.fromArray(s.p); N.fromArray(s.n).normalize();
      if (P.y < 0.012 || (N.y < -0.55 && P.y < 0.06)) continue; // 바닥에 닿은 아랫면
      let [r, g, b] = sample(s.uv[0], s.uv[1]);
      // 감은 눈꺼풀 위에도 짧은 털 (스캔은 눈을 뜬 사진이라 어두움)
      const lidK = B.eye ? 1 - smooth(0.012, 0.024, P.distanceTo(B.eye)) : 0;
      if (lidK > 0) { r += (0.78 - r) * lidK; g += (0.66 - g) * lidK; b += (0.5 - b) * lidK; }
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      const reg = regionOf(P);
      // 눈 · 코 · 발바닥: 보리는 어두운 곳 전부, 다른 아이들은 털이 검을 수 있어서 얼굴만
      if (B.tone === 'golden' ? lum < 0.24 + reg.head * 0.1 : lum < 0.16 * reg.head) continue;
      // 얼굴: 진짜 강아지처럼 털이 짧고 듬성 → 스캔한 얼굴(사진)이 비쳐 보이게
      if (!loose && rng() < reg.head * (0.35 + reg.muzzle * 0.45)) continue;
      [r, g, b] = strandColor(P, [r, g, b], rng() - 0.5, reg.head);
      // 빠질 털: 엉덩이·옆구리·목에 뭉쳐 있음
      const clump = fbm(P.x * 9 + 3, P.y * 9, P.z * 9);
      if (loose) {
        if (N.y < -0.1 || P.y < 0.04 || N.x > 0.45) continue; // 빗이 닿는 곳에만
        const zone = (1 - reg.head) * (1 - reg.legs * 0.8) * (1 - reg.belly * 0.6);
        if (rng() > zone * smooth(0.48, 0.66, clump)) continue;
      }
      // 부위별 털 길이
      const H = B.hair;
      let len = H.body * (1 - reg.belly * (1 - H.belly));
      len = len * (1 - reg.legs) + H.legs * reg.legs * (1 + smooth(-0.15, -0.05, P.x));
      len = len * (1 - reg.head) + (H.head * (1 - reg.muzzle) + H.muzzle * reg.muzzle) * reg.head;
      len += H.neck * reg.neck; // 목둘레 갈기
      len = len * (1 - reg.tail) + H.tail * reg.tail * (1 - smooth(0.7, 1.1, reg.along) * 0.4);
      len *= (0.8 + rng() * 0.4) * (1 - reg.head * 0.35);
      if (loose) len *= 1.25;
      const width = (loose ? 0.0007 : 0.0008) * (0.75 + rng() * 0.5) * (0.6 + 0.4 * smooth(0.006, 0.03, len));
      // 색: 스캔 텍스처 + 가닥마다 약간씩 다르게 (속털은 밝은 크림색)
      const vary = 0.72 + rng() * 0.36;
      if (loose) { const u = undercoatColor(rng()), k = 0.6; r += (u[0] - r) * k; g += (u[1] - g) * k; b += (u[2] - b) * k; }
      cols.push(s2l(clamp(r * vary, 0, 1)), s2l(clamp(g * vary, 0, 1)), s2l(clamp(b * vary * 0.97, 0, 1)));
      roots.push(P.x, P.y, P.z);
      norms.push(N.x, N.y, N.z);
      infos.push(len, width, rng(), loose ? 0.9 : 0.25 + reg.tail * 0.3);
      flowAt(P, N, F);
      flows.push(F.x, F.y, F.z);
      weights.push(len * (1 - reg.head) * (N.y > -0.2 && N.x < 0.45 ? 1 : 0.1)); // 카메라에서 닿기 어려운 등 · 바닥 쪽은 조금만
      states.push(0, 0, 0, loose ? 1 : 0);
    }
    this.count = roots.length / 3;

    // 가까운 털끼리 번호가 붙도록 정렬 → 빗질로 바뀐 부분만 GPU로 보냄
    const bb = new THREE.Box3().setFromArray(roots);
    const size = bb.getSize(v3());
    const keys = new Uint32Array(this.count), order = new Uint32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      order[i] = i;
      keys[i] = morton(((roots[i * 3] - bb.min.x) / size.x * 1023) | 0, ((roots[i * 3 + 1] - bb.min.y) / size.y * 1023) | 0, ((roots[i * 3 + 2] - bb.min.z) / size.z * 1023) | 0);
    }
    // 4단계 밀도: 가닥마다 단계를 무작위로 정하고 단계 → 위치 순으로 정렬
    // → 앞 단계만 그리면 듬성듬성하지만 고르게 덮임 (느린 기기용)
    const TIERS = 4, tier = new Uint8Array(this.count);
    for (let i = 0; i < this.count; i++) tier[i] = Math.floor(rng() * TIERS);
    order.sort((a, b) => (tier[a] - tier[b]) || (keys[a] - keys[b]));
    this.tierEnd = [];
    for (let k = 0, i = 0; k < TIERS; k++) { while (i < this.count && tier[order[i]] <= k) i++; this.tierEnd.push(i); }
    this.tierOf = i => { let k = 0; while (i >= this.tierEnd[k]) k++; return k; };
    this.dirty = this.tierEnd.map(() => [Infinity, -1]);
    const re = (src, k) => { const out = new Float32Array(this.count * k); for (let i = 0; i < this.count; i++) for (let j = 0; j < k; j++) out[i * k + j] = src[order[i] * k + j]; return out; };
    this.root = re(roots, 3); this.norm = re(norms, 3); this.col = re(cols, 3);
    this.info = re(infos, 4); this.flow = re(flows, 3); this.state = re(states, 4); this.weight = re(weights, 1);

    // 털 뭉치: 7mm 격자마다 중심 하나, 같은 칸 털끝이 그쪽으로 모임
    this.clump = new Float32Array(this.count * 3);
    {
      const CS = loose ? 0.012 : 0.0065;
      const centers = new Map();
      for (let i = 0; i < this.count; i++) {
        const x = this.root[i * 3], y = this.root[i * 3 + 1], z = this.root[i * 3 + 2];
        const k = `${Math.floor(x / CS)},${Math.floor(y / CS)},${Math.floor(z / CS)}`;
        let c = centers.get(k);
        if (!c) centers.set(k, c = [x, y, z]); // 칸에 처음 온 털이 중심
        let dx = c[0] - x, dy = c[1] - y, dz = c[2] - z;
        const nx = this.norm[i * 3], ny = this.norm[i * 3 + 1], nz = this.norm[i * 3 + 2];
        const dn = dx * nx + dy * ny + dz * nz;
        this.clump[i * 3] = dx - nx * dn; this.clump[i * 3 + 1] = dy - ny * dn; this.clump[i * 3 + 2] = dz - nz * dn;
      }
    }
    const geo = strandGeometry(this.count);
    geo.setAttribute('aClump', new THREE.InstancedBufferAttribute(this.clump, 3));
    geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(this.root, 3));
    geo.setAttribute('aNorm', new THREE.InstancedBufferAttribute(this.norm, 3));
    geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(this.col, 3));
    geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(this.info, 4));
    this.stateAttr = new THREE.InstancedBufferAttribute(this.state, 4);
    this.stateAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aState', this.stateAttr);
    this.mesh = new THREE.Mesh(geo, furMaterial(uniforms, loose));
    this.geo = geo;
    this.mesh.frustumCulled = false;

    // 격자: 빗 주변 털을 빨리 찾기
    this.cell = 0.03;
    this.grid = new Map();
    for (let i = 0; i < this.count; i++) {
      const k = this.key(this.root[i * 3], this.root[i * 3 + 1], this.root[i * 3 + 2]);
      let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(i);
    }
    this.totalWeight = this.weight.reduce((a, b) => a + b, 0);
      }

  key(x, y, z) { return (Math.floor(x / this.cell) + 512) * 1048576 + (Math.floor(y / this.cell) + 512) * 1024 + (Math.floor(z / this.cell) + 512); }

  forNear(c, r, fn) {
    const cs = this.cell, r2 = r * r;
    const x0 = Math.floor((c.x - r) / cs), x1 = Math.floor((c.x + r) / cs);
    const y0 = Math.floor((c.y - r) / cs), y1 = Math.floor((c.y + r) / cs);
    const z0 = Math.floor((c.z - r) / cs), z1 = Math.floor((c.z + r) / cs);
    const R = this.root;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const a = this.grid.get((x + 512) * 1048576 + (y + 512) * 1024 + (z + 512));
      if (!a) continue;
      for (const i of a) {
        const dx = R[i * 3] - c.x, dy = R[i * 3 + 1] - c.y, dz = R[i * 3 + 2] - c.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < r2) fn(i, Math.sqrt(d2) / r);
      }
    }
  }

  markDirty(i) {
    const d = this.dirty[this.tierOf(i)];
    if (i < d[0]) d[0] = i; if (i > d[1]) d[1] = i;
  }

  flush() {
    if (!this.dirty.some(d => d[1] >= 0)) return;
    const a = this.stateAttr;
    a.clearUpdateRanges();
    for (const d of this.dirty) if (d[1] >= 0) { a.addUpdateRange(d[0] * 4, (d[1] - d[0] + 1) * 4); d[0] = Infinity; d[1] = -1; }
    a.needsUpdate = true;
  }

  // 밀도 단계 (1~4): 줄이면 가닥을 굵게 해서 빈 곳을 메움
  setDensity(k) {
    this.mesh.geometry.instanceCount = this.tierEnd[k - 1];
    this.mesh.material.uniforms.uWidthScale.value = Math.sqrt(4 / k);
  }

  // 처음 상태: 결이 제멋대로 (뭉치고, 가마가 생기고, 뻗침)
  messUp(seed = 1) {
    const rng = mulberry(seed * 977 + 3);
    const n = v3(), f = v3(), b = v3();
    let sum = 0;
    for (let i = 0; i < this.count; i++) {
      const x = this.root[i * 3], y = this.root[i * 3 + 1], z = this.root[i * 3 + 2];
      n.fromArray(this.norm, i * 3); f.fromArray(this.flow, i * 3);
      b.crossVectors(n, f);
      const reg = regionOf({ x, y, z });
      // 얼굴 털은 늘 결대로 누워 있음 (얼굴이 부스스하면 인형 같아 보여서)
      const ang = ((fbm(x * 12 + seed, y * 12, z * 12) - 0.5) * 4.5 + (fbm(x * 45, y * 45 + seed, z * 45) - 0.5) * 2.2 + (rng() - 0.5) * 0.35) * (1 - reg.head);
      const d = f.clone().multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang));
      // 짧은 털(얼굴·다리)은 덜 엉킴
      const short = Math.max(reg.head, reg.legs * 0.8);
      const tg = this.loose ? 1 : clamp((0.62 + fbm(x * 6, y * 6 + seed, z * 6) * 0.6) * (1 - short * 0.55) * (1 - reg.head), 0, 1);
      this.state[i * 4] = d.x; this.state[i * 4 + 1] = d.y; this.state[i * 4 + 2] = d.z; this.state[i * 4 + 3] = tg;
      sum += this.weight[i] * tg;
    }
    this.tangleSum = sum;
    this.stateAttr.clearUpdateRanges();
    this.stateAttr.needsUpdate = true;
  }

  get groomed() { return 1 - this.tangleSum / this.totalWeight; }

  // 빗질 한 번 (이번 프레임에 움직인 만큼)
  // stroke: 월드 방향(단위), amount: 움직인 거리 기반 세기
  brush(center, stroke, radius, amount) {
    const n = v3(), f = v3(), v = v3(), d = v3();
    let res = 0, cnt = 0, along = 0, gain = 0;
    const S = this.state;
    this.forNear(center, radius, (i, t) => {
      const w = (1 - t * t) * (1 - t * t) * amount;
      n.fromArray(this.norm, i * 3);
      v.copy(stroke).addScaledVector(n, -stroke.dot(n));
      if (v.lengthSq() < 1e-8) return;
      v.normalize();
      f.fromArray(this.flow, i * 3);
      const al = v.dot(f);
      const tg = S[i * 4 + 3];
      res += tg; cnt++; along += al;
      d.fromArray(S, i * 4).lerp(v, clamp(w * 1.6, 0, 1));
      S[i * 4] = d.x; S[i * 4 + 1] = d.y; S[i * 4 + 2] = d.z;
      let nt;
      if (al > -0.25) nt = tg - w * (0.35 + 0.65 * Math.max(0, al)) * 0.9;  // 결 따라: 정리
      else nt = tg + w * 0.5 * (-al);                                       // 거꾸로: 털이 일어섬
      nt = clamp(nt, 0, 1);
      S[i * 4 + 3] = nt;
      gain += (tg - nt) * this.weight[i];
      this.markDirty(i);
    });
    this.tangleSum -= gain;
    return { tangle: cnt ? res / cnt : 0, along: cnt ? along / cnt : 0, count: cnt, gain };
  }

  // 빠질 털 뽑기: 남은 정도를 줄이고 뽑힌 양(가닥 수) 반환
  pluck(center, stroke, radius, amount, onPluck) {
    let got = 0;
    const S = this.state;
    this.forNear(center, radius, (i, t) => {
      if (S[i * 4 + 3] <= 0) return;
      const w = (1 - t) * amount;
      if (Math.random() < w * 2.5) {
        S[i * 4 + 3] = Math.max(0, S[i * 4 + 3] - (0.5 + Math.random() * 0.6));
        if (S[i * 4 + 3] <= 0.05) { S[i * 4 + 3] = 0; got++; if (onPluck) onPluck(i); }
        this.markDirty(i);
      } else {
        // 빗 쪽으로 끌려감
        S[i * 4] += stroke.x * w * 2; S[i * 4 + 1] += stroke.y * w * 2; S[i * 4 + 2] += stroke.z * w * 2;
        this.markDirty(i);
      }
    });
    return got;
  }

  dispose() { this.geo.dispose(); this.mesh.material.dispose(); this.grid.clear(); }

  remaining() { let c = 0; for (let i = 0; i < this.count; i++) if (this.state[i * 4 + 3] > 0) c++; return c; }
}
