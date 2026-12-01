// 강아지: 실제 강아지를 3D 스캔한 모델 3종 + 코드로 만든 움직임
// 좌표(모든 견종 공통으로 맞춰 둠): 머리 +Z, 꼬리 -Z, 등 +X, 배·다리 -X, 바닥 y=0
// 스캔 원본은 tools/prep-dog.mjs 로 바닥을 잘라 내고 방향을 맞춤
import * as THREE from 'three';
import { loadGLTF } from './assets.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 견종마다: 몸 부위 위치(변형·털 길이·결 계산용), 털 길이, 털색 처리
export const BREEDS = {
  bori: {
    file: 'assets/dog/bori.glb', tone: 'golden', emoji: '🦮',
    lm: {
      tailBase: V(0.115, 0.07, -0.575), tailTip: V(-0.24, 0.02, -0.83), tailWidth: 0.06, tailGate: -0.56,
      hip: V(-0.02, 0.09, -0.40), kick: { x: [-0.04, -0.12], z: [-0.62, -0.52, -0.22, -0.14] },
      neck: V(0.12, 0.08, 0.12), head: { z: [0.1, 0.18], x: [-0.07, 0.0] }, muzzle: [0.29, 0.34],
      ear: V(0.21, 0.13, 0.22), chest: V(-0.02, 0.12, 0.02), belly: V(-0.03, 0.12, -0.18),
      rib: { z: [-0.46, -0.28, -0.02, 0.12], x: [-0.06, 0.06] },
      legsX: [-0.04, -0.1], frontZ: [-0.12, 0.0], neckZ: [-0.04, 0.06, 0.12, 0.18], bellyX: [0.04, -0.03],
    },
    flow: { body: [-0.5, 0, -1], head: [0.25, 0, -1], front: [-0.48, 0, 0.88], hind: [-0.95, 0, 0.3] },
    hair: { body: 0.03, legs: 0.013, head: 0.013, muzzle: 0.006, tail: 0.048, neck: 0.012, belly: 0.7 },
    undercoat: [0.93, 0.84, 0.7], pile: [0.72, 0.28], pilePos: [-0.27, -0.6], goal: 0.74,
    nose: [0.06, 0.39], eye: V(0.14, 0.088, 0.34), // 스캔에선 눈을 뜨고 있어서 감은 눈으로 그림
  },
  janggun: {
    file: 'assets/dog/shepherd.glb', tone: 'scan', emoji: '🐕‍🦺',
    lm: {
      tailBase: V(0.18, 0.06, -0.68), tailTip: V(0.12, 0.03, -0.86), tailWidth: 0.045, tailGate: -0.66,
      hip: V(0.08, 0.09, -0.58), kick: { x: [0.04, -0.03], z: [-0.56, -0.64, 2, 3] },
      neck: V(0.1, 0.09, 0.2), head: { z: [0.17, 0.26], x: [-0.25, -0.15] }, muzzle: [0.36, 0.41],
      ear: V(0.14, 0.15, 0.38), chest: V(-0.05, 0.1, -0.05), belly: V(0.0, 0.1, -0.3),
      rib: { z: [-0.5, -0.36, 0.0, 0.1], x: [-0.04, 0.06] },
      legsX: [-0.02, -0.08], frontZ: [-0.35, -0.25], neckZ: [0.0, 0.1, 0.18, 0.26], bellyX: [0.06, -0.02],
    },
    flow: { body: [-0.5, 0, -1], head: [0.1, 0, -1], front: [-0.95, 0, 0.15], hind: [-0.4, 0, -0.9] },
    hair: { body: 0.03, legs: 0.012, head: 0.011, muzzle: 0.006, tail: 0.05, neck: 0.016, belly: 0.75 },
    undercoat: [0.8, 0.7, 0.56], pile: [0.55, 0.4], pilePos: [-0.25, 0.25], goal: 0.6, nose: [-0.05, 0.4], // 몸이 크고 닿기 어려운 곳이 많아서 조금 너그럽게
  },
  nurungji: {
    file: 'assets/dog/tan.glb', tone: 'scan', emoji: '🐕',
    lm: {
      tailBase: V(0.17, 0.06, -0.54), tailTip: V(0.03, 0.03, -0.69), tailWidth: 0.045, tailGate: -0.5,
      hip: V(0.08, 0.08, -0.44), kick: { x: [0.0, -0.07], z: [-0.66, -0.6, -0.32, -0.26] },
      neck: V(0.14, 0.07, 0.08), head: { z: [0.06, 0.13], x: [-0.1, -0.03] }, muzzle: [0.24, 0.28],
      ear: V(0.25, 0.12, 0.21), chest: V(0.0, 0.09, -0.08), belly: V(0.05, 0.09, -0.3),
      rib: { z: [-0.42, -0.3, -0.06, 0.04], x: [-0.04, 0.04] },
      legsX: [-0.03, -0.08], frontZ: [-0.3, -0.2], neckZ: [-0.04, 0.04, 0.08, 0.13], bellyX: [0.06, -0.01],
    },
    flow: { body: [-0.5, 0, -1], head: [0.25, 0, -1], front: [-0.9, 0, 0.3], hind: [-0.95, 0, -0.2] },
    hair: { body: 0.019, legs: 0.009, head: 0.008, muzzle: 0.005, tail: 0.036, neck: 0.006, belly: 0.75 },
    undercoat: [0.95, 0.85, 0.66], pile: [0.75, 0.25], pilePos: [-0.25, -0.86], goal: 0.74, nose: [0.06, 0.3],
  },
};
export const BREED_KEYS = Object.keys(BREEDS);

// 지금 빗질하는 강아지
export let B = BREEDS.bori;
export function setBreed(key) { B = BREEDS[key] || BREEDS.bori; return B; }
export const LANDMARK = new Proxy({}, { get: (_, k) => B.lm[k] });

const f3 = v => `${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)}`;
const n3 = a => a.map(v => v.toFixed(3)).join(', ');

// 털 · 몸 모두 같은 변형 (숨쉬기 · 꼬리 흔들기 · 뒷다리 차기 · 고개 · 귀)
// 정점 셰이더에서 쓰는 GLSL. p 는 강아지 좌표(=월드)
const UNIFORMS_GLSL = `
uniform float uBreath;   // -1..1 숨
uniform float uWag;      // 꼬리 각도(rad)
uniform float uTailLift; // 꼬리 살짝 들기
uniform float uKick;     // 뒷다리 각도(rad)
uniform float uHead;     // 고개 기울기(rad)
uniform float uEar;      // 귀 쫑긋
`;
export function headMaskGLSL(b = B) {
  return `float headMask(vec3 p) { return smoothstep(${n3(b.lm.head.z)}, p.z) * smoothstep(${n3(b.lm.head.x)}, p.x); }\n`;
}
export function deformGLSL(b = B) {
  const L = b.lm;
  return UNIFORMS_GLSL + headMaskGLSL(b) + /* glsl */`
vec3 rotAround(vec3 p, vec3 c, vec3 axis, float a) {
  p -= c; float s = sin(a), co = cos(a);
  return c + p * co + cross(axis, p) * s + axis * dot(axis, p) * (1.0 - co);
}
vec3 deformDog(vec3 p) {
  vec3 q = p;
  // 숨: 갈비뼈 부분이 위·바깥으로 부풀었다 가라앉음
  float rib = smoothstep(${n3(L.rib.z.slice(0, 2))}, p.z) * (1.0 - smoothstep(${n3(L.rib.z.slice(2))}, p.z)) * smoothstep(${n3(L.rib.x)}, p.x);
  float up = smoothstep(0.02, 0.16, p.y);
  q.y += rib * up * uBreath * 0.0085;
  q.x -= rib * smoothstep(0.1, -0.06, p.x) * uBreath * 0.004;
  // 꼬리: 뿌리에서 끝으로 갈수록 크게, 바닥을 쓸듯이 좌우로
  vec2 tb = vec2(${L.tailBase.x.toFixed(3)}, ${L.tailBase.z.toFixed(3)});
  vec2 tt = vec2(${L.tailTip.x.toFixed(3)}, ${L.tailTip.z.toFixed(3)});
  vec2 ta = normalize(tt - tb);
  float along = dot(p.xz - tb, ta);
  float perp = dot(p.xz - tb, vec2(-ta.y, ta.x));
  float tail = smoothstep(-0.005, 0.05, along) * (1.0 - smoothstep(${L.tailWidth.toFixed(3)}, ${(L.tailWidth + 0.03).toFixed(3)}, abs(perp))) * smoothstep(${(L.tailGate + 0.02).toFixed(3)}, ${(L.tailGate - 0.02).toFixed(3)}, p.z);
  float bend = smoothstep(0.0, distance(tt, tb), along);
  q = rotAround(q, vec3(tb.x, 0.06, tb.y), vec3(0.0, 1.0, 0.0), uWag * bend * tail);
  q.y += tail * bend * bend * uTailLift * 0.05;
  // 뒷다리: 엉덩이를 축으로 버둥
  vec3 hip = vec3(${f3(L.hip)});
  float leg = smoothstep(${n3(L.kick.x)}, p.x) * smoothstep(${n3(L.kick.z.slice(0, 2))}, p.z) * (1.0 - smoothstep(${n3(L.kick.z.slice(2))}, p.z)) * smoothstep(0.0, 0.03, p.y);
  float legBend = smoothstep(0.02, 0.25, distance(p.xz, hip.xz));
  q = rotAround(q, hip, vec3(0.0, 1.0, 0.0), uKick * leg * legBend);
  // 고개: 목을 축으로 살짝
  q = rotAround(q, vec3(${f3(L.neck)}), vec3(1.0, 0.0, 0.0), uHead * headMask(p));
  // 귀 쫑긋
  float earW = (1.0 - smoothstep(0.03, 0.08, distance(p, vec3(${f3(L.ear)})))) * smoothstep(${(L.ear.y - 0.03).toFixed(3)}, ${(L.ear.y + 0.01).toFixed(3)}, p.y);
  q.y += earW * uEar * 0.012;
  return q;
}
`;
}

export function makeDeformUniforms() {
  return { uBreath: { value: 0 }, uWag: { value: 0 }, uTailLift: { value: 0 }, uKick: { value: 0 }, uHead: { value: 0 }, uEar: { value: 0 } };
}

// 보리 스캔 텍스처에는 바닥(카펫·마루)이 섞여 있음 → 회색·짙은 갈색은 털색으로 바꿈 (0..1 sRGB)
export function furFix(r, g, b) {
  if (B.tone !== 'golden') return [r, g, b];
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const sat = mx > 0 ? (mx - mn) / mx : 0;
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  const carpet = Math.max(0, 1 - sat / 0.13) * (lum > 0.35 && lum < 0.8 ? 1 : 0);
  const wood = sat > 0.45 && lum < 0.5 && lum > 0.18 ? 1 : 0;
  const k = Math.max(carpet, wood);
  const fr = 0.86, fg = 0.72, fb = 0.52;
  return [r + (fr * (0.7 + lum * 0.4) - r) * k, g + (fg * (0.7 + lum * 0.4) - g) * k, b + (fb * (0.7 + lum * 0.4) - b) * k];
}

// 보리: 스캔은 아주 옅은 크림색에 조명 얼룩 → 골든 리트리버 털색으로 (등은 진한 금색, 배·다리는 크림)
const GOLD = [[0.42, 0.24, 0.1], [0.78, 0.5, 0.24], [0.95, 0.82, 0.6]];
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function coatTone(p, lum) {
  return Math.min(1, Math.max(0, 0.5 + (lum - 0.66) * 0.75 + sm(0.06, -0.06, p.x) * 0.26 - sm(0.12, 0.28, p.x) * 0.16));
}
export function golden(t) {
  const [a, c, k] = t < 0.5 ? [GOLD[0], GOLD[1], t / 0.5] : [GOLD[1], GOLD[2], (t - 0.5) / 0.5];
  return [0, 1, 2].map(i => a[i] + (c[i] - a[i]) * k);
}
// 털 한 가닥 색 (0..1 sRGB): 보리는 금색 그라데이션, 나머지는 스캔 색 그대로 (채도 살짝 올림)
export function strandColor(p, rgb, jitter, head = 0) {
  if (B.tone === 'golden') {
    const f = furFix(...rgb);
    const g = golden(Math.min(1, Math.max(0, coatTone(p, 0.3 * f[0] + 0.59 * f[1] + 0.11 * f[2]) + jitter * 0.14)));
    // 얼굴은 스캔 색(하얀 주둥이 · 눈가 음영)을 살려 따뜻하게만
    const w = [f[0] * 1.02, f[1] * 0.9, f[2] * 0.72], k = head * 0.75;
    return g.map((c, i) => c + (Math.min(1, w[i]) - c) * k);
  }
  const l = 0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2];
  return rgb.map(c => Math.min(1, Math.max(0, (l + (c - l) * 1.15) * (1 + jitter * 0.08))));
}
// 빠지는 속털 · 털 더미 색 (t: 0..1 랜덤)
export function undercoatColor(t) {
  if (B.tone === 'golden') return golden(B.pile[0] + t * B.pile[1]);
  const k = 0.85 + t * 0.25;
  return B.undercoat.map(c => Math.min(1, c * k));
}

const SHADE_GLSL = /* glsl */`
varying vec3 vDogPos;
vec3 goldenCoat(vec3 c, vec3 p) {
  float lum = dot(c, vec3(0.3, 0.59, 0.11));
  float t = clamp(0.5 + (lum - 0.66) * 0.75 + smoothstep(0.06, -0.06, p.x) * 0.26 - smoothstep(0.12, 0.28, p.x) * 0.16, 0.0, 1.0);
  return t < 0.5 ? mix(vec3(0.42, 0.24, 0.1), vec3(0.78, 0.5, 0.24), t / 0.5) : mix(vec3(0.78, 0.5, 0.24), vec3(0.95, 0.82, 0.6), (t - 0.5) / 0.5);
}`;

export async function loadDog(b, deformUniforms) {
  const gltf = await loadGLTF(b.file);
  let src;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => { if (o.isMesh && !src) src = o; });
  const geometry = src.geometry.clone();
  geometry.applyMatrix4(src.matrixWorld);
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  const map = src.material.map;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  // 텍스처 픽셀 (털 색 뽑기용)
  const img = map.image;
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(img, 0, 0);
  const pixels = cx.getImageData(0, 0, cv.width, cv.height).data;
  const sample = (u, v) => {
    const x = Math.min(cv.width - 1, Math.max(0, Math.floor(u * cv.width)));
    const y = Math.min(cv.height - 1, Math.max(0, Math.floor(v * cv.height)));
    const i = (y * cv.width + x) * 4;
    return [pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255];
  };

  const DEFORM = deformGLSL(b);
  const isGolden = b.tone === 'golden';
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0, envMapIntensity: 0.6 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, deformUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDogPos;\n' + DEFORM)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = deformDog(position); vDogPos = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + SHADE_GLSL + headMaskGLSL(b));
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      float furK = 1.0;
      {
        vec3 c = pow(diffuseColor.rgb, vec3(1.0/2.2));
        float lum = dot(c, vec3(0.3, 0.59, 0.11));
        ${isGolden ? `
        float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
        float sat = mx > 0.0 ? (mx - mn) / mx : 0.0;
        float carpet = clamp(1.0 - sat / 0.13, 0.0, 1.0) * step(0.35, lum) * step(lum, 0.8);
        float wood = step(0.45, sat) * step(lum, 0.5) * step(0.18, lum);
        c = mix(c, vec3(0.86, 0.72, 0.52) * (0.7 + lum * 0.4), max(carpet, wood));
        // 눈 · 코 · 입술 · 발바닥 (어두운 곳)은 털색으로 바꾸지 않고 더 짙게
        furK = smoothstep(0.2, 0.36, lum);
        vec3 coat = mix(goldenCoat(c, vDogPos), c * vec3(1.02, 0.9, 0.72), headMask(vDogPos) * 0.8); // 얼굴은 스캔 사진 느낌 살림
        diffuseColor.rgb = mix(pow(c * c * 0.55, vec3(2.2)), pow(coat, vec3(2.2)) * mix(0.55, 0.85, headMask(vDogPos)), furK);` : `
        // 털색은 스캔 그대로 (털 밑이라 살짝 어둡게). 얼굴의 아주 어두운 곳(눈·코)만 촉촉하게
        furK = mix(1.0, smoothstep(0.1, 0.24, lum), headMask(vDogPos));
        diffuseColor.rgb = mix(pow(c * 0.7, vec3(2.2)), pow(c, vec3(2.2)) * mix(0.62, 0.9, headMask(vDogPos)), furK);`}
        ${b.eye ? `
        // 감은 눈: 어두운 눈자리를 주변 털색으로 덮고, 눈이 있던 자리엔 아몬드 모양 그늘만 살짝 (자는 눈)
        {
          vec3 e = vec3(${b.eye.x.toFixed(3)}, ${b.eye.y.toFixed(3)}, ${b.eye.z.toFixed(3)});
          float lid = 1.0 - smoothstep(0.01, 0.026, distance(vDogPos, e));
          vec3 lidCol = pow(goldenCoat(vec3(0.7), vDogPos) * vec3(0.95, 0.85, 0.75), vec3(2.2)) * 0.6;
          float slit = 1.0 - smoothstep(0.04, 0.26, lum);
          diffuseColor.rgb = mix(diffuseColor.rgb, lidCol * (1.0 - slit * 0.6), lid);
          furK = max(furK, lid);
        }` : ''}
      }
      float noseK = (1.0 - smoothstep(0.02, 0.035, distance(vDogPos.xz, vec2(${(b.nose || [0, 9]).map(v => v.toFixed(3)).join(', ')})))) * (1.0 - furK);`).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(mix(0.8, roughnessFactor, furK), 0.34, noseK); // 코만 촉촉하게, 입술은 보송하게`);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true; mesh.receiveShadow = true;

  // 깊이 그림자도 같은 변형 (꼬리가 흔들리면 그림자도)
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depthMat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, deformUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + DEFORM)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = deformDog(position);');
  };
  mesh.customDepthMaterial = depthMat;
  return { mesh, geometry, sample, map };
}
