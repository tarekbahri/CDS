import * as THREE from 'three';
import type { ConsoleState } from '../types/stage';
import { createSmokeCloudTexture } from './stageTextures';

export interface ArenaFxUpdateParams {
  delta: number;
  wallNow: number;
  viewportHeight: number;
  consoleState: ConsoleState;
  fakeoutScale: number;
}

export interface ArenaFxSystems {
  update: (params: ArenaFxUpdateParams) => {
    smokeDensityBoost: number;
    fireworkFlashBoost: number;
  };
  dispose: () => void;
}

type FireworkStyle = 'gold_peony' | 'red_white_chrysanthemum' | 'cyan_willow';

interface ScheduledShell {
  delay: number;
  style: FireworkStyle;
  launchX: number;
  launchZ: number;
  vx: number;
  vy: number;
  vz: number;
}

const SMOKE_COUNT = 150;
const FW_MAX_PARTICLES = 1800;

const _colTmp = new THREE.Color();
const _colGoldCore = new THREE.Color(0xfff1a8);
const _colGoldMid = new THREE.Color(0xffbe2e);
const _colGoldEmber = new THREE.Color(0xff6b00);
const _colCrimson = new THREE.Color(0xff1e3c);
const _colPureWhite = new THREE.Color(0xffffff);
const _colCyanCore = new THREE.Color(0x9bf8ff);
const _colCyanTrail = new THREE.Color(0x00d9ff);

export function createArenaFxSystems(
  scene: THREE.Scene,
  glowTexture: THREE.Texture
): ArenaFxSystems {
  const smokeTex = createSmokeCloudTexture();

  // =========================================================================
  // 1. HEAVY ARENA VOLUMETRIC SMOKE BLAST (MEGA SMOKE)
  // =========================================================================
  const smokeGeo = new THREE.BufferGeometry();
  const smokePos = new Float32Array(SMOKE_COUNT * 3);
  const smokeSize = new Float32Array(SMOKE_COUNT);
  const smokeAlpha = new Float32Array(SMOKE_COUNT);
  const smokeRot = new Float32Array(SMOKE_COUNT);
  const smokeSeed = new Float32Array(SMOKE_COUNT);

  const smokeVx = new Float32Array(SMOKE_COUNT);
  const smokeVy = new Float32Array(SMOKE_COUNT);
  const smokeVz = new Float32Array(SMOKE_COUNT);
  const smokeAge = new Float32Array(SMOKE_COUNT);
  const smokeMaxAge = new Float32Array(SMOKE_COUNT);
  const smokeRotSpeed = new Float32Array(SMOKE_COUNT);
  const smokeBaseSize = new Float32Array(SMOKE_COUNT);

  const resetSmokeParticle = (i: number, initialPhase: number) => {
    // 5 cannon nozzles across stage front, wings, and front crowd edge
    const lane = i % 5;
    const laneX = lane === 0 ? -9.5 : lane === 1 ? -4.5 : lane === 2 ? 0 : lane === 3 ? 4.5 : 9.5;
    const jitterX = (Math.sin(i * 17.31 + initialPhase * 9.1) * 0.5 + 0.5 - 0.5) * 4.4;
    const baseZ = lane === 2 ? -1.8 : -3.4;
    const jitterZ = (Math.cos(i * 23.7 + initialPhase * 7.3) * 0.5 + 0.5) * 6.5;

    smokePos[i * 3] = laneX + jitterX;
    smokePos[i * 3 + 1] = 0.55 + ((i * 0.37) % 1.4);
    smokePos[i * 3 + 2] = baseZ + jitterZ;

    smokeVx[i] = (laneX * -0.05) + Math.sin(i * 11.7) * 0.85;
    smokeVy[i] = 0.55 + ((i * 0.29) % 0.85);
    smokeVz[i] = 0.65 + ((i * 0.43) % 1.45);

    smokeMaxAge[i] = 3.2 + ((i * 0.61) % 2.4);
    smokeAge[i] = initialPhase * smokeMaxAge[i];
    smokeRot[i] = (i * 1.37) % (Math.PI * 2);
    smokeRotSpeed[i] = ((i % 2 === 0 ? 1 : -1) * (0.14 + (i % 5) * 0.04));
    smokeBaseSize[i] = 3.6 + ((i * 0.53) % 3.2);
    smokeSeed[i] = (i * 0.193) % 1.0;
    smokeAlpha[i] = 0.0;
    smokeSize[i] = smokeBaseSize[i];
  };

  for (let i = 0; i < SMOKE_COUNT; i++) {
    resetSmokeParticle(i, i / SMOKE_COUNT);
    smokeAge[i] = smokeMaxAge[i] + 1.0; // Start completely invisible until Mega Smoke fires
  }

  const smokePosAttr = new THREE.BufferAttribute(smokePos, 3);
  const smokeSizeAttr = new THREE.BufferAttribute(smokeSize, 1);
  const smokeAlphaAttr = new THREE.BufferAttribute(smokeAlpha, 1);
  const smokeRotAttr = new THREE.BufferAttribute(smokeRot, 1);
  const smokeSeedAttr = new THREE.BufferAttribute(smokeSeed, 1);

  smokePosAttr.setUsage(THREE.DynamicDrawUsage);
  smokeSizeAttr.setUsage(THREE.DynamicDrawUsage);
  smokeAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  smokeRotAttr.setUsage(THREE.DynamicDrawUsage);

  smokeGeo.setAttribute('position', smokePosAttr);
  smokeGeo.setAttribute('aSize', smokeSizeAttr);
  smokeGeo.setAttribute('aAlpha', smokeAlphaAttr);
  smokeGeo.setAttribute('aRotation', smokeRotAttr);
  smokeGeo.setAttribute('aSeed', smokeSeedAttr);

  const smokeMat = new THREE.ShaderMaterial({
    uniforms: {
      uSmokeTex: { value: smokeTex },
      uViewportHeight: { value: 800 },
      uSmokeColor: { value: new THREE.Color(0xe2e8f0) },
      uDimmer: { value: 1.0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aRotation;
      attribute float aSeed;
      uniform float uViewportHeight;
      varying float vAlpha;
      varying float vRotation;
      varying float vSeed;
      varying vec3 vWorldPos;

      void main() {
        vAlpha = aAlpha;
        vRotation = aRotation;
        vSeed = aSeed;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        gl_Position = projectionMatrix * mvPos;
        float dist = max(1.6, -mvPos.z);
        gl_PointSize = clamp(aSize * (uViewportHeight / dist) * 0.78, 0.0, 520.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uSmokeTex;
      uniform vec3 uSmokeColor;
      uniform float uDimmer;
      varying float vAlpha;
      varying float vRotation;
      varying float vSeed;
      varying vec3 vWorldPos;

      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 centered = gl_PointCoord - vec2(0.5);
        float c = cos(vRotation);
        float s = sin(vRotation);
        vec2 rotUv = vec2(
          centered.x * c - centered.y * s,
          centered.x * s + centered.y * c
        ) + vec2(0.5);
        vec4 tex = texture2D(uSmokeTex, clamp(rotUv, 0.0, 1.0));
        float alpha = tex.a * vAlpha;
        if (alpha <= 0.004) discard;

        // Permanently locked neutral silver-white volumetric fog (#e2e8f0)
        float heightShade = smoothstep(0.0, 5.2, vWorldPos.y) * 0.28 + 0.72;
        vec3 baseFog = uSmokeColor * (0.34 + 0.16 * vSeed) * heightShade;
        vec3 highlightFog = uSmokeColor * (0.28 * uDimmer * heightShade);
        vec3 finalRgb = clamp(baseFog + highlightFog, vec3(0.0), vec3(0.95));
        gl_FragColor = vec4(finalRgb, clamp(alpha, 0.0, 0.58));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const smokePoints = new THREE.Points(smokeGeo, smokeMat);
  smokePoints.frustumCulled = false;
  smokePoints.visible = false;
  smokePoints.renderOrder = 3;
  scene.add(smokePoints);

  // =========================================================================
  // 2. AERIAL SKY FIREWORKS (Gold Peony, Red/White Chrysanthemum, Cyan Willow)
  // =========================================================================
  const fwGeo = new THREE.BufferGeometry();
  const fwPos = new Float32Array(FW_MAX_PARTICLES * 3);
  const fwCol = new Float32Array(FW_MAX_PARTICLES * 3);
  const fwSize = new Float32Array(FW_MAX_PARTICLES);
  const fwAlpha = new Float32Array(FW_MAX_PARTICLES);

  // Physics state arrays (0 = inactive, 1 = ascent rocket, 2 = ascent trail, 3 = burst star, 4 = ember trail)
  const fwKind = new Uint8Array(FW_MAX_PARTICLES);
  const fwStyle = new Uint8Array(FW_MAX_PARTICLES); // 0=gold_peony, 1=red_white_chrys, 2=cyan_willow
  const fwVx = new Float32Array(FW_MAX_PARTICLES);
  const fwVy = new Float32Array(FW_MAX_PARTICLES);
  const fwVz = new Float32Array(FW_MAX_PARTICLES);
  const fwAge = new Float32Array(FW_MAX_PARTICLES);
  const fwMaxAge = new Float32Array(FW_MAX_PARTICLES);
  const fwDrag = new Float32Array(FW_MAX_PARTICLES);
  const fwGrav = new Float32Array(FW_MAX_PARTICLES);
  const fwBaseSize = new Float32Array(FW_MAX_PARTICLES);
  const fwTrailTimer = new Float32Array(FW_MAX_PARTICLES);
  const fwFlicker = new Float32Array(FW_MAX_PARTICLES);

  const fwPosAttr = new THREE.BufferAttribute(fwPos, 3);
  const fwColAttr = new THREE.BufferAttribute(fwCol, 3);
  const fwSizeAttr = new THREE.BufferAttribute(fwSize, 1);
  const fwAlphaAttr = new THREE.BufferAttribute(fwAlpha, 1);
  fwPosAttr.setUsage(THREE.DynamicDrawUsage);
  fwColAttr.setUsage(THREE.DynamicDrawUsage);
  fwSizeAttr.setUsage(THREE.DynamicDrawUsage);
  fwAlphaAttr.setUsage(THREE.DynamicDrawUsage);

  fwGeo.setAttribute('position', fwPosAttr);
  fwGeo.setAttribute('aColor', fwColAttr);
  fwGeo.setAttribute('aSize', fwSizeAttr);
  fwGeo.setAttribute('aAlpha', fwAlphaAttr);

  const fwMat = new THREE.ShaderMaterial({
    uniforms: {
      uGlowTex: { value: glowTexture },
      uViewportHeight: { value: 800 },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      uniform float uViewportHeight;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
        float dist = max(2.0, -mvPos.z);
        gl_PointSize = clamp(aSize * (uViewportHeight / dist), 0.0, 96.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uGlowTex;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        if (vAlpha <= 0.005) discard;
        vec4 glow = texture2D(uGlowTex, gl_PointCoord);
        float a = glow.a * vAlpha;
        if (a <= 0.004) discard;
        // High-luminance HDR core for crisp UnrealBloom glow
        gl_FragColor = vec4(vColor * glow.rgb * a * 2.15, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const fwPoints = new THREE.Points(fwGeo, fwMat);
  fwPoints.frustumCulled = false;
  fwPoints.visible = false;
  fwPoints.renderOrder = 4;
  scene.add(fwPoints);

  // Sky reflection light from high firework bursts onto stage roof trusses & arena floor
  const fireworkSkyLight = new THREE.PointLight(0xffd275, 0, 88, 1.05);
  fireworkSkyLight.position.set(0, 18, -14);
  scene.add(fireworkSkyLight);

  let fwCursor = 0;
  const allocParticle = (): number => {
    for (let step = 0; step < FW_MAX_PARTICLES; step++) {
      const idx = (fwCursor + step) % FW_MAX_PARTICLES;
      if (fwKind[idx] === 0) {
        fwCursor = (idx + 1) % FW_MAX_PARTICLES;
        return idx;
      }
    }
    const idx = fwCursor;
    fwCursor = (fwCursor + 1) % FW_MAX_PARTICLES;
    return idx;
  };

  const styleCode = (style: FireworkStyle): number =>
    style === 'gold_peony' ? 0 : style === 'red_white_chrysanthemum' ? 1 : 2;

  const spawnRocket = (shell: ScheduledShell) => {
    const idx = allocParticle();
    fwKind[idx] = 1;
    fwStyle[idx] = styleCode(shell.style);
    fwPos[idx * 3] = shell.launchX;
    fwPos[idx * 3 + 1] = 1.8;
    fwPos[idx * 3 + 2] = shell.launchZ;
    fwVx[idx] = shell.vx;
    fwVy[idx] = shell.vy;
    fwVz[idx] = shell.vz;
    fwAge[idx] = 0;
    fwMaxAge[idx] = 1.6;
    fwDrag[idx] = 0.25;
    fwGrav[idx] = 11.5;
    fwBaseSize[idx] = 1.35;
    fwTrailTimer[idx] = 0;
    fwFlicker[idx] = Math.random() * 10;

    if (shell.style === 'cyan_willow') {
      _colTmp.copy(_colCyanCore);
    } else if (shell.style === 'red_white_chrysanthemum') {
      _colTmp.copy(_colPureWhite);
    } else {
      _colTmp.copy(_colGoldCore);
    }
    fwCol[idx * 3] = _colTmp.r;
    fwCol[idx * 3 + 1] = _colTmp.g;
    fwCol[idx * 3 + 2] = _colTmp.b;
    fwAlpha[idx] = 1.0;
    fwSize[idx] = 1.35;
  };

  const spawnTrailEmber = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    size: number,
    maxAge: number,
    kind: 2 | 4
  ) => {
    const idx = allocParticle();
    fwKind[idx] = kind;
    fwPos[idx * 3] = x;
    fwPos[idx * 3 + 1] = y;
    fwPos[idx * 3 + 2] = z;
    fwVx[idx] = vx;
    fwVy[idx] = vy;
    fwVz[idx] = vz;
    fwAge[idx] = 0;
    fwMaxAge[idx] = maxAge;
    fwDrag[idx] = kind === 2 ? 1.8 : 2.3;
    fwGrav[idx] = kind === 2 ? 4.2 : 3.4;
    fwBaseSize[idx] = size;
    fwFlicker[idx] = Math.random() * 12;
    fwCol[idx * 3] = r;
    fwCol[idx * 3 + 1] = g;
    fwCol[idx * 3 + 2] = b;
    fwAlpha[idx] = 0.9;
    fwSize[idx] = size;
  };

  let skyLightFlash = 0;

  const detonateShell = (x: number, y: number, z: number, stCode: number) => {
    const starCount = stCode === 1 ? 230 : stCode === 2 ? 185 : 210;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    // Bright sky flash illuminating roof trusses and stage
    fireworkSkyLight.position.set(x, y, z);
    if (stCode === 0) fireworkSkyLight.color.copy(_colGoldMid);
    else if (stCode === 1) fireworkSkyLight.color.copy(_colCrimson).lerp(_colPureWhite, 0.38);
    else fireworkSkyLight.color.copy(_colCyanTrail);
    skyLightFlash = Math.min(1.8, skyLightFlash + 1.15);

    // Central flash star burst
    spawnTrailEmber(x, y, z, 0, 0, 0, 1.0, 0.98, 0.92, 5.8, 0.24, 4);

    for (let k = 0; k < starCount; k++) {
      const idx = allocParticle();
      fwKind[idx] = 3;
      fwStyle[idx] = stCode;

      // Fibonacci sphere distribution + organic radial variation
      const fy = 1 - (k / Math.max(1, starCount - 1)) * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - fy * fy));
      const theta = goldenAngle * k + (Math.random() - 0.5) * 0.14;
      const dx = Math.cos(theta) * radiusAtY;
      const dz = Math.sin(theta) * radiusAtY;
      const dy = fy;

      let speed = 9.5;
      if (stCode === 0) {
        // Gold Peony: crisp uniform outer shell + inner golden stars
        speed = (k % 4 === 0 ? 5.6 : 9.4) + (Math.random() - 0.5) * 1.4;
        fwMaxAge[idx] = 1.65 + Math.random() * 0.55;
        fwDrag[idx] = 1.55;
        fwGrav[idx] = 4.5;
        fwBaseSize[idx] = k % 4 === 0 ? 0.92 : 1.18;
        _colTmp.copy(k % 4 === 0 ? _colGoldCore : _colGoldMid);
      } else if (stCode === 1) {
        // Red/White Chrysanthemum: outer crimson streaks + inner crisp white ring
        const isInnerWhite = k % 3 === 0;
        speed = isInnerWhite
          ? 6.4 + (Math.random() - 0.5) * 0.9
          : 11.4 + (Math.random() - 0.5) * 1.6;
        fwMaxAge[idx] = isInnerWhite ? 1.5 + Math.random() * 0.45 : 1.9 + Math.random() * 0.55;
        fwDrag[idx] = 1.35;
        fwGrav[idx] = 4.1;
        fwBaseSize[idx] = isInnerWhite ? 1.15 : 1.24;
        _colTmp.copy(isInnerWhite ? _colPureWhite : _colCrimson);
      } else {
        // Cyan Willow: high-arcing stars that droop gracefully with long lingering embers
        speed = 8.4 + (Math.random() - 0.5) * 2.1;
        fwMaxAge[idx] = 2.35 + Math.random() * 0.75;
        fwDrag[idx] = 1.9;
        fwGrav[idx] = 6.2;
        fwBaseSize[idx] = 1.12;
        _colTmp.copy(k % 5 === 0 ? _colPureWhite : _colCyanCore);
      }

      fwPos[idx * 3] = x;
      fwPos[idx * 3 + 1] = y;
      fwPos[idx * 3 + 2] = z;
      fwVx[idx] = dx * speed;
      fwVy[idx] = dy * speed + 1.1;
      fwVz[idx] = dz * speed;
      fwAge[idx] = 0;
      fwTrailTimer[idx] = Math.random() * 0.04;
      fwFlicker[idx] = Math.random() * 20;

      fwCol[idx * 3] = _colTmp.r;
      fwCol[idx * 3 + 1] = _colTmp.g;
      fwCol[idx * 3 + 2] = _colTmp.b;
      fwAlpha[idx] = 1.0;
      fwSize[idx] = fwBaseSize[idx];
    }
  };

  const pendingShells: ScheduledShell[] = [];
  let lastFireworksSeq = 0;
  let salvoCounter = 0;
  let smokeEnvelope = 0;

  const enqueueSalvo = () => {
    const styles: FireworkStyle[] = [
      'gold_peony',
      'red_white_chrysanthemum',
      'cyan_willow',
    ];
    const salvoCount = 4;
    for (let s = 0; s < salvoCount; s++) {
      const style = styles[(salvoCounter + s) % styles.length];
      const spreadX = (s - (salvoCount - 1) * 0.5) * 5.8 + (Math.random() - 0.5) * 2.8;
      pendingShells.push({
        delay: s * 0.21,
        style,
        launchX: THREE.MathUtils.clamp(spreadX, -13, 13),
        launchZ: -11.5 - Math.random() * 7.5,
        vx: (Math.random() - 0.5) * 2.2,
        vy: 16.5 + Math.random() * 3.8,
        vz: (Math.random() - 0.5) * 1.4,
      });
    }
    salvoCounter++;
  };

  return {
    update({
      delta,
      wallNow,
      viewportHeight,
      consoleState,
      fakeoutScale,
    }) {
      const dt = Math.min(0.05, Math.max(0.001, delta));
      const powerOn =
        consoleState.masterPower &&
        !consoleState.momentaryBlackoutHold &&
        consoleState.masterDimmer > 0.01;

      // ---------------------------------------------------------------------
      // A. Update Heavy Arena Smoke Blast (Always neutral silver-white #e2e8f0)
      // ---------------------------------------------------------------------
      const targetSmoke = powerOn && consoleState.megaSmokeActive ? 1.0 : 0.0;
      const dampRate = targetSmoke > smokeEnvelope ? 3.4 : 0.45;
      smokeEnvelope = THREE.MathUtils.damp(smokeEnvelope, targetSmoke, dampRate, dt);

      let activeSmokeVisible = false;
      if (smokeEnvelope > 0.015 || consoleState.megaSmokeActive) {
        const emitActive = powerOn && consoleState.megaSmokeActive;
        for (let i = 0; i < SMOKE_COUNT; i++) {
          smokeAge[i] += dt;
          if (smokeAge[i] >= smokeMaxAge[i]) {
            if (emitActive) {
              resetSmokeParticle(i, 0);
            } else {
              smokeAlpha[i] = 0;
              continue;
            }
          }

          const lifeNorm = smokeAge[i] / smokeMaxAge[i];
          const env = Math.sin(lifeNorm * Math.PI);
          const curlX = Math.sin(wallNow * 0.95 + i * 0.8 + smokeSeed[i] * 6.0) * 0.72;
          const curlY = Math.cos(wallNow * 0.7 + i * 1.1) * 0.18;

          smokePos[i * 3] += (smokeVx[i] + curlX) * dt;
          smokePos[i * 3 + 1] = Math.max(
            0.35,
            smokePos[i * 3 + 1] + (smokeVy[i] + curlY) * dt
          );
          smokePos[i * 3 + 2] += smokeVz[i] * dt;

          smokeRot[i] += smokeRotSpeed[i] * dt;
          smokeSize[i] = smokeBaseSize[i] * (0.65 + lifeNorm * 1.35);

          const fadeOut = emitActive ? 1.0 : Math.min(1.0, smokeEnvelope * 1.35);
          const alphaVal = env * 0.36 * fadeOut * (0.45 + 0.55 * smokeEnvelope);
          smokeAlpha[i] = alphaVal;
          if (alphaVal > 0.005) activeSmokeVisible = true;
        }
      }

      smokePoints.visible = activeSmokeVisible;
      if (activeSmokeVisible) {
        smokePosAttr.needsUpdate = true;
        smokeSizeAttr.needsUpdate = true;
        smokeAlphaAttr.needsUpdate = true;
        smokeRotAttr.needsUpdate = true;

        smokeMat.uniforms.uViewportHeight.value = viewportHeight;
        smokeMat.uniforms.uDimmer.value = powerOn ? consoleState.masterDimmer * fakeoutScale : 0.25;
      }

      // ---------------------------------------------------------------------
      // B. Update Aerial Sky Fireworks
      // ---------------------------------------------------------------------
      const curFwSeq = consoleState.fireworksSeq ?? 0;
      if (curFwSeq !== lastFireworksSeq) {
        lastFireworksSeq = curFwSeq;
        if (powerOn) {
          enqueueSalvo();
        }
      }

      // Launch queued staggered shells
      for (let i = pendingShells.length - 1; i >= 0; i--) {
        pendingShells[i].delay -= dt;
        if (pendingShells[i].delay <= 0) {
          spawnRocket(pendingShells[i]);
          pendingShells.splice(i, 1);
        }
      }

      let anyFwActive = false;
      for (let i = 0; i < FW_MAX_PARTICLES; i++) {
        const kind = fwKind[i];
        if (kind === 0) continue;

        fwAge[i] += dt;
        const age = fwAge[i];
        const maxAge = fwMaxAge[i];

        if (age >= maxAge) {
          fwKind[i] = 0;
          fwAlpha[i] = 0;
          continue;
        }

        const dragFactor = Math.exp(-fwDrag[i] * dt);
        fwVx[i] *= dragFactor;
        fwVy[i] = fwVy[i] * dragFactor - fwGrav[i] * dt;
        fwVz[i] *= dragFactor;

        const px = (fwPos[i * 3] += fwVx[i] * dt);
        const py = (fwPos[i * 3 + 1] += fwVy[i] * dt);
        const pz = (fwPos[i * 3 + 2] += fwVz[i] * dt);

        if (kind === 1) {
          // Rising rocket shell
          fwTrailTimer[i] += dt;
          if (fwTrailTimer[i] >= 0.022) {
            fwTrailTimer[i] = 0;
            spawnTrailEmber(
              px,
              py,
              pz,
              (Math.random() - 0.5) * 0.8,
              -1.6 - Math.random() * 1.2,
              (Math.random() - 0.5) * 0.8,
              1.0,
              0.82,
              0.42,
              0.68,
              0.38,
              2
            );
          }
          if (fwVy[i] <= 1.65 || age >= maxAge - 0.08) {
            detonateShell(px, py, pz, fwStyle[i]);
            fwKind[i] = 0;
            fwAlpha[i] = 0;
            continue;
          }
          fwAlpha[i] = 1.0;
          fwSize[i] = fwBaseSize[i];
          anyFwActive = true;
        } else if (kind === 3) {
          // Exploding radial star: spawn subtle trailing ember sparks while bright
          const lifeNorm = age / maxAge;
          if (lifeNorm < 0.72) {
            fwTrailTimer[i] += dt;
            if (fwTrailTimer[i] >= 0.045) {
              fwTrailTimer[i] = 0;
              spawnTrailEmber(
                px,
                py,
                pz,
                fwVx[i] * 0.14,
                fwVy[i] * 0.14 - 0.4,
                fwVz[i] * 0.14,
                fwCol[i * 3],
                fwCol[i * 3 + 1],
                fwCol[i * 3 + 2],
                fwBaseSize[i] * 0.52,
                0.34,
                4
              );
            }
          }

          // Cool gold peony embers over lifetime
          if (fwStyle[i] === 0) {
            if (lifeNorm < 0.45) {
              _colTmp.copy(_colGoldCore).lerp(_colGoldMid, lifeNorm / 0.45);
            } else {
              _colTmp.copy(_colGoldMid).lerp(_colGoldEmber, (lifeNorm - 0.45) / 0.55);
            }
            fwCol[i * 3] = _colTmp.r;
            fwCol[i * 3 + 1] = _colTmp.g;
            fwCol[i * 3 + 2] = _colTmp.b;
          } else if (fwStyle[i] === 2 && lifeNorm > 0.55) {
            _colTmp.copy(_colCyanCore).lerp(_colCyanTrail, (lifeNorm - 0.55) / 0.45);
            fwCol[i * 3] = _colTmp.r;
            fwCol[i * 3 + 1] = _colTmp.g;
            fwCol[i * 3 + 2] = _colTmp.b;
          }

          const twinkle =
            lifeNorm > 0.52 ? 0.55 + 0.45 * Math.sin(wallNow * 36 + fwFlicker[i]) : 1.0;
          fwAlpha[i] = Math.pow(1 - lifeNorm, 1.35) * twinkle;
          fwSize[i] = fwBaseSize[i] * (1.0 - lifeNorm * 0.35);
          anyFwActive = true;
        } else {
          // Ascent trail (2) or burst ember trail (4)
          const lifeNorm = age / maxAge;
          fwAlpha[i] = (1 - lifeNorm) * 0.72;
          fwSize[i] = fwBaseSize[i] * (1 - lifeNorm * 0.5);
          anyFwActive = true;
        }
      }

      fwPoints.visible = anyFwActive;
      if (anyFwActive) {
        fwPosAttr.needsUpdate = true;
        fwColAttr.needsUpdate = true;
        fwSizeAttr.needsUpdate = true;
        fwAlphaAttr.needsUpdate = true;
        fwMat.uniforms.uViewportHeight.value = viewportHeight;
      }

      if (skyLightFlash > 0.005) {
        skyLightFlash = Math.max(0, skyLightFlash - dt * 2.1);
        fireworkSkyLight.intensity =
          (powerOn ? 1.0 : 0.0) * skyLightFlash * 38.0 * consoleState.masterDimmer * fakeoutScale;
      } else {
        skyLightFlash = 0;
        fireworkSkyLight.intensity = 0;
      }

      return {
        smokeDensityBoost: smokeEnvelope * 0.014,
        fireworkFlashBoost: powerOn ? Math.min(0.2, skyLightFlash * 0.14) : 0,
      };
    },

    dispose() {
      scene.remove(smokePoints, fwPoints, fireworkSkyLight);
      smokeGeo.dispose();
      smokeMat.dispose();
      smokeTex.dispose();
      fwGeo.dispose();
      fwMat.dispose();
    },
  };
}
