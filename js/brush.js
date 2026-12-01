// 슬리커 브러시: 나무 손잡이 + 고무 쿠션 + 휜 쇠핀 수백 개. 빗에 모인 털 뭉치도 여기 붙음
import * as THREE from 'three';
import { tex } from './assets.js';

export const PAD = { w: 0.072, d: 0.05 }; // 빗 머리 크기 (m)

function woodMaterial() {
  const m = new THREE.MeshStandardMaterial({
    map: tex('assets/tex/herringbone_parquet_diffuse.webp', { color: true, repeat: [0.12, 0.5] }),
    normalMap: tex('assets/tex/herringbone_parquet_nor_gl.webp', { repeat: [0.12, 0.5] }),
    roughness: 0.42, color: 0xb98a60, envMapIntensity: 1.1,
  });
  return m;
}

export function buildBrush() {
  const group = new THREE.Group();      // 원점 = 빗 머리 밑면 가운데, +Y = 털에서 바깥, +Z = 손잡이 쪽
  const tilt = new THREE.Group();        // 빗질할 때 기울기
  group.add(tilt);
  const wood = woodMaterial();

  // 빗 머리 뒷판: 둥근 모서리 판
  const shape = new THREE.Shape();
  const w = PAD.w / 2 + 0.004, d = PAD.d / 2 + 0.004, r = 0.012;
  shape.moveTo(-w + r, -d); shape.lineTo(w - r, -d); shape.quadraticCurveTo(w, -d, w, -d + r);
  shape.lineTo(w, d - r); shape.quadraticCurveTo(w, d, w - r, d); shape.lineTo(-w + r, d);
  shape.quadraticCurveTo(-w, d, -w, d - r); shape.lineTo(-w, -d + r); shape.quadraticCurveTo(-w, -d, -w + r, -d);
  const backGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.011, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 4, curveSegments: 10 });
  backGeo.rotateX(-Math.PI / 2);
  const back = new THREE.Mesh(backGeo, wood);
  back.position.y = 0.019;
  back.castShadow = true;
  tilt.add(back);

  // 고무 쿠션 (진한 초록)
  const cushShape = new THREE.Shape();
  const cw = PAD.w / 2, cd = PAD.d / 2, cr = 0.009;
  cushShape.moveTo(-cw + cr, -cd); cushShape.lineTo(cw - cr, -cd); cushShape.quadraticCurveTo(cw, -cd, cw, -cd + cr);
  cushShape.lineTo(cw, cd - cr); cushShape.quadraticCurveTo(cw, cd, cw - cr, cd); cushShape.lineTo(-cw + cr, cd);
  cushShape.quadraticCurveTo(-cw, cd, -cw, cd - cr); cushShape.lineTo(-cw, -cd + cr); cushShape.quadraticCurveTo(-cw, -cd, -cw + cr, -cd);
  const cushGeo = new THREE.ExtrudeGeometry(cushShape, { depth: 0.005, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 3 });
  cushGeo.rotateX(-Math.PI / 2);
  const cushion = new THREE.Mesh(cushGeo, new THREE.MeshStandardMaterial({ color: 0x2f4a3c, roughness: 0.55, envMapIntensity: 0.8 }));
  cushion.position.y = 0.012;
  tilt.add(cushion);

  // 쇠핀: 끝이 살짝 꺾인 철사
  const pinCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0125, 0), new THREE.Vector3(0, 0.006, 0.0008), new THREE.Vector3(0, 0.0012, 0.0028), new THREE.Vector3(0, 0, 0.0042),
  ]);
  const pinGeo = new THREE.TubeGeometry(pinCurve, 6, 0.00028, 4, false);
  const cols = 17, rows = 12;
  const pins = new THREE.InstancedMesh(pinGeo, new THREE.MeshStandardMaterial({ color: 0xd8d8dc, metalness: 1, roughness: 0.28, envMapIntensity: 1.4 }), cols * rows);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  let k = 0;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    p.set(-PAD.w / 2 + 0.004 + (i + (j % 2) * 0.5) * ((PAD.w - 0.008) / cols), 0, -PAD.d / 2 + 0.004 + j * ((PAD.d - 0.008) / (rows - 1)));
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.4);
    m.compose(p, q, s); pins.setMatrixAt(k++, m);
  }
  pins.castShadow = true;
  tilt.add(pins);

  // 손잡이: 목 → 손잡이, 빗 머리 뒤에서 위로 비스듬히
  const neckPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.026, PAD.d / 2 - 0.004), new THREE.Vector3(0, 0.034, PAD.d / 2 + 0.02),
    new THREE.Vector3(0, 0.05, PAD.d / 2 + 0.06), new THREE.Vector3(0, 0.072, PAD.d / 2 + 0.13),
  ]);
  const handleGeo = new THREE.TubeGeometry(neckPath, 40, 1, 14, false);
  // 반지름을 길이 따라 바꿈 (목은 가늘고 손잡이는 통통)
  const pos = handleGeo.attributes.position, center = new THREE.Vector3(), tmp = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const seg = Math.floor(i / 15), u = seg / 40;
    neckPath.getPointAt(Math.min(1, u), center);
    tmp.fromBufferAttribute(pos, i).sub(center);
    const rad = 0.0055 + 0.0055 * THREE.MathUtils.smoothstep(u, 0.15, 0.45) - 0.0018 * THREE.MathUtils.smoothstep(u, 0.9, 1);
    tmp.normalize().multiplyScalar(rad);
    tmp.y *= 0.72;
    pos.setXYZ(i, center.x + tmp.x, center.y + tmp.y, center.z + tmp.z);
  }
  handleGeo.computeVertexNormals();
  const handle = new THREE.Mesh(handleGeo, wood);
  handle.castShadow = true;
  tilt.add(handle);
  // 끝 마개
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.0074, 16, 12), wood);
  cap.scale.set(1, 0.72, 0.6);
  cap.position.copy(neckPath.getPointAt(1));
  tilt.add(cap);
  // 손잡이 고리 구멍 느낌의 금속 띠
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0066, 0.0066, 0.006, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xc9b58a, metalness: 1, roughness: 0.3 }));
  band.position.copy(neckPath.getPointAt(0.22));
  band.lookAt(neckPath.getPointAt(0.3).add(group.position));
  band.rotateX(Math.PI / 2);
  band.scale.set(1, 1, 0.75);
  tilt.add(band);

  group.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { group, tilt };
}
