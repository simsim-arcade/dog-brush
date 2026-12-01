// 방: 거실 바닥(헤링본 마루) · 체크 담요 · 쿠션 · 오리 인형 · 바구니, 창가 햇빛
import * as THREE from 'three';
import { tex, loadGLTF, loadHDR } from './assets.js';

// 창문 쪽에서 들어오는 해 (HDRI 창 방향에 맞춤)
export const KEY_DIR = new THREE.Vector3(-0.55, 0.62, 0.56).normalize();
export const KEY_COLOR = new THREE.Color(1.0, 0.86, 0.68);

export async function buildRoom(scene, renderer, quality) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const hdr = await loadHDR(quality.hdr);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const env = pmrem.fromEquirectangular(hdr).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.9;
  scene.background = hdr;
  scene.backgroundBlurriness = 0.22;
  scene.backgroundIntensity = 0.85;
  scene.backgroundRotation.y = 0; scene.environmentRotation.y = 0;

  const sun = new THREE.DirectionalLight(KEY_COLOR, 1.8); // 창가 햇빛, 너무 쨍하지 않게
  sun.position.copy(KEY_DIR).multiplyScalar(3).add(new THREE.Vector3(0, 0, -0.2));
  sun.target.position.set(0, 0, -0.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality.shadow, quality.shadow);
  Object.assign(sun.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: 0.5, far: 6 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.01; sun.shadow.radius = 5;
  scene.add(sun, sun.target);

  // 바닥
  const R = 7;
  const floorMat = new THREE.MeshStandardMaterial({
    map: tex('assets/tex/herringbone_parquet_diffuse.webp', { color: true, repeat: [R, R] }),
    normalMap: tex('assets/tex/herringbone_parquet_nor_gl.webp', { repeat: [R, R] }),
    roughnessMap: tex('assets/tex/herringbone_parquet_arm.webp', { repeat: [R, R] }),
    aoMap: tex('assets/tex/herringbone_parquet_arm.webp', { repeat: [R, R] }),
    color: 0xf0e2d2, envMapIntensity: 0.6,
  });
  const floorGeo = new THREE.CircleGeometry(9, 64);
  floorGeo.setAttribute('uv1', floorGeo.attributes.uv);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);

  // 담요: 살짝 주름진 천
  const blanketGeo = new THREE.PlaneGeometry(1.55, 1.85, 90, 100);
  const pos = blanketGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const edge = Math.max(Math.abs(x) / 0.775, Math.abs(y) / 0.925);
    const wr = Math.sin(x * 9 + Math.sin(y * 3) * 2) * 0.0025 + Math.sin(y * 13 + x * 4) * 0.0018;
    pos.setZ(i, Math.max(0.0035, 0.009 + wr * (0.5 + edge) - Math.max(0, edge - 0.9) * 0.05));
  }
  blanketGeo.computeVertexNormals();
  blanketGeo.setAttribute('uv1', blanketGeo.attributes.uv);
  const B = [2.2, 2.6];
  const blanket = new THREE.Mesh(blanketGeo, new THREE.MeshStandardMaterial({
    map: tex('assets/tex/fabric_pattern_05_diffuse.webp', { color: true, repeat: B }),
    normalMap: tex('assets/tex/fabric_pattern_05_nor_gl.webp', { repeat: B }),
    roughnessMap: tex('assets/tex/fabric_pattern_05_arm.webp', { repeat: B }),
    aoMap: tex('assets/tex/fabric_pattern_05_arm.webp', { repeat: B }),
    normalScale: new THREE.Vector2(0.8, 0.8), envMapIntensity: 0.5, color: 0xf4efe6,
  }));
  blanket.rotation.x = -Math.PI / 2; blanket.rotation.z = 0.06;
  blanket.position.set(0.02, 0, -0.2);
  blanket.receiveShadow = true;
  scene.add(blanket);

  // 소품
  const props = {};
  const place = async (name, x, y, z, ry, s = 1) => {
    const g = await loadGLTF(`assets/models/${name}/${name}.gltf`);
    const o = g.scene;
    o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s);
    o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    scene.add(o); props[name] = o;
    return o;
  };
  await Promise.all([
    place('throw_pillows_01', -0.25, 0, 0.95, 2.2, 0.75),
    place('rubber_duck_toy', 0.12, 0.0, 0.66, 3.6, 0.3),
    place('wicker_basket_01', 0.78, 0, -0.78, 0.4, 0.95),
  ]);
  return { sun, floor, blanket, props, env };
}
