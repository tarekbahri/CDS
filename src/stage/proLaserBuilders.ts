import * as THREE from 'three';
import {
  COLOR_PALETTES,
  type AudioMetrics,
  type ConsoleState,
  type FixtureCalibration,
  type LaserPattern,
  type ProLaserModelId,
  type VoxelBlock,
} from '../types/stage';
import { resolveEffectiveCalibration } from './calibration';
import type { VoxelBlockInstance } from './fixtureBuilders';
import {
  SHARED_ALUMINUM_TRUSS_MAT,
  SHARED_BODY_MAT,
  SHARED_DARK_MAT,
  SHARED_OPTICAL_GLASS_MAT,
  SHARED_STEEL_MAT,
  SHARED_UNIT_BOX_GEO,
  SHARED_UNIT_WIRE_GEO,
  createInstancedLaserBeamMaterial,
  createSingleLaserBeamMaterial,
} from './sharedMaterials';

const _colA = new THREE.Color();
const _colB = new THREE.Color();
const _tmpCol = new THREE.Color();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _beamPos = new THREE.Vector3();
const _beamScale = new THREE.Vector3();
const _beamMat4 = new THREE.Matrix4();
const _emitterWorldOff = new THREE.Vector3();
const _focalDelta = new THREE.Vector3();
const _rootEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _rootQuat = new THREE.Quaternion();
const _invRootQuat = new THREE.Quaternion();
const _forwardVec = new THREE.Vector3();

function isGroupEnabledForModel(modelId: ProLaserModelId, cs: ConsoleState): boolean {
  const groups = cs.activeGroups;
  if (!groups) return true;
  if (modelId === 'ivl_photon') return groups.ivlCurtains;
  if (modelId === 'kvant_architect') return groups.skyLasers;
  if (modelId === 'beambar_10r') return groups.beamBars;
  return groups.allLasers;
}

function resolveLaserGroupParams(
  modelId: ProLaserModelId,
  data: VoxelBlock,
  time: number,
  consoleState: ConsoleState,
  _audio: AudioMetrics,
  globalPrimary: THREE.Color,
  globalSecondary: THREE.Color,
  defaultColorHex?: string
): {
  enabled: boolean;
  pattern: LaserPattern;
  primary: THREE.Color;
  secondary: THREE.Color;
  isRainbow: boolean;
  cal: FixtureCalibration;
} {
  const cal = resolveEffectiveCalibration(data, consoleState);
  const dmxOn = consoleState.dmxGroups ? consoleState.dmxGroups[cal.dmxGroup] !== false : true;
  const ov = consoleState.laserGroups?.[modelId];
  const groupOn = isGroupEnabledForModel(modelId, consoleState) && dmxOn;
  const enabled = groupOn && (ov ? ov.enabled : true);
  const pattern: LaserPattern =
    ov && ov.pattern !== 'inherit' ? ov.pattern : consoleState.laserPattern;

  const dualSplit = consoleState.laserDualSplit ?? consoleState.dualColorSplit;
  const globalLaserPal = consoleState.laserColorPalette;
  const isGlobalRainbow =
    globalLaserPal === 'rainbow' || (!globalLaserPal && consoleState.colorPalette === 'rainbow');

  if (!ov || ov.colorPalette === 'inherit') {
    if (defaultColorHex && !isGlobalRainbow) {
      _colA.copy(globalPrimary);
      _colB.copy(globalSecondary);
      return {
        enabled,
        pattern,
        primary: _colA,
        secondary: _colB,
        isRainbow: false,
        cal,
      };
    }
    _colA.copy(globalPrimary);
    _colB.copy(globalSecondary);
    return {
      enabled,
      pattern,
      primary: _colA,
      secondary: _colB,
      isRainbow: isGlobalRainbow,
      cal,
    };
  }

  if (ov.colorPalette === 'rainbow') {
    const h1 = (time * (0.15 * consoleState.rainbowSpeed)) % 1;
    _colA.setHSL(h1, 1, 0.55);
    _colB.setHSL(dualSplit ? (h1 + 0.45) % 1 : h1, 1, 0.55);
    return { enabled, pattern, primary: _colA, secondary: _colB, isRainbow: true, cal };
  }

  if (ov.colorPalette === 'custom') {
    _colA.set(ov.customColor || '#00f0ff');
    if (dualSplit) {
      _colB.set(consoleState.secondaryCustomColor || '#ff1ead');
    } else {
      _colB.copy(_colA);
    }
    return { enabled, pattern, primary: _colA, secondary: _colB, isRainbow: false, cal };
  }

  const pal = COLOR_PALETTES[ov.colorPalette] ?? COLOR_PALETTES.cyan;
  _colA.set(pal.primary);
  _colB.set(dualSplit ? pal.secondary : pal.primary);
  return { enabled, pattern, primary: _colA, secondary: _colB, isRainbow: false, cal };
}

function updateSingleLaserUniforms(
  mat: THREE.ShaderMaterial,
  color: THREE.Color,
  intensity: number,
  haze: number,
  overdrive: number
) {
  (mat.uniforms.uColor.value as THREE.Color).copy(color);
  mat.uniforms.uIntensity.value = intensity;
  mat.uniforms.uHaze.value = haze;
  mat.uniforms.uOverdrive.value = overdrive;
}

function computeManualFocusAngles(
  data: VoxelBlock,
  emitterLocalY: number,
  emitterLocalZ: number,
  cs: ConsoleState,
  cal?: FixtureCalibration
): { focalYaw: number; focalPitch: number } {
  _rootEuler.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0, 'YXZ');
  _rootQuat.setFromEuler(_rootEuler);
  _invRootQuat.copy(_rootQuat).invert();

  _emitterWorldOff.set(0, emitterLocalY, emitterLocalZ).applyQuaternion(_rootQuat);
  const wx = data.gx + _emitterWorldOff.x;
  const wy = data.gy + _emitterWorldOff.y;
  const wz = data.gz + _emitterWorldOff.z;

  _forwardVec.set(0, 0, 1).applyQuaternion(_rootQuat);
  const focusY = 0.4 + cs.manualTiltHeight * 9.0 - cs.moverTiltOffset * 3.5;

  let focusX: number;
  let focusZ: number;
  if (_forwardVec.z > 0.35) {
    focusX = cs.moverPanOffset * 11.5;
    focusZ = Math.max(wz + 4.0, 10.5);
  } else {
    const lateralX = -_forwardVec.z;
    const lateralZ = _forwardVec.x;
    focusX = wx + _forwardVec.x * 10.5 + lateralX * cs.moverPanOffset * 6.5;
    focusZ = wz + _forwardVec.z * 10.5 + lateralZ * cs.moverPanOffset * 6.5;
  }

  _focalDelta.set(focusX - wx, focusY - wy, focusZ - wz).applyQuaternion(_invRootQuat);
  const horiz = Math.hypot(_focalDelta.x, _focalDelta.z);
  const baseYaw = Math.atan2(_focalDelta.x, _focalDelta.z) + (cal ? cal.panOffset * 0.9 : 0);
  const rawPitch =
    Math.atan2(_focalDelta.y, Math.max(0.001, horiz)) + (cal ? cal.tiltOffset * 0.65 : 0);
  const focalYaw = cal ? baseYaw * cal.scanSafetyMaxPan : baseYaw;
  const focalPitch = cal ? Math.max(cal.scanSafetyMinTilt, rawPitch) : rawPitch;
  return { focalYaw, focalPitch };
}

function attachBoxHitbox(root: THREE.Group, id: string) {
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitBox = new THREE.Mesh(SHARED_UNIT_BOX_GEO, hitMat);
  hitBox.position.set(0, 0.5, 0);
  hitBox.userData.blockId = id;
  hitBox.userData.isCollider = true;
  hitBox.userData.excludeFromBounds = true;
  root.add(hitBox);

  const wireMat = new THREE.LineBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.95,
  });
  const highlightWire = new THREE.LineSegments(SHARED_UNIT_WIRE_GEO, wireMat);
  highlightWire.scale.set(1.03, 1.03, 1.03);
  highlightWire.position.set(0, 0.5, 0);
  highlightWire.visible = false;
  highlightWire.userData.excludeFromBounds = true;
  root.add(highlightWire);
  return { hitBox, highlightWire, hitMat, wireMat };
}

function attachLaserChassisHardware(
  root: THREE.Group,
  chW: number,
  chH: number,
  chD: number,
  cy: number,
  disposables: Array<{ dispose: () => void }>
) {
  // Side Cooling Heatsink Fin Bars
  const ventGeo = new THREE.BoxGeometry(0.018, chH * 0.62, chD * 0.66);
  for (const sx of [-chW / 2 - 0.008, chW / 2 + 0.008]) {
    const vent = new THREE.Mesh(ventGeo, SHARED_STEEL_MAT);
    vent.position.set(sx, cy, 0);
    root.add(vent);
  }
  // Top Rigging Yoke Handle + Truss C-Clamp
  const barGeo = new THREE.BoxGeometry(chW * 0.72, 0.032, 0.06);
  const bar = new THREE.Mesh(barGeo, SHARED_STEEL_MAT);
  bar.position.set(0, cy + chH / 2 + 0.045, 0);
  const clampGeo = new THREE.TorusGeometry(0.036, 0.01, 6, 10, Math.PI * 1.45);
  const clamp = new THREE.Mesh(clampGeo, SHARED_ALUMINUM_TRUSS_MAT);
  clamp.position.set(0, cy + chH / 2 + 0.08, 0);
  root.add(bar, clamp);
  disposables.push(ventGeo, barGeo, clampGeo);
}

function computePatternAngles(
  pattern: LaserPattern,
  i: number,
  count: number,
  t: number,
  focalYaw: number,
  focalPitch: number,
  cs: ConsoleState,
  cal?: FixtureCalibration
): { yaw: number; pitch: number; visible: boolean; pOff: number; isSec: boolean } {
  const u = i / Math.max(1, count - 1);
  const centered = u * 2 - 1;

  const spreadMul = 0.25 + (cs.beamSpread ?? 0.5) * 1.5;
  const rotVal = cs.patternRotate ?? 0;
  const rotStrength = Math.max(cs.beamTwist ? 0.65 : 0, rotVal);
  const twist = rotStrength > 0.005 ? rotStrength * Math.PI * 2 + t * rotStrength * 2.2 : 0;

  const panScan = cs.horizontalPanScan ? Math.sin(t * 1.25) * 0.28 : 0;
  const vertWave = cs.manualTiltHold
    ? 0
    : cs.verticalSweep
    ? Math.sin(t * 1.65) * 0.22
    : 0;
  const prismSpread = cs.prismGobo ? Math.sin(i * 1.7 + twist) * 0.11 : 0;

  let yaw = focalYaw + panScan;
  let pitch = focalPitch + vertWave;
  let visible = true;
  let pOff = 0;
  let isSec = false;

  if (pattern === 'fan') {
    yaw = focalYaw + panScan + centered * (0.72 * spreadMul + prismSpread);
    pitch = focalPitch + vertWave + Math.sin(twist) * centered * 0.22;
  } else if (pattern === 'x_beams') {
    const half = Math.floor(count / 2);
    const isDiagonalB = i >= half;
    const subU = (isDiagonalB ? i - half : i) / Math.max(1, (isDiagonalB ? count - half : half) - 1);
    const subCentered = subU * 2 - 1;
    const tiltSlope = isDiagonalB ? -0.44 : 0.44;
    const rotAngle = twist * 0.55;
    const rawX = subCentered * 0.78 * spreadMul;
    const rawY = subCentered * tiltSlope * spreadMul;
    const rx = rawX * Math.cos(rotAngle) - rawY * Math.sin(rotAngle);
    const ry = rawX * Math.sin(rotAngle) + rawY * Math.cos(rotAngle);
    yaw = focalYaw + panScan + rx;
    pitch = focalPitch + vertWave + ry;
    isSec = isDiagonalB;
    pOff = isDiagonalB ? 0.35 : 0;
  } else if (pattern === 'tunnel') {
    const a = u * Math.PI * 2 + twist + t * 0.85;
    const r = (0.34 + (cs.prismGobo ? 0.08 : 0)) * spreadMul;
    yaw = focalYaw + panScan + Math.cos(a) * r;
    pitch = focalPitch + vertWave + Math.sin(a) * r * 0.75;
  } else if (pattern === 'liquid_sky') {
    yaw = focalYaw + panScan + centered * 1.05 * spreadMul;
    pitch =
      focalPitch +
      vertWave +
      Math.sin(u * Math.PI * 2.5 + t * 1.4 + twist) * 0.08 * (0.6 + spreadMul * 0.4);
  } else if (pattern === 'grid_3d') {
    const half = Math.floor(count / 2);
    const isH = i < half;
    const su = (isH ? i : i - half) / Math.max(1, half - 1) - 0.5;
    const rawX = isH ? su * 1.18 * spreadMul : Math.sin(twist + su * 2.2) * 0.25 * spreadMul;
    const rawY = isH ? Math.sin(twist + su * 2.0) * 0.08 : su * 0.52 * spreadMul;
    const rotA = twist * 0.35;
    yaw = focalYaw + panScan + rawX * Math.cos(rotA) - rawY * Math.sin(rotA);
    pitch = focalPitch + vertWave + rawX * Math.sin(rotA) + rawY * Math.cos(rotA);
    isSec = !isH;
  } else if (pattern === 'parallel_curtain') {
    yaw = focalYaw * 0.65 + panScan + centered * 0.68 * spreadMul;
    pitch =
      focalPitch +
      vertWave +
      Math.sin(twist + u * Math.PI) * 0.08 +
      (cs.prismGobo ? (i % 2 === 0 ? 0.05 : -0.05) : 0);
    isSec = i % 2 === 1;
  } else if (pattern === 'ivl_curtain') {
    const plane = i % 3;
    const sub = Math.floor(i / 3) / Math.max(1, count / 3 - 1) - 0.5;
    const rawX = ((plane - 1) * 0.52 + sub * 0.36) * spreadMul;
    const rawY = cs.ivlCurtainTilt * 0.55 + Math.cos(t * 1.1 + plane) * 0.09;
    const rotA = twist * 0.45;
    yaw = focalYaw + panScan + rawX * Math.cos(rotA) - rawY * Math.sin(rotA);
    pitch = focalPitch + vertWave + rawX * Math.sin(rotA) + rawY * Math.cos(rotA);
    isSec = plane === 1;
    pOff = plane * 0.2;
  } else if (pattern === 'cone') {
    const a = u * Math.PI * 2 - twist - t * 1.2;
    const r = (0.26 + Math.sin(t * 1.5) * 0.1 + (cs.prismGobo ? 0.08 : 0)) * spreadMul;
    yaw = focalYaw + panScan + Math.cos(a) * r;
    pitch = focalPitch + vertWave + Math.sin(a) * r * 0.82;
  } else if (pattern === 'logo_text') {
    const framePos = i % 4;
    const seg = Math.floor(i / 4) / Math.max(1, count / 4 - 1) - 0.5;
    let rawX = 0;
    let rawY = 0;
    if (framePos === 0) {
      rawX = seg * 0.75 * spreadMul;
      rawY = 0.18 * spreadMul;
    } else if (framePos === 1) {
      rawX = seg * 0.75 * spreadMul;
      rawY = -0.18 * spreadMul;
    } else if (framePos === 2) {
      rawX = -0.375 * spreadMul;
      rawY = seg * 0.36 * spreadMul;
      isSec = true;
    } else {
      rawX = 0.375 * spreadMul;
      rawY = seg * 0.36 * spreadMul;
      isSec = true;
    }
    const rotA = twist * 0.35;
    yaw = focalYaw + panScan + rawX * Math.cos(rotA) - rawY * Math.sin(rotA);
    pitch = focalPitch + vertWave + rawX * Math.sin(rotA) + rawY * Math.cos(rotA);
  } else if (pattern === 'double_helix') {
    const strand = i % 2 === 0 ? 1 : -1;
    const a = u * Math.PI * 4 + t * 1.8 + twist;
    const helixR = 0.26 * spreadMul;
    yaw = focalYaw + panScan + Math.cos(a) * helixR * strand + centered * 0.52 * spreadMul;
    pitch = focalPitch + vertWave + Math.sin(a) * helixR * 0.78 * strand;
    isSec = strand < 0;
  } else if (pattern === 'prism_starburst') {
    const arms = 6;
    const armIdx = i % arms;
    const rayStep = Math.floor(i / arms) / Math.max(1, Math.ceil(count / arms) - 1);
    const baseAngle = (armIdx / arms) * Math.PI * 2 + twist + t * 0.5;
    const burstR = (0.14 + rayStep * 0.44) * spreadMul;
    const subSplit = (rayStep - 0.5) * 0.11;
    yaw = focalYaw + panScan + Math.cos(baseAngle + subSplit) * burstR;
    pitch = focalPitch + vertWave + Math.sin(baseAngle + subSplit) * burstR * 0.82;
    isSec = armIdx % 2 === 1;
    pOff = armIdx / arms;
  } else if (pattern === 'sine_wave_sheet') {
    yaw = focalYaw + panScan + centered * 0.94 * spreadMul;
    pitch =
      focalPitch +
      vertWave +
      Math.sin(u * Math.PI * 3.5 + t * 2.4 + twist) * 0.2 * (0.5 + spreadMul * 0.5);
    isSec = Math.sin(u * Math.PI * 3.5 + t * 2.4 + twist) < 0;
  } else if (pattern === 'sky_pillars') {
    const pillars = 6;
    const pillarIdx = i % pillars;
    const subIdx = Math.floor(i / pillars) / Math.max(1, Math.ceil(count / pillars) - 1) - 0.5;
    const pillarX = (pillarIdx / (pillars - 1) - 0.5) * 1.12 * spreadMul;
    const sway = Math.sin(twist + pillarIdx * 0.85) * 0.12;
    yaw = focalYaw * 0.45 + panScan * 0.35 + pillarX + subIdx * 0.045 + sway;
    pitch = Math.max(0.52, 0.78 + focalPitch * 0.32 + Math.cos(twist + pillarIdx) * 0.14);
    isSec = pillarIdx % 2 === 1;
    pOff = pillarIdx * 0.15;
  } else if (pattern === 'cross_matrix') {
    const half = Math.floor(count / 2);
    const isRow = i < half;
    const idxInGroup = isRow ? i : i - half;
    const groupCount = isRow ? half : count - half;
    const lineCount = 3;
    const lineIdx = idxInGroup % lineCount;
    const posOnLine =
      Math.floor(idxInGroup / lineCount) /
        Math.max(1, Math.ceil(groupCount / lineCount) - 1) -
      0.5;
    const lineOffset = (lineIdx / (lineCount - 1) - 0.5) * 0.48 * spreadMul;
    const rawX = isRow ? posOnLine * 1.12 * spreadMul : lineOffset * 1.5;
    const rawY = isRow ? lineOffset : posOnLine * 0.52 * spreadMul;
    const rotA = twist * 0.5;
    yaw = focalYaw + panScan + rawX * Math.cos(rotA) - rawY * Math.sin(rotA);
    pitch = focalPitch + vertWave + rawX * Math.sin(rotA) + rawY * Math.cos(rotA);
    isSec = !isRow;
    pOff = lineIdx * 0.2;
  } else if (pattern === 'kaleidoscope') {
    const mirrors = 8;
    const sector = i % mirrors;
    const ring = Math.floor(i / mirrors) / Math.max(1, Math.ceil(count / mirrors) - 1);
    const mirrorSign = sector % 2 === 0 ? 1 : -1;
    const baseA = (sector / mirrors) * Math.PI * 2 + twist * mirrorSign + t * 0.65 * mirrorSign;
    const petalR =
      (0.14 + 0.36 * Math.abs(Math.sin(ring * Math.PI + t * 0.9 + twist))) * spreadMul;
    yaw = focalYaw + panScan + Math.cos(baseA) * petalR;
    pitch = focalPitch + vertWave + Math.sin(baseA) * petalR * 0.84;
    isSec = sector % 2 === 1;
    pOff = (sector / mirrors) * 0.5;
  } else if (pattern === 'wave') {
    yaw = focalYaw + panScan + centered * 0.86 * spreadMul;
    pitch = focalPitch + vertWave + Math.sin(u * Math.PI * 3 + t * 2.4 + twist) * 0.18;
  } else if (pattern === 'matrix') {
    const col = i % 7;
    const row = Math.floor(i / 7);
    yaw = focalYaw + panScan + (col / 6 - 0.5) * 1.05 * spreadMul;
    pitch = focalPitch + vertWave + (row / 3 - 0.5) * 0.44 * spreadMul;
    visible = !cs.chopShutter || Math.floor(t * 4 + i) % 3 !== 0;
  } else if (pattern === 'spiral') {
    const a = u * Math.PI * 5 + t * 1.8 + twist;
    const r = (0.06 + u * 0.44) * spreadMul;
    yaw = focalYaw + panScan + Math.cos(a) * r;
    pitch = focalPitch + vertWave + Math.sin(a) * r * 0.82;
  } else if (pattern === 'prism_split') {
    const cl = i % 4;
    const su = Math.floor(i / 4) / Math.max(1, count / 4 - 1) - 0.5;
    yaw = focalYaw + panScan + ((cl - 1.5) * 0.32 + su * 0.2) * spreadMul;
    pitch = focalPitch + vertWave + Math.cos(twist + cl * 1.3) * 0.15;
    pOff = cl * 0.22;
  } else if (pattern === 'horizon_sweep') {
    yaw = focalYaw + panScan + centered * 1.24 * spreadMul;
    pitch = focalPitch + vertWave + Math.sin(u * Math.PI * 2 + t * 1.6) * 0.08;
  }

  if (cal) {
    yaw = focalYaw + (yaw - focalYaw) * cal.scanSafetyMaxPan;
    pitch = Math.max(cal.scanSafetyMinTilt, pitch);
  }

  return { yaw, pitch, visible, pOff, isSec };
}

// 1. Minuit Une IVL Photon — Octagonal housing projecting 3D volumetric light curtains & planes
function buildIvlPhoton(data: VoxelBlock, glowTex: THREE.Texture): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.1, 0.22), SHARED_DARK_MAT);
  yoke.position.set(0, 0.05, 0);
  const clampGeo = new THREE.TorusGeometry(0.038, 0.01, 6, 10, Math.PI * 1.45);
  const clamp = new THREE.Mesh(clampGeo, SHARED_STEEL_MAT);
  clamp.position.set(0, 0.015, 0);
  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.065, 10, 24),
    SHARED_BODY_MAT
  );
  outerRing.position.set(0, 0.48, 0);
  const innerDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.31, 0.31, 0.1, 20),
    SHARED_DARK_MAT
  );
  innerDisc.rotation.x = Math.PI / 2;
  innerDisc.position.set(0, 0.48, -0.02);
  const coreDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.14, 16),
    SHARED_ALUMINUM_TRUSS_MAT
  );
  coreDisc.rotation.x = Math.PI / 2;
  coreDisc.position.set(0, 0.48, 0.01);
  const lensMat = new THREE.MeshBasicMaterial({ color: 0x080a0f, toneMapped: false });
  const lensRing = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.27, 20), lensMat);
  lensRing.position.set(0, 0.48, 0.045);
  const flareMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x00f0ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flareSprite = new THREE.Sprite(flareMat);
  flareSprite.position.set(0, 0.48, 0.08);
  flareSprite.scale.setScalar(0.65);
  flareSprite.visible = false;
  flareSprite.userData.excludeFromBounds = true;
  root.add(yoke, clamp, outerRing, innerDisc, coreDisc, lensRing, flareSprite);

  const curtainGroup = new THREE.Group();
  curtainGroup.position.set(0, 0.48, 0.08);
  curtainGroup.visible = false;
  curtainGroup.userData.excludeFromBounds = true;
  root.add(curtainGroup);

  const PLANE_COUNT = 8;
  const planeGeo = new THREE.BufferGeometry();
  const verts = new Float32Array([
    -0.25, 0, 0,
    0.25, 0, 0,
    1.9, 1.4, 15.0,
    -1.9, 1.4, 15.0,
  ]);
  planeGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  planeGeo.setIndex([0, 1, 2, 0, 2, 3]);
  planeGeo.computeVertexNormals();

  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        -0.25, 0, 0, -1.9, 1.4, 15.0,
        0.25, 0, 0, 1.9, 1.4, 15.0,
        -1.9, 1.4, 15.0, 1.9, 1.4, 15.0,
      ]),
      3
    )
  );

  const curtains: Array<{
    pivot: THREE.Group;
    planeMat: THREE.MeshBasicMaterial;
    edgeMat: THREE.LineBasicMaterial;
  }> = [];

  for (let i = 0; i < PLANE_COUNT; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.z = (i / PLANE_COUNT) * Math.PI * 2;
    const planeMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });
    const plane = new THREE.Mesh(planeGeo, planeMat);
    const edges = new THREE.LineSegments(edgeGeo, edgeMat);
    plane.frustumCulled = false;
    edges.frustumCulled = false;
    pivot.add(plane, edges);
    curtainGroup.add(pivot);
    disposables.push(planeMat, edgeMat);
    curtains.push({ pivot, planeMat, edgeMat });
  }

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.42, 0, -0.11),
    new THREE.Vector3(0.42, 0.91, 0.11)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachBoxHitbox(root, data.id);
  disposables.push(
    yoke.geometry,
    clampGeo,
    outerRing.geometry,
    innerDisc.geometry,
    coreDisc.geometry,
    lensRing.geometry,
    lensMat,
    flareMat,
    planeGeo,
    edgeGeo,
    hitMat,
    wireMat
  );

  const inst: VoxelBlockInstance = {
    data,
    root,
    hitBox,
    highlightWire,
    boxW: 1,
    boxH: 1,
    boxD: 1,
    setEraserHover(h) {
      highlightWire.visible = h;
    },
    update(time, _d, cs, audio, gp, gs, idx) {
      const grp = resolveLaserGroupParams('ivl_photon', inst.data, time, cs, audio, gp, gs);
      const { cal } = grp;
      const activePower = cs.masterPower && !cs.momentaryBlackoutHold;
      if (!activePower || !grp.enabled || grp.pattern === 'blackout' || cs.masterDimmer <= 0.01) {
        curtainGroup.visible = false;
        flareSprite.visible = false;
        lensMat.color.setHex(0x080a0f);
        return;
      }

      const wallNow = performance.now() * 0.001;
      const strobeGate = cs.manualStrobeHold ? (Math.sin(wallNow * 44) > 0 ? 1 : 0.04) : 1;
      const chopGate = cs.chopShutter ? (Math.sin(time * 24 + idx * 0.5) > -0.1 ? 1 : 0.08) : 1;
      const overdrive = cs.laserOverdriveHold ? 1.5 : 1.0;
      const dim = cs.masterDimmer * strobeGate * chopGate;

      const { focalYaw, focalPitch } = computeManualFocusAngles(inst.data, 0.48, 0.08, cs, cal);
      lensMat.color.copy(grp.primary).multiplyScalar(1.35 * dim * overdrive);
      flareSprite.visible = dim > 0.04;
      flareMat.color.copy(grp.primary);
      flareMat.opacity = Math.min(0.6, dim * overdrive * 0.36);
      curtainGroup.visible = true;
      const t = time + idx * 0.4;
      const vertSweep = cs.manualTiltHold ? 0 : cs.verticalSweep ? Math.sin(t * 1.5) * 0.25 : 0;
      const panScan =
        (cs.horizontalPanScan ? Math.sin(t * 1.1) * 0.28 : 0) * cal.scanSafetyMaxPan;

      const desiredRotX = cs.ivlCurtainTilt + cal.ivlCurtainTilt - focalPitch * 0.85 + vertSweep;
      curtainGroup.rotation.x = Math.min(-cal.scanSafetyMinTilt + 0.2, desiredRotX);
      curtainGroup.rotation.y = focalYaw * 0.65 + panScan;
      const rotStrength = Math.max(cs.beamTwist ? 0.65 : 0, cs.patternRotate ?? 0);
      curtainGroup.rotation.z =
        rotStrength > 0.005 ? rotStrength * Math.PI * 2 + t * rotStrength * 1.4 : 0;

      const hazeGain = 0.72 + cs.hazeDensity * 0.75;
      const spreadScale = 0.5 + (cs.beamSpread ?? 0.5) * 1.1;
      const effZoom = THREE.MathUtils.clamp(cs.beamZoom * cal.beamThickness, 0.35, 2.8);
      for (let i = 0; i < curtains.length; i++) {
        const c = curtains[i];
        const open = (0.28 + (effZoom - 1.0) * 0.24 + (cs.prismGobo ? 0.14 : 0)) * spreadScale;
        c.pivot.rotation.x = open * 0.35;
        if (grp.isRainbow || grp.pattern === 'prism_split' || grp.pattern === 'prism_starburst') {
          _tmpCol.setHSL(
            (((time * 0.18 * cs.rainbowSpeed + i / PLANE_COUNT) % 1) + 1) % 1,
            1,
            0.56
          );
        } else {
          _tmpCol.copy(i % 2 === 0 ? grp.primary : grp.secondary);
        }
        c.planeMat.color.copy(_tmpCol);
        c.planeMat.opacity = Math.min(0.48, 0.18 * hazeGain * dim * overdrive);
        c.edgeMat.color.copy(_tmpCol);
        c.edgeMat.opacity = Math.min(0.98, 0.82 * dim * overdrive);
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
  return inst;
}

// 2. KVANT Architect W500B — Ultra-thick sky-piercing vertical columns (lightweight additive shader)
function buildKvantArchitect(data: VoxelBlock, glowTex: THREE.Texture): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 0.68), SHARED_DARK_MAT);
  cab.position.set(0, 0.26, 0);
  const shroud = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.28, 0.18, 12),
    SHARED_ALUMINUM_TRUSS_MAT
  );
  shroud.position.set(0, 0.58, 0);
  const lensGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.21, 0.03, 14),
    SHARED_OPTICAL_GLASS_MAT
  );
  lensGlass.position.set(0, 0.665, 0);
  const ventGeo = new THREE.BoxGeometry(0.03, 0.34, 0.48);
  for (const vx of [-0.355, 0.355]) {
    const v = new THREE.Mesh(ventGeo, SHARED_STEEL_MAT);
    v.position.set(vx, 0.26, 0);
    root.add(v);
  }
  const flareMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x00ff66,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flareSprite = new THREE.Sprite(flareMat);
  flareSprite.position.set(0, 0.72, 0);
  flareSprite.scale.setScalar(1.05);
  flareSprite.visible = false;
  flareSprite.userData.excludeFromBounds = true;
  root.add(cab, shroud, lensGlass, flareSprite);

  const skyGroup = new THREE.Group();
  skyGroup.position.set(0, 0.62, 0);
  skyGroup.visible = false;
  skyGroup.userData.excludeFromBounds = true;
  root.add(skyGroup);

  const skyLen = 42;
  const coreGeo = new THREE.CylinderGeometry(0.32, 0.2, skyLen, 12, 1, true);
  coreGeo.translate(0, skyLen / 2, 0);
  const coreMat = createSingleLaserBeamMaterial();
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.frustumCulled = false;

  const haloGeo = new THREE.CylinderGeometry(0.85, 0.34, skyLen, 12, 1, true);
  haloGeo.translate(0, skyLen / 2, 0);
  const haloMat = createSingleLaserBeamMaterial();
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.frustumCulled = false;
  skyGroup.add(coreMesh, haloMesh);

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.36, 0, -0.34),
    new THREE.Vector3(0.36, 0.68, 0.34)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachBoxHitbox(root, data.id);
  disposables.push(
    cab.geometry,
    shroud.geometry,
    lensGlass.geometry,
    ventGeo,
    flareMat,
    coreGeo,
    coreMat,
    haloGeo,
    haloMat,
    hitMat,
    wireMat
  );

  const inst: VoxelBlockInstance = {
    data,
    root,
    hitBox,
    highlightWire,
    boxW: 1,
    boxH: 1,
    boxD: 1,
    setEraserHover(h) {
      highlightWire.visible = h;
    },
    update(time, _d, cs, audio, gp, gs) {
      const grp = resolveLaserGroupParams('kvant_architect', inst.data, time, cs, audio, gp, gs);
      const { cal } = grp;
      const activePower = cs.masterPower && !cs.momentaryBlackoutHold;
      if (!activePower || !grp.enabled || grp.pattern === 'blackout' || cs.masterDimmer <= 0.01) {
        skyGroup.visible = false;
        flareSprite.visible = false;
        return;
      }
      skyGroup.visible = true;
      const wallNow = performance.now() * 0.001;
      const strobeGate = cs.manualStrobeHold ? (Math.sin(wallNow * 44) > 0 ? 1 : 0.04) : 1;
      const chopGate = cs.chopShutter ? (Math.sin(time * 24) > -0.1 ? 1 : 0.08) : 1;
      const overdrive = cs.laserOverdriveHold ? 1.55 : 1.0;
      const dim = cs.masterDimmer * strobeGate * chopGate;
      flareSprite.visible = dim > 0.04;
      flareMat.color.copy(grp.primary);
      flareMat.opacity = Math.min(0.75, dim * overdrive * 0.45);

      const widthScale = THREE.MathUtils.clamp(cs.beamZoom * cal.beamThickness, 0.35, 3.0);
      skyGroup.scale.set(widthScale, 1, widthScale);
      const tiltBias =
        (cs.manualTiltHeight - 0.5) * 0.35 - cs.moverTiltOffset * 0.25 + cal.tiltOffset * 0.4;
      const sweepOffset =
        !cs.manualTiltHold && cs.verticalSweep ? Math.sin(time * 1.4) * 0.14 : 0;
      const panBias =
        (cs.moverPanOffset * 0.25 +
          (cs.horizontalPanScan ? Math.sin(time * 1.1) * 0.14 : 0)) *
          cal.scanSafetyMaxPan +
        cal.panOffset * 0.45;
      skyGroup.rotation.set(tiltBias + sweepOffset, 0, -panBias);

      updateSingleLaserUniforms(
        coreMat,
        grp.primary,
        dim * overdrive * 1.2,
        cs.hazeDensity,
        cs.laserOverdriveHold ? 1 : 0
      );
      updateSingleLaserUniforms(
        haloMat,
        grp.secondary,
        dim * overdrive * (0.28 + cs.hazeDensity * 0.35),
        cs.hazeDensity,
        cs.laserOverdriveHold ? 0.6 : 0
      );
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
  return inst;
}

// 4. Laserworld tarm 20 — 3D Wireframe Geometric Shapes & Tunnels
function buildTarm20(data: VoxelBlock, glowTex: THREE.Texture): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.48), SHARED_BODY_MAT);
  cab.position.set(0, 0.2, 0);
  attachLaserChassisHardware(root, 0.46, 0.26, 0.48, 0.2, disposables);
  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.14, 0.04),
    SHARED_ALUMINUM_TRUSS_MAT
  );
  bezel.position.set(0, 0.22, 0.24);
  const apGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.1), SHARED_OPTICAL_GLASS_MAT);
  apGlass.position.set(0, 0.22, 0.262);
  const flareMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x00f0ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flareSprite = new THREE.Sprite(flareMat);
  flareSprite.position.set(0, 0.22, 0.29);
  flareSprite.scale.setScalar(0.44);
  flareSprite.visible = false;
  flareSprite.userData.excludeFromBounds = true;
  root.add(cab, bezel, apGlass, flareSprite);

  const projGroup = new THREE.Group();
  projGroup.position.set(0, 0.22, 0.26);
  projGroup.visible = false;
  projGroup.userData.excludeFromBounds = true;
  root.add(projGroup);

  const wireMat = new THREE.LineBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
  });
  const cubeWire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(2.6, 2.6, 2.6)),
    wireMat
  );
  cubeWire.position.set(0, 0, 9.5);
  cubeWire.frustumCulled = false;

  const octWire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.OctahedronGeometry(1.7, 0)),
    wireMat
  );
  octWire.position.set(0, 0, 9.5);
  octWire.frustumCulled = false;

  const rayGeo = new THREE.BufferGeometry();
  rayGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        0, 0, 0, -1.3, 1.3, 9.5,
        0, 0, 0, 1.3, 1.3, 9.5,
        0, 0, 0, -1.3, -1.3, 9.5,
        0, 0, 0, 1.3, -1.3, 9.5,
      ]),
      3
    )
  );
  const rayMat = new THREE.LineBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
  });
  const rays = new THREE.LineSegments(rayGeo, rayMat);
  rays.frustumCulled = false;
  projGroup.add(cubeWire, octWire, rays);

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.23, 0.07, -0.24),
    new THREE.Vector3(0.23, 0.33, 0.26)
  );

  const { hitBox, highlightWire, hitMat, wireMat: hlWireMat } = attachBoxHitbox(root, data.id);
  disposables.push(
    cab.geometry,
    bezel.geometry,
    apGlass.geometry,
    flareMat,
    wireMat,
    cubeWire.geometry,
    octWire.geometry,
    rayGeo,
    rayMat,
    hitMat,
    hlWireMat
  );

  const inst: VoxelBlockInstance = {
    data,
    root,
    hitBox,
    highlightWire,
    boxW: 1,
    boxH: 1,
    boxD: 1,
    setEraserHover(h) {
      highlightWire.visible = h;
    },
    update(time, _d, cs, audio, gp, gs, idx) {
      const grp = resolveLaserGroupParams('tarm_20', inst.data, time, cs, audio, gp, gs);
      const { cal } = grp;
      const activePower = cs.masterPower && !cs.momentaryBlackoutHold;
      if (!activePower || !grp.enabled || grp.pattern === 'blackout' || cs.masterDimmer <= 0.01) {
        projGroup.visible = false;
        flareSprite.visible = false;
        return;
      }
      projGroup.visible = true;
      const wallNow = performance.now() * 0.001;
      const strobeGate = cs.manualStrobeHold ? (Math.sin(wallNow * 44) > 0 ? 1 : 0.04) : 1;
      const chopGate = cs.chopShutter ? (Math.sin(time * 24 + idx) > -0.1 ? 1 : 0.08) : 1;
      const overdrive = cs.laserOverdriveHold ? 1.5 : 1.0;
      const dim = cs.masterDimmer * strobeGate * chopGate;
      flareSprite.visible = dim > 0.04;
      flareMat.color.copy(grp.primary);
      flareMat.opacity = Math.min(0.65, dim * overdrive * 0.42);

      const { focalYaw, focalPitch } = computeManualFocusAngles(inst.data, 0.22, 0.26, cs, cal);
      const t = time + idx * 0.5;
      const panScan =
        (cs.horizontalPanScan ? Math.sin(t * 1.1) * 0.24 : 0) * cal.scanSafetyMaxPan;
      const vertSweep = !cs.manualTiltHold && cs.verticalSweep ? Math.sin(t * 1.4) * 0.2 : 0;
      const safePitch = Math.max(cal.scanSafetyMinTilt, focalPitch + vertSweep);

      projGroup.rotation.set(-safePitch, focalYaw + panScan, 0);
      const rotStrength = Math.max(cs.beamTwist ? 0.65 : 0, cs.patternRotate ?? 0);
      const rotSpin = rotStrength * Math.PI * 2 + t * (0.4 + rotStrength * 1.8);
      const effScale = THREE.MathUtils.clamp(cs.beamZoom * cal.beamThickness, 0.35, 2.8);
      cubeWire.rotation.set(rotSpin * 0.65, rotSpin, rotSpin * 0.35);
      cubeWire.scale.setScalar(effScale);
      octWire.rotation.set(-rotSpin, rotSpin * 0.55, -rotSpin * 0.75);
      octWire.scale.setScalar(0.92 * effScale);
      wireMat.color.copy(grp.primary);
      wireMat.opacity = Math.min(1, 0.88 * dim * overdrive);
      rayMat.color.copy(grp.secondary);
      rayMat.opacity = Math.min(0.6, (0.28 + cs.hazeDensity * 0.35) * dim * overdrive);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
  return inst;
}

// 5. KVANT LogoLas 24 — Architectural Custom Text & Logo Projector
function buildKvantLogoLas(data: VoxelBlock, glowTex: THREE.Texture): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.56), SHARED_DARK_MAT);
  cab.position.set(0, 0.22, 0);
  attachLaserChassisHardware(root, 0.5, 0.3, 0.56, 0.22, disposables);
  const hood = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.16, 0.2, 12),
    SHARED_ALUMINUM_TRUSS_MAT
  );
  hood.rotation.x = Math.PI / 2;
  hood.position.set(0, 0.24, 0.32);
  const apGlass = new THREE.Mesh(new THREE.CircleGeometry(0.125, 14), SHARED_OPTICAL_GLASS_MAT);
  apGlass.position.set(0, 0.24, 0.422);
  const flareMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x00f0ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flareSprite = new THREE.Sprite(flareMat);
  flareSprite.position.set(0, 0.24, 0.44);
  flareSprite.scale.setScalar(0.48);
  flareSprite.visible = false;
  flareSprite.userData.excludeFromBounds = true;
  root.add(cab, hood, apGlass, flareSprite);

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const logoTex = new THREE.CanvasTexture(canvas);
  logoTex.colorSpace = THREE.SRGBColorSpace;

  let cachedText = '';
  const redrawText = (txt: string) => {
    cachedText = txt;
    ctx.clearRect(0, 0, 512, 128);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.strokeRect(9, 11, 494, 106);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 59px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((txt || 'BEYOND3D').slice(0, 14), 256, 65);
    logoTex.needsUpdate = true;
  };
  redrawText('BEYOND3D');

  const projGroup = new THREE.Group();
  projGroup.position.set(0, 0.24, 0.38);
  projGroup.visible = false;
  projGroup.userData.excludeFromBounds = true;
  root.add(projGroup);

  const logoMat = new THREE.MeshBasicMaterial({
    map: logoTex,
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const logoPlane = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 1.7), logoMat);
  logoPlane.position.set(0, 0, 10.5);
  logoPlane.frustumCulled = false;

  const coneGeo = new THREE.BufferGeometry();
  coneGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        0, 0, 0, -3.4, 0.85, 10.5,
        0, 0, 0, 3.4, 0.85, 10.5,
        0, 0, 0, -3.4, -0.85, 10.5,
        0, 0, 0, 3.4, -0.85, 10.5,
      ]),
      3
    )
  );
  const coneMat = new THREE.LineBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
  });
  const coneLines = new THREE.LineSegments(coneGeo, coneMat);
  coneLines.frustumCulled = false;
  projGroup.add(logoPlane, coneLines);

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.25, 0.07, -0.28),
    new THREE.Vector3(0.25, 0.38, 0.42)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachBoxHitbox(root, data.id);
  disposables.push(
    cab.geometry,
    hood.geometry,
    apGlass.geometry,
    flareMat,
    logoTex,
    logoMat,
    logoPlane.geometry,
    coneGeo,
    coneMat,
    hitMat,
    wireMat
  );

  const inst: VoxelBlockInstance = {
    data,
    root,
    hitBox,
    highlightWire,
    boxW: 1,
    boxH: 1,
    boxD: 1,
    setEraserHover(h) {
      highlightWire.visible = h;
    },
    update(time, _d, cs, audio, gp, gs) {
      const grp = resolveLaserGroupParams('kvant_logolas', inst.data, time, cs, audio, gp, gs);
      const { cal } = grp;
      const activePower = cs.masterPower && !cs.momentaryBlackoutHold;
      if (!activePower || !grp.enabled || grp.pattern === 'blackout' || cs.masterDimmer <= 0.01) {
        projGroup.visible = false;
        flareSprite.visible = false;
        return;
      }
      projGroup.visible = true;
      const desired = cs.logoLasText || 'BEYOND3D';
      if (desired !== cachedText) redrawText(desired);

      const wallNow = performance.now() * 0.001;
      const strobeGate = cs.manualStrobeHold ? (Math.sin(wallNow * 44) > 0 ? 1 : 0.04) : 1;
      const chopGate = cs.chopShutter ? (Math.sin(time * 24) > -0.1 ? 1 : 0.08) : 1;
      const overdrive = cs.laserOverdriveHold ? 1.5 : 1.0;
      const dim = cs.masterDimmer * strobeGate * chopGate;
      flareSprite.visible = dim > 0.04;
      flareMat.color.copy(grp.primary);
      flareMat.opacity = Math.min(0.65, dim * overdrive * 0.42);

      const { focalYaw, focalPitch } = computeManualFocusAngles(inst.data, 0.24, 0.38, cs, cal);
      const panScan =
        (cs.horizontalPanScan ? Math.sin(time * 0.9) * 0.16 : 0) * cal.scanSafetyMaxPan;
      const vertSweep = !cs.manualTiltHold && cs.verticalSweep ? Math.sin(time * 1.2) * 0.14 : 0;
      const safePitch = Math.max(cal.scanSafetyMinTilt, focalPitch + vertSweep);
      projGroup.rotation.set(-safePitch, focalYaw + panScan, 0);
      const logoScale = THREE.MathUtils.clamp(cs.beamZoom * cal.beamThickness, 0.35, 2.8);
      logoPlane.scale.set(logoScale, logoScale, 1);
      const rotStrength = Math.max(cs.beamTwist ? 0.65 : 0, cs.patternRotate ?? 0);
      const flipCompensation = Math.abs(inst.data.rotZ ?? 0) > Math.PI * 0.6 ? Math.PI : 0;
      logoPlane.rotation.z =
        flipCompensation +
        (rotStrength > 0.005 ? Math.sin(rotStrength * Math.PI * 2 + time * 1.4) * 0.25 : 0);
      logoMat.color.copy(grp.primary).multiplyScalar(1.3 * dim * overdrive);
      logoMat.opacity = Math.min(1, 0.9 * dim * overdrive);
      coneMat.color.copy(grp.secondary);
      coneMat.opacity = Math.min(0.55, (0.24 + cs.hazeDensity * 0.28) * dim * overdrive);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
  return inst;
}

// 8. Laserworld BeamBar 10R-638 — 10 apertures rendered in 1 InstancedMesh draw call
function buildBeamBar10R(data: VoxelBlock): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.16, 0.24), SHARED_BODY_MAT);
  bar.position.set(0, 0.2, 0);
  const clampGeo = new THREE.TorusGeometry(0.032, 0.009, 6, 10, Math.PI * 1.45);
  for (const cx of [-0.36, 0.36]) {
    const c = new THREE.Mesh(clampGeo, SHARED_STEEL_MAT);
    c.position.set(cx, 0.3, 0);
    root.add(c);
  }
  const heatBar = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.11, 0.03), SHARED_STEEL_MAT);
  heatBar.position.set(0, 0.2, -0.13);
  root.add(bar, heatBar);
  disposables.push(clampGeo, heatBar.geometry);

  const EMITTER_COUNT = 10;
  const lensGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.04, 8);
  lensGeo.rotateX(Math.PI / 2);
  const lensInst = new THREE.InstancedMesh(lensGeo, SHARED_ALUMINUM_TRUSS_MAT, EMITTER_COUNT);
  for (let i = 0; i < EMITTER_COUNT; i++) {
    const xOff = -0.42 + (i / 9) * 0.84;
    _beamMat4.makeTranslation(xOff, 0.2, 0.12);
    lensInst.setMatrixAt(i, _beamMat4);
  }
  lensInst.instanceMatrix.needsUpdate = true;
  root.add(lensInst);

  const arrGroup = new THREE.Group();
  arrGroup.position.set(0, 0.2, 0.13);
  arrGroup.visible = false;
  arrGroup.userData.excludeFromBounds = true;
  root.add(arrGroup);

  const rayGeo = new THREE.CylinderGeometry(0.012, 0.026, 1, 6, 1, true);
  rayGeo.translate(0, 0.5, 0);
  const colorArray = new Float32Array(EMITTER_COUNT * 3);
  const intensityArray = new Float32Array(EMITTER_COUNT);
  const colorAttr = new THREE.InstancedBufferAttribute(colorArray, 3);
  const intensityAttr = new THREE.InstancedBufferAttribute(intensityArray, 1);
  colorAttr.setUsage(THREE.DynamicDrawUsage);
  intensityAttr.setUsage(THREE.DynamicDrawUsage);
  rayGeo.setAttribute('aBeamColor', colorAttr);
  rayGeo.setAttribute('aBeamIntensity', intensityAttr);

  const beamMat = createInstancedLaserBeamMaterial();
  const beamInst = new THREE.InstancedMesh(rayGeo, beamMat, EMITTER_COUNT);
  beamInst.frustumCulled = false;
  arrGroup.add(beamInst);

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.49, 0.12, -0.12),
    new THREE.Vector3(0.49, 0.28, 0.14)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachBoxHitbox(root, data.id);
  disposables.push(bar.geometry, lensGeo, rayGeo, beamMat, hitMat, wireMat);

  const inst: VoxelBlockInstance = {
    data,
    root,
    hitBox,
    highlightWire,
    boxW: 1,
    boxH: 1,
    boxD: 1,
    setEraserHover(h) {
      highlightWire.visible = h;
    },
    update(time, _d, cs, audio, gp, gs, idx) {
      const grp = resolveLaserGroupParams('beambar_10r', inst.data, time, cs, audio, gp, gs, '#ff1428');
      const { cal } = grp;
      const activePower = cs.masterPower && !cs.momentaryBlackoutHold;
      if (!activePower || !grp.enabled || grp.pattern === 'blackout' || cs.masterDimmer <= 0.01) {
        arrGroup.visible = false;
        return;
      }
      arrGroup.visible = true;
      const wallNow = performance.now() * 0.001;
      const strobeGate = cs.manualStrobeHold ? (Math.sin(wallNow * 44) > 0 ? 1 : 0.04) : 1;
      const overdrive = cs.laserOverdriveHold ? 1.55 : 1.0;
      const dim = cs.masterDimmer * strobeGate;
      const t = time + idx * 0.3;

      beamMat.uniforms.uHaze.value = cs.hazeDensity;
      beamMat.uniforms.uOverdrive.value = cs.laserOverdriveHold ? 1 : 0;

      const { focalYaw, focalPitch } = computeManualFocusAngles(inst.data, 0.2, 0.13, cs, cal);
      const yaw =
        focalYaw * 0.72 +
        (cs.horizontalPanScan ? Math.sin(t * 1.15) * 0.24 : 0) * cal.scanSafetyMaxPan;
      const basePitch =
        focalPitch + (!cs.manualTiltHold && cs.verticalSweep ? Math.sin(t * 1.65) * 0.22 : 0);

      const len = 18.0;
      const spreadMul = 0.25 + (cs.beamSpread ?? 0.5) * 1.5;
      const rotStrength = Math.max(cs.beamTwist ? 0.65 : 0, cs.patternRotate ?? 0);
      const beamScale = THREE.MathUtils.clamp(cs.beamZoom * cal.beamThickness, 0.35, 3.0);
      _beamScale.set(beamScale, len, beamScale);

      for (let i = 0; i < EMITTER_COUNT; i++) {
        const xOff = -0.42 + (i / 9) * 0.84;
        const chopOff =
          cs.chopShutter && Math.floor(t * 10 + i) % 3 === 0 ? 0.08 : 1.0;
        const twistOff =
          rotStrength > 0.005
            ? Math.sin(rotStrength * Math.PI * 2 + t * (1.2 + rotStrength * 2.0) + (i / 9) * Math.PI * 2) *
              0.16
            : 0;
        const spreadDelta =
          grp.pattern === 'x_beams'
            ? (i < 5 ? 0.22 : -0.22) * ((i % 5) / 4 - 0.5) * spreadMul
            : grp.pattern === 'parallel_curtain' || grp.pattern === 'sky_pillars'
            ? 0
            : (i / 9 - 0.5) * (cs.prismGobo ? 0.38 : 0.22) * spreadMul;
        const spreadYaw = yaw + spreadDelta * cal.scanSafetyMaxPan;
        const pitch = Math.max(
          cal.scanSafetyMinTilt,
          grp.pattern === 'sky_pillars' ? Math.max(0.65, basePitch) : basePitch + twistOff
        );

        _dir
          .set(
            Math.sin(spreadYaw) * Math.cos(pitch),
            Math.sin(pitch),
            Math.cos(spreadYaw) * Math.cos(pitch)
          )
          .normalize();
        _quat.setFromUnitVectors(_up, _dir);
        _beamPos.set(xOff, 0, 0);
        _beamMat4.compose(_beamPos, _quat, _beamScale);
        beamInst.setMatrixAt(i, _beamMat4);

        const dualSplit = cs.laserDualSplit ?? cs.dualColorSplit;
        const col = grp.isRainbow
          ? _tmpCol.setHSL((((time * 0.16 * cs.rainbowSpeed + i / 10) % 1) + 1) % 1, 1, 0.56)
          : i % 2 === 1 && dualSplit
          ? grp.secondary
          : grp.primary;
        colorArray[i * 3] = col.r;
        colorArray[i * 3 + 1] = col.g;
        colorArray[i * 3 + 2] = col.b;
        intensityArray[i] = dim * chopOff * overdrive * 1.1;
      }
      beamInst.instanceMatrix.needsUpdate = true;
      colorAttr.needsUpdate = true;
      intensityAttr.needsUpdate = true;
    },
    dispose() {
      lensInst.dispose();
      beamInst.dispose();
      for (const d of disposables) d.dispose();
    },
  };
  return inst;
}

// Multi-beam Pro Laser Builder rendered via 1 InstancedMesh per projector unit
function buildMultiBeamProLaser(
  data: VoxelBlock,
  modelId: 'kvant_spectrum' | 'pl_10000' | 'skywriter_m20' | 'scorpion_dual' | 'ds_1000rgb',
  glowTex: THREE.Texture
): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const isMini = modelId === 'ds_1000rgb';
  const isDual = modelId === 'scorpion_dual';
  const chW = isMini ? 0.34 : isDual ? 0.56 : 0.5;
  const chH = isMini ? 0.22 : 0.28;
  const chD = isMini ? 0.34 : 0.52;

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(chW, chH, chD), SHARED_BODY_MAT);
  chassis.position.set(0, 0.22, 0);
  root.add(chassis);
  attachLaserChassisHardware(root, chW, chH, chD, 0.22, disposables);

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(chW + 0.02, 0.04, chD * 0.8),
    SHARED_ALUMINUM_TRUSS_MAT
  );
  trim.position.set(0, 0.22 + chH / 2 + 0.02, 0);
  const apertureMat = new THREE.MeshBasicMaterial({ color: 0x05070a, toneMapped: false });
  const apRadius = isMini ? 0.04 : 0.055;
  const apertureGeo = new THREE.CircleGeometry(apRadius, 12);
  const apBezelGeo = new THREE.TorusGeometry(apRadius + 0.01, 0.008, 6, 14);
  const apGlassGeo = new THREE.CircleGeometry(apRadius + 0.005, 12);
  const flareMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x00f0ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flareSprites: THREE.Sprite[] = [];
  const apOffsets = isDual ? [-0.18, 0.18] : [0];
  for (const ax of apOffsets) {
    const lA = new THREE.Mesh(apertureGeo, apertureMat);
    lA.position.set(ax, 0.22, chD / 2 + 0.008);
    const bezel = new THREE.Mesh(apBezelGeo, SHARED_ALUMINUM_TRUSS_MAT);
    bezel.position.set(ax, 0.22, chD / 2 + 0.009);
    const glass = new THREE.Mesh(apGlassGeo, SHARED_OPTICAL_GLASS_MAT);
    glass.position.set(ax, 0.22, chD / 2 + 0.012);
    const sp = new THREE.Sprite(flareMat);
    sp.position.set(ax, 0.22, chD / 2 + 0.032);
    sp.scale.setScalar(isMini ? 0.34 : 0.48);
    sp.visible = false;
    sp.userData.excludeFromBounds = true;
    flareSprites.push(sp);
    root.add(lA, bezel, glass, sp);
  }
  root.add(trim);
  disposables.push(
    chassis.geometry,
    trim.geometry,
    apertureGeo,
    apBezelGeo,
    apGlassGeo,
    apertureMat,
    flareMat
  );

  const BEAM_COUNT = modelId === 'ds_1000rgb' ? 16 : 26;
  const beamLength =
    modelId === 'kvant_spectrum' ? 28.0 : modelId === 'ds_1000rgb' ? 12.0 : 20.0;
  const beamTipRadius =
    modelId === 'kvant_spectrum'
      ? 0.011
      : modelId === 'skywriter_m20'
      ? 0.048
      : modelId === 'pl_10000'
      ? 0.032
      : 0.02;

  const arrGroup = new THREE.Group();
  arrGroup.position.set(0, 0.22, chD / 2 + 0.01);
  arrGroup.visible = false;
  arrGroup.userData.excludeFromBounds = true;
  root.add(arrGroup);

  const rayGeo = new THREE.CylinderGeometry(beamTipRadius * 0.55, beamTipRadius, 1, 6, 1, true);
  rayGeo.translate(0, 0.5, 0);
  const colorArray = new Float32Array(BEAM_COUNT * 3);
  const intensityArray = new Float32Array(BEAM_COUNT);
  const colorAttr = new THREE.InstancedBufferAttribute(colorArray, 3);
  const intensityAttr = new THREE.InstancedBufferAttribute(intensityArray, 1);
  colorAttr.setUsage(THREE.DynamicDrawUsage);
  intensityAttr.setUsage(THREE.DynamicDrawUsage);
  rayGeo.setAttribute('aBeamColor', colorAttr);
  rayGeo.setAttribute('aBeamIntensity', intensityAttr);

  const beamMat = createInstancedLaserBeamMaterial();
  const beamInst = new THREE.InstancedMesh(rayGeo, beamMat, BEAM_COUNT);
  beamInst.frustumCulled = false;
  arrGroup.add(beamInst);
  disposables.push(rayGeo, beamMat);

  const sheetPositions = new Float32Array(BEAM_COUNT * 2 * 3);
  const sheetIndices: number[] = [];
  for (let i = 0; i < BEAM_COUNT - 1; i++) {
    const a = i * 2,
      b = a + 1,
      c = (i + 1) * 2,
      d = c + 1;
    sheetIndices.push(a, b, c, b, d, c);
  }
  const sheetGeo = new THREE.BufferGeometry();
  sheetGeo.setAttribute('position', new THREE.BufferAttribute(sheetPositions, 3));
  sheetGeo.setIndex(sheetIndices);
  const sheetMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.15,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sheetMesh = new THREE.Mesh(sheetGeo, sheetMat);
  sheetMesh.frustumCulled = false;
  arrGroup.add(sheetMesh);
  disposables.push(sheetGeo, sheetMat);

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-chW / 2 - 0.01, 0.08, -chD / 2),
    new THREE.Vector3(chW / 2 + 0.01, 0.22 + chH / 2 + 0.04, chD / 2 + 0.01)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachBoxHitbox(root, data.id);
  disposables.push(hitMat, wireMat);

  const inst: VoxelBlockInstance = {
    data,
    root,
    hitBox,
    highlightWire,
    boxW: 1,
    boxH: 1,
    boxD: 1,
    setEraserHover(h) {
      highlightWire.visible = h;
    },
    update(time, _d, cs, audio, gp, gs, idx) {
      const grp = resolveLaserGroupParams(modelId, inst.data, time, cs, audio, gp, gs);
      const { cal } = grp;
      const activePower = cs.masterPower && !cs.momentaryBlackoutHold;
      if (!activePower || !grp.enabled || grp.pattern === 'blackout' || cs.masterDimmer <= 0.01) {
        arrGroup.visible = false;
        for (let s = 0; s < flareSprites.length; s++) flareSprites[s].visible = false;
        apertureMat.color.setHex(0x05070a);
        return;
      }

      const wallNow = performance.now() * 0.001;
      const strobeGate = cs.manualStrobeHold ? (Math.sin(wallNow * 44) > 0 ? 1 : 0.04) : 1;
      const overdrive = cs.laserOverdriveHold ? 1.55 : 1.0;
      const t = time + idx * 0.45;
      const dim = cs.masterDimmer * strobeGate;

      apertureMat.color.copy(grp.primary).multiplyScalar(1.65 * dim * overdrive);
      flareMat.color.copy(grp.primary).lerp(_tmpCol.setHex(0xffffff), 0.35);
      flareMat.opacity = Math.min(0.75, dim * overdrive * 0.46);
      for (let s = 0; s < flareSprites.length; s++) {
        flareSprites[s].visible = dim > 0.04;
      }
      arrGroup.visible = true;

      beamMat.uniforms.uHaze.value = cs.hazeDensity;
      beamMat.uniforms.uOverdrive.value = cs.laserOverdriveHold ? 1 : 0;

      const { focalYaw, focalPitch } = computeManualFocusAngles(
        inst.data,
        0.22,
        chD / 2 + 0.01,
        cs,
        cal
      );

      const showSheet =
        modelId === 'skywriter_m20' ||
        modelId === 'pl_10000' ||
        grp.pattern === 'fan' ||
        grp.pattern === 'wave' ||
        grp.pattern === 'sine_wave_sheet' ||
        grp.pattern === 'liquid_sky' ||
        grp.pattern === 'horizon_sweep' ||
        grp.pattern === 'parallel_curtain';

      sheetMesh.visible = showSheet && !isDual && !cs.chopShutter;
      sheetMat.color.copy(grp.primary);
      sheetMat.opacity = Math.min(
        0.44,
        (modelId === 'skywriter_m20' ? 0.2 : 0.1) *
          (0.5 + cs.hazeDensity * 1.1) *
          dim *
          overdrive
      );

      const posAttr = sheetGeo.getAttribute('position') as THREE.BufferAttribute;
      const widthScale = THREE.MathUtils.clamp(cs.beamZoom * cal.beamThickness, 0.35, 3.0);
      _beamScale.set(widthScale, beamLength, widthScale);
      const baseInt = dim * overdrive * (modelId === 'skywriter_m20' ? 0.85 : 1.08);

      for (let i = 0; i < BEAM_COUNT; i++) {
        const res = computePatternAngles(
          grp.pattern,
          i,
          BEAM_COUNT,
          t,
          focalYaw,
          focalPitch,
          cs,
          cal
        );
        let { yaw, pitch } = res;

        if (modelId === 'kvant_spectrum') {
          yaw = focalYaw + (yaw - focalYaw) * 0.85;
        } else if (modelId === 'pl_10000') {
          yaw = focalYaw + (yaw - focalYaw) * 1.2;
        } else if (modelId === 'skywriter_m20') {
          yaw = focalYaw + (yaw - focalYaw) * 1.32;
        } else if (isDual) {
          const isLeft = i < BEAM_COUNT / 2;
          const halfIdx = isLeft ? i : i - BEAM_COUNT / 2;
          const subU = (halfIdx / Math.max(1, BEAM_COUNT / 2 - 1)) * 2 - 1;
          const crossSlope = isLeft ? 0.34 : -0.34;
          const dualSpan =
            (isLeft ? 0.16 : -0.16) +
            subU * 0.56 +
            (cs.horizontalPanScan ? Math.sin(t * 1.3) * 0.24 : 0);
          yaw = focalYaw + dualSpan * cal.scanSafetyMaxPan;
          pitch = Math.max(
            cal.scanSafetyMinTilt,
            focalPitch +
              subU * crossSlope +
              (!cs.manualTiltHold && cs.verticalSweep ? Math.sin(t * 1.55) * 0.2 : 0)
          );
        } else if (modelId === 'ds_1000rgb') {
          yaw = focalYaw + (yaw - focalYaw) * 0.68;
        }

        if (!res.visible) {
          intensityArray[i] = 0;
          if (sheetMesh.visible) {
            posAttr.setXYZ(i * 2, 0, 0, 0);
            posAttr.setXYZ(i * 2 + 1, 0, 0, 0);
          }
          continue;
        }

        const chopMult =
          cs.chopShutter && Math.floor(t * 11 + i * 0.7) % 3 === 0 ? 0.06 : 1.0;

        _dir
          .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
          .normalize();
        _quat.setFromUnitVectors(_up, _dir);
        _beamPos.set(isDual ? (i < BEAM_COUNT / 2 ? -0.18 : 0.18) : 0, 0, 0);
        _beamMat4.compose(_beamPos, _quat, _beamScale);
        beamInst.setMatrixAt(i, _beamMat4);

        if (grp.isRainbow || grp.pattern === 'prism_split' || grp.pattern === 'prism_starburst') {
          const hue =
            (((time * 0.16 * cs.rainbowSpeed +
              (i / BEAM_COUNT) * 0.55 +
              res.pOff +
              idx * 0.12) %
              1) +
              1) %
            1;
          _tmpCol.setHSL(hue, 1, 0.56);
        } else if (res.isSec || (isDual && i >= BEAM_COUNT / 2)) {
          _tmpCol.copy(grp.secondary);
        } else {
          _tmpCol.copy(grp.primary);
        }

        colorArray[i * 3] = _tmpCol.r;
        colorArray[i * 3 + 1] = _tmpCol.g;
        colorArray[i * 3 + 2] = _tmpCol.b;
        intensityArray[i] = baseInt * chopMult;

        if (sheetMesh.visible) {
          _pos.copy(_dir).multiplyScalar(beamLength);
          posAttr.setXYZ(i * 2, 0, 0, 0);
          posAttr.setXYZ(i * 2 + 1, _pos.x, _pos.y, _pos.z);
        }
      }

      beamInst.instanceMatrix.needsUpdate = true;
      colorAttr.needsUpdate = true;
      intensityAttr.needsUpdate = true;
      if (sheetMesh.visible) posAttr.needsUpdate = true;
    },
    dispose() {
      beamInst.dispose();
      for (const d of disposables) d.dispose();
    },
  };
  return inst;
}

export function createProLaserInstance(
  modelId: ProLaserModelId,
  data: VoxelBlock,
  glowTexture: THREE.Texture
): VoxelBlockInstance {
  switch (modelId) {
    case 'ivl_photon':
      return buildIvlPhoton(data, glowTexture);
    case 'kvant_architect':
      return buildKvantArchitect(data, glowTexture);
    case 'tarm_20':
      return buildTarm20(data, glowTexture);
    case 'kvant_logolas':
      return buildKvantLogoLas(data, glowTexture);
    case 'beambar_10r':
      return buildBeamBar10R(data);
    case 'kvant_spectrum':
    case 'pl_10000':
    case 'skywriter_m20':
    case 'scorpion_dual':
    case 'ds_1000rgb':
      return buildMultiBeamProLaser(data, modelId, glowTexture);
  }
}
