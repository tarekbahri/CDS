import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CAMERA_PRESETS,
  COLOR_PALETTES,
  GRID_HALF_EXTENT,
  LASER_COLOR_BANKS,
  LED_COLOR_BANKS,
  LIGHT_COLOR_BANKS,
  getPitchFlipAngles,
  isBarrierBlockType,
  isCalibratableType,
  isProLaserType,
  isTrussType,
  type AppMode,
  type AudioMetrics,
  type BlockType,
  type CameraPresetId,
  type ConsoleState,
  type DmxGroupId,
  type LedWallConfig,
  type PitchFlipMode,
  type StageBlockConfig,
  type TrussConfig,
  type VoxelBlock,
} from '../types/stage';
import { resolveEffectiveCalibration } from './calibration';
import { buildStageEnvironment } from './stageEnvironment';
import { createGlowSpriteTexture } from './stageTextures';
import { getBarrierLocalPorts } from './crowdBuilders';
import {
  computeSolidWorldBox,
  createGhostPreviewGroup,
  createVoxelBlockInstance,
  type VoxelBlockInstance,
} from './fixtureBuilders';
import { getTrussLocalPorts } from './trussBuilders';
import { createInstancedStageBatcher } from './instancedStageBatcher';
import { createArenaFxSystems } from './arenaFxSystems';
import { updateSharedHardwareLeds } from './sharedMaterials';
import type { AudioEngine } from '../audio/AudioEngine';
import type { LedMediaManager } from './LedMediaManager';

interface StageCanvasProps {
  mode: AppMode;
  blocks: VoxelBlock[];
  selectedBlockType: BlockType;
  stageConfig: StageBlockConfig;
  ledConfig: LedWallConfig;
  trussConfig: TrussConfig;
  workLightEnabled: boolean;
  smartSnapEnabled: boolean;
  buildRotY: number;
  buildPitchFlip: PitchFlipMode;
  eraserMode: boolean;
  selectMode: boolean;
  selectedBlockIds: string[];
  selectedFxBlockId?: string | null;
  activeFxChannel?: DmxGroupId | null;
  consoleState: ConsoleState;
  liveConsoleRef?: React.MutableRefObject<ConsoleState>;
  cameraPresetRequest: { id: CameraPresetId; seq: number } | null;
  audioEngine: AudioEngine;
  ledMediaManager: LedMediaManager;
  onPlaceBlock: (
    gx: number,
    gy: number,
    gz: number,
    rotX: number,
    rotY: number,
    rotZ: number
  ) => void;
  onDeleteBlock: (id: string) => void;
  onToggleSelectBlock: (id: string) => void;
  onSelectFxBlock?: (id: string | null) => void;
  onAudioMetricsFrame: (metrics: AudioMetrics) => void;
  paused?: boolean;
  displayPureMode?: boolean;
  remoteAudioRef?: React.MutableRefObject<{ metrics: AudioMetrics; receivedAt: number } | null>;
  remoteBeatTriggerRef?: React.MutableRefObject<{ kickSeq: number; snareSeq: number }>;
}

const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _laserPrimary = new THREE.Color();
const _laserSecondary = new THREE.Color();
const _lightPrimary = new THREE.Color();
const _lightSecondary = new THREE.Color();
const _ledPrimary = new THREE.Color();
const _ledSecondary = new THREE.Color();
const _djNeutralPrimary = new THREE.Color(0x38bdf8);
const _djNeutralSecondary = new THREE.Color(0xe2e8f0);
const _smokeNeutralColor = new THREE.Color(0xe2e8f0);
const _crowdPrimary = new THREE.Color();
const _crowdSecondary = new THREE.Color();
const _pointer = new THREE.Vector2();
const _normal = new THREE.Vector3();
const _existingBox = new THREE.Box3();
const _unrotatedPreviewBox = new THREE.Box3();
const _exWorldPos = new THREE.Vector3();
const _exWorldNorm = new THREE.Vector3();
const _newRotPos = new THREE.Vector3();
const _newRotNorm = new THREE.Vector3();
const _cursorPt = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _rotEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _rotMat = new THREE.Matrix4();
const _rotatedPreviewBox = new THREE.Box3();

function isRigFixtureType(type: BlockType): boolean {
  return (
    isProLaserType(type) ||
    type === 'beam_mover' ||
    type === 'wash_mover' ||
    type === 'blinder' ||
    type === 'cryo_jet' ||
    type === 'spark_fountain' ||
    type === 'flame_jet' ||
    type === 'haze_machine' ||
    type === 'line_array' ||
    type === 'chain_hoist' ||
    type === 'led_wall'
  );
}

function isSideClampMover(type: BlockType): boolean {
  return type === 'beam_mover' || type === 'wash_mover';
}

function isUnderHangFlippable(type: BlockType): boolean {
  return (
    isProLaserType(type) ||
    type === 'beam_mover' ||
    type === 'wash_mover' ||
    type === 'blinder' ||
    type === 'cryo_jet' ||
    type === 'spark_fountain' ||
    type === 'flame_jet' ||
    type === 'haze_machine'
  );
}

function computeRotatedPreviewBox(
  unrotBox: THREE.Box3,
  rotX: number,
  rotY: number,
  rotZ: number,
  outBox: THREE.Box3
) {
  _rotEuler.set(rotX, rotY, rotZ, 'YXZ');
  _rotMat.makeRotationFromEuler(_rotEuler);
  outBox.copy(unrotBox).applyMatrix4(_rotMat);
}

function resolveSurfaceRotation(
  type: BlockType,
  rx: number,
  ry: number,
  rz: number,
  hitBlockType: BlockType,
  userYaw: number,
  userPitchFlip: PitchFlipMode
): [number, number, number] {
  const pitchRot = getPitchFlipAngles(userPitchFlip);

  if (ry > 0 || (rx === 0 && ry === 0 && rz === 0)) {
    return [pitchRot.rotX, userYaw, pitchRot.rotZ];
  }

  if (ry < 0) {
    if (isUnderHangFlippable(type)) {
      const rotZ = userPitchFlip === 'flip_180' ? 0 : Math.PI;
      return [pitchRot.rotX, userYaw, rotZ];
    }
    return [pitchRot.rotX, userYaw, pitchRot.rotZ];
  }

  if (isSideClampMover(type) && isTrussType(hitBlockType)) {
    if (rx > 0) return [0, 0, -Math.PI / 2];
    if (rx < 0) return [0, 0, Math.PI / 2];
    if (rz > 0) return [Math.PI / 2, 0, 0];
    return [-Math.PI / 2, 0, 0];
  }

  if (isRigFixtureType(type)) {
    let faceYaw = 0;
    if (rx > 0) faceYaw = Math.PI / 2;
    else if (rx < 0) faceYaw = -Math.PI / 2;
    else if (rz > 0) faceYaw = 0;
    else if (rz < 0) faceYaw = Math.PI;
    const totalYaw = (faceYaw + userYaw) % (Math.PI * 2);
    return [pitchRot.rotX, totalYaw, pitchRot.rotZ];
  }

  return [pitchRot.rotX, userYaw, pitchRot.rotZ];
}

type HighlightKind =
  | 'none'
  | 'eraser'
  | 'select_hover'
  | 'selected'
  | 'fx_hover'
  | 'fx_selected'
  | 'fx_channel';

const FX_CHANNEL_COLORS: Record<DmxGroupId, number> = {
  A: 0x22d3ee,
  B: 0xfbbf24,
  C: 0x34d399,
  D: 0xe879f9,
};

function applyInstanceHighlight(
  inst: VoxelBlockInstance,
  kind: HighlightKind,
  channelColor?: number
) {
  const wireMat = inst.highlightWire.material as THREE.LineBasicMaterial;
  const hitMat = inst.hitBox.material as THREE.MeshBasicMaterial;

  if (kind === 'eraser') {
    wireMat.color.setHex(0xf43f5e);
    inst.highlightWire.visible = true;
    hitMat.visible = false;
  } else if (kind === 'selected') {
    wireMat.color.setHex(0x22d3ee);
    inst.highlightWire.visible = true;
    hitMat.color.setHex(0x06b6d4);
    hitMat.transparent = true;
    hitMat.opacity = 0.16;
    hitMat.depthWrite = false;
    hitMat.visible = true;
  } else if (kind === 'select_hover') {
    wireMat.color.setHex(0x67e8f9);
    inst.highlightWire.visible = true;
    hitMat.color.setHex(0x22d3ee);
    hitMat.transparent = true;
    hitMat.opacity = 0.08;
    hitMat.depthWrite = false;
    hitMat.visible = true;
  } else if (kind === 'fx_selected') {
    wireMat.color.setHex(0xa78bfa);
    inst.highlightWire.visible = true;
    hitMat.color.setHex(0x8b5cf6);
    hitMat.transparent = true;
    hitMat.opacity = 0.18;
    hitMat.depthWrite = false;
    hitMat.visible = true;
  } else if (kind === 'fx_hover') {
    wireMat.color.setHex(0xc4b5fd);
    inst.highlightWire.visible = true;
    hitMat.color.setHex(0xa78bfa);
    hitMat.transparent = true;
    hitMat.opacity = 0.09;
    hitMat.depthWrite = false;
    hitMat.visible = true;
  } else if (kind === 'fx_channel') {
    const col = channelColor ?? 0x22d3ee;
    wireMat.color.setHex(col);
    inst.highlightWire.visible = true;
    hitMat.color.setHex(col);
    hitMat.transparent = true;
    hitMat.opacity = 0.08;
    hitMat.depthWrite = false;
    hitMat.visible = true;
  } else {
    inst.highlightWire.visible = false;
    hitMat.visible = false;
  }
}

export const StageCanvas: React.FC<StageCanvasProps> = ({
  mode,
  blocks,
  selectedBlockType,
  stageConfig,
  ledConfig,
  trussConfig,
  workLightEnabled,
  smartSnapEnabled,
  buildRotY,
  buildPitchFlip,
  eraserMode,
  selectMode,
  selectedBlockIds,
  selectedFxBlockId = null,
  activeFxChannel = null,
  consoleState,
  liveConsoleRef,
  cameraPresetRequest,
  audioEngine,
  ledMediaManager,
  onPlaceBlock,
  onDeleteBlock,
  onToggleSelectBlock,
  onSelectFxBlock,
  onAudioMetricsFrame,
  paused = false,
  displayPureMode = false,
  remoteAudioRef,
  remoteBeatTriggerRef,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const modeRef = useRef(mode);
  const blocksRef = useRef(blocks);
  const selectedTypeRef = useRef(selectedBlockType);
  const stageCfgRef = useRef(stageConfig);
  const ledCfgRef = useRef(ledConfig);
  const trussCfgRef = useRef(trussConfig);
  const workLightRef = useRef(workLightEnabled);
  const smartSnapRef = useRef(smartSnapEnabled);
  const buildRotYRef = useRef(buildRotY);
  const buildPitchFlipRef = useRef(buildPitchFlip);
  const eraserModeRef = useRef(eraserMode);
  const selectModeRef = useRef(selectMode);
  const selectedIdSetRef = useRef<Set<string>>(new Set(selectedBlockIds));
  const selectedFxIdRef = useRef<string | null>(selectedFxBlockId);
  const activeFxChannelRef = useRef<DmxGroupId | null>(activeFxChannel);
  const pausedRef = useRef(paused);
  const displayPureRef = useRef(displayPureMode);
  const remoteAudioPropRef = useRef(remoteAudioRef);
  const remoteBeatPropRef = useRef(remoteBeatTriggerRef);
  const consoleRef = useRef(consoleState);
  const liveConsolePropRef = useRef(liveConsoleRef);
  const audioEngineRef = useRef(audioEngine);
  const ledMediaRef = useRef(ledMediaManager);
  const callbacksRef = useRef({
    onPlaceBlock,
    onDeleteBlock,
    onToggleSelectBlock,
    onSelectFxBlock,
    onAudioMetricsFrame,
  });

  modeRef.current = mode;
  blocksRef.current = blocks;
  selectedTypeRef.current = selectedBlockType;
  stageCfgRef.current = stageConfig;
  ledCfgRef.current = ledConfig;
  trussCfgRef.current = trussConfig;
  workLightRef.current = workLightEnabled;
  smartSnapRef.current = smartSnapEnabled;
  buildRotYRef.current = buildRotY;
  buildPitchFlipRef.current = buildPitchFlip;
  eraserModeRef.current = eraserMode;
  selectModeRef.current = selectMode;
  selectedIdSetRef.current = new Set(selectedBlockIds);
  selectedFxIdRef.current = selectedFxBlockId;
  activeFxChannelRef.current = activeFxChannel;
  pausedRef.current = paused;
  displayPureRef.current = displayPureMode;
  remoteAudioPropRef.current = remoteAudioRef;
  remoteBeatPropRef.current = remoteBeatTriggerRef;
  consoleRef.current = consoleState;
  liveConsolePropRef.current = liveConsoleRef;
  audioEngineRef.current = audioEngine;
  ledMediaRef.current = ledMediaManager;
  callbacksRef.current = {
    onPlaceBlock,
    onDeleteBlock,
    onToggleSelectBlock,
    onSelectFxBlock,
    onAudioMetricsFrame,
  };

  const cameraGoalRef = useRef<{
    active: boolean;
    pos: [number, number, number];
    target: [number, number, number];
  }>({
    active: false,
    pos: CAMERA_PRESETS.front.position,
    target: CAMERA_PRESETS.front.target,
  });

  const stageAnchorsRef = useRef<{
    stageCenter: [number, number, number];
    djFocus: [number, number, number];
  }>({
    stageCenter: [0, 2.35, 0.5],
    djFocus: [0, 2.3, 0.4],
  });

  useEffect(() => {
    if (!cameraPresetRequest) return;
    const preset = CAMERA_PRESETS[cameraPresetRequest.id];
    cameraGoalRef.current = {
      active: true,
      pos: preset.position,
      target: preset.target,
    };
  }, [cameraPresetRequest]);

  useEffect(() => {
    let djX = 0;
    let djY = 0;
    let djZ = 0;
    let djCount = 0;

    let stageX = 0;
    let stageY = 0;
    let stageZ = 0;
    let stageCount = 0;

    for (const b of blocks) {
      if (b.type === 'dj_deck') {
        djX += b.gx;
        djY += b.gy;
        djZ += b.gz;
        djCount++;
      } else if (b.type === 'stage_block' || b.type === 'led_wall') {
        stageX += b.gx;
        stageY += b.gy;
        stageZ += b.gz;
        stageCount++;
      }
    }

    const avgStageX = stageCount > 0 ? stageX / stageCount : 0;
    const avgStageY = stageCount > 0 ? Math.min(3.4, Math.max(1.8, stageY / stageCount + 1.2)) : 2.35;
    const avgStageZ = stageCount > 0 ? Math.max(-4.5, Math.min(3.5, stageZ / stageCount + 0.8)) : 0.5;

    const focusDjX = djCount > 0 ? djX / djCount : avgStageX;
    const focusDjY = djCount > 0 ? Math.max(1.6, djY / djCount + 1.15) : avgStageY + 0.15;
    const focusDjZ = djCount > 0 ? djZ / djCount + 1.1 : avgStageZ + 0.4;

    stageAnchorsRef.current = {
      stageCenter: [avgStageX, avgStageY, avgStageZ],
      djFocus: [focusDjX, focusDjY, focusDjZ],
    };
  }, [blocks]);

  const syncBlocksFnRef = useRef<(() => void) | null>(null);
  const syncGhostShapeFnRef = useRef<(() => void) | null>(null);
  const resumeLoopFnRef = useRef<(() => void) | null>(null);
  const resizeFnRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    syncBlocksFnRef.current?.();
  }, [
    blocks,
    mode,
    eraserMode,
    selectMode,
    selectedBlockIds,
    selectedFxBlockId,
    activeFxChannel,
    consoleState.modelCalibrations,
    displayPureMode,
  ]);

  useEffect(() => {
    syncGhostShapeFnRef.current?.();
  }, [
    selectedBlockType,
    stageConfig,
    ledConfig,
    trussConfig,
    buildRotY,
    buildPitchFlip,
    mode,
    eraserMode,
    selectMode,
    displayPureMode,
  ]);

  useEffect(() => {
    resizeFnRef.current?.();
    const timer = window.setTimeout(() => resizeFnRef.current?.(), 90);
    return () => window.clearTimeout(timer);
  }, [displayPureMode]);

  useEffect(() => {
    if (!paused) {
      resumeLoopFnRef.current?.();
    }
  }, [paused]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const initRect = container.getBoundingClientRect();
    const width = Math.max(1, Math.round(initRect.width || container.clientWidth || window.innerWidth));
    const height = Math.max(1, Math.round(initRect.height || container.clientHeight || window.innerHeight));

    const targetPixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: isSoftwareGl ? 'default' : 'high-performance',
      });
    } catch {
      try {
        renderer = new THREE.WebGLRenderer({ antialias: false });
      } catch (err) {
        setWebglError(
          err instanceof Error
            ? err.message
            : 'WebGL graphics context could not be initialized on this device.'
        );
        return;
      }
    }
    setWebglError(null);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(targetPixelRatio);
    renderer.setSize(width, height, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.shadowMap.enabled = false;
    container.appendChild(renderer.domElement);

    // Pitch-dark concert hall base with subtle procedural studio PMREM env map ONLY active under Builder Work-Light
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x030305);
    scene.fog = new THREE.FogExp2(0x030305, 0.0085);

    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.55;
      roomEnv.dispose();
      pmremGenerator.dispose();
    } catch {
      // Proceed without PMREM environment if GPU/driver rejects float render targets
    }

    const camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 450);
    camera.position.set(...CAMERA_PRESETS.front.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.front.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.zoomSpeed = 1.5;
    controls.rotateSpeed = 0.85;
    controls.screenSpacePanning = true;
    controls.enablePan = true;
    controls.panSpeed = 0.9;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.minDistance = 1.5;
    controls.maxDistance = 150;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.update();

    let isOrbiting = false;
    let wheelPauseUntil = 0;
    controls.addEventListener('start', () => {
      isOrbiting = true;
      cameraGoalRef.current.active = false;
      ghost.group.visible = false;
    });
    controls.addEventListener('end', () => {
      isOrbiting = false;
    });

    // Builder Work-Light (intensity: 0.6 active only in Builder mode with Work-Light ON & Power OFF)
    const workHemi = new THREE.HemisphereLight(0xf1f5f9, 0x1e293b, 0.6);
    const workKey = new THREE.DirectionalLight(0xf8fafc, 0.55);
    workKey.position.set(12, 24, 16);
    scene.add(workHemi, workKey);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const stageEnv = buildStageEnvironment(maxAniso);
    scene.add(stageEnv.group);

    // Subtle architectural focal floor & truss reflection lights driven by manual laser aim & haze
    const focalFloorBounce = new THREE.PointLight(0x00f0ff, 0, 26, 1.45);
    focalFloorBounce.position.set(0, 0.85, 8.5);
    const focalTrussBounce = new THREE.PointLight(0x1e5eff, 0, 24, 1.5);
    focalTrussBounce.position.set(0, 5.4, 3.2);
    // Stage-to-Crowd spill lights (0 intensity when blackout/power off so crowd stays pitch dark)
    const crowdStageWash = new THREE.PointLight(0x00f0ff, 0, 38, 1.2);
    crowdStageWash.position.set(0, 4.4, 1.8);
    const crowdBlinderWash = new THREE.PointLight(0xffb454, 0, 42, 1.15);
    crowdBlinderWash.position.set(0, 5.0, 2.4);
    const flameWashLight = new THREE.PointLight(0xff7722, 0, 46, 1.1);
    flameWashLight.position.set(0, 3.6, 1.4);
    const ledWallBounce = new THREE.PointLight(0x00f0ff, 0, 34, 1.3);
    ledWallBounce.position.set(0, 3.8, -3.5);
    scene.add(
      focalFloorBounce,
      focalTrussBounce,
      crowdStageWash,
      crowdBlinderWash,
      flameWashLight,
      ledWallBounce
    );

    const glowTexture = createGlowSpriteTexture();

    const ghost = createGhostPreviewGroup();
    const cachedPreviewBox = new THREE.Box3();

    const computePreviewBounds = (): THREE.Box3 => {
      const tmp = createVoxelBlockInstance(
        {
          id: '__preview__',
          type: selectedTypeRef.current,
          gx: 0,
          gy: 0,
          gz: 0,
          rotY: 0,
          shape: stageCfgRef.current.shape,
          scaleW: stageCfgRef.current.scaleW,
          scaleH: stageCfgRef.current.scaleH,
          ledW: ledCfgRef.current.width,
          ledH: ledCfgRef.current.height,
          trussLen: trussCfgRef.current.spanLength,
          whiteCanopy: trussCfgRef.current.whiteCanopy,
        },
        glowTexture
      );
      computeSolidWorldBox(tmp.root, _unrotatedPreviewBox);
      const pitchRot = getPitchFlipAngles(buildPitchFlipRef.current);
      tmp.root.rotation.order = 'YXZ';
      tmp.root.rotation.set(pitchRot.rotX, buildRotYRef.current, pitchRot.rotZ);
      computeSolidWorldBox(tmp.root, cachedPreviewBox);
      tmp.dispose();
      return _unrotatedPreviewBox;
    };

    const initialUnrot = computePreviewBounds();
    ghost.setShape(
      selectedTypeRef.current,
      stageCfgRef.current,
      ledCfgRef.current,
      trussCfgRef.current,
      initialUnrot
    );
    ghost.group.visible = false;
    scene.add(ghost.group);

    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      try {
        composer = new EffectComposer(renderer);
        composer.setPixelRatio(targetPixelRatio);
        composer.setSize(width, height);
        composer.addPass(new RenderPass(scene, camera));

        bloomPass = new UnrealBloomPass(
          new THREE.Vector2(width, height),
          consoleRef.current.bloomStrength,
          0.6,
          0.85
        );
        composer.addPass(bloomPass);
        composer.addPass(new OutputPass());
      } catch {
        composer?.dispose();
        composer = null;
        bloomPass = null;
      }
    }

    const instancedBatcher = createInstancedStageBatcher(scene);
    const arenaFx = createArenaFxSystems(scene, glowTexture);
    const blockMap = new Map<string, VoxelBlockInstance>();
    const blocksGroup = new THREE.Group();
    scene.add(blocksGroup);
    const hitBoxesCache: THREE.Object3D[] = [];

    const syncBlocks = () => {
      const nextList = blocksRef.current;
      const nextIds = new Set(nextList.map((b) => b.id));
      const inBuilder = modeRef.current === 'builder' && !displayPureRef.current;
      const inFxSetup = modeRef.current === 'fx_setup' && !displayPureRef.current;
      const selectedSet = selectedIdSetRef.current;
      const fxSelectedId = selectedFxIdRef.current;

      const activeChannel = activeFxChannelRef.current;

      for (const [id, inst] of blockMap.entries()) {
        if (!nextIds.has(id)) {
          blocksGroup.remove(inst.root);
          inst.dispose();
          blockMap.delete(id);
        }
      }

      for (const item of nextList) {
        let inst = blockMap.get(item.id);
        if (!inst) {
          inst = createVoxelBlockInstance(item, glowTexture);
          blocksGroup.add(inst.root);
          blockMap.set(item.id, inst);
        } else {
          inst.data = item;
          inst.root.position.set(item.gx, item.gy, item.gz);
          inst.root.rotation.order = 'YXZ';
          inst.root.rotation.set(item.rotX ?? 0, item.rotY, item.rotZ ?? 0);
        }
        if (inBuilder && selectedSet.has(item.id)) {
          applyInstanceHighlight(inst, 'selected');
        } else if (inFxSetup && fxSelectedId === item.id) {
          applyInstanceHighlight(inst, 'fx_selected');
        } else if (inFxSetup && activeChannel && isCalibratableType(item.type)) {
          const cal = resolveEffectiveCalibration(item, consoleRef.current);
          if (cal.dmxGroup === activeChannel) {
            applyInstanceHighlight(inst, 'fx_channel', FX_CHANNEL_COLORS[cal.dmxGroup]);
          } else {
            applyInstanceHighlight(inst, 'none');
          }
        } else {
          applyInstanceHighlight(inst, 'none');
        }
      }

      hitBoxesCache.length = 0;
      for (const inst of blockMap.values()) {
        if (inst.hitBox.userData?.isCollider === true) {
          hitBoxesCache.push(inst.hitBox);
        }
      }

      instancedBatcher.syncBlocks(nextList);

      stageEnv.setGridVisible(inBuilder);
      if (!inBuilder || eraserModeRef.current || selectModeRef.current) {
        ghost.group.visible = false;
      }
    };

    const syncGhostShape = () => {
      const unrot = computePreviewBounds();
      ghost.setShape(
        selectedTypeRef.current,
        stageCfgRef.current,
        ledCfgRef.current,
        trussCfgRef.current,
        unrot
      );
      const pitchRot = getPitchFlipAngles(buildPitchFlipRef.current);
      ghost.group.rotation.order = 'YXZ';
      ghost.group.rotation.set(pitchRot.rotX, buildRotYRef.current, pitchRot.rotZ);
      if (modeRef.current !== 'builder' || displayPureRef.current || eraserModeRef.current || selectModeRef.current) {
        ghost.group.visible = false;
      }
    };

    syncBlocksFnRef.current = syncBlocks;
    syncGhostShapeFnRef.current = syncGhostShape;
    syncBlocks();

    const raycaster = new THREE.Raycaster();
    const activePointers = new Set<number>();
    let multiTouchGesture = false;
    let pointerDownState = { x: 0, y: 0, time: 0, pointerId: -1 };
    let hoveredBlockId: string | null = null;

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const resolveVoxelTarget = (
      clientX: number,
      clientY: number
    ): {
      hitBlockId: string | null;
      placePos: [number, number, number] | null;
      placeRot: [number, number, number];
      snapLocked: boolean;
    } => {
      const pitchRot = getPitchFlipAngles(buildPitchFlipRef.current);
      const defaultRot: [number, number, number] = [
        pitchRot.rotX,
        buildRotYRef.current,
        pitchRot.rotZ,
      ];

      updatePointer(clientX, clientY);
      raycaster.setFromCamera(_pointer, camera);

      const blockHits = raycaster.intersectObjects(hitBoxesCache, false);
      const floorHits = blockHits.length === 0 ? raycaster.intersectObject(stageEnv.floorTarget, false) : [];

      if (blockHits.length === 0 && floorHits.length === 0) {
        return { hitBlockId: null, placePos: null, placeRot: defaultRot, snapLocked: false };
      }

      const hasBlockHit = blockHits.length > 0;
      const hit = hasBlockHit ? blockHits[0] : null;
      const hitId = hit ? (hit.object.userData.blockId as string) : null;
      const hitInst = hitId ? blockMap.get(hitId) ?? null : null;
      _cursorPt.copy(hit ? hit.point : floorHits[0].point);

      const hasHitFace = Boolean(hit && hit.face);
      if (hit && hit.face) {
        _normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
      }

      // 1. Truss-to-Truss End-Point Magnetic Snap (when Smart Snap is ON)
      if (smartSnapRef.current && isTrussType(selectedTypeRef.current)) {
        const newPorts = getTrussLocalPorts(selectedTypeRef.current, trussCfgRef.current.spanLength);
        const rotY = buildRotYRef.current;
        let bestSnap: { x: number; y: number; z: number; score: number } | null = null;

        for (const exInst of blockMap.values()) {
          if (!isTrussType(exInst.data.type)) continue;
          const isHitInst = hitInst === exInst;
          const maxDist = isHitInst ? 2.8 : 1.7;
          const exPorts = getTrussLocalPorts(exInst.data.type, exInst.data.trussLen ?? 1);

          for (let i = 0; i < exPorts.length; i++) {
            const ep = exPorts[i];
            _exWorldPos
              .set(ep.pos[0], ep.pos[1], ep.pos[2])
              .applyAxisAngle(_yAxis, exInst.data.rotY)
              .add(exInst.root.position);
            _exWorldNorm
              .set(ep.normal[0], ep.normal[1], ep.normal[2])
              .applyAxisAngle(_yAxis, exInst.data.rotY)
              .normalize();

            const dist = _exWorldPos.distanceTo(_cursorPt);
            if (dist > maxDist) continue;
            const faceAlign = hasHitFace ? _exWorldNorm.dot(_normal) : 0;

            for (let j = 0; j < newPorts.length; j++) {
              const np = newPorts[j];
              _newRotNorm
                .set(np.normal[0], np.normal[1], np.normal[2])
                .applyAxisAngle(_yAxis, rotY)
                .normalize();
              if (_exWorldNorm.dot(_newRotNorm) > -0.75) continue;

              _newRotPos
                .set(np.pos[0], np.pos[1], np.pos[2])
                .applyAxisAngle(_yAxis, rotY);

              const nx = Number((_exWorldPos.x - _newRotPos.x).toFixed(4));
              const ny = Number((_exWorldPos.y - _newRotPos.y).toFixed(4));
              const nz = Number((_exWorldPos.z - _newRotPos.z).toFixed(4));

              if (
                Math.abs(nx) > GRID_HALF_EXTENT ||
                Math.abs(nz) > GRID_HALF_EXTENT ||
                ny + cachedPreviewBox.min.y < -0.02 ||
                ny > 18
              ) {
                continue;
              }

              const occupied = blocksRef.current.some(
                (b) =>
                  Math.abs(b.gx - nx) < 0.08 &&
                  Math.abs(b.gy - ny) < 0.08 &&
                  Math.abs(b.gz - nz) < 0.08
              );
              if (occupied) continue;

              let score = dist;
              if (isHitInst && faceAlign > 0.65) score -= 2.0;
              else if (isHitInst) score -= 0.4;
              if (ep.kind === 'end' && np.kind === 'end') score -= 0.35;

              if (!bestSnap || score < bestSnap.score) {
                bestSnap = { x: nx, y: ny, z: nz, score };
              }
            }
          }
        }

        if (bestSnap) {
          return {
            hitBlockId: hitId,
            placePos: [bestSnap.x, bestSnap.y, bestSnap.z],
            placeRot: [0, buildRotYRef.current, 0],
            snapLocked: true,
          };
        }
      }

      // 1b. Mojo Barrier End-to-End Hinge Snap (straight runs, 45° angles & VIP pens)
      if (smartSnapRef.current && isBarrierBlockType(selectedTypeRef.current)) {
        const newPorts = getBarrierLocalPorts(selectedTypeRef.current);
        const rotY = buildRotYRef.current;
        const floorFlushY = Number((-cachedPreviewBox.min.y).toFixed(4));
        let bestSnap: { x: number; y: number; z: number; score: number } | null = null;

        for (const exInst of blockMap.values()) {
          if (!isBarrierBlockType(exInst.data.type)) continue;
          const isHitInst = hitInst === exInst;
          const maxDist = isHitInst ? 2.4 : 1.45;
          const exPorts = getBarrierLocalPorts(exInst.data.type);

          for (let i = 0; i < exPorts.length; i++) {
            const ep = exPorts[i];
            _exWorldPos
              .set(ep.pos[0], ep.pos[1], ep.pos[2])
              .applyAxisAngle(_yAxis, exInst.data.rotY)
              .add(exInst.root.position);
            _exWorldNorm
              .set(ep.normal[0], ep.normal[1], ep.normal[2])
              .applyAxisAngle(_yAxis, exInst.data.rotY)
              .normalize();

            const dist = _exWorldPos.distanceTo(_cursorPt);
            if (dist > maxDist) continue;

            for (let j = 0; j < newPorts.length; j++) {
              const np = newPorts[j];
              _newRotNorm
                .set(np.normal[0], np.normal[1], np.normal[2])
                .applyAxisAngle(_yAxis, rotY)
                .normalize();
              // Allow straight 0° (-1.0) and ±45° angled hinges (-0.707)
              if (_exWorldNorm.dot(_newRotNorm) > -0.45) continue;

              _newRotPos
                .set(np.pos[0], np.pos[1], np.pos[2])
                .applyAxisAngle(_yAxis, rotY);

              const nx = Number((_exWorldPos.x - _newRotPos.x).toFixed(4));
              const ny = floorFlushY;
              const nz = Number((_exWorldPos.z - _newRotPos.z).toFixed(4));

              if (Math.abs(nx) > GRID_HALF_EXTENT || Math.abs(nz) > GRID_HALF_EXTENT) {
                continue;
              }

              const occupied = blocksRef.current.some(
                (b) =>
                  isBarrierBlockType(b.type) &&
                  Math.abs(b.gx - nx) < 0.25 &&
                  Math.abs(b.gy - ny) < 0.25 &&
                  Math.abs(b.gz - nz) < 0.25
              );
              if (occupied) continue;

              const score = dist - (isHitInst ? 0.5 : 0);
              if (!bestSnap || score < bestSnap.score) {
                bestSnap = { x: nx, y: ny, z: nz, score };
              }
            }
          }
        }

        if (bestSnap) {
          return {
            hitBlockId: hitId,
            placePos: [bestSnap.x, bestSnap.y, bestSnap.z],
            placeRot: [0, buildRotYRef.current, 0],
            snapLocked: true,
          };
        }
      }

      // 2. Multi-Face Surface Rigging & Exact THREE.Box3 Attachment (Top +Y, Bottom -Y Under-Hung, Sides ±X/±Z)
      if (hit && hitInst && hasHitFace) {
        computeSolidWorldBox(hitInst.root, _existingBox);

        const ax = Math.abs(_normal.x);
        const ay = Math.abs(_normal.y);
        const az = Math.abs(_normal.z);
        let rx = 0;
        let ry = 0;
        let rz = 0;
        if (ay >= ax && ay >= az) ry = _normal.y >= 0 ? 1 : -1;
        else if (ax >= az) rx = _normal.x >= 0 ? 1 : -1;
        else rz = _normal.z >= 0 ? 1 : -1;

        const [attRotX, attRotY, attRotZ] = resolveSurfaceRotation(
          selectedTypeRef.current,
          rx,
          ry,
          rz,
          hitInst.data.type,
          buildRotYRef.current,
          buildPitchFlipRef.current
        );
        computeRotatedPreviewBox(_unrotatedPreviewBox, attRotX, attRotY, attRotZ, _rotatedPreviewBox);

        const exCenterX = (_existingBox.min.x + _existingBox.max.x) / 2;
        const exCenterZ = (_existingBox.min.z + _existingBox.max.z) / 2;
        const exW = _existingBox.max.x - _existingBox.min.x;
        const exH = _existingBox.max.y - _existingBox.min.y;
        const exD = _existingBox.max.z - _existingBox.min.z;
        const newW = _rotatedPreviewBox.max.x - _rotatedPreviewBox.min.x;
        const newH = _rotatedPreviewBox.max.y - _rotatedPreviewBox.min.y;
        const newD = _rotatedPreviewBox.max.z - _rotatedPreviewBox.min.z;
        const newOffX = (_rotatedPreviewBox.min.x + _rotatedPreviewBox.max.x) / 2;
        const newOffY = (_rotatedPreviewBox.min.y + _rotatedPreviewBox.max.y) / 2;
        const newOffZ = (_rotatedPreviewBox.min.z + _rotatedPreviewBox.max.z) / 2;
        const stepFactorX = newW <= 1.2 ? 2 : 1;
        const stepFactorZ = newD <= 1.2 ? 2 : 1;
        const minFloorY = Number((-_rotatedPreviewBox.min.y).toFixed(4));

        let nx = hitInst.data.gx;
        let ny = hitInst.data.gy;
        let nz = hitInst.data.gz;

        if (ry > 0) {
          // Top (+Y) face: upright on top
          ny = Number((_existingBox.max.y - _rotatedPreviewBox.min.y).toFixed(4));
          nx =
            exW > 1.15
              ? Number(
                  (
                    exCenterX +
                    Math.round((hit.point.x - exCenterX) * stepFactorX) / stepFactorX -
                    newOffX
                  ).toFixed(4)
                )
              : Number((exCenterX - newOffX).toFixed(4));
          nz =
            exD > 1.15
              ? Number(
                  (
                    exCenterZ +
                    Math.round((hit.point.z - exCenterZ) * stepFactorZ) / stepFactorZ -
                    newOffZ
                  ).toFixed(4)
                )
              : Number((exCenterZ - newOffZ).toFixed(4));
        } else if (ry < 0) {
          // Bottom (-Y) face: under-hung flush beneath overhead horizontal trusses
          ny = Math.max(
            minFloorY,
            Number((_existingBox.min.y - _rotatedPreviewBox.max.y).toFixed(4))
          );
          nx =
            exW > 1.15
              ? Number(
                  (
                    exCenterX +
                    Math.round((hit.point.x - exCenterX) * stepFactorX) / stepFactorX -
                    newOffX
                  ).toFixed(4)
                )
              : Number((exCenterX - newOffX).toFixed(4));
          nz =
            exD > 1.15
              ? Number(
                  (
                    exCenterZ +
                    Math.round((hit.point.z - exCenterZ) * stepFactorZ) / stepFactorZ -
                    newOffZ
                  ).toFixed(4)
                )
              : Number((exCenterZ - newOffZ).toFixed(4));
        } else if (rx !== 0) {
          // Left/Right (±X) side faces: flush against face with zero gap
          nx =
            rx > 0
              ? Number((_existingBox.max.x - _rotatedPreviewBox.min.x).toFixed(4))
              : Number((_existingBox.min.x - _rotatedPreviewBox.max.x).toFixed(4));
          if (isRigFixtureType(selectedTypeRef.current)) {
            const rawTargetCy =
              exH > newH + 0.15
                ? Math.round(hit.point.y * 4) / 4
                : (_existingBox.min.y + _existingBox.max.y) / 2;
            const clampedCy =
              exH > newH + 0.15
                ? Math.min(
                    _existingBox.max.y - newH * 0.25,
                    Math.max(_existingBox.min.y + newH * 0.25, rawTargetCy)
                  )
                : (_existingBox.min.y + _existingBox.max.y) / 2;
            ny = Math.max(minFloorY, Number((clampedCy - newOffY).toFixed(4)));
          } else {
            ny = Math.max(
              minFloorY,
              Number((_existingBox.min.y - _rotatedPreviewBox.min.y).toFixed(4))
            );
          }
          nz =
            exD > 1.15
              ? Number(
                  (
                    exCenterZ +
                    Math.round((hit.point.z - exCenterZ) * stepFactorZ) / stepFactorZ -
                    newOffZ
                  ).toFixed(4)
                )
              : Number((exCenterZ - newOffZ).toFixed(4));
        } else if (rz !== 0) {
          // Front/Back (±Z) side faces: flush against face with zero gap
          nz =
            rz > 0
              ? Number((_existingBox.max.z - _rotatedPreviewBox.min.z).toFixed(4))
              : Number((_existingBox.min.z - _rotatedPreviewBox.max.z).toFixed(4));
          if (isRigFixtureType(selectedTypeRef.current)) {
            const rawTargetCy =
              exH > newH + 0.15
                ? Math.round(hit.point.y * 4) / 4
                : (_existingBox.min.y + _existingBox.max.y) / 2;
            const clampedCy =
              exH > newH + 0.15
                ? Math.min(
                    _existingBox.max.y - newH * 0.25,
                    Math.max(_existingBox.min.y + newH * 0.25, rawTargetCy)
                  )
                : (_existingBox.min.y + _existingBox.max.y) / 2;
            ny = Math.max(minFloorY, Number((clampedCy - newOffY).toFixed(4)));
          } else {
            ny = Math.max(
              minFloorY,
              Number((_existingBox.min.y - _rotatedPreviewBox.min.y).toFixed(4))
            );
          }
          nx =
            exW > 1.15
              ? Number(
                  (
                    exCenterX +
                    Math.round((hit.point.x - exCenterX) * stepFactorX) / stepFactorX -
                    newOffX
                  ).toFixed(4)
                )
              : Number((exCenterX - newOffX).toFixed(4));
        }

        const valid =
          Math.abs(nx) <= GRID_HALF_EXTENT &&
          Math.abs(nz) <= GRID_HALF_EXTENT &&
          ny + _rotatedPreviewBox.min.y >= -0.02 &&
          ny <= 18;
        return {
          hitBlockId: hitId,
          placePos: valid ? [nx, ny, nz] : null,
          placeRot: [attRotX, attRotY, attRotZ],
          snapLocked: false,
        };
      }

      if (hitId) {
        return { hitBlockId: hitId, placePos: null, placeRot: defaultRot, snapLocked: false };
      }

      // 3. Floor Placement (exact Box3 bottom flush to y = 0.00, facing +Z by default)
      if (floorHits.length > 0) {
        const pt = floorHits[0].point;
        const gx = Math.round(pt.x);
        const gz = Math.round(pt.z);
        const gy = Number((-cachedPreviewBox.min.y).toFixed(4));
        if (Math.abs(gx) <= GRID_HALF_EXTENT && Math.abs(gz) <= GRID_HALF_EXTENT) {
          return { hitBlockId: null, placePos: [gx, gy, gz], placeRot: defaultRot, snapLocked: false };
        }
      }

      return { hitBlockId: null, placePos: null, placeRot: defaultRot, snapLocked: false };
    };

    const restoreBlockHighlight = (id: string) => {
      const inst = blockMap.get(id);
      if (!inst) return;
      const isBuilderSel = modeRef.current === 'builder' && selectedIdSetRef.current.has(id);
      if (isBuilderSel) {
        applyInstanceHighlight(inst, 'selected');
        return;
      }
      if (modeRef.current === 'fx_setup' && !displayPureRef.current) {
        if (selectedFxIdRef.current === id) {
          applyInstanceHighlight(inst, 'fx_selected');
          return;
        }
        const activeChannel = activeFxChannelRef.current;
        if (activeChannel && isCalibratableType(inst.data.type)) {
          const cal = resolveEffectiveCalibration(inst.data, consoleRef.current);
          if (cal.dmxGroup === activeChannel) {
            applyInstanceHighlight(inst, 'fx_channel', FX_CHANNEL_COLORS[cal.dmxGroup]);
            return;
          }
        }
      }
      applyInstanceHighlight(inst, 'none');
    };

    const updateHoverVisuals = (clientX: number, clientY: number) => {
      if (isOrbiting || activePointers.size > 0 || multiTouchGesture || performance.now() < wheelPauseUntil) {
        ghost.group.visible = false;
        return;
      }
      if (modeRef.current === 'fx_setup' && !displayPureRef.current) {
        ghost.group.visible = false;
        updatePointer(clientX, clientY);
        raycaster.setFromCamera(_pointer, camera);
        const hits = raycaster.intersectObjects(hitBoxesCache, false);
        const rawHitId = hits.length > 0 ? (hits[0].object.userData.blockId as string) : null;
        const hitInst = rawHitId ? blockMap.get(rawHitId) : null;
        const validFxId = hitInst && isCalibratableType(hitInst.data.type) ? rawHitId : null;

        if (hoveredBlockId !== validFxId) {
          if (hoveredBlockId) restoreBlockHighlight(hoveredBlockId);
          hoveredBlockId = validFxId;
          if (hoveredBlockId) {
            const inst = blockMap.get(hoveredBlockId);
            if (inst) {
              const isSelected = selectedFxIdRef.current === hoveredBlockId;
              applyInstanceHighlight(inst, isSelected ? 'fx_selected' : 'fx_hover');
            }
          }
        }
        renderer.domElement.style.cursor = validFxId ? 'pointer' : 'grab';
        return;
      }

      if (modeRef.current !== 'builder' || displayPureRef.current) {
        ghost.group.visible = false;
        if (hoveredBlockId) {
          restoreBlockHighlight(hoveredBlockId);
          hoveredBlockId = null;
        }
        renderer.domElement.style.cursor = 'grab';
        return;
      }

      const { hitBlockId, placePos, placeRot, snapLocked } = resolveVoxelTarget(clientX, clientY);

      if (eraserModeRef.current) {
        ghost.group.visible = false;
        if (hoveredBlockId !== hitBlockId) {
          if (hoveredBlockId) restoreBlockHighlight(hoveredBlockId);
          hoveredBlockId = hitBlockId;
          if (hoveredBlockId) {
            const inst = blockMap.get(hoveredBlockId);
            if (inst) applyInstanceHighlight(inst, 'eraser');
          }
        }
        renderer.domElement.style.cursor = hitBlockId ? 'not-allowed' : 'grab';
      } else if (selectModeRef.current) {
        ghost.group.visible = false;
        if (hoveredBlockId !== hitBlockId) {
          if (hoveredBlockId) restoreBlockHighlight(hoveredBlockId);
          hoveredBlockId = hitBlockId;
          if (hoveredBlockId) {
            const inst = blockMap.get(hoveredBlockId);
            if (inst) {
              const isSelected = selectedIdSetRef.current.has(hoveredBlockId);
              applyInstanceHighlight(inst, isSelected ? 'selected' : 'select_hover');
            }
          }
        }
        renderer.domElement.style.cursor = hitBlockId ? 'pointer' : 'grab';
      } else {
        if (hoveredBlockId) {
          restoreBlockHighlight(hoveredBlockId);
          hoveredBlockId = null;
        }
        if (placePos) {
          ghost.group.visible = true;
          ghost.setSnapLock(snapLocked);
          ghost.group.position.set(placePos[0], placePos[1], placePos[2]);
          ghost.group.rotation.order = 'YXZ';
          ghost.group.rotation.set(placeRot[0], placeRot[1], placeRot[2]);
          renderer.domElement.style.cursor = 'crosshair';
        } else {
          ghost.group.visible = false;
          renderer.domElement.style.cursor = 'grab';
        }
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      activePointers.add(e.pointerId);
      if (activePointers.size > 1) {
        multiTouchGesture = true;
        return;
      }
      if (e.isPrimary) {
        multiTouchGesture = false;
        pointerDownState = {
          x: e.clientX,
          y: e.clientY,
          time: performance.now(),
          pointerId: e.pointerId,
        };
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) {
        multiTouchGesture = false;
        isOrbiting = false;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      const wasMulti = multiTouchGesture;
      if (activePointers.size === 0) {
        multiTouchGesture = false;
        isOrbiting = false;
      }

      if (displayPureRef.current) return;
      if (wasMulti || !e.isPrimary || e.pointerId !== pointerDownState.pointerId) return;

      const moveDist = Math.hypot(e.clientX - pointerDownState.x, e.clientY - pointerDownState.y);
      const duration = performance.now() - pointerDownState.time;
      if (moveDist >= 8 || duration >= 250) return;

      if (modeRef.current === 'fx_setup') {
        updatePointer(e.clientX, e.clientY);
        raycaster.setFromCamera(_pointer, camera);
        const hits = raycaster.intersectObjects(hitBoxesCache, false);
        const rawHitId = hits.length > 0 ? (hits[0].object.userData.blockId as string) : null;
        const hitInst = rawHitId ? blockMap.get(rawHitId) : null;
        if (hitInst && isCalibratableType(hitInst.data.type)) {
          callbacksRef.current.onSelectFxBlock?.(rawHitId);
        } else {
          callbacksRef.current.onSelectFxBlock?.(null);
        }
        return;
      }

      if (modeRef.current !== 'builder') return;

      const { hitBlockId, placePos, placeRot } = resolveVoxelTarget(e.clientX, e.clientY);

      if (eraserModeRef.current) {
        if (hitBlockId) {
          callbacksRef.current.onDeleteBlock(hitBlockId);
        }
        return;
      }

      if (selectModeRef.current) {
        if (hitBlockId) {
          callbacksRef.current.onToggleSelectBlock(hitBlockId);
        }
        return;
      }

      if (placePos) {
        callbacksRef.current.onPlaceBlock(
          placePos[0],
          placePos[1],
          placePos[2],
          placeRot[0],
          placeRot[1],
          placeRot[2]
        );
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (
        isOrbiting ||
        e.pointerType === 'touch' ||
        activePointers.size > 0 ||
        multiTouchGesture ||
        performance.now() < wheelPauseUntil
      ) {
        ghost.group.visible = false;
        return;
      }
      updateHoverVisuals(e.clientX, e.clientY);
    };

    const onWheel = () => {
      wheelPauseUntil = performance.now() + 180;
      ghost.group.visible = false;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    let contextLost = false;
    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
      startLoop();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Non-fatal; shaders will compile on demand
      }
    }

    const orientTimers: number[] = [];
    const handleResize = () => {
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width || container.clientWidth || window.innerWidth));
      const h = Math.max(1, Math.round(rect.height || container.clientHeight || window.innerHeight));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      composer?.setSize(w, h);
      bloomPass?.resolution.set(w, h);
    };
    const handleOrientationResize = () => {
      handleResize();
      orientTimers.push(window.setTimeout(handleResize, 60));
      orientTimers.push(window.setTimeout(handleResize, 260));
    };
    resizeFnRef.current = handleResize;
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleOrientationResize);
    document.addEventListener('fullscreenchange', handleOrientationResize);
    window.visualViewport?.addEventListener('resize', handleResize);

    let frameId = 0;
    let loopRunning = false;
    let disposed = false;
    const clock = new THREE.Clock();
    let showTime = 0;
    let cinemaWasActive = false;
    let cinemaTime = 0;
    let cinemaBlend = 0;
    const cinemaPosCurrent = new THREE.Vector3();
    const cinemaLookCurrent = new THREE.Vector3();
    const effectiveConsoleState: ConsoleState = { ...consoleRef.current };
    let lastSyncedCamSeq = consoleRef.current.camPresetSeq ?? 0;
    let lastDropSeq = consoleRef.current.heavyDropSeq ?? 0;
    let dropPunchTimer = 0;
    const shakeOffset = new THREE.Vector3();
    let shakeApplied = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as Partial<WebGL2RenderingContext> | null;
      if (!gl || typeof gl.fenceSync !== 'function' || typeof gl.SYNC_GPU_COMMANDS_COMPLETE !== 'number') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush?.();
      const poll = () => {
        if (disposed || contextLost) {
          gl.deleteSync?.(sync);
          return;
        }
        const state = gl.getSyncParameter?.(sync, gl.SYNC_STATUS!);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync?.(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed || pausedRef.current || contextLost) {
        loopRunning = false;
        return;
      }
      loopRunning = true;

      const delta = Math.min(0.05, clock.getDelta());
      const cState = liveConsolePropRef.current?.current ?? consoleRef.current;

      // Remove previous frame's bass shake offset before updating camera/OrbitControls so zero drift occurs
      if (shakeApplied) {
        camera.position.sub(shakeOffset);
        shakeApplied = false;
      }

      // Sync remote camera angle selection from Console -> Stage Display in real time
      const incomingCamSeq = cState.camPresetSeq ?? 0;
      if (incomingCamSeq !== lastSyncedCamSeq) {
        lastSyncedCamSeq = incomingCamSeq;
        if (
          !cState.cinemaOrbit &&
          cState.activeCamPreset &&
          CAMERA_PRESETS[cState.activeCamPreset]
        ) {
          const preset = CAMERA_PRESETS[cState.activeCamPreset];
          cameraGoalRef.current = {
            active: true,
            pos: preset.position,
            target: preset.target,
          };
        }
      }

      // Advance manual show clock strictly by SPEED fader (0% = rock-solid static hold)
      showTime += delta * (cState.movementSpeed * 2.2);
      const elapsed = showTime;
      const wallNow = performance.now() * 0.001;

      // Live Calibration Beam Preview while inside 2. FX SETUP (local & synced to Stage Display)
      const inFxPreview =
        (!displayPureRef.current && modeRef.current === 'fx_setup') ||
        Boolean(cState.calibrationPreview);
      const activeOutput = (cState.masterPower || inFxPreview) && !cState.momentaryBlackoutHold;
      Object.assign(effectiveConsoleState, cState);
      if (inFxPreview && !cState.masterPower) {
        effectiveConsoleState.masterPower = true;
        effectiveConsoleState.masterDimmer = Math.max(0.82, cState.masterDimmer);
        effectiveConsoleState.hazeDensity = Math.max(0.45, cState.hazeDensity);
        effectiveConsoleState.momentaryBlackoutHold = false;
        if (effectiveConsoleState.laserPattern === 'blackout') {
          effectiveConsoleState.laserPattern = 'fan';
        }
      }
      const fakeoutScale = cState.fakeoutHold ? 0.05 : 1.0;
      if (cState.fakeoutHold && effectiveConsoleState.masterDimmer > 0.01) {
        effectiveConsoleState.masterDimmer = Math.max(
          0.025,
          effectiveConsoleState.masterDimmer * 0.05
        );
      }

      // Builder Mode Work-Light + Procedural Studio PMREM Environment:
      // Active in BUILDER (when Work-Light ON & Power OFF) and subtly in FX SETUP when Power OFF so fixtures & trusses stay visible behind preview beams.
      const workActive =
        !displayPureRef.current &&
        !cState.masterPower &&
        ((modeRef.current === 'builder' && workLightRef.current) ||
          modeRef.current === 'fx_setup');
      const workIntensity = modeRef.current === 'fx_setup' ? 0.28 : 0.6;
      workHemi.intensity = workActive ? workIntensity : 0.0;
      workKey.intensity = workActive ? workIntensity * 0.9 : 0.0;
      scene.environmentIntensity = workActive ? workIntensity * 0.9 : activeOutput ? 0.06 : 0.0;

      // Atmospheric Haze fog density controlled strictly by manual HAZE fader (or preview baseline)
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.density = 0.0035 + effectiveConsoleState.hazeDensity * 0.0165;
      }

      const canCinemaOrbit =
        Boolean(cState.cinemaOrbit) &&
        (displayPureRef.current || modeRef.current === 'console');

      if (canCinemaOrbit) {
        if (!cinemaWasActive) {
          cinemaWasActive = true;
          cinemaTime = 0;
          cinemaBlend = 0;
          cinemaPosCurrent.copy(camera.position);
          cinemaLookCurrent.copy(controls.target);
          cameraGoalRef.current.active = false;
          controls.enabled = false;
        }

        cinemaTime += delta;
        cinemaBlend = Math.min(1, cinemaBlend + delta * 0.45);
        const t = cinemaTime;

        // Smooth continuous trajectory: wide sweeping arc + gentle elevation sweep + smooth push-in toward DJ booth & intersecting beams
        const azimuth = Math.sin(t * 0.165) * 0.9; // ±51.5° front-stage sweep
        const push = 0.5 - 0.5 * Math.cos(t * 0.23); // 0 = wide hero frame, 1 = tight DJ booth & beam intersection zoom
        const elevWave = Math.sin(t * 0.21 + 0.55);

        const { stageCenter, djFocus } = stageAnchorsRef.current;
        const lookX =
          THREE.MathUtils.lerp(stageCenter[0], djFocus[0], push) +
          Math.sin(t * 0.19) * 0.45;
        const lookY = THREE.MathUtils.lerp(stageCenter[1], djFocus[1], push);
        const lookZ = THREE.MathUtils.lerp(stageCenter[2], djFocus[2], push);

        const radius = THREE.MathUtils.lerp(16.2, 6.8, push);
        const camHeight = THREE.MathUtils.lerp(
          5.9 + elevWave * 1.6,
          3.05 + elevWave * 0.55,
          push
        );

        _camTargetLook.set(lookX, lookY, lookZ);
        _camTargetPos.set(
          lookX + Math.sin(azimuth) * radius,
          camHeight,
          lookZ + Math.cos(azimuth) * radius
        );

        // Exponential damping ramps smoothly from entry pose -> locked cinema glide (zero OrbitControls fighting = zero jitter)
        const followLambda = THREE.MathUtils.lerp(1.5, 3.6, cinemaBlend);
        cinemaPosCurrent.x = THREE.MathUtils.damp(cinemaPosCurrent.x, _camTargetPos.x, followLambda, delta);
        cinemaPosCurrent.y = THREE.MathUtils.damp(cinemaPosCurrent.y, _camTargetPos.y, followLambda, delta);
        cinemaPosCurrent.z = THREE.MathUtils.damp(cinemaPosCurrent.z, _camTargetPos.z, followLambda, delta);

        cinemaLookCurrent.x = THREE.MathUtils.damp(cinemaLookCurrent.x, _camTargetLook.x, followLambda, delta);
        cinemaLookCurrent.y = THREE.MathUtils.damp(cinemaLookCurrent.y, _camTargetLook.y, followLambda, delta);
        cinemaLookCurrent.z = THREE.MathUtils.damp(cinemaLookCurrent.z, _camTargetLook.z, followLambda, delta);

        camera.position.copy(cinemaPosCurrent);
        camera.lookAt(cinemaLookCurrent);
      } else {
        if (cinemaWasActive) {
          cinemaWasActive = false;
          controls.target.copy(cinemaLookCurrent);
          controls.enabled = true;
          controls.update();
        }

        if (cameraGoalRef.current.active) {
          _camTargetPos.set(...cameraGoalRef.current.pos);
          _camTargetLook.set(...cameraGoalRef.current.target);

          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, 5.5, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, 5.5, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, 5.5, delta);

          controls.target.x = THREE.MathUtils.damp(controls.target.x, _camTargetLook.x, 5.5, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _camTargetLook.y, 5.5, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _camTargetLook.z, 5.5, delta);

          if (
            camera.position.distanceToSquared(_camTargetPos) < 0.004 &&
            controls.target.distanceToSquared(_camTargetLook) < 0.004
          ) {
            cameraGoalRef.current.active = false;
          }
        }

        controls.update();
      }

      // Subwoofer Bass Camera Shake & Heavy Drop Bass Punch
      const curDropSeq = cState.heavyDropSeq ?? 0;
      if (curDropSeq !== lastDropSeq) {
        lastDropSeq = curDropSeq;
        dropPunchTimer = 0.55;
      } else if (dropPunchTimer > 0) {
        dropPunchTimer = Math.max(0, dropPunchTimer - delta);
      }

      const bassShakeTrigger =
        Boolean(cState.bassShakeEnabled) &&
        activeOutput &&
        !cState.fakeoutHold &&
        (cState.laserOverdriveHold ||
          cState.cryoBurst ||
          cState.flamesBurst ||
          dropPunchTimer > 0);
      if (bassShakeTrigger) {
        const punchAmt = dropPunchTimer > 0 ? (dropPunchTimer / 0.55) * 0.17 : 0;
        const sustainAmt =
          (cState.laserOverdriveHold ? 0.05 : 0) +
          (cState.flamesBurst ? 0.06 : 0) +
          (cState.cryoBurst ? 0.04 : 0);
        const shakeMag = Math.min(0.22, punchAmt + sustainAmt);
        shakeOffset.set(
          (Math.sin(wallNow * 53.0) * 0.75 + Math.cos(wallNow * 31.0) * 0.25) * shakeMag,
          (Math.sin(wallNow * 67.0) * 0.9 + Math.cos(wallNow * 41.0) * 0.3) * shakeMag,
          Math.cos(wallNow * 47.0) * 0.45 * shakeMag
        );
        camera.position.add(shakeOffset);
        shakeApplied = true;
      }

      const laserPalId = cState.laserColorPalette;
      const laserDualSplit = cState.laserDualSplit ?? cState.dualColorSplit;
      if (laserPalId) {
        if (laserPalId === 'rainbow') {
          const h1 = (elapsed * (0.14 * cState.rainbowSpeed)) % 1;
          const h2 = laserDualSplit ? (h1 + 0.45) % 1 : h1;
          _laserPrimary.setHSL(h1, 1.0, 0.54);
          _laserSecondary.setHSL(h2, 1.0, 0.54);
        } else {
          const bank = LASER_COLOR_BANKS[laserPalId] ?? LASER_COLOR_BANKS.cyber_cyan;
          _laserPrimary.set(bank.primary);
          _laserSecondary.set(laserDualSplit ? bank.secondary : bank.primary);
        }
      } else if (cState.colorPalette === 'rainbow') {
        const h1 = (elapsed * (0.14 * cState.rainbowSpeed)) % 1;
        const h2 = laserDualSplit ? (h1 + 0.45) % 1 : h1;
        _laserPrimary.setHSL(h1, 1.0, 0.54);
        _laserSecondary.setHSL(h2, 1.0, 0.54);
      } else if (cState.colorPalette === 'custom') {
        _laserPrimary.set(cState.customColor || '#00f0ff');
        if (laserDualSplit) {
          _laserSecondary.set(cState.secondaryCustomColor || '#ff1ead');
        } else {
          _laserSecondary.copy(_laserPrimary);
        }
      } else {
        const palette = COLOR_PALETTES[cState.colorPalette] ?? COLOR_PALETTES.cyan;
        _laserPrimary.set(palette.primary);
        _laserSecondary.set(laserDualSplit ? palette.secondary : palette.primary);
      }

      const lightPalId = cState.lightColorPalette ?? 'pure_white';
      if (lightPalId === 'color_chase') {
        const lh1 = (elapsed * (0.22 * (0.55 + cState.movementSpeed))) % 1;
        const lh2 = (lh1 + 0.38) % 1;
        _lightPrimary.setHSL(lh1, 0.95, 0.56);
        _lightSecondary.setHSL(lh2, 0.95, 0.56);
      } else {
        const lBank = LIGHT_COLOR_BANKS[lightPalId] ?? LIGHT_COLOR_BANKS.pure_white;
        _lightPrimary.set(lBank.primary);
        _lightSecondary.set(lBank.secondary);
      }

      const ledPalId = cState.ledColorPalette ?? 'original';
      if (ledPalId === 'rgb_spectrum') {
        const eh1 = (elapsed * 0.2) % 1;
        const eh2 = (eh1 + 0.42) % 1;
        _ledPrimary.setHSL(eh1, 0.95, 0.55);
        _ledSecondary.setHSL(eh2, 0.95, 0.55);
      } else {
        const ledBank = LED_COLOR_BANKS[ledPalId] ?? LED_COLOR_BANKS.original;
        _ledPrimary.set(ledBank.primary);
        _ledSecondary.set(ledBank.secondary);
      }

      const laserModelTotals = new Map<string, number>();
      const laserModelCursor = new Map<string, number>();
      let moverCount = 0;
      let blinderCount = 0;
      let flameCount = 0;
      let flameSumX = 0;
      let flameSumY = 0;
      let flameSumZ = 0;
      let ledWallCount = 0;
      let ledWallSumX = 0;
      let ledWallSumY = 0;
      let ledWallSumZ = 0;
      for (const inst of blockMap.values()) {
        const t = inst.data.type;
        if (isProLaserType(t)) {
          laserModelTotals.set(t, (laserModelTotals.get(t) ?? 0) + 1);
        } else if (t === 'beam_mover' || t === 'wash_mover') moverCount++;
        else if (t === 'blinder') blinderCount++;
        else if (t === 'flame_jet') {
          flameCount++;
          flameSumX += inst.data.gx;
          flameSumY += inst.data.gy;
          flameSumZ += inst.data.gz;
        } else if (t === 'led_wall') {
          ledWallCount++;
          ledWallSumX += inst.data.gx;
          ledWallSumY += inst.data.gy;
          ledWallSumZ += inst.data.gz;
        }
      }

      let mIdx = 0;
      let bIdx = 0;
      let oIdx = 0;
      const ledTex = ledMediaRef.current.getTexture();
      const useLedMedia = ledCfgRef.current.useMedia;

      audioEngineRef.current.setBeatSensitivity(cState.beatSensitivity);
      const remoteAudioSnap = remoteAudioPropRef.current?.current;
      const audioMetrics =
        remoteAudioSnap && performance.now() - remoteAudioSnap.receivedAt < 400
          ? remoteAudioSnap.metrics
          : audioEngineRef.current.getMetrics(delta);
      callbacksRef.current.onAudioMetricsFrame(audioMetrics);

      for (const inst of blockMap.values()) {
        const t = inst.data.type;
        if (isProLaserType(t)) {
          const cur = laserModelCursor.get(t) ?? 0;
          laserModelCursor.set(t, cur + 1);
          inst.update(
            elapsed,
            delta,
            effectiveConsoleState,
            audioMetrics,
            _laserPrimary,
            _laserSecondary,
            cur,
            laserModelTotals.get(t) ?? 1,
            ledTex,
            useLedMedia
          );
        } else if (t === 'beam_mover' || t === 'wash_mover') {
          inst.update(
            elapsed,
            delta,
            effectiveConsoleState,
            audioMetrics,
            _lightPrimary,
            _lightSecondary,
            mIdx++,
            moverCount,
            ledTex,
            useLedMedia
          );
        } else if (t === 'blinder') {
          inst.update(
            elapsed,
            delta,
            effectiveConsoleState,
            audioMetrics,
            _lightPrimary,
            _lightSecondary,
            bIdx++,
            blinderCount,
            ledTex,
            useLedMedia
          );
        } else if (t === 'led_wall') {
          inst.update(
            elapsed,
            delta,
            effectiveConsoleState,
            audioMetrics,
            _ledPrimary,
            _ledSecondary,
            oIdx++,
            ledWallCount || 1,
            ledTex,
            useLedMedia
          );
        } else if (t === 'dj_deck') {
          inst.update(
            elapsed,
            delta,
            effectiveConsoleState,
            audioMetrics,
            _djNeutralPrimary,
            _djNeutralSecondary,
            oIdx++,
            1,
            ledTex,
            useLedMedia
          );
        } else {
          inst.update(
            elapsed,
            delta,
            effectiveConsoleState,
            audioMetrics,
            _smokeNeutralColor,
            _smokeNeutralColor,
            oIdx++,
            1,
            ledTex,
            useLedMedia
          );
        }
      }

      const lightsActive =
        activeOutput &&
        ((cState.activeGroups.movingHeads && moverCount > 0) ||
          (blinderCount > 0 && (cState.manualBlinderHold || cState.manualStrobeHold)));
      const ledActive = activeOutput && cState.activeGroups.ledWall && ledWallCount > 0;

      // Strict color isolation: crowd wash/rim derives ONLY from Stage Lights or LED Wall (never Laser Color)
      if (lightsActive) {
        _crowdPrimary.copy(_lightPrimary);
        _crowdSecondary.copy(_lightSecondary);
      } else if (ledActive) {
        if (ledPalId === 'original' && useLedMedia) {
          _crowdPrimary.copy(_smokeNeutralColor);
          _crowdSecondary.copy(_smokeNeutralColor);
        } else {
          _crowdPrimary.copy(_ledPrimary);
          _crowdSecondary.copy(_ledSecondary);
        }
      } else {
        _crowdPrimary.copy(_smokeNeutralColor);
        _crowdSecondary.copy(_smokeNeutralColor);
      }

      instancedBatcher.updateCrowd(wallNow, effectiveConsoleState, _crowdPrimary, _crowdSecondary);
      updateSharedHardwareLeds(effectiveConsoleState);

      const fxRes = arenaFx.update({
        delta,
        wallNow,
        viewportHeight: renderer.domElement.height || height * targetPixelRatio,
        consoleState: effectiveConsoleState,
        fakeoutScale,
      });

      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.density =
          0.0035 + effectiveConsoleState.hazeDensity * 0.0165 + fxRes.smokeDensityBoost;
      }

      // Disabled laser floor/truss bounce bleed so laserColor ONLY affects Laser Projectors
      focalFloorBounce.intensity = 0;
      focalTrussBounce.intensity = 0;

      // Stage-to-crowd rim/wash spill + Warm Stage Flame Thrower point illumination
      if (activeOutput && effectiveConsoleState.masterDimmer > 0.01) {
        const strobeGate = cState.manualStrobeHold ? (Math.sin(wallNow * 44) > 0 ? 1.4 : 0.05) : 1.0;
        const ledSpill = ledActive ? 2.4 : 0.0;
        const moverSpill =
          cState.activeGroups.movingHeads && moverCount > 0 ? 2.8 : 0.0;

        crowdStageWash.color.copy(_crowdPrimary);
        crowdStageWash.position.set(cState.moverPanOffset * 4.5, 4.4, 1.8);
        crowdStageWash.intensity =
          (ledSpill + moverSpill) * effectiveConsoleState.masterDimmer * strobeGate * fakeoutScale;

        const hasBlinderWash = cState.manualBlinderHold || (blinderCount > 0 && cState.manualStrobeHold);
        crowdBlinderWash.color.copy(_lightPrimary);
        crowdBlinderWash.intensity = hasBlinderWash
          ? 16.0 * effectiveConsoleState.masterDimmer * strobeGate * fakeoutScale
          : blinderCount > 0
          ? 1.8 * effectiveConsoleState.masterDimmer * fakeoutScale
          : 0;

        if (cState.flamesBurst && flameCount > 0) {
          const flameFlicker =
            0.84 + 0.22 * Math.sin(wallNow * 34.0) + 0.1 * Math.cos(wallNow * 51.0);
          flameWashLight.position.set(
            flameSumX / flameCount,
            flameSumY / flameCount + 2.6,
            flameSumZ / flameCount + 0.6
          );
          flameWashLight.intensity =
            Math.min(34, 14 + flameCount * 2.4) *
            effectiveConsoleState.masterDimmer *
            flameFlicker *
            fakeoutScale;
        } else {
          flameWashLight.intensity = 0;
        }
        if (ledActive) {
          if (ledPalId === 'original' && useLedMedia) {
            ledWallBounce.color.copy(_smokeNeutralColor);
          } else {
            ledWallBounce.color.copy(_ledPrimary);
          }
          ledWallBounce.position.set(
            ledWallSumX / ledWallCount,
            Math.max(1.8, ledWallSumY / ledWallCount),
            ledWallSumZ / ledWallCount + 1.8
          );
          ledWallBounce.intensity =
            (3.2 + cState.ledBrightness * 2.4) *
            effectiveConsoleState.masterDimmer *
            strobeGate *
            fakeoutScale;
        } else {
          ledWallBounce.intensity = 0;
        }
      } else {
        crowdStageWash.intensity = 0;
        crowdBlinderWash.intensity = 0;
        flameWashLight.intensity = 0;
        ledWallBounce.intensity = 0;
      }

      const inBuilderMode = modeRef.current === 'builder' && !displayPureRef.current;
      const useBloom =
        !inBuilderMode &&
        !isSoftwareGl &&
        composer !== null &&
        bloomPass !== null &&
        activeOutput &&
        effectiveConsoleState.masterDimmer > 0.01 &&
        (cState.bloomStrength > 0.02 ||
          cState.manualStrobeHold ||
          cState.manualBlinderHold ||
          cState.laserOverdriveHold ||
          cState.flamesBurst ||
          fxRes.fireworkFlashBoost > 0.01);

      if (bloomPass && useBloom) {
        const strobeGate = cState.manualStrobeHold ? (Math.sin(wallNow * 44) > 0 ? 0.22 : 0) : 0;
        const blinderBoost = cState.manualBlinderHold ? 0.18 : 0;
        const overdriveBoost = cState.laserOverdriveHold ? 0.22 : 0;
        const flameBloom = cState.flamesBurst ? 0.14 : 0;
        bloomPass.strength =
          (cState.bloomStrength +
            strobeGate +
            blinderBoost +
            overdriveBoost +
            flameBloom +
            fxRes.fireworkFlashBoost) *
          fakeoutScale;
      }

      if (isSoftwareGl || !composer) {
        renderer.render(scene, camera);
        afterDraw(tick);
      } else {
        if (useBloom) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }
        frameId = requestAnimationFrame(tick);
      }
    }

    const startLoop = () => {
      if (disposed || loopRunning || pausedRef.current) return;
      clock.getDelta();
      if (isSoftwareGl) {
        tick();
      } else {
        loopRunning = true;
        frameId = requestAnimationFrame(tick);
      }
    };
    resumeLoopFnRef.current = startLoop;
    startLoop();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      for (const tid of orientTimers) window.clearTimeout(tid);
      resizeObserver.disconnect();
      resizeFnRef.current = null;
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleOrientationResize);
      document.removeEventListener('fullscreenchange', handleOrientationResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      for (const inst of blockMap.values()) inst.dispose();
      blockMap.clear();
      hitBoxesCache.length = 0;
      instancedBatcher.dispose();
      arenaFx.dispose();
      ghost.dispose();
      stageEnv.dispose();
      glowTexture.dispose();
      envRT?.dispose();
      controls.dispose();
      composer?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className={
        displayPureMode
          ? 'fixed inset-0 w-screen h-dvh bg-[#030305] touch-none overflow-hidden'
          : 'w-full h-full relative bg-[#030305] touch-none'
      }
      aria-label="3D Concert Production Stage Viewport"
    >
      {webglError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-6 bg-black/90 text-center">
          <div className="max-w-sm rounded-xl bg-[#0d1018] border border-rose-500/40 p-5 space-y-2">
            <p className="font-display text-sm font-bold text-white">3D Viewport Unavailable</p>
            <p className="text-xs text-slate-300">{webglError}</p>
          </div>
        </div>
      )}
    </div>
  );
};
