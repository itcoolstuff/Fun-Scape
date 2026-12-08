import * as THREE from 'three';
import { TourHotspot } from '../types/venue';
import {
  createBrushedMetalRoughnessMap,
  createCompassDialTexture,
  createContactShadowTexture,
} from './tourMaterials';

export interface CompassPedestalRig {
  group: THREE.Group;
  needle: THREE.Group;
  dispose: () => void;
}

/**
 * Composite 7-part architectural floor compass pedestal grounded at bottom-center (y = 0 local).
 */
export function createCompassPedestal(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): CompassPedestalRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const shadowTex = createContactShadowTexture();
  const dialTex = createCompassDialTexture(maxAnisotropy);
  const metalRough = createBrushedMetalRoughnessMap();
  disposables.push(shadowTex, dialTex, metalRough);

  // 1. Contact shadow plane flush at floor
  const shadowGeo = new THREE.PlaneGeometry(3.8, 3.8);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.005;
  group.add(shadowMesh);
  disposables.push(shadowGeo, shadowMat);

  // 2. Beveled octagonal dark stone plinth (ExtrudeGeometry)
  const octShape = new THREE.Shape();
  const sides = 8;
  const plinthR = 1.28;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(a) * plinthR;
    const y = Math.sin(a) * plinthR;
    if (i === 0) octShape.moveTo(x, y);
    else octShape.lineTo(x, y);
  }
  octShape.closePath();

  const plinthGeo = new THREE.ExtrudeGeometry(octShape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  plinthGeo.rotateX(-Math.PI / 2);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    roughness: 0.55,
    metalness: 0.12,
  });
  const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
  plinthMesh.position.y = 0.025;
  plinthMesh.receiveShadow = true;
  group.add(plinthMesh);
  disposables.push(plinthGeo, plinthMat);

  // 3. Turned brushed brass outer bezel (LatheGeometry)
  const lathePts = [
    new THREE.Vector2(0.98, 0.09),
    new THREE.Vector2(1.16, 0.09),
    new THREE.Vector2(1.18, 0.14),
    new THREE.Vector2(1.11, 0.18),
    new THREE.Vector2(0.99, 0.15),
    new THREE.Vector2(0.98, 0.09),
  ];
  const bezelGeo = new THREE.LatheGeometry(lathePts, 48);
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4af63,
    metalness: 0.92,
    roughness: 0.24,
    roughnessMap: metalRough,
    anisotropy: 0.75,
    clearcoat: 0.35,
  });
  const bezelMesh = new THREE.Mesh(bezelGeo, brassMat);
  group.add(bezelMesh);
  disposables.push(bezelGeo, brassMat);

  // 4. Matte compass dial disc
  const dialGeo = new THREE.CylinderGeometry(0.99, 0.99, 0.03, 48);
  const dialMat = new THREE.MeshStandardMaterial({
    map: dialTex,
    roughness: 0.78,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const dialMesh = new THREE.Mesh(dialGeo, dialMat);
  dialMesh.position.y = 0.125;
  group.add(dialMesh);
  disposables.push(dialGeo, dialMat);

  // 5. Four cardinal brass lugs
  const lugGeo = new THREE.BoxGeometry(0.08, 0.04, 0.16);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const lug = new THREE.Mesh(lugGeo, brassMat);
    lug.position.set(Math.sin(a) * 1.12, 0.175, Math.cos(a) * 1.12);
    lug.rotation.y = a;
    group.add(lug);
  }
  disposables.push(lugGeo);

  // 6. Central rotating pointer needle assembly
  const needle = new THREE.Group();
  needle.position.y = 0.155;

  const hubGeo = new THREE.CylinderGeometry(0.085, 0.1, 0.04, 24);
  const hubMesh = new THREE.Mesh(hubGeo, brassMat);
  needle.add(hubMesh);

  const ptrShape = new THREE.Shape();
  ptrShape.moveTo(0, 0.62);
  ptrShape.lineTo(0.055, 0);
  ptrShape.lineTo(0, -0.24);
  ptrShape.lineTo(-0.055, 0);
  ptrShape.closePath();

  const ptrGeo = new THREE.ExtrudeGeometry(ptrShape, {
    depth: 0.015,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  ptrGeo.rotateX(-Math.PI / 2);
  const ptrMesh = new THREE.Mesh(ptrGeo, brassMat);
  ptrMesh.position.y = 0.01;
  needle.add(ptrMesh);
  group.add(needle);
  disposables.push(hubGeo, ptrGeo);

  // 7. Optical glass cover dome (single-pass reflective clearcoat avoids costly per-frame transmission pass)
  const glassGeo = new THREE.CylinderGeometry(0.98, 0.98, 0.014, 48);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xeef4ff,
    roughness: 0.06,
    metalness: 0.05,
    transparent: true,
    opacity: isSoftwareGl ? 0.18 : 0.24,
    ior: 1.52,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.35,
    depthWrite: false,
  });
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  glassMesh.position.y = 0.185;
  glassMesh.renderOrder = 2;
  group.add(glassMesh);
  disposables.push(glassGeo, glassMat);

  return {
    group,
    needle,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export interface SpatialBeaconHandle {
  hotspot: TourHotspot;
  group: THREE.Group;
  ring: THREE.Mesh;
  core: THREE.Mesh;
  hitProxy: THREE.Mesh;
  basePosition: THREE.Vector3;
  dispose: () => void;
}

/**
 * Composite 5-part 3D spatial portal / event / reservation beacon placed at spherical room coordinates.
 */
export function createSpatialBeacon(
  hotspot: TourHotspot,
  radius = 12
): SpatialBeaconHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const yawRad = THREE.MathUtils.degToRad(hotspot.yawDeg);
  const pitchRad = THREE.MathUtils.degToRad(hotspot.pitchDeg);
  const cosP = Math.cos(pitchRad);

  const pos = new THREE.Vector3(
    radius * cosP * Math.sin(yawRad),
    radius * Math.sin(pitchRad),
    -radius * cosP * Math.cos(yawRad)
  );
  group.position.copy(pos);
  group.lookAt(0, 0, 0);

  const accentHex =
    hotspot.type === 'portal'
      ? 0xd4af63
      : hotspot.type === 'event'
      ? 0x7dd3fc
      : 0x34d399;

  // 1. Outer brushed brass orbital ring
  const ringGeo = new THREE.TorusGeometry(0.46, 0.036, 16, 40);
  const ringMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    metalness: 0.88,
    roughness: 0.22,
    emissive: accentHex,
    emissiveIntensity: 0.22,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  group.add(ring);
  disposables.push(ringGeo, ringMat);

  // 2. Inner crystalline core
  const coreGeo = new THREE.OctahedronGeometry(0.22, 0);
  const coreMat = new THREE.MeshPhysicalMaterial({
    color: 0xfaf7ef,
    emissive: accentHex,
    emissiveIntensity: 0.45,
    roughness: 0.15,
    metalness: 0.1,
    clearcoat: 1.0,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  group.add(core);
  disposables.push(coreGeo, coreMat);

  // 3. Secondary collar bezel
  const collarGeo = new THREE.TorusGeometry(0.32, 0.018, 12, 32);
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xeae6dc,
    metalness: 0.65,
    roughness: 0.3,
  });
  const collar = new THREE.Mesh(collarGeo, collarMat);
  collar.rotation.x = Math.PI / 6;
  group.add(collar);
  disposables.push(collarGeo, collarMat);

  // 4. Lower architectural stem finial (LatheGeometry)
  const stemPts = [
    new THREE.Vector2(0.01, -0.78),
    new THREE.Vector2(0.06, -0.68),
    new THREE.Vector2(0.03, -0.5),
    new THREE.Vector2(0.01, -0.46),
  ];
  const stemGeo = new THREE.LatheGeometry(stemPts, 16);
  const stemMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    metalness: 0.85,
    roughness: 0.28,
  });
  const stem = new THREE.Mesh(stemGeo, stemMat);
  group.add(stem);
  disposables.push(stemGeo, stemMat);

  // 5. Simplified collision proxy on layer 1 for high-speed raycasting
  const proxyGeo = new THREE.SphereGeometry(0.82, 12, 12);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitProxy = new THREE.Mesh(proxyGeo, proxyMat);
  hitProxy.layers.set(1);
  hitProxy.userData.hotspot = hotspot;
  group.add(hitProxy);
  disposables.push(proxyGeo, proxyMat);

  return {
    hotspot,
    group,
    ring,
    core,
    hitProxy,
    basePosition: pos.clone(),
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
