import * as THREE from 'three';
import {
  LED_COLOR_BANKS,
  isCrowdOrBarrierType,
  isProLaserType,
  isTrussType,
  type AudioMetrics,
  type BlockType,
  type ConsoleState,
  type LedWallConfig,
  type StageBlockConfig,
  type TrussConfig,
  type VoxelBlock,
} from '../types/stage';
import { resolveEffectiveCalibration } from './calibration';
import { createCrowdBarrierInstance } from './crowdBuilders';
import { getOrBuildBatchedTemplate } from './mergedTemplates';
import { createProLaserInstance } from './proLaserBuilders';
import {
  SHARED_ALUMINUM_TRUSS_MAT,
  SHARED_BODY_MAT,
  SHARED_DARK_MAT,
  SHARED_OPTICAL_GLASS_MAT,
  SHARED_STEEL_MAT,
  SHARED_UNIT_BOX_GEO,
  SHARED_UNIT_WIRE_GEO,
  createLightweightBeamConeMaterial,
} from './sharedMaterials';
import { createTrussBlockInstance } from './trussBuilders';

// Pre-allocated scratch math helpers (Zero GC in render loop)
const _colorTmp = new THREE.Color();
const _colorTmp2 = new THREE.Color();
const _cryoWhite = new THREE.Color(0xe0f7ff);
const _sparkGold = new THREE.Color(0xffcf56);
const _flameCore = new THREE.Color(0xfff1a8);
const _flameMid = new THREE.Color(0xff6b00);
const _flameTip = new THREE.Color(0xd92600);

export function getBlockDimensions(
  type: BlockType,
  stageCfg?: Partial<StageBlockConfig>,
  ledCfg?: Partial<LedWallConfig>,
  trussCfg?: Partial<TrussConfig>
): { w: number; h: number; d: number } {
  if (type === 'stage_block') {
    const shape = stageCfg?.shape ?? 'cube';
    const w = stageCfg?.scaleW ?? 1;
    const h = stageCfg?.scaleH ?? 1;
    if (shape === 'cylinder') return { w, h, d: w };
    if (shape === 'wedge') return { w, h, d: Math.max(1, w * 0.5) };
    if (shape === 'ramp') return { w, h, d: Math.max(1.4, Math.min(2.4, w * 0.7)) };
    if (shape === 'triangle') return { w, h, d: Math.max(1, w * 0.85) };
    return { w, h, d: 1 };
  }
  if (type === 'led_wall') {
    return {
      w: ledCfg?.width ?? 4,
      h: ledCfg?.height ?? 2,
      d: 0.34,
    };
  }
  if (type === 'truss_horizontal') {
    return { w: trussCfg?.spanLength ?? 1, h: 1, d: 1 };
  }
  if (type === 'truss_arch') {
    return { w: 4, h: 3, d: 1 };
  }
  if (type === 'truss_gable') {
    return { w: 4, h: 1.8, d: 2 };
  }
  if (type === 'truss_flybar') {
    return { w: 2, h: 1, d: 1 };
  }
  if (type === 'stage_roof') {
    return { w: 2, h: 0.85, d: 2 };
  }
  if (type === 'mojo_barrier') {
    return { w: 1.0, h: 1.14, d: 1.08 };
  }
  if (type === 'crowd_small') {
    return { w: 1.6, h: 1.85, d: 1.6 };
  }
  if (type === 'crowd_row') {
    return { w: 3.6, h: 1.85, d: 1.4 };
  }
  if (type === 'crowd_large') {
    return { w: 4.6, h: 1.85, d: 4.6 };
  }
  if (type === 'foh_booth') {
    return { w: 3.0, h: 3.02, d: 2.6 };
  }
  return { w: 1, h: 1, d: 1 };
}

function createLedWallShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(0x00f0ff) },
      uColorB: { value: new THREE.Color(0x0066ff) },
      uTintStrength: { value: 0.0 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uHigh: { value: 0 },
      uDimmer: { value: 0.9 },
      uPower: { value: 0.0 },
      uHasMedia: { value: 0.0 },
      uMediaTex: { value: null },
      uAspect: { value: 2.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uTintStrength;
      uniform float uBass;
      uniform float uMid;
      uniform float uHigh;
      uniform float uDimmer;
      uniform float uPower;
      uniform float uHasMedia;
      uniform sampler2D uMediaTex;
      uniform float uAspect;
      varying vec2 vUv;

      void main() {
        if (uPower <= 0.01) {
          gl_FragColor = vec4(0.024, 0.024, 0.03, 1.0);
          return;
        }

        vec2 uv = vUv;
        vec2 grid = fract(uv * vec2(18.0 * max(1.0, uAspect * 0.5), 18.0));
        float pixelMask = mix(0.65, 1.0, step(0.12, grid.x) * step(0.12, grid.y));

        vec3 finalCol;
        if (uHasMedia > 0.5) {
          vec4 texCol = texture2D(uMediaTex, uv);
          vec3 mediaRgb = texCol.rgb;
          if (uTintStrength > 0.01) {
            float luma = dot(mediaRgb, vec3(0.299, 0.587, 0.114));
            vec3 tintGrad = mix(uColorB, uColorA, clamp(uv.y * 0.7 + 0.15, 0.0, 1.0));
            vec3 tinted = tintGrad * (luma * 1.45 + 0.04);
            mediaRgb = mix(mediaRgb, tinted, uTintStrength);
          }
          float boost = (0.85 + uBass * 0.45) * uDimmer * uPower;
          finalCol = mediaRgb * pixelMask * boost;
        } else {
          float col = floor(uv.x * 12.0) / 12.0;
          float wave = 0.25 + 0.35 * sin(col * 12.0 + uTime * 3.0) * (0.4 + uMid);
          float eqHeight = clamp(wave + uBass * 0.55, 0.1, 0.95);
          float eqBar = smoothstep(eqHeight, eqHeight - 0.05, uv.y);

          float dist = length((uv - 0.5) * vec2(uAspect * 0.5, 1.0));
          float rings = sin(dist * 10.0 - uTime * (3.0 + uBass * 4.0)) * 0.5 + 0.5;
          float pulseRing = smoothstep(0.6, 0.96, rings) * (0.35 + uHigh * 0.85);

          vec3 baseCol = mix(uColorB, uColorA, uv.y * 0.7 + rings * 0.3);
          float lum = (eqBar * 0.75 + pulseRing * 0.65 + 0.08) * pixelMask * uDimmer * uPower;
          finalCol = baseCol * lum * (1.1 + uBass * 0.75);
        }

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

export interface VoxelBlockInstance {
  data: VoxelBlock;
  root: THREE.Group;
  hitBox: THREE.Mesh;
  highlightWire: THREE.LineSegments;
  boxW: number;
  boxH: number;
  boxD: number;
  update: (
    time: number,
    delta: number,
    consoleState: ConsoleState,
    audio: AudioMetrics,
    primaryColor: THREE.Color,
    secondaryColor: THREE.Color,
    index: number,
    totalOfType: number,
    ledTexture: THREE.Texture | null,
    useLedMedia: boolean
  ) => void;
  setEraserHover: (hovered: boolean) => void;
  dispose: () => void;
}

const _boundsChildBox = new THREE.Box3();

function visitSolidMeshes(obj: THREE.Object3D, outBox: THREE.Box3) {
  if (obj.userData?.excludeFromBounds === true) return;
  if ((obj as THREE.Mesh).isMesh) {
    const mesh = obj as THREE.Mesh;
    const mat = mesh.material;
    const isAdditive = Array.isArray(mat)
      ? mat.length > 0 && mat.every((m) => m.blending === THREE.AdditiveBlending)
      : mat?.blending === THREE.AdditiveBlending;
    if (!isAdditive) {
      _boundsChildBox.setFromObject(mesh);
      outBox.union(_boundsChildBox);
    }
  }
  const children = obj.children;
  for (let i = 0; i < children.length; i++) {
    visitSolidMeshes(children[i], outBox);
  }
}

export function computeSolidWorldBox(
  root: THREE.Object3D,
  outBox: THREE.Box3 = new THREE.Box3()
): THREE.Box3 {
  if (root.userData?.localSolidBox instanceof THREE.Box3) {
    root.updateWorldMatrix(true, false);
    outBox.copy(root.userData.localSolidBox).applyMatrix4(root.matrixWorld);
    return outBox;
  }
  root.updateWorldMatrix(true, true);
  outBox.makeEmpty();
  visitSolidMeshes(root, outBox);
  if (outBox.isEmpty()) {
    outBox.setFromObject(root);
  }
  return outBox;
}

function attachCustomHitbox(
  root: THREE.Group,
  blockId: string,
  w: number,
  h: number,
  d: number
): {
  hitBox: THREE.Mesh;
  highlightWire: THREE.LineSegments;
  hitMat: THREE.MeshBasicMaterial;
  wireMat: THREE.LineBasicMaterial;
} {
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitBox = new THREE.Mesh(SHARED_UNIT_BOX_GEO, hitMat);
  hitBox.scale.set(w, h, d);
  hitBox.position.set(0, h / 2, 0);
  hitBox.userData.blockId = blockId;
  hitBox.userData.isCollider = true;
  hitBox.userData.excludeFromBounds = true;
  root.add(hitBox);

  const wireMat = new THREE.LineBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.95,
  });
  const highlightWire = new THREE.LineSegments(SHARED_UNIT_WIRE_GEO, wireMat);
  highlightWire.scale.set(w + 0.03, h + 0.03, d + 0.03);
  highlightWire.position.set(0, h / 2, 0);
  highlightWire.visible = false;
  highlightWire.userData.excludeFromBounds = true;
  root.add(highlightWire);

  return { hitBox, highlightWire, hitMat, wireMat };
}

// Lightweight hitbox-only instance for globally instanced static blocks
function buildBatchedStaticInstance(data: VoxelBlock): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const tmpl = getOrBuildBatchedTemplate(data);
  const dims = getBlockDimensions(
    data.type,
    { shape: data.shape, scaleW: data.scaleW, scaleH: data.scaleH },
    { width: data.ledW, height: data.ledH },
    { spanLength: data.trussLen, whiteCanopy: data.whiteCanopy }
  );
  const w = tmpl?.boxW ?? dims.w;
  const h = tmpl?.boxH ?? dims.h;
  const d = tmpl?.boxD ?? dims.d;

  if (tmpl) {
    root.userData.localSolidBox = tmpl.localBox;
  }

  const { hitBox, highlightWire, hitMat, wireMat } = attachCustomHitbox(root, data.id, w, h, d);
  return {
    data,
    root,
    hitBox,
    highlightWire,
    boxW: w,
    boxH: h,
    boxD: d,
    setEraserHover(hovered) {
      highlightWire.visible = hovered;
    },
    update() {},
    dispose() {
      hitMat.dispose();
      wireMat.dispose();
    },
  };
}

// 2. Dynamic Resizable LED Video Wall (Supports VJ Shader & MP4/WebM/Image Texture, OFF when !masterPower)
function buildLedWall(data: VoxelBlock): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const { w, h, d } = getBlockDimensions('led_wall', undefined, {
    width: data.ledW ?? 4,
    height: data.ledH ?? 2,
  });

  const disposables: Array<{ dispose: () => void }> = [];

  const cabGeo = new THREE.BoxGeometry(w, h, 0.24);
  const cab = new THREE.Mesh(cabGeo, SHARED_DARK_MAT);
  cab.position.set(0, h / 2, -0.03);
  root.add(cab);

  const spineCount = Math.max(2, Math.round(w / 2));
  const spineGeo = new THREE.BoxGeometry(0.14, h * 0.94, 0.14);
  const spineInst = new THREE.InstancedMesh(spineGeo, SHARED_BODY_MAT, spineCount);
  const _m = new THREE.Matrix4();
  for (let i = 0; i < spineCount; i++) {
    const sx = spineCount === 1 ? 0 : -w * 0.4 + (i / (spineCount - 1)) * (w * 0.8);
    _m.makeTranslation(sx, h / 2, -0.17);
    spineInst.setMatrixAt(i, _m);
  }
  spineInst.instanceMatrix.needsUpdate = true;
  root.add(spineInst);

  const scrGeo = new THREE.PlaneGeometry(w - 0.08, h - 0.08);
  const scrMat = createLedWallShaderMaterial();
  scrMat.uniforms.uAspect.value = w / Math.max(1, h);
  const scr = new THREE.Mesh(scrGeo, scrMat);
  scr.position.set(0, h / 2, 0.095);
  root.add(scr);

  // Optional glowing DJ Artist Branding overlay banner across main LED Video Wall
  const bannerCanvas = document.createElement('canvas');
  bannerCanvas.width = 1024;
  bannerCanvas.height = 256;
  const bannerCtx = bannerCanvas.getContext('2d')!;
  const bannerTex = new THREE.CanvasTexture(bannerCanvas);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  let cachedBannerText = '';
  const redrawBanner = (txt: string) => {
    cachedBannerText = txt;
    bannerCtx.clearRect(0, 0, 1024, 256);
    const label = (txt || 'BEYOND3D').trim().slice(0, 18).toUpperCase();
    // Subtle translucent dark backing strip so text pops cleanly over bright VJ visuals
    bannerCtx.fillStyle = 'rgba(4, 6, 12, 0.56)';
    bannerCtx.fillRect(48, 42, 928, 172);
    // Crisp futuristic corner brackets
    bannerCtx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    bannerCtx.lineWidth = 4;
    bannerCtx.beginPath();
    bannerCtx.moveTo(48, 86);
    bannerCtx.lineTo(48, 42);
    bannerCtx.lineTo(116, 42);
    bannerCtx.moveTo(908, 42);
    bannerCtx.lineTo(976, 42);
    bannerCtx.lineTo(976, 86);
    bannerCtx.moveTo(48, 170);
    bannerCtx.lineTo(48, 214);
    bannerCtx.lineTo(116, 214);
    bannerCtx.moveTo(908, 214);
    bannerCtx.lineTo(976, 214);
    bannerCtx.lineTo(976, 170);
    bannerCtx.stroke();

    bannerCtx.shadowColor = 'rgba(255, 255, 255, 0.85)';
    bannerCtx.shadowBlur = 18;
    bannerCtx.fillStyle = '#ffffff';
    const fontSize = label.length > 12 ? 78 : label.length > 8 ? 96 : 112;
    bannerCtx.font = `700 ${fontSize}px "Chakra Petch", "Orbitron", sans-serif`;
    bannerCtx.textAlign = 'center';
    bannerCtx.textBaseline = 'middle';
    bannerCtx.fillText(label, 512, 130);
    bannerCtx.shadowBlur = 0;
    bannerTex.needsUpdate = true;
  };
  redrawBanner('BEYOND3D');

  const bannerH = Math.min(0.95, Math.max(0.45, h * 0.28));
  const bannerW = Math.max(1.2, (w - 0.24) * 0.88);
  const bannerGeo = new THREE.PlaneGeometry(bannerW, bannerH);
  const bannerMat = new THREE.MeshBasicMaterial({
    map: bannerTex,
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bannerMesh = new THREE.Mesh(bannerGeo, bannerMat);
  bannerMesh.position.set(0, Math.min(h - bannerH * 0.65, h * 0.72), 0.112);
  bannerMesh.visible = false;
  bannerMesh.userData.excludeFromBounds = true;
  root.add(bannerMesh);

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-w / 2, 0, -0.24),
    new THREE.Vector3(w / 2, h, 0.1)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachCustomHitbox(root, data.id, w, h, d);
  disposables.push(
    cabGeo,
    spineGeo,
    scrGeo,
    bannerTex,
    bannerGeo,
    bannerMat,
    hitMat,
    wireMat
  );

  const inst: VoxelBlockInstance = {
    data,
    root,
    hitBox,
    highlightWire,
    boxW: w,
    boxH: h,
    boxD: d,
    setEraserHover(hovered) {
      highlightWire.visible = hovered;
    },
    update(time, _d, consoleState, audio, primaryColor, secondaryColor, _i, _t, ledTex, useLedMedia) {
      const cal = resolveEffectiveCalibration(inst.data, consoleState);
      const dmxOn = consoleState.dmxGroups ? consoleState.dmxGroups[cal.dmxGroup] !== false : true;
      const powerOn =
        consoleState.masterPower &&
        !consoleState.momentaryBlackoutHold &&
        consoleState.activeGroups.ledWall &&
        dmxOn;
      const wallNow = performance.now() * 0.001;
      const strobeOff = consoleState.manualStrobeHold && Math.sin(wallNow * 44) <= 0;
      const ledBright = THREE.MathUtils.clamp(
        cal.ledBrightness * (consoleState.ledBrightness ?? 1.0),
        0.1,
        2.4
      );
      const ledPalId = consoleState.ledColorPalette ?? 'original';
      const ledBank = LED_COLOR_BANKS[ledPalId] ?? LED_COLOR_BANKS.original;

      scrMat.uniforms.uPower.value = powerOn && !strobeOff ? 1.0 : 0.0;
      scrMat.uniforms.uTime.value = time;
      scrMat.uniforms.uColorA.value.copy(primaryColor);
      scrMat.uniforms.uColorB.value.copy(secondaryColor);
      scrMat.uniforms.uTintStrength.value = ledBank.tintStrength;
      scrMat.uniforms.uBass.value = Math.max(0.25, audio.bass);
      scrMat.uniforms.uMid.value = Math.max(0.35, audio.mid);
      scrMat.uniforms.uHigh.value = Math.max(0.25, audio.high);
      scrMat.uniforms.uDimmer.value = consoleState.masterDimmer * ledBright;

      if (useLedMedia && ledTex) {
        scrMat.uniforms.uHasMedia.value = 1.0;
        scrMat.uniforms.uMediaTex.value = ledTex;
      } else {
        scrMat.uniforms.uHasMedia.value = 0.0;
        scrMat.uniforms.uMediaTex.value = null;
      }

      const showBanner =
        powerOn &&
        !strobeOff &&
        consoleState.ledBrandBanner !== false &&
        consoleState.masterDimmer > 0.01;
      bannerMesh.visible = showBanner;
      if (showBanner) {
        const desiredBrand = consoleState.logoLasText || 'BEYOND3D';
        if (desiredBrand !== cachedBannerText) redrawBanner(desiredBrand);
        if (ledPalId === 'original') {
          bannerMat.color.setHex(0xffffff);
        } else {
          bannerMat.color.copy(primaryColor).lerp(_colorTmp2.setHex(0xffffff), 0.25);
        }
        bannerMat.opacity = Math.min(0.95, 0.92 * consoleState.masterDimmer);
      }
    },
    dispose() {
      scrMat.uniforms.uMediaTex.value = null;
      scrMat.dispose();
      spineInst.dispose();
      for (const dItem of disposables) dItem.dispose();
    },
  };
  return inst;
}

// 11. Pro DJ Booth (2x CDJ-3000 + DJM-A9 Mixer + LED Brand Fascia, lights OFF until Power ON)
function buildDjDeck(data: VoxelBlock): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const deskGeo = new THREE.BoxGeometry(0.98, 0.82, 0.78);
  const desk = new THREE.Mesh(deskGeo, SHARED_DARK_MAT);
  desk.position.set(0, 0.41, 0);
  const topTrimGeo = new THREE.BoxGeometry(1.0, 0.03, 0.8);
  const topTrim = new THREE.Mesh(topTrimGeo, SHARED_STEEL_MAT);
  topTrim.position.set(0, 0.815, 0);
  root.add(desk, topTrim);

  // Front LED Brand Fascia
  const fasciaCanvas = document.createElement('canvas');
  fasciaCanvas.width = 512;
  fasciaCanvas.height = 256;
  const fasciaCtx = fasciaCanvas.getContext('2d')!;
  const fasciaTex = new THREE.CanvasTexture(fasciaCanvas);
  fasciaTex.colorSpace = THREE.SRGBColorSpace;
  let cachedDjBrand = '';
  const redrawDjFascia = (txt: string) => {
    cachedDjBrand = txt;
    const label = (txt || 'BEYOND3D').trim().slice(0, 18).toUpperCase();
    fasciaCtx.fillStyle = '#06080f';
    fasciaCtx.fillRect(0, 0, 512, 256);
    fasciaCtx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    fasciaCtx.lineWidth = 4;
    fasciaCtx.strokeRect(14, 14, 484, 228);

    fasciaCtx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    fasciaCtx.fillRect(34, 30, 444, 5);
    fasciaCtx.fillRect(34, 221, 444, 5);

    fasciaCtx.shadowColor = '#ffffff';
    fasciaCtx.shadowBlur = 16;
    fasciaCtx.fillStyle = '#ffffff';
    const fontSize = label.length > 13 ? 44 : label.length > 9 ? 54 : 66;
    fasciaCtx.font = `700 ${fontSize}px "Chakra Petch", "Orbitron", sans-serif`;
    fasciaCtx.textAlign = 'center';
    fasciaCtx.textBaseline = 'middle';
    fasciaCtx.fillText(label, 256, 130);
    fasciaCtx.shadowBlur = 0;
    fasciaTex.needsUpdate = true;
  };
  redrawDjFascia('BEYOND3D');

  const fasciaMat = new THREE.MeshStandardMaterial({
    color: 0x0a0a0c,
    map: fasciaTex,
    emissive: 0x000000,
    emissiveMap: fasciaTex,
    emissiveIntensity: 0,
    roughness: 0.45,
  });
  const fasciaGeo = new THREE.PlaneGeometry(0.84, 0.6);
  const fascia = new THREE.Mesh(fasciaGeo, fasciaMat);
  fascia.position.set(0, 0.42, 0.395);
  root.add(fascia);

  // Procedural CDJ-3000 Waveform Screen Texture
  const cdjScrCanvas = document.createElement('canvas');
  cdjScrCanvas.width = 256;
  cdjScrCanvas.height = 144;
  const cdjCtx = cdjScrCanvas.getContext('2d')!;
  cdjCtx.fillStyle = '#070b14';
  cdjCtx.fillRect(0, 0, 256, 144);
  cdjCtx.fillStyle = '#0f172a';
  cdjCtx.fillRect(8, 8, 240, 28);
  cdjCtx.fillStyle = '#38bdf8';
  cdjCtx.font = 'bold 16px monospace';
  cdjCtx.fillText('140.0 BPM  +0.0%', 16, 28);
  // Multi-band RGB scrolling waveform bars
  for (let x = 10; x < 246; x += 4) {
    const amp = 10 + Math.abs(Math.sin(x * 0.11) * Math.cos(x * 0.04)) * 34;
    cdjCtx.fillStyle = x % 12 === 0 ? '#f43f5e' : x % 8 === 0 ? '#22d3ee' : '#38bdf8';
    cdjCtx.fillRect(x, 86 - amp * 0.5, 2.5, amp);
  }
  cdjCtx.fillStyle = '#ffffff';
  cdjCtx.fillRect(128, 46, 2, 76);
  cdjCtx.fillStyle = '#22c55e';
  cdjCtx.fillRect(10, 126, 236, 8);
  const cdjScrTex = new THREE.CanvasTexture(cdjScrCanvas);
  cdjScrTex.colorSpace = THREE.SRGBColorSpace;

  const cdjBodyGeo = new THREE.BoxGeometry(0.28, 0.052, 0.36);
  const cdjScrGeo = new THREE.PlaneGeometry(0.21, 0.105);
  const cdjScrMat = new THREE.MeshStandardMaterial({
    color: 0x05070b,
    map: cdjScrTex,
    emissive: 0x000000,
    emissiveMap: cdjScrTex,
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  const platterGeo = new THREE.CylinderGeometry(0.092, 0.096, 0.024, 20);
  const jogRingGeo = new THREE.TorusGeometry(0.088, 0.006, 6, 22);
  jogRingGeo.rotateX(Math.PI / 2);
  const jogCenterGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.027, 14);
  const jogRingMat = new THREE.MeshStandardMaterial({
    color: 0x10141c,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.3,
  });
  const platterMat = new THREE.MeshStandardMaterial({
    color: 0x121419,
    metalness: 0.55,
    roughness: 0.35,
  });
  const playBtnGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.012, 10);
  const playBtnMat = new THREE.MeshStandardMaterial({
    color: 0x064e3b,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const cueBtnMat = new THREE.MeshStandardMaterial({
    color: 0x7c2d12,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const hotCueGeo = new THREE.BoxGeometry(0.02, 0.009, 0.015);
  const tempoCapGeo = new THREE.BoxGeometry(0.02, 0.016, 0.028);

  for (const dx of [-0.32, 0.32]) {
    const cdj = new THREE.Mesh(cdjBodyGeo, SHARED_BODY_MAT);
    cdj.position.set(dx, 0.856, 0);
    // Angled high-res CDJ-3000 waveform screen
    const scr = new THREE.Mesh(cdjScrGeo, cdjScrMat);
    scr.position.set(dx, 0.898, -0.105);
    scr.rotation.x = -0.95;
    // Jog wheel + illuminated LED ring + center artwork disc
    const platter = new THREE.Mesh(platterGeo, platterMat);
    platter.position.set(dx - 0.012, 0.888, 0.05);
    const jogRing = new THREE.Mesh(jogRingGeo, jogRingMat);
    jogRing.position.set(dx - 0.012, 0.892, 0.05);
    const jogCenter = new THREE.Mesh(jogCenterGeo, jogRingMat);
    jogCenter.position.set(dx - 0.012, 0.891, 0.05);
    // Play & Cue LED buttons + Tempo fader
    const playBtn = new THREE.Mesh(playBtnGeo, playBtnMat);
    playBtn.position.set(dx - 0.1, 0.886, 0.13);
    const cueBtn = new THREE.Mesh(playBtnGeo, cueBtnMat);
    cueBtn.position.set(dx - 0.1, 0.886, 0.092);
    const tempoCap = new THREE.Mesh(tempoCapGeo, SHARED_ALUMINUM_TRUSS_MAT);
    tempoCap.position.set(dx + 0.108, 0.888, 0.06);
    root.add(cdj, scr, platter, jogRing, jogCenter, playBtn, cueBtn, tempoCap);
    for (let h = 0; h < 4; h++) {
      const pad = new THREE.Mesh(hotCueGeo, jogRingMat);
      pad.position.set(dx - 0.105 + h * 0.026, 0.886, -0.02);
      root.add(pad);
    }
  }

  // Central DJM-A9 4-Channel Club Mixer
  const mixerGeo = new THREE.BoxGeometry(0.26, 0.062, 0.37);
  const mixer = new THREE.Mesh(mixerGeo, SHARED_BODY_MAT);
  mixer.position.set(0, 0.86, 0);
  const mixerPlateGeo = new THREE.BoxGeometry(0.242, 0.008, 0.345);
  const mixerPlate = new THREE.Mesh(mixerPlateGeo, SHARED_STEEL_MAT);
  mixerPlate.position.set(0, 0.892, 0);
  root.add(mixer, mixerPlate);

  // 16 EQ/Filter Rotary Knobs (InstancedMesh = 1 draw call)
  const knobGeo = new THREE.CylinderGeometry(0.008, 0.009, 0.016, 8);
  const knobInst = new THREE.InstancedMesh(knobGeo, SHARED_DARK_MAT, 16);
  const _kMat = new THREE.Matrix4();
  let kIdx = 0;
  for (let ch = 0; ch < 4; ch++) {
    const kx = -0.068 + ch * 0.045;
    for (let row = 0; row < 4; row++) {
      const kz = -0.12 + row * 0.042;
      _kMat.makeTranslation(kx, 0.903, kz);
      knobInst.setMatrixAt(kIdx++, _kMat);
    }
  }
  knobInst.instanceMatrix.needsUpdate = true;
  root.add(knobInst);

  // 4 Channel Fader Caps + Crossfader
  const faderCapGeo = new THREE.BoxGeometry(0.016, 0.015, 0.024);
  for (let ch = 0; ch < 4; ch++) {
    const fx = -0.068 + ch * 0.045;
    const fz = ch === 1 || ch === 2 ? 0.065 : 0.105;
    const cap = new THREE.Mesh(faderCapGeo, SHARED_ALUMINUM_TRUSS_MAT);
    cap.position.set(fx, 0.902, fz);
    root.add(cap);
  }
  const crossfader = new THREE.Mesh(faderCapGeo, SHARED_ALUMINUM_TRUSS_MAT);
  crossfader.rotation.y = Math.PI / 2;
  crossfader.position.set(0, 0.902, 0.15);
  root.add(crossfader);

  // Animated Channel & Master LED Level Meter Bars
  const meterGeo = new THREE.BoxGeometry(0.012, 0.006, 0.08);
  const meterMats: THREE.MeshStandardMaterial[] = [];
  const meterMeshes: THREE.Mesh[] = [];
  for (let m = 0; m < 5; m++) {
    const mMat = new THREE.MeshStandardMaterial({
      color: 0x052e16,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const mMesh = new THREE.Mesh(meterGeo, mMat);
    mMesh.position.set(-0.08 + m * 0.04, 0.899, 0.02);
    root.add(mMesh);
    meterMats.push(mMat);
    meterMeshes.push(mMesh);
  }

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.49, 0, -0.39),
    new THREE.Vector3(0.49, 0.93, 0.4)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachCustomHitbox(root, data.id, 1, 1, 1);
  disposables.push(
    deskGeo,
    topTrimGeo,
    fasciaTex,
    fasciaMat,
    fasciaGeo,
    cdjScrTex,
    cdjBodyGeo,
    cdjScrGeo,
    cdjScrMat,
    platterGeo,
    jogRingGeo,
    jogCenterGeo,
    jogRingMat,
    platterMat,
    playBtnGeo,
    playBtnMat,
    cueBtnMat,
    hotCueGeo,
    tempoCapGeo,
    mixerGeo,
    mixerPlateGeo,
    knobGeo,
    faderCapGeo,
    meterGeo,
    ...meterMats,
    hitMat,
    wireMat
  );

  return {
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
    update(t, _d, consoleState, audio, primaryColor, secondaryColor) {
      const desiredBrand = consoleState.logoLasText || 'BEYOND3D';
      if (desiredBrand !== cachedDjBrand) redrawDjFascia(desiredBrand);

      if (
        !consoleState.masterPower ||
        consoleState.momentaryBlackoutHold ||
        consoleState.masterDimmer <= 0.01
      ) {
        fasciaMat.color.setHex(0x0a0a0c);
        fasciaMat.emissive.setHex(0x000000);
        fasciaMat.emissiveIntensity = 0;
        jogRingMat.color.setHex(0x10141c);
        jogRingMat.emissive.setHex(0x000000);
        jogRingMat.emissiveIntensity = 0;
        cdjScrMat.color.setHex(0x05070b);
        cdjScrMat.emissive.setHex(0x000000);
        cdjScrMat.emissiveIntensity = 0;
        playBtnMat.emissive.setHex(0x000000);
        playBtnMat.emissiveIntensity = 0;
        cueBtnMat.emissive.setHex(0x000000);
        cueBtnMat.emissiveIntensity = 0;
        for (let m = 0; m < meterMats.length; m++) {
          meterMats[m].emissive.setHex(0x000000);
          meterMats[m].emissiveIntensity = 0;
          meterMeshes[m].scale.z = 0.25;
        }
        return;
      }

      const dim = consoleState.masterDimmer;
      fasciaMat.color.copy(primaryColor);
      fasciaMat.emissive.copy(primaryColor);
      fasciaMat.emissiveIntensity = 1.25 * dim;

      jogRingMat.color.copy(secondaryColor);
      jogRingMat.emissive.copy(secondaryColor);
      jogRingMat.emissiveIntensity = 1.35 * dim;

      cdjScrMat.color.setHex(0xffffff);
      cdjScrMat.emissive.setHex(0x7dd3fc);
      cdjScrMat.emissiveIntensity = 1.2 * dim;

      playBtnMat.emissive.setHex(0x22c55e);
      playBtnMat.emissiveIntensity = 1.45 * dim;
      cueBtnMat.emissive.setHex(0xf97316);
      cueBtnMat.emissiveIntensity = (1.1 + 0.45 * Math.sin(t * 6.0)) * dim;

      const lvlBase = Math.max(0.28, audio.bass * 0.7 + audio.mid * 0.3);
      for (let m = 0; m < meterMats.length; m++) {
        const pulse = Math.min(1.0, Math.max(0.2, lvlBase + Math.sin(t * 11 + m * 1.4) * 0.25));
        meterMeshes[m].scale.z = pulse;
        if (pulse > 0.85) meterMats[m].emissive.setHex(0xef4444);
        else if (pulse > 0.6) meterMats[m].emissive.setHex(0xf59e0b);
        else meterMats[m].emissive.setHex(0x22c55e);
        meterMats[m].emissiveIntensity = 1.55 * dim;
      }
    },
    dispose() {
      knobInst.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}

// 13 & 14. Beam Moving Head & Wash Moving Head (C-clamps, cooling vents, optical glass & lens flare)
function buildMovingHead(
  data: VoxelBlock,
  variant: 'beam' | 'wash',
  glowTex: THREE.Texture
): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  // Dual Pro Truss Rigging C-Clamps beneath base
  const clampGeo = new THREE.TorusGeometry(0.042, 0.011, 6, 12, Math.PI * 1.45);
  for (const cx of [-0.14, 0.14]) {
    const clamp = new THREE.Mesh(clampGeo, SHARED_STEEL_MAT);
    clamp.rotation.y = Math.PI / 2;
    clamp.position.set(cx, 0.015, 0);
    root.add(clamp);
  }

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.42), SHARED_DARK_MAT);
  base.position.set(0, 0.075, 0);
  // Base handles & DMX OLED front display
  const baseHandleGeo = new THREE.BoxGeometry(0.04, 0.055, 0.2);
  for (const hx of [-0.24, 0.24]) {
    const bh = new THREE.Mesh(baseHandleGeo, SHARED_STEEL_MAT);
    bh.position.set(hx, 0.075, 0);
    root.add(bh);
  }
  const dmxScrGeo = new THREE.BoxGeometry(0.11, 0.042, 0.016);
  const dmxScrMat = new THREE.MeshStandardMaterial({
    color: 0x050810,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const dmxScr = new THREE.Mesh(dmxScrGeo, dmxScrMat);
  dmxScr.position.set(0, 0.075, 0.212);
  root.add(base, dmxScr);

  const panPivot = new THREE.Group();
  panPivot.position.set(0, 0.145, 0);
  root.add(panPivot);

  const yokeCross = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.18), SHARED_BODY_MAT);
  yokeCross.position.set(0, 0.03, 0);
  panPivot.add(yokeCross);

  const armGeo = new THREE.BoxGeometry(0.07, 0.36, 0.15);
  const ventGeo = new THREE.BoxGeometry(0.016, 0.18, 0.08);
  const armL = new THREE.Mesh(armGeo, SHARED_BODY_MAT);
  armL.position.set(-0.2, 0.22, 0);
  const armR = new THREE.Mesh(armGeo, SHARED_BODY_MAT);
  armR.position.set(0.2, 0.22, 0);
  const ventL = new THREE.Mesh(ventGeo, SHARED_ALUMINUM_TRUSS_MAT);
  ventL.position.set(-0.236, 0.22, 0);
  const ventR = new THREE.Mesh(ventGeo, SHARED_ALUMINUM_TRUSS_MAT);
  ventR.position.set(0.236, 0.22, 0);
  panPivot.add(armL, armR, ventL, ventR);

  const tiltPivot = new THREE.Group();
  tiltPivot.position.set(0, 0.34, 0);
  panPivot.add(tiltPivot);

  const headRadius = variant === 'wash' ? 0.18 : 0.13;
  const headDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(headRadius, headRadius * 1.06, 0.34, 16),
    SHARED_BODY_MAT
  );
  // Cooling fin shroud around rear of head drum
  const heatSink = new THREE.Mesh(
    new THREE.CylinderGeometry(headRadius * 1.09, headRadius * 1.09, 0.12, 14),
    SHARED_STEEL_MAT
  );
  heatSink.position.set(0, -0.09, 0);
  // Aluminum optical aperture bezel ring
  const lensBezel = new THREE.Mesh(
    new THREE.TorusGeometry(headRadius * 0.9, 0.018, 8, 18),
    SHARED_ALUMINUM_TRUSS_MAT
  );
  lensBezel.rotation.x = Math.PI / 2;
  lensBezel.position.set(0, 0.172, 0);
  tiltPivot.add(headDrum, heatSink, lensBezel);

  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x0a0a0c,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.15,
  });
  const lensMesh = new THREE.Mesh(new THREE.CircleGeometry(headRadius * 0.82, 16), lensMat);
  lensMesh.rotation.x = -Math.PI / 2;
  lensMesh.position.set(0, 0.174, 0);
  // Optical glass convex lens dome
  const glassDome = new THREE.Mesh(
    new THREE.SphereGeometry(headRadius * 0.82, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.35),
    SHARED_OPTICAL_GLASS_MAT
  );
  glassDome.position.set(0, 0.14, 0);
  tiltPivot.add(lensMesh, glassDome);

  // Subtle additive lens flare sprite at optical aperture
  const flareMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x00f0ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flareSprite = new THREE.Sprite(flareMat);
  flareSprite.position.set(0, 0.21, 0);
  flareSprite.scale.setScalar(variant === 'wash' ? 0.62 : 0.48);
  flareSprite.visible = false;
  flareSprite.userData.excludeFromBounds = true;
  tiltPivot.add(flareSprite);

  const coneLen = variant === 'wash' ? 14.0 : 18.0;
  const topRadius = variant === 'wash' ? 3.2 : 0.85;
  const bottomRadius = variant === 'wash' ? 0.16 : 0.1;
  const coneGeo = new THREE.CylinderGeometry(topRadius, bottomRadius, coneLen, 16, 1, true);
  coneGeo.translate(0, coneLen / 2, 0);
  const beamMat = createLightweightBeamConeMaterial(variant === 'beam');
  const beamCone = new THREE.Mesh(coneGeo, beamMat);
  beamCone.position.set(0, 0.18, 0);
  beamCone.frustumCulled = false;
  beamCone.visible = false;
  beamCone.userData.excludeFromBounds = true;
  tiltPivot.add(beamCone);

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.25, 0, -0.22),
    new THREE.Vector3(0.25, 0.66, 0.22)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachCustomHitbox(root, data.id, 1, 1, 1);
  disposables.push(
    clampGeo,
    base.geometry,
    baseHandleGeo,
    dmxScrGeo,
    dmxScrMat,
    yokeCross.geometry,
    armGeo,
    ventGeo,
    headDrum.geometry,
    heatSink.geometry,
    lensBezel.geometry,
    lensMat,
    lensMesh.geometry,
    glassDome.geometry,
    flareMat,
    coneGeo,
    beamMat,
    hitMat,
    wireMat
  );

  let currentPan = 0;
  let currentTilt = 0.65;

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
    update(time, delta, consoleState, _audio, primaryColor, secondaryColor, index, totalOfType) {
      const cal = resolveEffectiveCalibration(inst.data, consoleState);
      const dmxOn = consoleState.dmxGroups ? consoleState.dmxGroups[cal.dmxGroup] !== false : true;
      const activePower =
        consoleState.masterPower &&
        !consoleState.momentaryBlackoutHold &&
        consoleState.activeGroups.movingHeads &&
        dmxOn;
      if (!activePower || consoleState.masterDimmer <= 0.01) {
        beamCone.visible = false;
        flareSprite.visible = false;
        beamMat.uniforms.uIntensity.value = 0;
        lensMat.color.setHex(0x0a0a0c);
        lensMat.emissive.setHex(0x000000);
        lensMat.emissiveIntensity = 0;
        dmxScrMat.emissive.setHex(0x000000);
        dmxScrMat.emissiveIntensity = 0;
        return;
      }

      dmxScrMat.emissive.setHex(0x0ea5e9);
      dmxScrMat.emissiveIntensity = 0.9 * consoleState.masterDimmer;

      const dimmer = consoleState.masterDimmer;
      const t = time;
      const phase = (index / Math.max(1, totalOfType)) * Math.PI * 2;
      const symSign = index % 2 === 0 ? 1 : -1;
      const wallNow = performance.now() * 0.001;

      const isInverted =
        Math.abs(inst.data.rotZ ?? 0) > Math.PI * 0.6 ||
        Math.abs(inst.data.rotX ?? 0) > Math.PI * 0.6;
      const panSign = isInverted ? -1 : 1;
      const basePan = (consoleState.moverPanOffset * 1.15 + cal.panOffset * 1.05) * panSign;
      const baseTilt = isInverted
        ? 0.34 +
          consoleState.manualTiltHeight * 1.12 -
          consoleState.moverTiltOffset * 0.65 +
          cal.tiltOffset * 0.72
        : 1.28 -
          consoleState.manualTiltHeight * 1.15 +
          consoleState.moverTiltOffset * 0.65 -
          cal.tiltOffset * 0.72;

      let targetPan = basePan;
      let targetTilt = baseTilt;
      let strobeMult = 1.0;

      if (consoleState.horizontalPanScan) {
        targetPan +=
          Math.sin(t * 1.15 + symSign * 0.2 + phase * 0.35) *
          0.78 *
          symSign *
          cal.scanSafetyMaxPan;
      }
      const rotVal = Math.max(consoleState.beamTwist ? 0.65 : 0, consoleState.patternRotate ?? 0);
      if (rotVal > 0.005) {
        const rotAngle = rotVal * Math.PI * 2 + t * (0.4 + rotVal * 1.9) + phase;
        targetPan += Math.cos(rotAngle) * 0.42 * cal.scanSafetyMaxPan;
        if (!consoleState.manualTiltHold) {
          targetTilt += Math.sin(rotAngle) * 0.32;
        }
      }
      if (consoleState.verticalSweep && !consoleState.manualTiltHold) {
        targetTilt += Math.sin(t * 1.85 + index * 0.75) * 0.44;
      }

      if (isInverted) {
        const minSafeDownTilt = Math.max(0.08, 0.25 + cal.scanSafetyMinTilt * 0.45);
        targetTilt = THREE.MathUtils.clamp(targetTilt, minSafeDownTilt, 1.85);
      } else {
        const safetyMaxTilt = 1.32 - cal.scanSafetyMinTilt * 0.9;
        targetTilt = Math.min(safetyMaxTilt, targetTilt);
        targetTilt = THREE.MathUtils.clamp(targetTilt, -0.25, Math.PI + 0.25);
      }

      if (consoleState.manualStrobeHold) {
        const gate = Math.sin(wallNow * 44 + index * 0.45);
        strobeMult = gate > 0 ? 1.75 : 0.04;
      } else if (consoleState.chopShutter) {
        const gate = Math.sin(t * 9.5 + index * 0.85);
        strobeMult = gate > -0.1 ? 1.15 : 0.04;
      }
      if (consoleState.manualBlinderHold) {
        strobeMult *= 1.45;
      }

      currentPan = THREE.MathUtils.damp(currentPan, targetPan, 11.5, delta);
      currentTilt = THREE.MathUtils.damp(currentTilt, targetTilt, 12.0, delta);
      panPivot.rotation.y = currentPan;
      tiltPivot.rotation.x = currentTilt;

      const isLightChase = (consoleState.lightColorPalette ?? 'pure_white') === 'color_chase';
      if (isLightChase) {
        const hue =
          (((time * 0.22 * (0.55 + consoleState.movementSpeed) +
            index / Math.max(2, totalOfType)) %
            1) +
            1) %
          1;
        _colorTmp.setHSL(hue, 0.95, 0.56);
      } else {
        _colorTmp.copy(index % 2 === 0 ? primaryColor : secondaryColor);
      }

      const zoom =
        consoleState.beamZoom * cal.beamThickness * (consoleState.prismGobo ? 1.24 : 1.0);
      beamCone.scale.set(zoom, 1, zoom);

      const prismShimmer = consoleState.prismGobo ? 1.16 : 1.0;
      const finalDim = Math.max(0, dimmer * strobeMult);

      beamCone.visible = finalDim > 0.02;
      beamMat.uniforms.uColor.value.copy(_colorTmp);
      beamMat.uniforms.uIntensity.value = Math.min(
        0.9,
        (variant === 'wash' ? 0.26 : 0.46) *
          finalDim *
          prismShimmer *
          (0.65 + consoleState.hazeDensity * 0.55)
      );
      lensMat.color.copy(_colorTmp);
      lensMat.emissive.copy(_colorTmp);
      lensMat.emissiveIntensity = 2.6 * finalDim * prismShimmer + 0.15;

      flareSprite.visible = finalDim > 0.04;
      flareMat.color.copy(_colorTmp).lerp(_colorTmp2.setHex(0xffffff), 0.35);
      flareMat.opacity = Math.min(0.68, finalDim * 0.42);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
  return inst;
}

// 15. Audience Blinder (4-cell warm tungsten parabolic array + C-clamp yoke)
function buildBlinder(data: VoxelBlock): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const frameGeo = new THREE.BoxGeometry(0.86, 0.86, 0.24);
  const frame = new THREE.Mesh(frameGeo, SHARED_DARK_MAT);
  frame.position.set(0, 0.5, 0);
  const yokeGeo = new THREE.BoxGeometry(0.92, 0.05, 0.1);
  const yoke = new THREE.Mesh(yokeGeo, SHARED_STEEL_MAT);
  yoke.position.set(0, 0.96, 0);
  const clampGeo = new THREE.TorusGeometry(0.045, 0.012, 6, 10, Math.PI * 1.45);
  const clamp = new THREE.Mesh(clampGeo, SHARED_ALUMINUM_TRUSS_MAT);
  clamp.position.set(0, 1.0, 0);
  root.add(frame, yoke, clamp);

  const cellMat = new THREE.MeshStandardMaterial({
    color: 0x15120f,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.3,
  });
  const podGeo = new THREE.CylinderGeometry(0.14, 0.1, 0.08, 12);
  podGeo.rotateX(Math.PI / 2);
  const bezelGeo = new THREE.TorusGeometry(0.145, 0.015, 6, 14);
  for (const [cx, cy] of [
    [-0.2, 0.3],
    [0.2, 0.3],
    [-0.2, 0.7],
    [0.2, 0.7],
  ]) {
    const pod = new THREE.Mesh(podGeo, cellMat);
    pod.position.set(cx, cy, 0.12);
    const bezel = new THREE.Mesh(bezelGeo, SHARED_ALUMINUM_TRUSS_MAT);
    bezel.position.set(cx, cy, 0.158);
    root.add(pod, bezel);
  }

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.46, 0.07, -0.12),
    new THREE.Vector3(0.46, 0.99, 0.16)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachCustomHitbox(root, data.id, 1, 1, 1);
  disposables.push(frameGeo, yokeGeo, clampGeo, cellMat, podGeo, bezelGeo, hitMat, wireMat);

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
    update(time, _d, consoleState, _audio, primaryColor, secondaryColor, index, totalOfType) {
      const cal = resolveEffectiveCalibration(inst.data, consoleState);
      const dmxOn = consoleState.dmxGroups ? consoleState.dmxGroups[cal.dmxGroup] !== false : true;
      if (
        !consoleState.masterPower ||
        consoleState.momentaryBlackoutHold ||
        consoleState.masterDimmer <= 0.01 ||
        !dmxOn
      ) {
        cellMat.color.setHex(0x15120f);
        cellMat.emissive.setHex(0x000000);
        cellMat.emissiveIntensity = 0;
        return;
      }

      const wallNow = performance.now() * 0.001;
      let pulse = 0.08;
      if (consoleState.manualStrobeHold) {
        pulse = Math.sin(wallNow * 44 + index) > 0 ? 1.9 : 0.04;
      } else if (consoleState.manualBlinderHold) {
        pulse = 2.05;
      }
      const lvl = pulse * consoleState.masterDimmer;

      const isLightChase = (consoleState.lightColorPalette ?? 'pure_white') === 'color_chase';
      if (isLightChase) {
        const hue =
          (((time * 0.22 * (0.55 + consoleState.movementSpeed) +
            index / Math.max(2, totalOfType)) %
            1) +
            1) %
          1;
        _colorTmp.setHSL(hue, 0.95, 0.56);
      } else {
        _colorTmp.copy(index % 2 === 0 ? primaryColor : secondaryColor);
      }

      cellMat.color.copy(_colorTmp);
      cellMat.emissive.copy(_colorTmp);
      cellMat.emissiveIntensity = 2.9 * lvl;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
  return inst;
}

// 16. CO2 Cryo Jet
function buildCryoJet(data: VoxelBlock, glowTex: THREE.Texture): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.44), SHARED_DARK_MAT);
  base.position.set(0, 0.07, 0);
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.09, 0.44, 10),
    SHARED_ALUMINUM_TRUSS_MAT
  );
  barrel.position.set(0, 0.34, 0);
  root.add(base, barrel);

  const PLUME_COUNT = 12;
  const plumes: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; phase: number; dx: number; dz: number }> = [];
  for (let i = 0; i < PLUME_COUNT; i++) {
    const mat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xe0f7ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.visible = false;
    sp.frustumCulled = false;
    root.add(sp);
    disposables.push(mat);
    plumes.push({
      sp,
      mat,
      phase: i / PLUME_COUNT,
      dx: Math.sin(i * 3.1) * 0.28,
      dz: Math.cos(i * 2.3) * 0.28,
    });
  }

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.22, 0, -0.22),
    new THREE.Vector3(0.22, 0.56, 0.22)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachCustomHitbox(root, data.id, 1, 1, 1);
  disposables.push(base.geometry, barrel.geometry, hitMat, wireMat);

  return {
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
    update(_t, _d, consoleState, _audio, _p, _s, idx) {
      if (
        !consoleState.masterPower ||
        consoleState.momentaryBlackoutHold ||
        consoleState.masterDimmer <= 0.01 ||
        !consoleState.cryoBurst
      ) {
        for (const p of plumes) p.sp.visible = false;
        return;
      }
      const wallNow = performance.now() * 0.001;
      const burst = 1.65;
      const speed = 2.85;
      for (let i = 0; i < plumes.length; i++) {
        const p = plumes[i];
        p.sp.visible = true;
        const age = (wallNow * speed + p.phase + idx * 0.13) % 1;
        p.sp.position.set(p.dx * age, 0.56 + age * (4.8 + burst * 1.6), p.dz * age);
        const sc = 0.32 + age * 2.1;
        p.sp.scale.set(sc, sc * 1.4, 1);
        p.mat.color.copy(_cryoWhite);
        p.mat.opacity = Math.sin(age * Math.PI) * 0.58 * consoleState.masterDimmer;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

// 17. Cold Spark Fountain (zero per-fixture PointLight)
function buildSparkFountain(data: VoxelBlock, glowTex: THREE.Texture): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.46), SHARED_DARK_MAT);
  box.position.set(0, 0.18, 0);
  const chute = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.08, 10), SHARED_BODY_MAT);
  chute.position.set(0, 0.38, 0);
  root.add(box, chute);

  const SPARK_COUNT = 14;
  const sparks: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; phase: number; vx: number; vz: number }> = [];
  for (let i = 0; i < SPARK_COUNT; i++) {
    const mat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffcf56,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.visible = false;
    sp.frustumCulled = false;
    root.add(sp);
    disposables.push(mat);
    sparks.push({
      sp,
      mat,
      phase: i / SPARK_COUNT,
      vx: Math.sin(i * 4.7) * 0.42,
      vz: Math.cos(i * 3.9) * 0.42,
    });
  }

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.23, 0, -0.23),
    new THREE.Vector3(0.23, 0.42, 0.23)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachCustomHitbox(root, data.id, 1, 1, 1);
  disposables.push(box.geometry, chute.geometry, hitMat, wireMat);

  return {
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
    update(_t, _d, consoleState, _audio, _p, _s, idx) {
      if (
        !consoleState.masterPower ||
        consoleState.momentaryBlackoutHold ||
        consoleState.masterDimmer <= 0.01 ||
        !consoleState.sparksBurst
      ) {
        for (const s of sparks) s.sp.visible = false;
        return;
      }

      const wallNow = performance.now() * 0.001;
      const heightBoost = 3.8;

      for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        s.sp.visible = true;
        const age = (wallNow * 1.65 + s.phase + idx * 0.17) % 1;
        const arcY = 0.42 + age * (1.45 - age * 0.45) * heightBoost;
        s.sp.position.set(s.vx * age, arcY, s.vz * age);
        const sc = 0.14 + (1 - age) * 0.18;
        s.sp.scale.set(sc, sc * 1.9, 1);
        s.mat.color.copy(_sparkGold);
        s.mat.opacity = (1 - age) * 0.98 * consoleState.masterDimmer;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

// 17b. Stage Flame Thrower (Volumetric Orange/Gold Fire Plumes)
function buildFlameJet(data: VoxelBlock, glowTex: THREE.Texture): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.46), SHARED_DARK_MAT);
  chassis.position.set(0, 0.14, 0);
  const shroud = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.17, 0.14, 12),
    SHARED_BODY_MAT
  );
  shroud.position.set(0, 0.35, 0);
  const nozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.095, 0.12, 12),
    SHARED_ALUMINUM_TRUSS_MAT
  );
  nozzle.position.set(0, 0.46, 0);
  const igniterMat = new THREE.MeshStandardMaterial({
    color: 0x1a120c,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.4,
  });
  const igniterRing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.015, 6, 14), igniterMat);
  igniterRing.rotation.x = Math.PI / 2;
  igniterRing.position.set(0, 0.51, 0);
  root.add(chassis, shroud, nozzle, igniterRing);

  const FLAME_COUNT = 16;
  const flames: Array<{
    sp: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    phase: number;
    swayFreq: number;
    swayAmp: number;
  }> = [];
  for (let i = 0; i < FLAME_COUNT; i++) {
    const mat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xff7700,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.visible = false;
    sp.frustumCulled = false;
    root.add(sp);
    disposables.push(mat);
    flames.push({
      sp,
      mat,
      phase: i / FLAME_COUNT,
      swayFreq: 8.5 + (i % 5) * 2.1,
      swayAmp: 0.18 + (i % 3) * 0.11,
    });
  }

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.23, 0, -0.23),
    new THREE.Vector3(0.23, 0.52, 0.23)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachCustomHitbox(root, data.id, 1, 1, 1);
  disposables.push(
    chassis.geometry,
    shroud.geometry,
    nozzle.geometry,
    igniterMat,
    igniterRing.geometry,
    hitMat,
    wireMat
  );

  return {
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
    update(_t, _d, consoleState, _audio, _p, _s, idx) {
      const powerOn =
        consoleState.masterPower &&
        !consoleState.momentaryBlackoutHold &&
        consoleState.masterDimmer > 0.01;

      if (!powerOn || !consoleState.flamesBurst) {
        for (const f of flames) f.sp.visible = false;
        if (powerOn) {
          igniterMat.color.setHex(0xff6b00);
          igniterMat.emissive.setHex(0xff5500);
          igniterMat.emissiveIntensity = 0.55 * consoleState.masterDimmer;
        } else {
          igniterMat.color.setHex(0x1a120c);
          igniterMat.emissive.setHex(0x000000);
          igniterMat.emissiveIntensity = 0;
        }
        return;
      }

      const wallNow = performance.now() * 0.001;
      const flicker = 0.88 + 0.14 * Math.sin(wallNow * 34 + idx * 1.9);
      igniterMat.color.copy(_flameCore);
      igniterMat.emissive.copy(_flameMid);
      igniterMat.emissiveIntensity = 3.2 * consoleState.masterDimmer * flicker;

      const speed = 2.45;
      const maxHeight = 5.6;
      for (let i = 0; i < flames.length; i++) {
        const f = flames[i];
        f.sp.visible = true;
        const age = (wallNow * speed + f.phase + idx * 0.19) % 1;
        const riseY = 0.54 + Math.pow(age, 0.88) * maxHeight;
        const turbX = Math.sin(wallNow * f.swayFreq + i * 1.7 + idx) * f.swayAmp * age;
        const turbZ = Math.cos(wallNow * (f.swayFreq * 0.85) + i * 2.3) * f.swayAmp * age;
        f.sp.position.set(turbX, riseY, turbZ);

        const widthScale = (0.48 + Math.sin(age * Math.PI) * 0.95) * (0.9 + age * 0.45);
        const heightScale = widthScale * (1.55 + age * 0.55);
        f.sp.scale.set(widthScale, heightScale, 1);

        if (age < 0.28) {
          f.mat.color.copy(_flameCore).lerp(_flameMid, age / 0.28);
        } else {
          f.mat.color.copy(_flameMid).lerp(_flameTip, (age - 0.28) / 0.72);
        }
        const env = Math.sin(age * Math.PI);
        f.mat.opacity = Math.min(1.0, env * 0.95 * consoleState.masterDimmer * flicker);
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

// 18. Haze Machine (OFF when !masterPower)
function buildHazeMachine(data: VoxelBlock, glowTexture: THREE.Texture): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const disposables: Array<{ dispose: () => void }> = [];

  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.74), SHARED_DARK_MAT);
  tank.position.set(0, 0.21, 0);
  const nozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.11, 0.24, 10),
    SHARED_ALUMINUM_TRUSS_MAT
  );
  nozzle.position.set(0, 0.42, 0.28);
  nozzle.rotation.x = Math.PI / 4;
  root.add(tank, nozzle);

  const PUFF_COUNT = 10;
  const puffs: Array<{ sprite: THREE.Sprite; mat: THREE.SpriteMaterial; phase: number; driftX: number }> = [];
  for (let i = 0; i < PUFF_COUNT; i++) {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0x94a3b8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.frustumCulled = false;
    root.add(sprite);
    disposables.push(mat);
    puffs.push({ sprite, mat, phase: i / PUFF_COUNT, driftX: Math.sin(i * 2.1) * 0.45 });
  }

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-0.31, 0, -0.37),
    new THREE.Vector3(0.31, 0.54, 0.37)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachCustomHitbox(root, data.id, 1, 1, 1);
  disposables.push(tank.geometry, nozzle.geometry, hitMat, wireMat);

  return {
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
    update(_t, _delta, consoleState, _audio, _p, _sec, index) {
      const density = consoleState.hazeDensity;
      if (
        !consoleState.masterPower ||
        consoleState.momentaryBlackoutHold ||
        consoleState.masterDimmer <= 0.01 ||
        density <= 0.02
      ) {
        for (const p of puffs) p.sprite.visible = false;
        return;
      }
      const wallNow = performance.now() * 0.001;
      const dimmer = consoleState.masterDimmer;
      const speed = 0.25 + density * 0.35;
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i];
        p.sprite.visible = true;
        const age = (wallNow * speed + p.phase + index * 0.2) % 1;
        p.sprite.position.set(
          Math.sin(wallNow * 1.1 + i) * 0.28 * age + p.driftX * age,
          0.48 + age * (2.6 + density * 2.2),
          0.35 + age * (1.1 + density * 0.8)
        );
        const sc = 0.55 + age * (1.8 + density * 2.4);
        p.sprite.scale.set(sc, sc, 1);
        p.mat.color.setHex(0xe2e8f0);
        p.mat.opacity = Math.sin(age * Math.PI) * (0.04 + density * 0.34) * Math.max(0.25, dimmer);
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

export function createVoxelBlockInstance(
  data: VoxelBlock,
  glowTexture: THREE.Texture
): VoxelBlockInstance {
  if (isTrussType(data.type)) {
    return createTrussBlockInstance(data.type, data);
  }
  if (isCrowdOrBarrierType(data.type)) {
    return createCrowdBarrierInstance(data);
  }
  switch (data.type) {
    case 'stage_block':
    case 'chain_hoist':
    case 'stage_roof':
    case 'line_array':
    case 'subwoofer':
    case 'monitor_wedge':
      return buildBatchedStaticInstance(data);
    case 'led_wall':
      return buildLedWall(data);
    case 'dj_deck':
      return buildDjDeck(data);
    case 'beam_mover':
      return buildMovingHead(data, 'beam', glowTexture);
    case 'wash_mover':
      return buildMovingHead(data, 'wash', glowTexture);
    case 'blinder':
      return buildBlinder(data);
    case 'cryo_jet':
      return buildCryoJet(data, glowTexture);
    case 'spark_fountain':
      return buildSparkFountain(data, glowTexture);
    case 'flame_jet':
      return buildFlameJet(data, glowTexture);
    case 'haze_machine':
      return buildHazeMachine(data, glowTexture);
    default:
      if (isProLaserType(data.type)) {
        return createProLaserInstance(data.type, data, glowTexture);
      }
      return createProLaserInstance('kvant_spectrum', data, glowTexture);
  }
}

// Semi-transparent 3D Ghost Preview reflecting exact solid Box3 bounds & magnetic snap lock
export function createGhostPreviewGroup(): {
  group: THREE.Group;
  setShape: (
    type: BlockType,
    stageCfg: StageBlockConfig,
    ledCfg: LedWallConfig,
    trussCfg?: TrussConfig,
    localBounds?: THREE.Box3
  ) => void;
  setSnapLock: (locked: boolean) => void;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const ghostMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const wireMat = new THREE.LineBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0.9,
  });

  const cubeGeo = new THREE.BoxGeometry(1, 1, 1);
  const wireGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01));

  const mesh = new THREE.Mesh(cubeGeo, ghostMat);
  mesh.position.set(0, 0.5, 0);
  const wire = new THREE.LineSegments(wireGeo, wireMat);
  wire.position.set(0, 0.5, 0);

  const arrowGeo = new THREE.ConeGeometry(0.14, 0.28, 8);
  arrowGeo.rotateX(Math.PI / 2);
  const arrow = new THREE.Mesh(arrowGeo, ghostMat);
  arrow.position.set(0, 0.5, 0.62);

  group.add(mesh, wire, arrow);

  return {
    group,
    setShape(type, stageCfg, ledCfg, trussCfg, localBounds) {
      if (localBounds && !localBounds.isEmpty()) {
        const w = Math.max(0.12, localBounds.max.x - localBounds.min.x);
        const h = Math.max(0.08, localBounds.max.y - localBounds.min.y);
        const d = Math.max(0.12, localBounds.max.z - localBounds.min.z);
        const cx = (localBounds.min.x + localBounds.max.x) / 2;
        const cy = (localBounds.min.y + localBounds.max.y) / 2;
        const cz = (localBounds.min.z + localBounds.max.z) / 2;
        mesh.scale.set(w * 0.98, h * 0.98, d * 0.98);
        mesh.position.set(cx, cy, cz);
        wire.scale.set(w, h, d);
        wire.position.set(cx, cy, cz);
        arrow.position.set(cx, cy, localBounds.max.z + 0.25);
        arrow.visible = true;
      } else {
        const dims = getBlockDimensions(type, stageCfg, ledCfg, trussCfg);
        mesh.scale.set(dims.w * 0.96, dims.h * 0.96, dims.d * 0.96);
        mesh.position.set(0, dims.h / 2, 0);
        wire.scale.set(dims.w, dims.h, dims.d);
        wire.position.set(0, dims.h / 2, 0);
        arrow.position.set(0, dims.h / 2, dims.d / 2 + 0.25);
        arrow.visible = true;
      }
    },
    setSnapLock(locked) {
      if (locked) {
        ghostMat.color.setHex(0x10b981);
        ghostMat.opacity = 0.44;
        wireMat.color.setHex(0x34d399);
      } else {
        ghostMat.color.setHex(0x22d3ee);
        ghostMat.opacity = 0.34;
        wireMat.color.setHex(0x67e8f9);
      }
    },
    dispose() {
      cubeGeo.dispose();
      wireGeo.dispose();
      arrowGeo.dispose();
      ghostMat.dispose();
      wireMat.dispose();
    },
  };
}
