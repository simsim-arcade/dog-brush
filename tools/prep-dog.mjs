// 스캔 강아지 GLB 정리: 바닥(땅) 잘라 내고, 강아지 덩어리만 남기고, 방향·크기 맞춰 새 GLB로 저장
// node tools/prep-dog.mjs in.glb out.glb '{"info":true}'   ← 먼저 정보 보기
// 옵션: center:[x,z] 강아지 대략 위치(원래 좌표), radius, cut(바닥 위 몇 m부터 남길지), yaw(라디안), flipX, scale, flipUp
import fs from 'fs';
const [inp, out, optStr = '{}'] = process.argv.slice(2);
const opt = JSON.parse(optStr);
const b = fs.readFileSync(inp);
const jlen = b.readUInt32LE(12); const j = JSON.parse(b.slice(20, 20 + jlen)); const bin0 = 20 + jlen + 8;
const binLen = b.readUInt32LE(20 + jlen);
const BIN = b.subarray(bin0, bin0 + binLen);
const acc = i => {
  const a = j.accessors[i], bv = j.bufferViews[a.bufferView];
  const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
  const stride = bv.byteStride || n * T.BYTES_PER_ELEMENT;
  const outA = new (a.componentType === 5126 ? Float32Array : Uint32Array)(a.count * n);
  const dv = new DataView(BIN.buffer, BIN.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0));
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
    const o = k * stride + c * T.BYTES_PER_ELEMENT;
    outA[k * n + c] = a.componentType === 5126 ? dv.getFloat32(o, true) : a.componentType === 5125 ? dv.getUint32(o, true) : a.componentType === 5123 ? dv.getUint16(o, true) : dv.getUint8(o);
  }
  return outA;
};
// 4x4 (열 우선)
const mul = (a, c) => { const r = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) for (let m = 0; m < 4; m++) r[k * 4 + i] += a[m * 4 + i] * c[k * 4 + m]; return r; };
const trs = n => {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
};
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const P = [], N = [], UV = [], IDX = [];
let texImage = null;
const walk = (ni, M) => {
  const n = j.nodes[ni]; const W = mul(M, trs(n));
  if (n.mesh !== undefined) for (const pr of j.meshes[n.mesh].primitives) {
    const mat = j.materials[pr.material];
    const ti = mat?.pbrMetallicRoughness?.baseColorTexture?.index;
    const imgI = ti !== undefined ? j.textures[ti].source : null;
    if (opt.material !== undefined && pr.material !== opt.material) continue;
    if (texImage === null && imgI !== null) texImage = imgI;
    const pos = acc(pr.attributes.POSITION), nor = acc(pr.attributes.NORMAL), uv = acc(pr.attributes.TEXCOORD_0);
    const base = P.length / 3;
    for (let k = 0; k < pos.length / 3; k++) {
      const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
      P.push(W[0] * x + W[4] * y + W[8] * z + W[12], W[1] * x + W[5] * y + W[9] * z + W[13], W[2] * x + W[6] * y + W[10] * z + W[14]);
      const a = nor[k * 3], bb = nor[k * 3 + 1], c = nor[k * 3 + 2];
      let nx = W[0] * a + W[4] * bb + W[8] * c, ny = W[1] * a + W[5] * bb + W[9] * c, nz = W[2] * a + W[6] * bb + W[10] * c;
      const l = Math.hypot(nx, ny, nz) || 1; N.push(nx / l, ny / l, nz / l);
      UV.push(uv[k * 2], uv[k * 2 + 1]);
    }
    const id = pr.indices !== undefined ? acc(pr.indices) : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
    for (const v of id) IDX.push(v + base);
  }
  for (const c of n.children || []) walk(c, W);
};
for (const r of j.scenes[j.scene || 0].nodes) walk(r, I);
const nv = P.length / 3;
if (opt.flipUp) for (let i = 0; i < nv; i++) { const y = P[i * 3 + 1], z = P[i * 3 + 2]; P[i * 3 + 1] = -z; P[i * 3 + 2] = y; const ny = N[i * 3 + 1], nz = N[i * 3 + 2]; N[i * 3 + 1] = -nz; N[i * 3 + 2] = ny; }
let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
for (let i = 0; i < nv; i++) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], P[i * 3 + c]); mx[c] = Math.max(mx[c], P[i * 3 + c]); }
console.log('verts', nv, 'tris', IDX.length / 3, 'min', mn.map(v => +v.toFixed(3)), 'max', mx.map(v => +v.toFixed(3)));

// 바닥 평면: 강아지에서 먼 점들로 최소제곱 (y = ax + bz + c)
const cx = opt.center ? opt.center[0] : (mn[0] + mx[0]) / 2, cz = opt.center ? opt.center[1] : (mn[2] + mx[2]) / 2;
const R = opt.radius || 0.7;
let S = [0, 0, 0, 0, 0, 0, 0, 0, 0], cnt = 0;
// 정규방정식
let sxx = 0, sxz = 0, sx = 0, szz = 0, sz = 0, s1 = 0, sxy = 0, szy = 0, sy = 0;
for (let i = 0; i < nv; i++) {
  const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
  if (Math.hypot(x - cx, z - cz) < R) continue;
  if (N[i * 3 + 1] < 0.7) continue;
  sxx += x * x; sxz += x * z; sx += x; szz += z * z; sz += z; s1++; sxy += x * y; szy += z * y; sy += y;
}
const solve3 = (A, v) => { // 크래머
  const d = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
  const D = d(A); return [0, 1, 2].map(k => { const m = A.slice(); for (let r = 0; r < 3; r++) m[r * 3 + k] = v[r]; return d(m) / D; });
};
let plane = [0, 0, mn[1]];
if (s1 > 50) plane = solve3([sxx, sxz, sx, sxz, szz, sz, sx, sz, s1], [sxy, szy, sy]);
console.log('ground pts', s1, 'plane y = %sx + %sz + %s', ...plane.map(v => v.toFixed(4)));
const h = i => P[i * 3 + 1] - (plane[0] * P[i * 3] + plane[1] * P[i * 3 + 2] + plane[2]);
if (opt.info) {
  // 강아지 쪽 높이 분포
  let hm = 0; for (let i = 0; i < nv; i++) if (Math.hypot(P[i * 3] - cx, P[i * 3 + 2] - cz) < R) hm = Math.max(hm, h(i));
  console.log('max height near center', hm.toFixed(3));
  process.exit(0);
}
// 바닥 위 cut 이상인 삼각형만
const cut = opt.cut ?? 0.012;
const keepTri = [];
for (let t = 0; t < IDX.length; t += 3) {
  const a = IDX[t], c = IDX[t + 1], d = IDX[t + 2];
  if (h(a) > cut && h(c) > cut && h(d) > cut) keepTri.push(t);
}
// 연결 덩어리 (정점 공유) → 중심에 가장 가까운 큰 덩어리
const parent = new Int32Array(nv).map((_, i) => i);
const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
// 같은 위치 정점도 합침 (스캔 UV 이음새)
const key = i => `${Math.round(P[i * 3] * 2000)},${Math.round(P[i * 3 + 1] * 2000)},${Math.round(P[i * 3 + 2] * 2000)}`;
const seen = new Map();
for (let i = 0; i < nv; i++) { const k = key(i); if (seen.has(k)) parent[find(i)] = find(seen.get(k)); else seen.set(k, i); }
for (const t of keepTri) { parent[find(IDX[t])] = find(IDX[t + 1]); parent[find(IDX[t + 1])] = find(IDX[t + 2]); }
const comp = new Map();
for (const t of keepTri) { const r = find(IDX[t]); const c = comp.get(r) || { n: 0, sx: 0, sz: 0 }; c.n++; c.sx += P[IDX[t] * 3]; c.sz += P[IDX[t] * 3 + 2]; comp.set(r, c); }
let best = null, bestScore = -1;
for (const [r, c] of comp) { const d = Math.hypot(c.sx / c.n - cx, c.sz / c.n - cz); const score = d < R ? c.n : 0; if (score > bestScore) { bestScore = score; best = r; } }
const tris = keepTri.filter(t => find(IDX[t]) === best || (opt.keepNear && Math.hypot(P[IDX[t] * 3] - cx, P[IDX[t] * 3 + 2] - cz) < (opt.keepNear)));
console.log('components', comp.size, 'kept tris', tris.length);
// 새 정점 목록
const remap = new Map(); const nP = [], nN = [], nUV = [], nI = [];
const yaw = opt.yaw || 0, cs = Math.cos(yaw), sn = Math.sin(yaw), sc = opt.scale || 1;
// 평면 기울기 보정: 법선 (−a, 1, −b) 를 위로 돌림 (작은 각도라 근사: 높이 = h)
for (const t of tris) for (let k = 0; k < 3; k++) {
  const v = IDX[t + k];
  if (!remap.has(v)) {
    remap.set(v, nP.length / 3);
    let x = P[v * 3] - cx, z = P[v * 3 + 2] - cz, y = h(v);
    let X = x * cs - z * sn, Z = x * sn + z * cs;
    if (opt.flipX) X = -X;
    nP.push(X * sc, y * sc, Z * sc);
    let nx = N[v * 3], nz = N[v * 3 + 2];
    let NX = nx * cs - nz * sn, NZ = nx * sn + nz * cs; if (opt.flipX) NX = -NX;
    nN.push(NX, N[v * 3 + 1], NZ);
    nUV.push(UV[v * 2], UV[v * 2 + 1]);
  }
  nI.push(remap.get(v));
}
if (opt.flipX) for (let i = 0; i < nI.length; i += 3) { const t = nI[i + 1]; nI[i + 1] = nI[i + 2]; nI[i + 2] = t; }
// 바닥을 y=0 으로, recenter:[x,z] 이면 바운딩 박스 가운데를 그 자리로
let ymin = 1e9, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
for (let i = 0; i < nP.length; i += 3) { ymin = Math.min(ymin, nP[i + 1]); x0 = Math.min(x0, nP[i]); x1 = Math.max(x1, nP[i]); z0 = Math.min(z0, nP[i + 2]); z1 = Math.max(z1, nP[i + 2]); }
const dx = opt.recenter ? opt.recenter[0] - (x0 + x1) / 2 : 0, dz = opt.recenter ? opt.recenter[1] - (z0 + z1) / 2 : 0;
for (let i = 0; i < nP.length; i += 3) { nP[i] += dx; nP[i + 1] -= ymin; nP[i + 2] += dz; }
let bmn = [1e9, 1e9, 1e9], bmx = [-1e9, -1e9, -1e9];
for (let i = 0; i < nP.length / 3; i++) for (let c = 0; c < 3; c++) { bmn[c] = Math.min(bmn[c], nP[i * 3 + c]); bmx[c] = Math.max(bmx[c], nP[i * 3 + c]); }
console.log('out verts', nP.length / 3, 'bbox', bmn.map(v => +v.toFixed(3)), bmx.map(v => +v.toFixed(3)));
// 텍스처
const img = j.images[texImage]; const ibv = j.bufferViews[img.bufferView];
const imgBuf = BIN.subarray(ibv.byteOffset || 0, (ibv.byteOffset || 0) + ibv.byteLength);
// GLB 쓰기
const f32 = a => Buffer.from(new Float32Array(a).buffer), u32 = a => Buffer.from(new Uint32Array(a).buffer);
const parts = [f32(nP), f32(nN), f32(nUV), u32(nI), imgBuf];
const views = []; let off = 0; const chunks = [];
for (const p of parts) { views.push({ buffer: 0, byteOffset: off, byteLength: p.length }); chunks.push(p); const pad = (4 - p.length % 4) % 4; if (pad) chunks.push(Buffer.alloc(pad)); off += p.length + pad; }
views[0].target = views[1].target = views[2].target = 34962; views[3].target = 34963;
const binOut = Buffer.concat(chunks);
const gl = {
  asset: { version: '2.0', generator: 'prep-dog' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'dog' }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
  materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }],
  textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987 }],
  images: [{ bufferView: 4, mimeType: img.mimeType || 'image/jpeg' }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: nP.length / 3, type: 'VEC3', min: bmn, max: bmx },
    { bufferView: 1, componentType: 5126, count: nN.length / 3, type: 'VEC3' },
    { bufferView: 2, componentType: 5126, count: nUV.length / 2, type: 'VEC2' },
    { bufferView: 3, componentType: 5125, count: nI.length, type: 'SCALAR' },
  ],
  bufferViews: views, buffers: [{ byteLength: binOut.length }],
};
let js = Buffer.from(JSON.stringify(gl)); const jp = (4 - js.length % 4) % 4; js = Buffer.concat([js, Buffer.alloc(jp, 0x20)]);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + binOut.length, 8);
const ch = (len, type) => { const c = Buffer.alloc(8); c.writeUInt32LE(len, 0); c.writeUInt32LE(type, 4); return c; };
fs.writeFileSync(out, Buffer.concat([head, ch(js.length, 0x4E4F534A), js, ch(binOut.length, 0x004E4942), binOut]));
console.log('wrote', out, (fs.statSync(out).size / 1024 | 0) + 'KB');
