// 1인칭 손: 빗에 엉긴 털 뭉치를 엄지·검지로 집어서 떼어 냄
// 모델: "First Person hands rigged" (davidfischer, Sketchfab CC BY 4.0) — 오른팔만 쓰고 피부는 코드로
import * as THREE from 'three';
import { loadGLTF } from './assets.js';

const FINGERS = ['index', 'middle', 'ring', 'pinky'];
// 집기 자세 (손가락 뼈 x축 굽힘, 엄지는 y축)
const PINCH = { index: 0.45, middle: 0.55, ring: 0.9, pinky: 1.0, thumb: 0.5 };
const OPEN = { index: 0.08, middle: 0.12, ring: 0.2, pinky: 0.26, thumb: 0.05 };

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
          ? new THREE.MeshPhysicalMaterial({ color: 0xf0d3c8, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.3 })
          : new THREE.MeshPhysicalMaterial({ color: 0xc98f72, roughness: 0.62, sheen: 0.35, sheenColor: new THREE.Color(0xe8a38a), sheenRoughness: 0.5, envMapIntensity: 0.7 });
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
    this.roll = +(new URLSearchParams(location.search).get('roll') || Math.PI); // 손등이 나를 보게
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
