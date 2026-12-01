// 1인칭 손: 빗에 엉긴 털 뭉치를 엄지·검지로 집어서 떼어 냄
// 모델: "First Person hands rigged" (davidfischer, Sketchfab CC BY 4.0) — 오른팔만 쓰고 피부는 코드로
import * as THREE from 'three';
import { loadGLTF } from './assets.js';

const FINGERS = ['index', 'middle', 'ring', 'pinky'];
// 집기 자세 (손가락 뼈 x축 굽힘, 엄지는 y축)
const PINCH = { index: 0.5, middle: 0.72, ring: 0.98, pinky: 1.08, thumb: 0.5 };
const OPEN = { index: 0.22, middle: 0.32, ring: 0.42, pinky: 0.52, thumb: 0.16 }; // 힘 뺀 손: 손가락이 살짝 굽음

export class Hand {
  static async load(camera) {
    const g = await loadGLTF('assets/models/hands.glb');
    return new Hand(g.scene, camera);
  }
  constructor(model, camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.visible = false;
    camera.add(this.root);
    // 원본은 cm 단위, 앞이 +Z · 오른쪽이 -X → 카메라 좌표(앞 -Z, 오른쪽 +X)로 돌림
    model.scale.setScalar(0.01);
    this.aim = new THREE.Group();   // 팔 방향 (매 프레임 목표 쪽으로 돌림)
    this.root.add(this.aim);
    this.aim.add(model);
    this.model = model;
    this.bones = {};
    const bone = prefix => Object.values(this.bones).find(b => b.name.startsWith(prefix));
    model.traverse(o => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isMesh) {
        o.frustumCulled = false;
        const nail = o.material.name === 'basicRigSkin';
        o.material = nail
          ? new THREE.MeshPhysicalMaterial({ color: 0xe9c4b6, roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.4 })
          : new THREE.MeshPhysicalMaterial({ color: 0xd9a487, roughness: 0.58, sheen: 0.5, sheenColor: new THREE.Color(0xf0a890), sheenRoughness: 0.6, bumpMap: skinTexture(), bumpScale: 0.6, envMapIntensity: 0.65 });
        o.renderOrder = 2;
      }
    });
    // 왼팔은 숨김
    bone('clavicleL').scale.setScalar(0.0001);
    this.finger = {};
    for (const f of FINGERS) this.finger[f] = ['01', '02', '03'].map(k => bone(`f_${f}${k}R`));
    this.thumb = ['01', '02', '03'].map(k => bone(`thumb${k}R`));
    this.rest = new Map();
    for (const b of [...Object.values(this.finger).flat(), ...this.thumb]) this.rest.set(b, b.rotation.clone());
    this.tipA = bone('f_index03R_end');
    this.tipB = bone('thumb03R_end');
    this.pinch = 0;
    this.pose(0);
    // 팔꿈치 → 손끝 방향 (모델 좌표, 한 번만 잼)
    model.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.aim.matrixWorld).invert();
    const E = bone('forearmR_04').getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    this.P0 = this.pinchPoint().applyMatrix4(inv);
    this.armDir = this.P0.clone().sub(E).normalize();
    // 니트 소매: 팔꿈치 뒤부터 손목 조금 앞까지 (손가락만 움직이니 팔 방향 그룹에 바로 붙임)
    const W = bone('handR_010').getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    this.aim.add(makeSleeve(E, W));
    this.roll = +(new URLSearchParams(location.search).get('roll') || 0); // 손등 옆모습, 엄지·검지가 털 쪽
    this.show = 0;          // 0 숨김 → 1 보임 (화면 아래에서 올라옴)
    this.target = new THREE.Vector3();
    this.cur = null;
  }
  pose(k) {
    this.pinch = k;
    for (const f of FINGERS) for (const b of this.finger[f]) { const r = this.rest.get(b); b.rotation.x = r.x + OPEN[f] + (PINCH[f] - OPEN[f]) * k; }
    for (const b of this.thumb) { const r = this.rest.get(b); b.rotation.y = r.y + OPEN.thumb + (PINCH.thumb - OPEN.thumb) * k; }
  }
  // 엄지·검지 끝 가운데 (월드)
  pinchPoint(out = new THREE.Vector3()) {
    (this.root.parent || this.root).updateMatrixWorld(true);
    const a = this.tipA.getWorldPosition(new THREE.Vector3()), b = this.tipB.getWorldPosition(new THREE.Vector3());
    return out.copy(a).add(b).multiplyScalar(0.5);
  }
  // 손끝이 target(월드)에 오도록 팔을 화면 오른쪽 아래에서 뻗음. 숨길 땐 오른쪽 아래로 빠짐
  update(dt, target, show) {
    this.show += ((show ? 1 : 0) - this.show) * (1 - Math.exp(-8 * dt));
    this.root.visible = this.show > 0.01;
    if (!this.root.visible) { this.cur = null; return; }
    const local = this.camera.worldToLocal(target.clone());
    // 숨을 때는 팔 방향 그대로 뒤로 쑥 빠짐
    const back = local.clone().sub(new THREE.Vector3(0.2, -0.2, local.z * 0.25)).normalize();
    local.addScaledVector(back, -0.22 * (1 - this.show));
    if (!this.cur) this.cur = local.clone().addScaledVector(back, -0.22);
    this.cur.lerp(local, 1 - Math.exp(-14 * dt));
    // 팔꿈치는 화면 오른쪽 아래 (카메라 가까이)
    const elbow = new THREE.Vector3(0.2, -0.2, this.cur.z * 0.25);
    const dir = this.cur.clone().sub(elbow).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(this.armDir, dir);
    q.premultiply(new THREE.Quaternion().setFromAxisAngle(dir, this.roll));
    this.aim.quaternion.copy(q);
    this.aim.position.set(0, 0, 0);
    this.root.position.copy(this.cur).sub(this.P0.clone().applyQuaternion(q));
  }
}

// 피부: 아주 잔잔한 결 (매끈한 플라스틱처럼 보이지 않게)
function skinTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  const img = x.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 60; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6);
  return t;
}

// 니트 무늬 (세로 골지 + 실 짜임)
function knitTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#7d7d7d'; x.fillRect(0, 0, 256, 256);
  for (let col = 0; col < 16; col++) for (let row = 0; row < 32; row++) {
    const cx = col * 16 + 8, cy = row * 8 + 4;
    for (const s of [-1, 1]) { // V자 코
      const g = x.createLinearGradient(cx, cy - 4, cx + s * 6, cy + 4);
      g.addColorStop(0, '#d8d8d8'); g.addColorStop(1, '#6a6a6a');
      x.fillStyle = g;
      x.beginPath(); x.ellipse(cx + s * 3.2, cy, 3.6, 5.2, s * 0.5, 0, Math.PI * 2); x.fill();
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeSleeve(E, W) {
  const dir = W.clone().sub(E); const len = dir.length(); dir.normalize();
  const start = E.clone().addScaledVector(dir, -0.16), end = W.clone().addScaledVector(dir, -0.03);
  const L = start.distanceTo(end);
  const g = new THREE.CylinderGeometry(1, 1, L, 40, 24, true);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
    const u = py / L + 0.5;                        // 0 = 팔꿈치 쪽, 1 = 손목
    const a = Math.atan2(pz, px);
    let r = 0.05 - 0.013 * u;                      // 손목 쪽으로 가늘게
    r *= 1 + 0.05 * Math.sin(u * 22 + a * 2) * (1 - u * 0.6) + 0.03 * Math.sin(a * 3 + u * 9); // 부드러운 주름
    if (u > 0.9) r *= 0.93;                        // 소맷부리 고무단
    pos.setXYZ(i, Math.cos(a) * r, py, Math.sin(a) * r * 0.88);
  }
  g.computeVertexNormals();
  const knit = knitTexture();
  knit.repeat.set(6, 7);
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xe9dcc8, roughness: 0.95, sheen: 1, sheenColor: new THREE.Color(0xfff4e4), sheenRoughness: 0.8, bumpMap: knit, bumpScale: 2.2, map: knit, side: THREE.DoubleSide, envMapIntensity: 0.6 });
  mat.map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(g, mat);
  m.position.copy(start).add(end).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  m.frustumCulled = false; m.renderOrder = 2;
  // 소맷부리 끝 테두리 (두툼한 고무단)
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.0335, 0.006, 12, 40), mat);
  cuff.rotation.x = Math.PI / 2; cuff.scale.set(1, 0.88, 1); cuff.position.y = L / 2;
  m.add(cuff);
  return m;
}
