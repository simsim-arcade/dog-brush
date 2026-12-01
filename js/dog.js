// 강아지: 실제 강아지를 3D 스캔한 모델(누워 있는 래브라도/리트리버) + 코드로 만든 움직임
// 좌표: 머리 +Z, 꼬리 -Z, 등 +X, 배·다리 -X, 바닥 y=0
import * as THREE from 'three';
import { loadGLTF } from './assets.js';

export const LANDMARK = {
  tailBase: new THREE.Vector3(0.115, 0.07, -0.575),
  tailTip: new THREE.Vector3(-0.24, 0.02, -0.83),
  hip: new THREE.Vector3(-0.02, 0.09, -0.40),
  neck: new THREE.Vector3(0.12, 0.08, 0.12),
  ear: new THREE.Vector3(0.21, 0.13, 0.22),
  chest: new THREE.Vector3(-0.02, 0.12, 0.02),
  belly: new THREE.Vector3(-0.03, 0.12, -0.18),
  center: new THREE.Vector3(0.08, 0.09, -0.2),
};

// 털 · 몸 모두 같은 변형 (숨쉬기 · 꼬리 흔들기 · 뒷다리 차기 · 고개)
// 정점 셰이더에서 쓰는 GLSL. p 는 강아지 좌표(=월드)
export const DEFORM_GLSL = /* glsl */`
uniform float uBreath;   // -1..1 숨
uniform float uWag;      // 꼬리 각도(rad)
uniform float uTailLift; // 꼬리 살짝 들기
uniform float uKick;     // 뒷다리 각도(rad)
uniform float uHead;     // 고개 기울기(rad)
uniform float uEar;      // 귀 쫑긋
vec3 rotAround(vec3 p, vec3 c, vec3 axis, float a) {
  p -= c; float s = sin(a), co = cos(a);
  return c + p * co + cross(axis, p) * s + axis * dot(axis, p) * (1.0 - co);
}
vec3 deformDog(vec3 p) {
  vec3 q = p;
  // 숨: 갈비뼈 부분이 위·바깥으로 부풀었다 가라앉음
  float rib = smoothstep(-0.46, -0.28, p.z) * (1.0 - smoothstep(-0.02, 0.12, p.z)) * smoothstep(-0.06, 0.06, p.x);
  float up = smoothstep(0.02, 0.16, p.y);
  q.y += rib * up * uBreath * 0.0085;
  q.x -= rib * smoothstep(0.1, -0.06, p.x) * uBreath * 0.004;
  // 꼬리: 뿌리에서 끝으로 갈수록 크게, 바닥을 쓸듯이 좌우로
  vec2 tb = vec2(${LANDMARK.tailBase.x.toFixed(3)}, ${LANDMARK.tailBase.z.toFixed(3)});
  vec2 ta = normalize(vec2(${(LANDMARK.tailTip.x - LANDMARK.tailBase.x).toFixed(3)}, ${(LANDMARK.tailTip.z - LANDMARK.tailBase.z).toFixed(3)}));
  float along = dot(p.xz - tb, ta);
  float perp = dot(p.xz - tb, vec2(-ta.y, ta.x));
  float tail = smoothstep(-0.005, 0.05, along) * (1.0 - smoothstep(0.06, 0.09, abs(perp))) * smoothstep(-0.54, -0.58, p.z);
  float bend = smoothstep(0.0, 0.34, along);
  q = rotAround(q, vec3(tb.x, 0.06, tb.y), vec3(0.0, 1.0, 0.0), uWag * bend * tail);
  q.y += tail * bend * bend * uTailLift * 0.05;
  // 뒷다리(위쪽 다리): 엉덩이를 축으로 앞뒤로 버둥
  vec3 hip = vec3(${LANDMARK.hip.x.toFixed(3)}, ${LANDMARK.hip.y.toFixed(3)}, ${LANDMARK.hip.z.toFixed(3)});
  float leg = smoothstep(-0.04, -0.12, p.x) * smoothstep(-0.62, -0.52, p.z) * (1.0 - smoothstep(-0.22, -0.14, p.z)) * smoothstep(0.0, 0.03, p.y);
  float legBend = smoothstep(0.0, 0.25, -(p.x - hip.x));
  q = rotAround(q, hip, vec3(0.0, 1.0, 0.0), uKick * leg * legBend);
  // 고개: 목을 축으로 살짝
  vec3 neck = vec3(${LANDMARK.neck.x.toFixed(3)}, ${LANDMARK.neck.y.toFixed(3)}, ${LANDMARK.neck.z.toFixed(3)});
  float head = smoothstep(0.08, 0.2, p.z) * smoothstep(-0.06, 0.04, p.x);
  q = rotAround(q, neck, vec3(1.0, 0.0, 0.0), uHead * head);
  // 귀: 머리 위쪽 귀 덮개만 살짝 들썩
  vec3 ear = vec3(${LANDMARK.ear.x.toFixed(3)}, ${LANDMARK.ear.y.toFixed(3)}, ${LANDMARK.ear.z.toFixed(3)});
  float earW = (1.0 - smoothstep(0.03, 0.08, distance(p, ear))) * smoothstep(0.1, 0.14, p.y);
  q.y += earW * uEar * 0.012;
  return q;
}
`;

export function makeDeformUniforms() {
  return { uBreath: { value: 0 }, uWag: { value: 0 }, uTailLift: { value: 0 }, uKick: { value: 0 }, uHead: { value: 0 }, uEar: { value: 0 } };
}

// 스캔 텍스처에는 바닥(카펫·마루)이 섞여 있음 → 회색·짙은 갈색은 털색으로 바꿈
// 입력·출력: 0..1 sRGB
export function furFix(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const sat = mx > 0 ? (mx - mn) / mx : 0;
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  // 회색 카펫: 채도 낮고 밝기 중간
  const carpet = Math.max(0, 1 - sat / 0.13) * (lum > 0.35 && lum < 0.8 ? 1 : 0);
  // 마루: 진한 주황 갈색 (채도 높고 어두움)
  const wood = sat > 0.45 && lum < 0.5 && lum > 0.18 ? 1 : 0;
  const k = Math.max(carpet, wood);
  const fr = 0.86, fg = 0.72, fb = 0.52;
  return [r + (fr * (0.7 + lum * 0.4) - r) * k, g + (fg * (0.7 + lum * 0.4) - g) * k, b + (fb * (0.7 + lum * 0.4) - b) * k];
}

// 스캔은 아주 옅은 크림색에 조명 얼룩이 있음 → 골든 리트리버 털색으로
// 밝기(얼룩)는 조금만 반영하고, 등은 진한 금색 · 배와 다리는 연한 크림으로
const GOLD = [[0.42, 0.24, 0.1], [0.78, 0.5, 0.24], [0.95, 0.82, 0.6]];
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function coatTone(p, lum) {
  return Math.min(1, Math.max(0, 0.5 + (lum - 0.66) * 0.75 + sm(0.06, -0.06, p.x) * 0.26 - sm(0.12, 0.28, p.x) * 0.16));
}
export function golden(t) {
  const [a, c, k] = t < 0.5 ? [GOLD[0], GOLD[1], t / 0.5] : [GOLD[1], GOLD[2], (t - 0.5) / 0.5];
  return [0, 1, 2].map(i => a[i] + (c[i] - a[i]) * k);
}
export const GOLDEN_GLSL = /* glsl */`
varying vec3 vDogPos;
vec3 goldenCoat(vec3 c, vec3 p) {
  float lum = dot(c, vec3(0.3, 0.59, 0.11));
  float t = clamp(0.5 + (lum - 0.66) * 0.75 + smoothstep(0.06, -0.06, p.x) * 0.26 - smoothstep(0.12, 0.28, p.x) * 0.16, 0.0, 1.0);
  return t < 0.5 ? mix(vec3(0.42, 0.24, 0.1), vec3(0.78, 0.5, 0.24), t / 0.5) : mix(vec3(0.78, 0.5, 0.24), vec3(0.95, 0.82, 0.6), (t - 0.5) / 0.5);
}`;

export async function loadDog(url, deformUniforms) {
  const gltf = await loadGLTF(url);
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

  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0, envMapIntensity: 0.6 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, deformUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDogPos;\n' + DEFORM_GLSL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = deformDog(position); vDogPos = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + GOLDEN_GLSL);
    // 바닥색 섞인 텍셀 보정 + 털 밑(속털·피부)이라 살짝 어둡게
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      float furK = 1.0;
      {
        vec3 c = pow(diffuseColor.rgb, vec3(1.0/2.2));
        float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
        float sat = mx > 0.0 ? (mx - mn) / mx : 0.0;
        float lum = dot(c, vec3(0.3, 0.59, 0.11));
        float carpet = clamp(1.0 - sat / 0.13, 0.0, 1.0) * step(0.35, lum) * step(lum, 0.8);
        float wood = step(0.45, sat) * step(lum, 0.5) * step(0.18, lum);
        float k = max(carpet, wood);
        c = mix(c, vec3(0.86, 0.72, 0.52) * (0.7 + lum * 0.4), k);
        // 눈 · 코 · 입술 · 발바닥 (어두운 곳)은 털색으로 바꾸지 않고 더 짙게
        furK = smoothstep(0.2, 0.36, lum) ;
        vec3 dark = c * c * 0.55;
        diffuseColor.rgb = mix(pow(dark, vec3(2.2)), pow(goldenCoat(c, vDogPos), vec3(2.2)) * 0.55, furK);
      }`).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(0.36, roughnessFactor, furK); // 촉촉한 코 · 반짝이는 눈`);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true; mesh.receiveShadow = true;

  // 깊이 그림자도 같은 변형 (꼬리가 흔들리면 그림자도)
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depthMat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, deformUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + DEFORM_GLSL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = deformDog(position);');
  };
  mesh.customDepthMaterial = depthMat;
  return { mesh, geometry, sample };
}
