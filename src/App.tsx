import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioEngine } from './audio/AudioEngine';
import { BuilderOverlay } from './components/BuilderOverlay';
import { CameraBar } from './components/CameraBar';
import { DualScreenModal } from './components/DualScreenModal';
import { FxRigSetupOverlay } from './components/FxRigSetupOverlay';
import { LiveConsoleDeck } from './components/LiveConsoleDeck';
import {
  ProjectManagerModal,
  type ProjectModalTab,
} from './components/ProjectManagerModal';
import { StageSetsModal } from './components/StageSetsModal';
import { TopBar } from './components/TopBar';
import { useWakeLock } from './hooks/useWakeLock';
import { LedMediaManager } from './stage/LedMediaManager';
import { StageCanvas } from './stage/StageCanvas';
import {
  instantiateStageTemplate,
  type StageTemplateId,
} from './stage/stageTemplates';
import {
  CUES_STORAGE_KEY,
  applyCueToConsolePatch,
  captureCueSnapshot,
  loadSavedCues,
  resolveEffectiveCalibration,
} from './stage/calibration';
import { getBlockDimensions } from './stage/fixtureBuilders';
import { exportProjectSourceZip } from './utils/exportSourceZip';
import {
  createProjectId,
  deleteSavedProject,
  exportProjectJsonFile,
  getStoredActiveProjectId,
  loadSavedProjects,
  parseImportedProjectJson,
  setStoredActiveProjectId,
  upsertSavedProject,
} from './utils/projectStorage';
import {
  DualScreenPeerManager,
  type DualConnectionStatus,
  type DualScreenRole,
  type DualSyncMessage,
} from './sync/DualScreenPeer';
import {
  isCalibratableType,
  isCrowdBlockType,
  type AppMode,
  type AudioMetrics,
  type AudioStatus,
  type BlockType,
  type CameraPresetId,
  type ConsoleState,
  type ControllerSoundOutput,
  type CueSnapshot,
  type DmxGroupId,
  type FixtureCalibration,
  type LaserGroupOverride,
  type LedMediaState,
  type LedWallConfig,
  type PitchFlipMode,
  type ProLaserModelId,
  type SavedStageProject,
  type StageBlockConfig,
  type TrussConfig,
  type VoxelBlock,
} from './types/stage';

export default function App() {
  const [mode, setMode] = useState<AppMode>('builder');
  const [blocks, setBlocks] = useState<VoxelBlock[]>([]);
  const [undoStack, setUndoStack] = useState<VoxelBlock[][]>([]);
  const [redoStack, setRedoStack] = useState<VoxelBlock[][]>([]);
  const [selectedBlockType, setSelectedBlockType] = useState<BlockType>('stage_block');
  const [stageConfig, setStageConfig] = useState<StageBlockConfig>({
    shape: 'cube',
    scaleW: 2,
    scaleH: 1,
  });
  const [ledConfig, setLedConfig] = useState<LedWallConfig>({
    width: 4,
    height: 2,
    useMedia: false,
    videoPlaying: true,
  });
  const [trussConfig, setTrussConfig] = useState<TrussConfig>({
    subType: 'truss_vertical',
    spanLength: 2,
    whiteCanopy: true,
  });
  const [workLightEnabled, setWorkLightEnabled] = useState<boolean>(true);
  const [smartSnapEnabled, setSmartSnapEnabled] = useState<boolean>(true);
  const [ledMediaState, setLedMediaState] = useState<LedMediaState>({
    kind: 'none',
    name: '',
    useMedia: false,
    error: null,
  });
  const [audioStatus, setAudioStatus] = useState<AudioStatus>({
    source: 'none',
    isPlaying: false,
    trackName: '',
    error: null,
  });
  const [soundOutput, setSoundOutput] = useState<ControllerSoundOutput>('display');
  const [playbackProgress, setPlaybackProgress] = useState<{ currentTime: number; duration: number }>({
    currentTime: 0,
    duration: 0,
  });
  const [stageAudioUnmuted, setStageAudioUnmuted] = useState<boolean>(false);

  const [buildRotY, setBuildRotY] = useState<number>(0);
  const [buildPitchFlip, setBuildPitchFlip] = useState<PitchFlipMode>('upright');
  const [eraserMode, setEraserMode] = useState<boolean>(false);
  const [selectMode, setSelectMode] = useState<boolean>(false);
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([]);
  const [selectedFxBlockId, setSelectedFxBlockId] = useState<string | null>(null);
  const [selectedFxModelType, setSelectedFxModelType] = useState<BlockType>('kvant_spectrum');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [activeCamPreset, setActiveCamPreset] = useState<CameraPresetId>('front');
  const [cameraPresetRequest, setCameraPresetRequest] = useState<{
    id: CameraPresetId;
    seq: number;
  } | null>(null);

  // Lights OFF by default (masterPower: false = Blackout until user activates POWER ON)
  const [consoleState, setConsoleState] = useState<ConsoleState>(() => ({
    masterPower: false,
    activeGroups: {
      allLasers: true,
      ivlCurtains: true,
      skyLasers: true,
      beamBars: true,
      movingHeads: true,
      ledWall: true,
    },
    dmxGroups: {
      A: true,
      B: true,
      C: true,
      D: true,
    },
    laserPattern: 'fan',
    movementPreset: 'sweep',
    masterDimmer: 0.9,
    manualTiltHeight: 0.48,
    beamSpread: 0.5,
    patternRotate: 0.0,
    movementSpeed: 0.45,
    hazeDensity: 0.42,
    bpm: 128,
    bloomStrength: 0.45,
    beamZoom: 1.0,
    ivlCurtainTilt: 0.15,
    ledBrightness: 1.0,
    colorPalette: 'cyan',
    customColor: '#00f0ff',
    secondaryCustomColor: '#ff1ead',
    dualColorSplit: false,
    rainbowSpeed: 1.0,
    laserColorPalette: 'cyber_cyan',
    laserDualSplit: false,
    lightColorPalette: 'pure_white',
    ledColorPalette: 'original',
    logoLasText: 'BEYOND3D',
    laserGroups: {},
    modelCalibrations: {},
    savedCues: loadSavedCues(),
    activeCueId: null,
    moverPanOffset: 0,
    moverTiltOffset: 0,
    manualTiltHold: false,
    verticalSweep: false,
    horizontalPanScan: true,
    beamTwist: false,
    prismGobo: false,
    chopShutter: false,
    cinemaOrbit: false,
    laserOverdriveHold: false,
    manualBlinderHold: false,
    manualStrobeHold: false,
    cryoBurst: false,
    sparksBurst: false,
    flamesBurst: false,
    megaSmokeActive: false,
    fireworksSeq: 0,
    fakeoutHold: false,
    momentaryBlackoutHold: false,
    bassShakeEnabled: true,
    ledBrandBanner: true,
    calibrationPreview: false,
    heavyDropSeq: 0,
    activeCamPreset: 'front',
    camPresetSeq: 0,
    beatSensitivity: 0.65,
    kickSyncEnabled: false,
    snareSyncEnabled: false,
    verticalTiltRange: 0.35,
    audioSyncOffsetMs: 0,
  }));

  const audioEngine = useMemo(() => new AudioEngine(), []);
  const ledMediaManager = useMemo(() => new LedMediaManager(), []);
  const blockSeqRef = useRef(1);
  const statusTimerRef = useRef<number | null>(null);
  const noopAudioFrame = useCallback((_metrics: AudioMetrics) => {}, []);

  // Keep screen awake during active sessions (critical for mobile Stage Display & Controller)
  useWakeLock(true);

  // Dual-Screen PeerJS remote sync state
  const [dualRole, setDualRole] = useState<DualScreenRole>('none');
  const [dualStatus, setDualStatus] = useState<DualConnectionStatus>('idle');
  const [dualRoomCode, setDualRoomCode] = useState<string>('');
  const [dualError, setDualError] = useState<string | null>(null);
  const [dualModalOpen, setDualModalOpen] = useState<boolean>(false);
  const [badgeFaded, setBadgeFaded] = useState<boolean>(false);
  const [isPackagingZip, setIsPackagingZip] = useState<boolean>(false);

  // Project Manager state (Multi-session localStorage + JSON export/import)
  const [savedProjects, setSavedProjects] = useState<SavedStageProject[]>(() => loadSavedProjects());
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() =>
    getStoredActiveProjectId()
  );
  const [projectModalOpen, setProjectModalOpen] = useState<boolean>(false);
  const [projectModalTab, setProjectModalTab] = useState<ProjectModalTab>('save');
  const [stageSetsModalOpen, setStageSetsModalOpen] = useState<boolean>(false);

  const remoteAudioRef = useRef<{ metrics: AudioMetrics; receivedAt: number } | null>(null);
  const remoteBeatTriggerRef = useRef<{ kickSeq: number; snareSeq: number }>({
    kickSeq: 0,
    snareSeq: 0,
  });
  const remoteAudioElRef = useRef<HTMLAudioElement | null>(null);
  const remoteAudioStreamRef = useRef<MediaStream | null>(null);
  const soundOutputRef = useRef<ControllerSoundOutput>(soundOutput);
  const stageAudioUnmutedRef = useRef<boolean>(stageAudioUnmuted);
  soundOutputRef.current = soundOutput;
  stageAudioUnmutedRef.current = stageAudioUnmuted;
  const blocksRef = useRef(blocks);
  const consoleStateRef = useRef(consoleState);
  const liveConsoleRef = useRef<ConsoleState>(consoleState);
  const ledConfigRef = useRef(ledConfig);
  const dualRoleRef = useRef(dualRole);
  const dualStatusRef = useRef(dualStatus);
  const livePatchQueueRef = useRef<Partial<ConsoleState>>({});
  const reactCommitTimerRef = useRef<number | null>(null);
  const peerSyncTimerRef = useRef<number | null>(null);
  const lastPeerSentAtRef = useRef<number>(0);

  blocksRef.current = blocks;
  consoleStateRef.current = consoleState;
  ledConfigRef.current = ledConfig;
  dualRoleRef.current = dualRole;
  dualStatusRef.current = dualStatus;

  const peerManagerRef = useRef<DualScreenPeerManager | null>(null);
  if (!peerManagerRef.current) {
    peerManagerRef.current = new DualScreenPeerManager({
      onStatusChange: () => {},
      onMessage: () => {},
      onPeerConnected: () => {},
      onPeerDisconnected: () => {},
    });
  }

  const flashStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatusMessage(null), 2400);
  }, []);

  useEffect(() => {
    const manager = peerManagerRef.current!;
    manager.updateCallbacks({
      onStatusChange: (status, roomCode, error) => {
        setDualRole(manager.getRole());
        setDualStatus(status);
        setDualRoomCode(roomCode);
        setDualError(error);
      },
      onPeerConnected: () => {
        const role = manager.getRole();
        setDualModalOpen(false);
        if (role === 'controller') {
          setMode('console');
          const cleanConsole: ConsoleState = {
            ...liveConsoleRef.current,
            calibrationPreview: false,
          };
          liveConsoleRef.current = cleanConsole;
          setConsoleState(cleanConsole);
          audioEngine.setLocalMuted(soundOutputRef.current === 'display');
          if (blocksRef.current.length > 0) {
            manager.send({
              type: 'SYNC_STATE',
              blocks: blocksRef.current,
              consoleState: cleanConsole,
              ledConfig: ledConfigRef.current,
            });
          } else {
            manager.send({
              type: 'SYNC_STATE',
              consoleState: cleanConsole,
              ledConfig: ledConfigRef.current,
            });
            manager.send({ type: 'REQUEST_STATE' });
          }
          const src = audioEngine.getSource();
          if (src === 'file' || src === 'synth' || src === 'mic') {
            const stream = audioEngine.getOutboundStream();
            if (stream) manager.startAudioCall(stream);
          }
          flashStatus('Linked to Stage Display');
        } else if (role === 'display') {
          flashStatus('Controller linked');
        }
      },
      onPeerDisconnected: () => {
        remoteAudioRef.current = null;
        remoteAudioStreamRef.current = null;
        audioEngine.detachRemoteStream();
        if (remoteAudioElRef.current) {
          remoteAudioElRef.current.srcObject = null;
        }
      },
      onRemoteAudioStream: (stream) => {
        remoteAudioStreamRef.current = stream;
        if (stream) {
          audioEngine.attachRemoteStream(stream);
          const el = remoteAudioElRef.current;
          if (el) {
            el.srcObject = stream;
            (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
            el.setAttribute('playsinline', 'true');
            el.autoplay = true;
            el.volume = 1;
            if (stageAudioUnmutedRef.current) {
              el.muted = false;
              void el.play().catch(() => {});
            } else {
              el.muted = false;
              void el.play().catch(() => {
                el.muted = true;
                void el.play().catch(() => {});
              });
            }
          }
        } else {
          audioEngine.detachRemoteStream();
          if (remoteAudioElRef.current) {
            remoteAudioElRef.current.srcObject = null;
          }
        }
      },
      onMessage: (msg: DualSyncMessage) => {
        switch (msg.type) {
          case 'SYNC_STATE': {
            if (Array.isArray(msg.blocks)) {
              setBlocks(msg.blocks);
            }
            if (reactCommitTimerRef.current) {
              window.clearTimeout(reactCommitTimerRef.current);
              reactCommitTimerRef.current = null;
            }
            setConsoleState((prev) => {
              const next: ConsoleState = {
                ...prev,
                ...msg.consoleState,
                activeGroups: msg.consoleState.activeGroups ?? prev.activeGroups,
                dmxGroups: msg.consoleState.dmxGroups ?? prev.dmxGroups,
                modelCalibrations: msg.consoleState.modelCalibrations ?? prev.modelCalibrations,
                savedCues: msg.consoleState.savedCues ?? prev.savedCues,
              };
              liveConsoleRef.current = next;
              return next;
            });
            setLedConfig((prev) => ({ ...prev, ...msg.ledConfig }));
            break;
          }
          case 'BLOCKS_SYNC': {
            if (Array.isArray(msg.blocks)) {
              setBlocks(msg.blocks);
            }
            break;
          }
          case 'REQUEST_STATE': {
            manager.send({
              type: 'SYNC_STATE',
              blocks: blocksRef.current,
              consoleState: liveConsoleRef.current,
              ledConfig: ledConfigRef.current,
            });
            break;
          }
          case 'CONSOLE_PATCH': {
            liveConsoleRef.current = { ...liveConsoleRef.current, ...msg.patch };
            setConsoleState((prev) => ({ ...prev, ...msg.patch }));
            if (msg.patch.activeCamPreset) {
              setActiveCamPreset(msg.patch.activeCamPreset);
            }
            break;
          }
          case 'CAMERA_PRESET': {
            setActiveCamPreset(msg.preset);
            setCameraPresetRequest({ id: msg.preset, seq: msg.seq });
            liveConsoleRef.current = {
              ...liveConsoleRef.current,
              cinemaOrbit: false,
              activeCamPreset: msg.preset,
              camPresetSeq: msg.seq,
            };
            setConsoleState((prev) => ({
              ...prev,
              cinemaOrbit: false,
              activeCamPreset: msg.preset,
              camPresetSeq: msg.seq,
            }));
            break;
          }
          case 'LASER_GROUP_PATCH': {
            setConsoleState((prev) => {
              const existing: LaserGroupOverride = prev.laserGroups[msg.modelId] ?? {
                enabled: true,
                colorPalette: 'inherit',
                customColor: '#00f0ff',
                pattern: 'inherit',
              };
              const next: ConsoleState = {
                ...prev,
                laserGroups: {
                  ...prev.laserGroups,
                  [msg.modelId]: { ...existing, ...msg.patch },
                },
              };
              liveConsoleRef.current = next;
              return next;
            });
            break;
          }
          case 'LED_CONFIG_PATCH': {
            setLedConfig((prev) => ({ ...prev, ...msg.patch }));
            if (msg.patch.useMedia !== undefined) {
              setLedMediaState((prev) => ({ ...prev, useMedia: msg.patch.useMedia! }));
            }
            break;
          }
          case 'LED_MEDIA_FILE': {
            const file = new File([msg.data], msg.name, { type: msg.mimeType });
            void ledMediaManager
              .loadMediaFile(file)
              .then((res) => {
                setLedConfig((prev) => ({ ...prev, useMedia: true }));
                setLedMediaState({
                  kind: res.kind,
                  name: res.name,
                  useMedia: true,
                  error: null,
                });
              })
              .catch(() => {
                // ignore malformed remote media
              });
            break;
          }
        }
      },
    });
  }, [audioEngine, flashStatus, ledMediaManager]);

  // Keep LED Video Wall playback synchronized with ledConfig.videoPlaying
  useEffect(() => {
    ledMediaManager.setVideoPlaying(ledConfig.videoPlaying ?? true);
  }, [ledMediaManager, ledConfig.videoPlaying, ledMediaState.kind]);

  // Auto-fade the Stage Display Room Code badge 5s after connecting
  useEffect(() => {
    if (dualRole === 'display' && dualStatus === 'connected') {
      setBadgeFaded(false);
      const timer = window.setTimeout(() => setBadgeFaded(true), 5000);
      return () => window.clearTimeout(timer);
    }
    setBadgeFaded(false);
    return undefined;
  }, [dualRole, dualStatus]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
      if (reactCommitTimerRef.current) window.clearTimeout(reactCommitTimerRef.current);
      if (peerSyncTimerRef.current) window.clearTimeout(peerSyncTimerRef.current);
      peerManagerRef.current?.disconnect();
      audioEngine.dispose();
      ledMediaManager.dispose();
    };
  }, [audioEngine, ledMediaManager]);

  // Keep selectedBlockIds & selectedFxBlockId synchronized with existing blocks
  useEffect(() => {
    const existing = new Set(blocks.map((b) => b.id));
    setSelectedBlockIds((prev) => {
      const next = prev.filter((id) => existing.has(id));
      return next.length === prev.length ? prev : next;
    });
    setSelectedFxBlockId((prev) => (prev && !existing.has(prev) ? null : prev));
  }, [blocks]);

  const sendToDisplayIfController = useCallback((msg: DualSyncMessage) => {
    if (dualRoleRef.current === 'controller' && dualStatusRef.current === 'connected') {
      peerManagerRef.current?.send(msg);
    }
  }, []);

  const handleTogglePower = useCallback(() => {
    if (reactCommitTimerRef.current) {
      window.clearTimeout(reactCommitTimerRef.current);
      reactCommitTimerRef.current = null;
    }
    const nextPower = !liveConsoleRef.current.masterPower;
    const nextState: ConsoleState = {
      ...liveConsoleRef.current,
      masterPower: nextPower,
    };
    liveConsoleRef.current = nextState;
    setConsoleState(nextState);
    sendToDisplayIfController({
      type: 'CONSOLE_PATCH',
      patch: { masterPower: nextPower },
    });
  }, [sendToDisplayIfController]);

  const handleLiveConsoleChange = useCallback(
    (patch: Partial<ConsoleState>) => {
      liveConsoleRef.current = { ...liveConsoleRef.current, ...patch };

      if (dualRoleRef.current === 'controller' && dualStatusRef.current === 'connected') {
        livePatchQueueRef.current = { ...livePatchQueueRef.current, ...patch };
        const now = performance.now();
        const elapsed = now - lastPeerSentAtRef.current;
        if (elapsed >= 28) {
          if (peerSyncTimerRef.current) {
            window.clearTimeout(peerSyncTimerRef.current);
            peerSyncTimerRef.current = null;
          }
          const queued = livePatchQueueRef.current;
          livePatchQueueRef.current = {};
          lastPeerSentAtRef.current = now;
          peerManagerRef.current?.send({ type: 'CONSOLE_PATCH', patch: queued });
        } else if (!peerSyncTimerRef.current) {
          peerSyncTimerRef.current = window.setTimeout(() => {
            peerSyncTimerRef.current = null;
            const queued = livePatchQueueRef.current;
            livePatchQueueRef.current = {};
            lastPeerSentAtRef.current = performance.now();
            if (Object.keys(queued).length > 0) {
              sendToDisplayIfController({ type: 'CONSOLE_PATCH', patch: queued });
            }
          }, Math.max(8, 28 - elapsed));
        }
      }

      if (!reactCommitTimerRef.current) {
        reactCommitTimerRef.current = window.setTimeout(() => {
          reactCommitTimerRef.current = null;
          setConsoleState(liveConsoleRef.current);
        }, 80);
      }
    },
    [sendToDisplayIfController]
  );

  const handleChangeConsole = useCallback(
    (patch: Partial<ConsoleState>) => {
      if (reactCommitTimerRef.current) {
        window.clearTimeout(reactCommitTimerRef.current);
        reactCommitTimerRef.current = null;
      }
      if (peerSyncTimerRef.current) {
        window.clearTimeout(peerSyncTimerRef.current);
        peerSyncTimerRef.current = null;
      }
      const nextState: ConsoleState = { ...liveConsoleRef.current, ...patch };
      liveConsoleRef.current = nextState;
      setConsoleState(nextState);

      const combinedPatch = { ...livePatchQueueRef.current, ...patch };
      livePatchQueueRef.current = {};
      lastPeerSentAtRef.current = performance.now();
      sendToDisplayIfController({ type: 'CONSOLE_PATCH', patch: combinedPatch });
    },
    [sendToDisplayIfController]
  );

  const handleChangeMode = useCallback(
    (nextMode: AppMode) => {
      setMode(nextMode);
      if (nextMode !== 'builder') {
        setEraserMode(false);
        setSelectMode(false);
      }
      if (nextMode !== 'fx_setup') {
        setSelectedFxBlockId(null);
      }
      handleChangeConsole({ calibrationPreview: nextMode === 'fx_setup' });
    },
    [handleChangeConsole]
  );

  const handleSelectCameraPreset = useCallback(
    (id: CameraPresetId) => {
      const nextSeq = (liveConsoleRef.current.camPresetSeq ?? 0) + 1;
      setActiveCamPreset(id);
      setCameraPresetRequest((prev) => ({ id, seq: Math.max(nextSeq, (prev?.seq ?? 0) + 1) }));
      handleChangeConsole({
        cinemaOrbit: false,
        activeCamPreset: id,
        camPresetSeq: nextSeq,
      });
      sendToDisplayIfController({ type: 'CAMERA_PRESET', preset: id, seq: nextSeq });
    },
    [handleChangeConsole, sendToDisplayIfController]
  );

  const handleToggleCinemaOrbit = useCallback(() => {
    const next = !consoleStateRef.current.cinemaOrbit;
    handleChangeConsole({ cinemaOrbit: next });
  }, [handleChangeConsole]);

  const handleUpdateLaserGroup = useCallback(
    (modelId: ProLaserModelId, patch: Partial<LaserGroupOverride>) => {
      setConsoleState((prev) => {
        const existing: LaserGroupOverride = prev.laserGroups[modelId] ?? {
          enabled: true,
          colorPalette: 'inherit',
          customColor: '#00f0ff',
          pattern: 'inherit',
        };
        return {
          ...prev,
          laserGroups: {
            ...prev.laserGroups,
            [modelId]: { ...existing, ...patch },
          },
        };
      });
      sendToDisplayIfController({ type: 'LASER_GROUP_PATCH', modelId, patch });
    },
    [sendToDisplayIfController]
  );

  const handleUpdateBlockCalibration = useCallback(
    (blockId: string, patch: Partial<FixtureCalibration>) => {
      const nextBlocks = blocksRef.current.map((b) =>
        b.id === blockId
          ? {
              ...b,
              calibration: {
                ...(b.calibration ?? {}),
                ...patch,
              },
            }
          : b
      );
      setBlocks(nextBlocks);
      sendToDisplayIfController({ type: 'BLOCKS_SYNC', blocks: nextBlocks });
    },
    [sendToDisplayIfController]
  );

  const handleUpdateModelCalibration = useCallback(
    (type: BlockType, patch: Partial<FixtureCalibration>) => {
      const current = consoleStateRef.current.modelCalibrations ?? {};
      const nextMap = {
        ...current,
        [type]: {
          ...(current[type] ?? {}),
          ...patch,
        },
      };
      handleChangeConsole({ modelCalibrations: nextMap });
    },
    [handleChangeConsole]
  );

  const handleSaveCue = useCallback(
    (slotId: number, name: string) => {
      const snap = captureCueSnapshot(slotId, name, consoleStateRef.current);
      const nextCues = consoleStateRef.current.savedCues.map((c) =>
        c.id === slotId ? snap : c
      );
      try {
        localStorage.setItem(CUES_STORAGE_KEY, JSON.stringify(nextCues));
      } catch {
        // ignore storage quota errors
      }
      handleChangeConsole({
        savedCues: nextCues,
        activeCueId: slotId,
      });
      flashStatus(`Saved ${snap.name}`);
    },
    [handleChangeConsole, flashStatus]
  );

  const handleLoadCue = useCallback(
    (cue: CueSnapshot) => {
      if (!cue.occupied) return;
      handleChangeConsole(applyCueToConsolePatch(cue));
      flashStatus(`Loaded ${cue.name}`);
    },
    [handleChangeConsole, flashStatus]
  );

  const handleClearCue = useCallback(
    (slotId: number) => {
      const nextCues = consoleStateRef.current.savedCues.map((c) =>
        c.id === slotId
          ? {
              ...c,
              name: `Cue ${slotId}`,
              occupied: false,
            }
          : c
      );
      try {
        localStorage.setItem(CUES_STORAGE_KEY, JSON.stringify(nextCues));
      } catch {
        // ignore storage quota errors
      }
      handleChangeConsole({
        savedCues: nextCues,
        activeCueId:
          consoleStateRef.current.activeCueId === slotId
            ? null
            : consoleStateRef.current.activeCueId,
      });
      flashStatus(`Cleared Cue ${slotId}`);
    },
    [handleChangeConsole, flashStatus]
  );

  const handleChangeStageConfig = useCallback((patch: Partial<StageBlockConfig>) => {
    setStageConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleChangeLedConfig = useCallback(
    (patch: Partial<LedWallConfig>) => {
      setLedConfig((prev) => ({ ...prev, ...patch }));
      if (patch.useMedia !== undefined) {
        setLedMediaState((prev) => ({ ...prev, useMedia: patch.useMedia! }));
      }
      sendToDisplayIfController({ type: 'LED_CONFIG_PATCH', patch });
    },
    [sendToDisplayIfController]
  );

  const handleUploadLedMedia = useCallback(
    async (file: File) => {
      try {
        const res = await ledMediaManager.loadMediaFile(file);
        setLedConfig((prev) => ({ ...prev, useMedia: true }));
        setLedMediaState({
          kind: res.kind,
          name: res.name,
          useMedia: true,
          error: null,
        });
        if (
          dualRoleRef.current === 'controller' &&
          dualStatusRef.current === 'connected' &&
          file.size <= 18 * 1024 * 1024
        ) {
          const buffer = await file.arrayBuffer();
          peerManagerRef.current?.send({
            type: 'LED_MEDIA_FILE',
            name: file.name,
            mimeType: file.type || (res.kind === 'video' ? 'video/mp4' : 'image/png'),
            data: buffer,
          });
        }
        flashStatus(`Loaded ${res.kind}: ${res.name.slice(0, 18)}`);
      } catch (err) {
        setLedMediaState((prev) => ({
          ...prev,
          error: err instanceof Error ? err.message : 'Media load failed.',
        }));
      }
    },
    [ledMediaManager, flashStatus]
  );

  const handleUploadMusic = useCallback(
    async (file: File) => {
      try {
        await audioEngine.unlockContext();
        const isCtrlLinked =
          dualRoleRef.current === 'controller' && dualStatusRef.current === 'connected';
        audioEngine.setLocalMuted(isCtrlLinked && soundOutputRef.current === 'display');
        const trackName = await audioEngine.loadAudioFile(file);
        setAudioStatus({
          source: 'file',
          isPlaying: true,
          trackName,
          error: null,
        });
        setPlaybackProgress(audioEngine.getPlaybackProgress());
        if (isCtrlLinked) {
          const stream = audioEngine.getOutboundStream();
          if (stream) peerManagerRef.current?.startAudioCall(stream);
        }
        flashStatus(`Playing: ${trackName.slice(0, 24)}`);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Audio load failed.';
        setAudioStatus({
          source: audioEngine.getSource(),
          isPlaying: audioEngine.getIsPlaying(),
          trackName: audioEngine.getTrackName(),
          error: message,
        });
        flashStatus(message);
      }
    },
    [audioEngine, flashStatus]
  );

  const handleToggleAudioPlayPause = useCallback(() => {
    void audioEngine.unlockContext();
    const isCtrlLinked =
      dualRoleRef.current === 'controller' && dualStatusRef.current === 'connected';
    audioEngine.setLocalMuted(isCtrlLinked && soundOutputRef.current === 'display');
    const playing = audioEngine.togglePlayPause();
    setAudioStatus({
      source: audioEngine.getSource(),
      isPlaying: playing,
      trackName: audioEngine.getTrackName(),
      error: null,
    });
    if (playing && isCtrlLinked && !peerManagerRef.current?.hasActiveAudioCall()) {
      const stream = audioEngine.getOutboundStream();
      if (stream) peerManagerRef.current?.startAudioCall(stream);
    }
  }, [audioEngine]);

  const handleSeekAudio = useCallback(
    (seconds: number) => {
      const nextTime = audioEngine.seekTo(seconds);
      setPlaybackProgress((prev) => ({ ...prev, currentTime: nextTime }));
    },
    [audioEngine]
  );

  const handleChangeSoundOutput = useCallback(
    (next: ControllerSoundOutput) => {
      setSoundOutput(next);
      void audioEngine.unlockContext();
      const isCtrlLinked =
        dualRoleRef.current === 'controller' && dualStatusRef.current === 'connected';
      audioEngine.setLocalMuted(isCtrlLinked && next === 'display');
    },
    [audioEngine]
  );

  const handleUnmuteStageAudio = useCallback(() => {
    void audioEngine.unlockContext();
    const el = remoteAudioElRef.current;
    if (el) {
      el.muted = false;
      el.volume = 1;
      if (remoteAudioStreamRef.current && el.srcObject !== remoteAudioStreamRef.current) {
        el.srcObject = remoteAudioStreamRef.current;
      }
      void el.play().catch(() => {});
    }
    setStageAudioUnmuted(true);
    flashStatus('Stage Audio Unmuted');
  }, [audioEngine, flashStatus]);

  const handleStopAudio = useCallback(() => {
    audioEngine.stopAll();
    peerManagerRef.current?.endAudioCall();
    setAudioStatus({
      source: 'none',
      isPlaying: false,
      trackName: '',
      error: null,
    });
    setPlaybackProgress({ currentTime: 0, duration: 0 });
    flashStatus('Music stopped');
  }, [audioEngine, flashStatus]);

  useEffect(() => {
    const isCtrlLinked = dualRole === 'controller' && dualStatus === 'connected';
    audioEngine.setLocalMuted(isCtrlLinked && soundOutput === 'display');
  }, [audioEngine, dualRole, dualStatus, soundOutput]);

  useEffect(() => {
    if (audioStatus.source !== 'file') {
      setPlaybackProgress({ currentTime: 0, duration: 0 });
      return undefined;
    }
    setPlaybackProgress(audioEngine.getPlaybackProgress());
    const id = window.setInterval(() => {
      setPlaybackProgress(audioEngine.getPlaybackProgress());
    }, 250);
    return () => window.clearInterval(id);
  }, [audioEngine, audioStatus.source, audioStatus.trackName, audioStatus.isPlaying]);

  const handleChangeTrussConfig = useCallback((patch: Partial<TrussConfig>) => {
    setTrussConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleWorkLight = useCallback(() => {
    setWorkLightEnabled((v) => !v);
  }, []);

  const handleToggleSmartSnap = useCallback(() => {
    setSmartSnapEnabled((v) => !v);
  }, []);

  const commitBlocks = useCallback((updater: (prev: VoxelBlock[]) => VoxelBlock[] | null) => {
    setBlocks((prev) => {
      const next = updater(prev);
      if (!next || next === prev) return prev;
      setUndoStack((u) => [...u.slice(-49), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1];
      setBlocks((curr) => {
        setRedoStack((r) => [...r.slice(-49), curr]);
        return previous;
      });
      return u.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const restored = r[r.length - 1];
      setBlocks((curr) => {
        setUndoStack((u) => [...u.slice(-49), curr]);
        return restored;
      });
      return r.slice(0, -1);
    });
  }, []);

  const handleToggleSelectBlock = useCallback((id: string) => {
    setSelectedBlockIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedBlockIds(blocks.map((b) => b.id));
  }, [blocks]);

  const handleDeselectAll = useCallback(() => {
    setSelectedBlockIds([]);
  }, []);

  const handleNudgeGroup = useCallback(
    (dx: number, dy: number, dz: number) => {
      if (selectedBlockIds.length === 0) return;
      const selSet = new Set(selectedBlockIds);
      commitBlocks((prev) => {
        const selected = prev.filter((b) => selSet.has(b.id));
        if (selected.length === 0) return null;

        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const b of selected) {
          if (b.gx < minX) minX = b.gx;
          if (b.gx > maxX) maxX = b.gx;
          if (b.gy < minY) minY = b.gy;
          if (b.gy > maxY) maxY = b.gy;
          if (b.gz < minZ) minZ = b.gz;
          if (b.gz > maxZ) maxZ = b.gz;
        }

        const clampedDx =
          dx < 0 ? Math.max(dx, -19 - minX) : dx > 0 ? Math.min(dx, 19 - maxX) : 0;
        const clampedDy =
          dy < 0 ? Math.max(dy, -minY) : dy > 0 ? Math.min(dy, 24 - maxY) : 0;
        const clampedDz =
          dz < 0 ? Math.max(dz, -19 - minZ) : dz > 0 ? Math.min(dz, 19 - maxZ) : 0;

        if (
          Math.abs(clampedDx) < 1e-5 &&
          Math.abs(clampedDy) < 1e-5 &&
          Math.abs(clampedDz) < 1e-5
        ) {
          return null;
        }

        return prev.map((b) =>
          selSet.has(b.id)
            ? {
                ...b,
                gx: Number((b.gx + clampedDx).toFixed(4)),
                gy: Number((b.gy + clampedDy).toFixed(4)),
                gz: Number((b.gz + clampedDz).toFixed(4)),
              }
            : b
        );
      });
    },
    [commitBlocks, selectedBlockIds]
  );

  const handleRotateGroup90 = useCallback(() => {
    if (selectedBlockIds.length === 0) return;
    const selSet = new Set(selectedBlockIds);
    commitBlocks((prev) => {
      const selected = prev.filter((b) => selSet.has(b.id));
      if (selected.length === 0) return null;

      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const b of selected) {
        if (b.gx < minX) minX = b.gx;
        if (b.gx > maxX) maxX = b.gx;
        if (b.gz < minZ) minZ = b.gz;
        if (b.gz > maxZ) maxZ = b.gz;
      }
      const cx = Math.round(((minX + maxX) / 2) * 2) / 2;
      const cz = Math.round(((minZ + maxZ) / 2) * 2) / 2;

      const rotated = selected.map((b) => {
        const relX = b.gx - cx;
        const relZ = b.gz - cz;
        return {
          ...b,
          gx: Number((cx + relZ).toFixed(4)),
          gz: Number((cz - relX).toFixed(4)),
          rotY: (b.rotY + Math.PI / 2) % (Math.PI * 2),
        };
      });

      let rMinX = Infinity;
      let rMaxX = -Infinity;
      let rMinZ = Infinity;
      let rMaxZ = -Infinity;
      for (const b of rotated) {
        if (b.gx < rMinX) rMinX = b.gx;
        if (b.gx > rMaxX) rMaxX = b.gx;
        if (b.gz < rMinZ) rMinZ = b.gz;
        if (b.gz > rMaxZ) rMaxZ = b.gz;
      }
      const shiftX = rMinX < -19 ? -19 - rMinX : rMaxX > 19 ? 19 - rMaxX : 0;
      const shiftZ = rMinZ < -19 ? -19 - rMinZ : rMaxZ > 19 ? 19 - rMaxZ : 0;
      const byId = new Map(
        rotated.map((b) => [
          b.id,
          {
            ...b,
            gx: Number((b.gx + shiftX).toFixed(4)),
            gz: Number((b.gz + shiftZ).toFixed(4)),
          },
        ])
      );

      return prev.map((b) => byId.get(b.id) ?? b);
    });
    flashStatus(`Rotated ${selectedBlockIds.length} item${selectedBlockIds.length > 1 ? 's' : ''} 90°`);
  }, [commitBlocks, selectedBlockIds, flashStatus]);

  const handleDuplicateGroup = useCallback(() => {
    if (selectedBlockIds.length === 0) return;
    const selSet = new Set(selectedBlockIds);
    const createdIds: string[] = [];

    commitBlocks((prev) => {
      const selected = prev.filter((b) => selSet.has(b.id));
      if (selected.length === 0) return null;

      let maxX = -Infinity;
      let minX = Infinity;
      for (const b of selected) {
        if (b.gx > maxX) maxX = b.gx;
        if (b.gx < minX) minX = b.gx;
      }
      const offX = maxX + 1 <= 19 ? 1 : minX - 1 >= -19 ? -1 : 0;
      const offZ = offX === 0 ? 1 : 0;

      const clones = selected.map((b) => {
        const newId = `vb-${++blockSeqRef.current}-${Date.now().toString(36)}`;
        createdIds.push(newId);
        return {
          ...b,
          id: newId,
          gx: Number((b.gx + offX).toFixed(4)),
          gz: Number((b.gz + offZ).toFixed(4)),
        };
      });

      return [...prev, ...clones];
    });

    if (createdIds.length > 0) {
      setSelectedBlockIds(createdIds);
      flashStatus(`Duplicated ${createdIds.length} item${createdIds.length > 1 ? 's' : ''}`);
    }
  }, [commitBlocks, selectedBlockIds, flashStatus]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedBlockIds.length === 0) return;
    const count = selectedBlockIds.length;
    const selSet = new Set(selectedBlockIds);
    commitBlocks((prev) => {
      const filtered = prev.filter((b) => !selSet.has(b.id));
      return filtered.length === prev.length ? null : filtered;
    });
    setSelectedBlockIds([]);
    flashStatus(`Deleted ${count} item${count > 1 ? 's' : ''}`);
  }, [commitBlocks, selectedBlockIds, flashStatus]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (mode !== 'builder') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Escape' && selectedBlockIds.length > 0) {
        setSelectedBlockIds([]);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedBlockIds.length > 0) {
        e.preventDefault();
        handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, handleUndo, handleRedo, selectedBlockIds.length, handleDeleteSelected]);

  const handlePlaceBlock = useCallback(
    (gx: number, gy: number, gz: number, rotX = 0, rotY = buildRotY, rotZ = 0) => {
      commitBlocks((prev) => {
        const occupied = prev.some(
          (b) =>
            Math.abs(b.gx - gx) < 0.06 &&
            Math.abs(b.gy - gy) < 0.06 &&
            Math.abs(b.gz - gz) < 0.06
        );
        if (occupied) return null;
        const id = `vb-${++blockSeqRef.current}-${Date.now().toString(36)}`;
        const nextBlock: VoxelBlock = {
          id,
          type: selectedBlockType,
          gx,
          gy,
          gz,
          rotY,
          ...(Math.abs(rotX) > 0.001 ? { rotX } : {}),
          ...(Math.abs(rotZ) > 0.001 ? { rotZ } : {}),
          ...(selectedBlockType === 'stage_block'
            ? {
                shape: stageConfig.shape,
                scaleW: stageConfig.scaleW,
                scaleH: stageConfig.scaleH,
              }
            : {}),
          ...(selectedBlockType === 'led_wall'
            ? {
                ledW: ledConfig.width,
                ledH: ledConfig.height,
              }
            : {}),
          ...(selectedBlockType === 'truss_horizontal'
            ? {
                trussLen: trussConfig.spanLength,
              }
            : {}),
          ...(selectedBlockType === 'truss_gable'
            ? {
                whiteCanopy: trussConfig.whiteCanopy,
              }
            : {}),
        };
        return [...prev, nextBlock];
      });
    },
    [commitBlocks, selectedBlockType, buildRotY, stageConfig, ledConfig, trussConfig]
  );

  const handleDeleteBlock = useCallback(
    (id: string) => {
      commitBlocks((prev) => {
        const filtered = prev.filter((b) => b.id !== id);
        return filtered.length === prev.length ? null : filtered;
      });
    },
    [commitBlocks]
  );

  const handleSelectBlockType = useCallback((type: BlockType) => {
    setSelectedBlockType(type);
    setEraserMode(false);
    setSelectMode(false);
  }, []);

  const crowdCount = useMemo(
    () => blocks.filter((b) => isCrowdBlockType(b.type)).length,
    [blocks]
  );

  const handleRotate45 = useCallback(() => {
    setBuildRotY((prev) => (prev + Math.PI / 4) % (Math.PI * 2));
  }, []);

  const handleCyclePitchFlip = useCallback(() => {
    setBuildPitchFlip((prev) => {
      if (prev === 'upright') return 'flip_180';
      if (prev === 'flip_180') return 'tilt_down';
      if (prev === 'tilt_down') return 'tilt_up';
      return 'upright';
    });
  }, []);

  const handleSelectStageTemplate = useCallback(
    (templateId: StageTemplateId) => {
      const { blocks: templateBlocks, name, nextSeq } = instantiateStageTemplate(
        templateId,
        blockSeqRef.current
      );
      blockSeqRef.current = nextSeq;
      commitBlocks(() => templateBlocks);
      setEraserMode(false);
      setSelectMode(false);
      setSelectedBlockIds([]);
      setSelectedFxBlockId(null);
      setStageSetsModalOpen(false);
      setProjectModalOpen(false);

      const nextConsole: ConsoleState = {
        ...liveConsoleRef.current,
        masterPower: false,
        momentaryBlackoutHold: false,
        calibrationPreview: false,
        activeCueId: null,
      };
      liveConsoleRef.current = nextConsole;
      setConsoleState(nextConsole);
      setActiveCamPreset('front');
      setCameraPresetRequest((prev) => ({ id: 'front', seq: (prev?.seq ?? 0) + 1 }));

      if (dualRoleRef.current === 'controller' && dualStatusRef.current === 'connected') {
        peerManagerRef.current?.send({
          type: 'SYNC_STATE',
          blocks: templateBlocks,
          consoleState: nextConsole,
          ledConfig: ledConfigRef.current,
        });
      }

      flashStatus(
        templateId === 'empty_arena'
          ? 'Cleared stage — Empty Arena ready'
          : `Loaded "${name}" (${templateBlocks.length} items · Lights OFF)`
      );
    },
    [commitBlocks, flashStatus]
  );

  const handleFillArenaCrowd = useCallback(() => {
    const existing = blocksRef.current;
    const getFootprint = (b: VoxelBlock) => {
      const dims = getBlockDimensions(
        b.type,
        { shape: b.shape, scaleW: b.scaleW, scaleH: b.scaleH },
        { width: b.ledW, height: b.ledH },
        { spanLength: b.trussLen, whiteCanopy: b.whiteCanopy }
      );
      const c = Math.abs(Math.cos(b.rotY));
      const s = Math.abs(Math.sin(b.rotY));
      return {
        w: dims.w * c + dims.d * s,
        d: dims.w * s + dims.d * c,
      };
    };

    // Detect front edge of barricades or ground-level stage deck to place fans right behind it
    let barrierFrontZ = -Infinity;
    let stageFrontZ = -Infinity;
    for (const b of existing) {
      if (isCrowdBlockType(b.type) || b.type === 'foh_booth') continue;
      if (b.gy >= 2.2) continue;
      const fp = getFootprint(b);
      const frontEdge = b.gz + fp.d * 0.5;
      if (b.type === 'mojo_barrier' && b.gz > -2 && b.gz < 9) {
        if (frontEdge > barrierFrontZ) barrierFrontZ = frontEdge;
      } else if (b.type === 'stage_block' && b.gz > -8 && b.gz < 7) {
        if (frontEdge > stageFrontZ) stageFrontZ = frontEdge;
      }
    }

    const baseEdgeZ =
      barrierFrontZ > -Infinity
        ? barrierFrontZ
        : stageFrontZ > -Infinity
          ? stageFrontZ + 0.9
          : 1.6;
    const rowStartZ = Math.max(2.4, Math.min(8.5, Number((baseEdgeZ + 1.15).toFixed(2))));

    const footprints = existing
      .filter((b) => b.gy < 2.4)
      .map((b) => {
        const fp = getFootprint(b);
        return { x: b.gx, z: b.gz, w: fp.w, d: fp.d };
      });

    const collides = (cx: number, cz: number, cw: number, cd: number) =>
      footprints.some(
        (f) =>
          Math.abs(cx - f.x) < (cw + f.w) * 0.5 + 0.18 &&
          Math.abs(cz - f.z) < (cd + f.d) * 0.5 + 0.18
      );

    const added: VoxelBlock[] = [];
    const nowTag = Date.now().toString(36);

    // 1. Front-row concert line right behind the barricade / stage front
    const frontXs = [-11.4, -7.6, -3.8, 0, 3.8, 7.6, 11.4];
    for (const x of frontXs) {
      if (!collides(x, rowStartZ, 3.6, 1.4)) {
        added.push({
          id: `vb-${++blockSeqRef.current}-${nowTag}`,
          type: 'crowd_row',
          gx: x,
          gy: 0,
          gz: rowStartZ,
          rotY: 0,
        });
        footprints.push({ x, z: rowStartZ, w: 3.6, d: 1.4 });
      }
    }

    // 2. Main festival arena floor crowd patches
    const patchXs = [-9.6, -4.8, 0, 4.8, 9.6];
    for (let z = Number((rowStartZ + 3.25).toFixed(2)); z <= 15.6; z = Number((z + 4.8).toFixed(2))) {
      for (const x of patchXs) {
        if (!collides(x, z, 4.6, 4.6)) {
          added.push({
            id: `vb-${++blockSeqRef.current}-${nowTag}`,
            type: 'crowd_large',
            gx: x,
            gy: 0,
            gz: z,
            rotY: 0,
          });
          footprints.push({ x, z, w: 4.6, d: 4.6 });
        }
      }
    }

    if (added.length === 0) {
      flashStatus('Arena crowd area already filled');
      return;
    }

    commitBlocks((prev) => [...prev, ...added]);
    flashStatus(`Added ${added.length} crowd sections`);
  }, [commitBlocks, flashStatus]);

  const handleClearCrowd = useCallback(() => {
    const hasCrowd = blocksRef.current.some((b) => isCrowdBlockType(b.type));
    if (!hasCrowd) return;
    commitBlocks((prev) => {
      const next = prev.filter((b) => !isCrowdBlockType(b.type));
      return next.length === prev.length ? null : next;
    });
    flashStatus('Cleared crowd');
  }, [commitBlocks, flashStatus]);

  const handleToggleEraser = useCallback(() => {
    setEraserMode((v) => {
      const next = !v;
      if (next) setSelectMode(false);
      return next;
    });
  }, []);

  const handleToggleSelectMode = useCallback(() => {
    setSelectMode((v) => {
      const next = !v;
      if (next) setEraserMode(false);
      return next;
    });
  }, []);

  const handleClearAll = useCallback(() => {
    commitBlocks((prev) => (prev.length === 0 ? null : []));
    setEraserMode(false);
    setSelectMode(false);
    setSelectedBlockIds([]);
    flashStatus('Cleared venue');
  }, [commitBlocks, flashStatus]);

  const activeProjectName = useMemo(() => {
    if (!activeProjectId) return '';
    return savedProjects.find((p) => p.id === activeProjectId)?.name ?? '';
  }, [activeProjectId, savedProjects]);

  const buildCurrentProjectSnapshot = useCallback(
    (name: string, idOverride?: string): SavedStageProject => ({
      version: 1,
      id: idOverride ?? createProjectId(),
      name: name.trim() || 'Stage Build',
      updatedAt: Date.now(),
      blocks: blocksRef.current,
      stageConfig,
      ledConfig,
      trussConfig,
      modelCalibrations: consoleStateRef.current.modelCalibrations ?? {},
      laserGroups: consoleStateRef.current.laserGroups ?? {},
      logoLasText: consoleStateRef.current.logoLasText || 'BEYOND3D',
      savedCues: consoleStateRef.current.savedCues ?? [],
    }),
    [stageConfig, ledConfig, trussConfig]
  );

  const applyProjectToWorkspace = useCallback(
    (proj: SavedStageProject) => {
      commitBlocks(() => proj.blocks);
      setStageConfig(proj.stageConfig);
      setLedConfig(proj.ledConfig);
      setTrussConfig(proj.trussConfig);
      setEraserMode(false);
      setSelectMode(false);
      setSelectedBlockIds([]);
      setSelectedFxBlockId(null);

      try {
        localStorage.setItem(CUES_STORAGE_KEY, JSON.stringify(proj.savedCues));
      } catch {
        // ignore quota
      }

      const nextConsole: ConsoleState = {
        ...liveConsoleRef.current,
        modelCalibrations: proj.modelCalibrations ?? {},
        laserGroups: proj.laserGroups ?? {},
        logoLasText: proj.logoLasText || 'BEYOND3D',
        savedCues: proj.savedCues,
        activeCueId: null,
      };
      liveConsoleRef.current = nextConsole;
      setConsoleState(nextConsole);
      setActiveProjectId(proj.id);
      setStoredActiveProjectId(proj.id);

      if (dualRoleRef.current === 'controller' && dualStatusRef.current === 'connected') {
        peerManagerRef.current?.send({
          type: 'SYNC_STATE',
          blocks: proj.blocks,
          consoleState: nextConsole,
          ledConfig: proj.ledConfig,
        });
      }
    },
    [commitBlocks]
  );

  const handleOpenSaveProject = useCallback(() => {
    setProjectModalTab('save');
    setProjectModalOpen(true);
  }, []);

  const handleOpenLoadProject = useCallback(() => {
    setSavedProjects(loadSavedProjects());
    setProjectModalTab('load');
    setProjectModalOpen(true);
  }, []);

  const handleSaveProject = useCallback(
    (name: string, overwriteActive: boolean) => {
      const targetId =
        overwriteActive && activeProjectId ? activeProjectId : createProjectId();
      const snapshot = buildCurrentProjectSnapshot(name, targetId);
      const updated = upsertSavedProject(snapshot);
      setSavedProjects(updated);
      setActiveProjectId(snapshot.id);
      setProjectModalOpen(false);
      flashStatus(`Saved "${snapshot.name}" (${snapshot.blocks.length} items)`);
    },
    [activeProjectId, buildCurrentProjectSnapshot, flashStatus]
  );

  const handleLoadProject = useCallback(
    (project: SavedStageProject) => {
      applyProjectToWorkspace(project);
      setProjectModalOpen(false);
      flashStatus(`Loaded "${project.name}" (${project.blocks.length} items)`);
    },
    [applyProjectToWorkspace, flashStatus]
  );

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      const updated = deleteSavedProject(projectId);
      setSavedProjects(updated);
      if (activeProjectId === projectId) {
        setActiveProjectId(null);
      }
      flashStatus('Deleted saved project');
    },
    [activeProjectId, flashStatus]
  );

  const handleExportCurrentJson = useCallback(
    (name: string) => {
      const snapshot = buildCurrentProjectSnapshot(
        name || activeProjectName || 'BEYOND3D Stage',
        activeProjectId ?? createProjectId()
      );
      exportProjectJsonFile(snapshot);
      flashStatus(`Exported ${snapshot.name}.beyond3d.json`);
    },
    [activeProjectId, activeProjectName, buildCurrentProjectSnapshot, flashStatus]
  );

  const handleExportProjectJson = useCallback(
    (project: SavedStageProject) => {
      exportProjectJsonFile(project);
      flashStatus(`Exported ${project.name}.beyond3d.json`);
    },
    [flashStatus]
  );

  const handleImportProjectJson = useCallback(
    async (file: File) => {
      const text = await file.text();
      const imported = parseImportedProjectJson(text, file.name);
      const updated = upsertSavedProject(imported);
      setSavedProjects(updated);
      applyProjectToWorkspace(imported);
      setProjectModalOpen(false);
      flashStatus(`Imported "${imported.name}" (${imported.blocks.length} items)`);
    },
    [applyProjectToWorkspace, flashStatus]
  );

  const handleStartDisplayHost = useCallback(() => {
    setDualModalOpen(false);
    setStageAudioUnmuted(false);
    setMode('console');
    window.scrollTo(0, 0);
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        void document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {
      // iOS Safari relies on fixed 100vw x 100dvh viewport-fit=cover
    }
    peerManagerRef.current?.startDisplayHost();
  }, []);

  const handleConnectController = useCallback((code: string) => {
    peerManagerRef.current?.connectToDisplay(code);
  }, []);

  const handleDisconnectDual = useCallback(() => {
    peerManagerRef.current?.disconnect();
    remoteAudioRef.current = null;
    remoteAudioStreamRef.current = null;
    audioEngine.detachRemoteStream();
    if (remoteAudioElRef.current) {
      remoteAudioElRef.current.srcObject = null;
    }
    setStageAudioUnmuted(false);
    setDualModalOpen(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {
      // ignore
    }
  }, [audioEngine]);

  const handleResyncStage = useCallback(() => {
    if (dualRoleRef.current === 'controller' && dualStatusRef.current === 'connected') {
      if (blocksRef.current.length > 0) {
        peerManagerRef.current?.send({
          type: 'SYNC_STATE',
          blocks: blocksRef.current,
          consoleState: consoleStateRef.current,
          ledConfig: ledConfigRef.current,
        });
        flashStatus('Stage synced to Display');
      } else {
        peerManagerRef.current?.send({ type: 'REQUEST_STATE' });
        flashStatus('Requested stage from Display');
      }
    }
  }, [flashStatus]);

  const handleDownloadSingleHtml = useCallback(() => {
    const link = document.createElement('a');
    link.href = '/concert-stage-visualizer.html';
    link.download = 'concert-stage-visualizer.html';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, []);

  const handleDownloadSourceZip = useCallback(async () => {
    if (isPackagingZip) return;
    setIsPackagingZip(true);
    try {
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
      const { fileCount } = await exportProjectSourceZip();
      flashStatus(`Downloaded beyond3d-stage-app.zip (${fileCount} files)`);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'ZIP export failed');
    } finally {
      window.setTimeout(() => setIsPackagingZip(false), 600);
    }
  }, [isPackagingZip, flashStatus]);

  const calibratableFxBlocks = useMemo(
    () => blocks.filter((b) => isCalibratableType(b.type)),
    [blocks]
  );

  const effectiveFxModel: BlockType = useMemo(() => {
    const pinned = calibratableFxBlocks.find((b) => b.id === selectedFxBlockId);
    if (pinned) return pinned.type;
    if (calibratableFxBlocks.some((b) => b.type === selectedFxModelType)) {
      return selectedFxModelType;
    }
    return calibratableFxBlocks[0]?.type ?? selectedFxModelType;
  }, [calibratableFxBlocks, selectedFxBlockId, selectedFxModelType]);

  const activeFxChannel: DmxGroupId | null = useMemo(() => {
    if (mode !== 'fx_setup') return null;
    const pinned = calibratableFxBlocks.find((b) => b.id === selectedFxBlockId);
    if (pinned) {
      return resolveEffectiveCalibration(pinned, consoleState).dmxGroup;
    }
    if (!calibratableFxBlocks.some((b) => b.type === effectiveFxModel)) {
      return null;
    }
    return resolveEffectiveCalibration(
      { id: '__fx_probe__', type: effectiveFxModel, gx: 0, gy: 0, gz: 0, rotY: 0 },
      consoleState
    ).dmxGroup;
  }, [mode, calibratableFxBlocks, selectedFxBlockId, effectiveFxModel, consoleState]);

  const isDisplayMode = dualRole === 'display';
  const isControllerLinked = dualRole === 'controller' && dualStatus === 'connected';
  const showFullConsole = isControllerLinked || (!isDisplayMode && mode === 'console');

  return (
    <div
      className={
        isDisplayMode
          ? 'fixed inset-0 w-screen h-dvh bg-black text-slate-100 overflow-hidden'
          : 'w-screen h-dvh flex flex-col bg-black text-slate-100 overflow-hidden'
      }
    >
      <audio ref={remoteAudioElRef} autoPlay playsInline className="hidden" />
      {!isDisplayMode && !showFullConsole && (
        <TopBar
          mode={mode}
          masterPower={consoleState.masterPower}
          onTogglePower={handleTogglePower}
          onChangeMode={handleChangeMode}
          dualRole={dualRole}
          dualStatus={dualStatus}
          dualRoomCode={dualRoomCode}
          onOpenDualScreen={() => setDualModalOpen(true)}
          onOpenSaveProject={handleOpenSaveProject}
          onOpenLoadProject={handleOpenLoadProject}
          onDownloadSingleHtml={handleDownloadSingleHtml}
          isPackagingZip={isPackagingZip}
          onDownloadSourceZip={handleDownloadSourceZip}
          audioStatus={audioStatus}
          onUploadMusic={handleUploadMusic}
          onToggleAudioPlayPause={handleToggleAudioPlayPause}
          onStopAudio={handleStopAudio}
          djBrandText={consoleState.logoLasText}
          onChangeDjBrand={(text) => handleChangeConsole({ logoLasText: text })}
        />
      )}

      {showFullConsole ? (
        /* TRUE FULLSCREEN PRO HARDWARE CONSOLE (100dvh x 100vw, Zero Scroll) */
        <main className="relative flex-1 min-h-0 h-dvh w-screen overflow-hidden bg-[#090b0e]">
          <LiveConsoleDeck
            consoleState={consoleState}
            onChangeConsole={handleChangeConsole}
            onLiveChangeConsole={handleLiveConsoleChange}
            onTogglePower={handleTogglePower}
            activeCamPreset={activeCamPreset}
            onSelectCameraPreset={handleSelectCameraPreset}
            onLoadCue={handleLoadCue}
            onSaveCue={handleSaveCue}
            audioStatus={audioStatus}
            playbackCurrentTime={playbackProgress.currentTime}
            playbackDuration={playbackProgress.duration}
            soundOutput={soundOutput}
            onUploadMusic={handleUploadMusic}
            onToggleAudioPlayPause={handleToggleAudioPlayPause}
            onSeekAudio={handleSeekAudio}
            onChangeSoundOutput={handleChangeSoundOutput}
            onOpenSaveProject={handleOpenSaveProject}
            onOpenLoadProject={handleOpenLoadProject}
            dualRole={dualRole}
            dualStatus={dualStatus}
            dualRoomCode={dualRoomCode}
            isControllerLinked={isControllerLinked}
            onOpenDualScreen={() => setDualModalOpen(true)}
            onResyncStage={handleResyncStage}
            onDisconnectDual={handleDisconnectDual}
            onChangeMode={handleChangeMode}
          />

          {statusMessage && (
            <div className="fixed top-12 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-md bg-black/85 border border-cyan-400/40 text-xs text-cyan-200 pointer-events-none">
              {statusMessage}
            </div>
          )}
        </main>
      ) : (
        /* 3D BUILDER / FX RIG SETUP / PURE STAGE DISPLAY */
        <main
          className={
            isDisplayMode
              ? 'fixed inset-0 w-screen h-dvh overflow-hidden bg-black'
              : 'relative flex-1 min-h-0 overflow-hidden bg-black'
          }
        >
          <StageCanvas
            displayPureMode={isDisplayMode}
            mode={isDisplayMode ? 'console' : mode}
            blocks={blocks}
            selectedBlockType={selectedBlockType}
            stageConfig={stageConfig}
            ledConfig={ledConfig}
            trussConfig={trussConfig}
            workLightEnabled={isDisplayMode ? false : workLightEnabled}
            smartSnapEnabled={smartSnapEnabled}
            buildRotY={buildRotY}
            buildPitchFlip={buildPitchFlip}
            eraserMode={eraserMode}
            selectMode={selectMode}
            selectedBlockIds={selectedBlockIds}
            selectedFxBlockId={selectedFxBlockId}
            activeFxChannel={isDisplayMode ? null : activeFxChannel}
            consoleState={consoleState}
            liveConsoleRef={liveConsoleRef}
            cameraPresetRequest={cameraPresetRequest}
            audioEngine={audioEngine}
            ledMediaManager={ledMediaManager}
            remoteAudioRef={remoteAudioRef}
            remoteBeatTriggerRef={remoteBeatTriggerRef}
            onPlaceBlock={handlePlaceBlock}
            onDeleteBlock={handleDeleteBlock}
            onToggleSelectBlock={handleToggleSelectBlock}
            onSelectFxBlock={setSelectedFxBlockId}
            onAudioMetricsFrame={noopAudioFrame}
          />

          {isDisplayMode ? (
            /* PURE STAGE DISPLAY OVERLAY (Auto-fading Room Code badge + Cinema Orbit, Exit & Unmute Stage Audio) */
            <>
              <div className="fixed safe-area-top-right z-30 flex items-center gap-1.5 pointer-events-auto">
                <div
                  className={`px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-md border border-cyan-400/40 text-[11px] font-mono-tabular text-cyan-200 shadow-lg transition-opacity duration-700 ${
                    badgeFaded ? 'opacity-0 pointer-events-none' : 'opacity-100'
                  }`}
                >
                  ROOM <span className="font-bold text-white tracking-widest">{dualRoomCode || '----'}</span>
                  <span className="ml-1.5 text-[10px] text-slate-300">
                    {dualStatus === 'connected' ? '· Linked' : '· Waiting'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleToggleCinemaOrbit}
                  aria-pressed={consoleState.cinemaOrbit}
                  title="Cinema Camera Orbit"
                  className={`px-2 py-1 rounded-lg backdrop-blur-sm border text-[10px] font-semibold transition-all duration-300 cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                    consoleState.cinemaOrbit
                      ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.22)]'
                      : 'bg-black/45 hover:bg-black/80 border-white/15 text-slate-300 hover:text-white'
                  } ${badgeFaded ? 'opacity-30 hover:opacity-100' : 'opacity-85 hover:opacity-100'}`}
                >
                  <span aria-hidden="true">🎬</span>
                  <span>Cinema Camera Orbit</span>
                </button>

                <button
                  type="button"
                  onClick={handleDisconnectDual}
                  title="Exit Stage Display Mode"
                  className={`px-2 py-1 rounded-lg bg-black/50 hover:bg-black/85 border border-white/15 text-[10px] font-semibold text-slate-300 hover:text-white transition-opacity duration-300 cursor-pointer ${
                    badgeFaded ? 'opacity-35 hover:opacity-100' : 'opacity-90'
                  }`}
                >
                  Exit
                </button>
              </div>

              {!stageAudioUnmuted && (
                <button
                  type="button"
                  onClick={handleUnmuteStageAudio}
                  className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs sm:text-sm font-bold tracking-wide shadow-[0_8px_28px_rgba(251,191,36,0.45)] border border-amber-200 cursor-pointer whitespace-nowrap"
                >
                  🔊 Unmute Stage Audio
                </button>
              )}
            </>
          ) : (
            <>
              <CameraBar
                activePreset={activeCamPreset}
                onSelectPreset={handleSelectCameraPreset}
                showCinemaOrbit={false}
                cinemaOrbit={consoleState.cinemaOrbit}
                onToggleCinemaOrbit={handleToggleCinemaOrbit}
              />

              {mode === 'builder' && (
                <BuilderOverlay
                  selectedBlockType={selectedBlockType}
                  stageConfig={stageConfig}
                  ledConfig={ledConfig}
                  trussConfig={trussConfig}
                  workLightEnabled={workLightEnabled}
                  smartSnapEnabled={smartSnapEnabled}
                  masterPower={consoleState.masterPower}
                  ledMediaState={ledMediaState}
                  buildRotY={buildRotY}
                  buildPitchFlip={buildPitchFlip}
                  eraserMode={eraserMode}
                  selectMode={selectMode}
                  selectedCount={selectedBlockIds.length}
                  blockCount={blocks.length}
                  crowdCount={crowdCount}
                  canUndo={undoStack.length > 0}
                  canRedo={redoStack.length > 0}
                  statusMessage={statusMessage}
                  onSelectBlockType={handleSelectBlockType}
                  onChangeStageConfig={handleChangeStageConfig}
                  onChangeLedConfig={handleChangeLedConfig}
                  onChangeTrussConfig={handleChangeTrussConfig}
                  onToggleWorkLight={handleToggleWorkLight}
                  onToggleSmartSnap={handleToggleSmartSnap}
                  onUploadLedMedia={handleUploadLedMedia}
                  onRotate45={handleRotate45}
                  onCyclePitchFlip={handleCyclePitchFlip}
                  onFillArenaCrowd={handleFillArenaCrowd}
                  onClearCrowd={handleClearCrowd}
                  onUndo={handleUndo}
                  onRedo={handleRedo}
                  onToggleEraser={handleToggleEraser}
                  onToggleSelectMode={handleToggleSelectMode}
                  onSelectAll={handleSelectAll}
                  onDeselectAll={handleDeselectAll}
                  onNudgeGroup={handleNudgeGroup}
                  onRotateGroup90={handleRotateGroup90}
                  onDuplicateGroup={handleDuplicateGroup}
                  onDeleteSelected={handleDeleteSelected}
                  onClearAll={handleClearAll}
                  onSaveStage={handleOpenSaveProject}
                  onLoadStage={handleOpenLoadProject}
                  onOpenStageSets={() => setStageSetsModalOpen(true)}
                />
              )}

              {mode === 'fx_setup' && (
                <FxRigSetupOverlay
                  blocks={blocks}
                  selectedFxBlockId={selectedFxBlockId}
                  selectedFxModelType={effectiveFxModel}
                  consoleState={consoleState}
                  ledConfig={ledConfig}
                  ledMediaState={ledMediaState}
                  onSelectFxBlock={setSelectedFxBlockId}
                  onSelectFxModelType={(type) => {
                    setSelectedFxBlockId(null);
                    setSelectedFxModelType(type);
                  }}
                  onUpdateBlockCalibration={handleUpdateBlockCalibration}
                  onUpdateModelCalibration={handleUpdateModelCalibration}
                  onChangeConsole={handleChangeConsole}
                  onChangeLedConfig={handleChangeLedConfig}
                  onUploadLedMedia={handleUploadLedMedia}
                  onSaveCue={handleSaveCue}
                  onLoadCue={handleLoadCue}
                  onClearCue={handleClearCue}
                />
              )}

              {mode !== 'builder' && statusMessage && (
                <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-md bg-black/80 border border-fuchsia-400/40 text-xs text-fuchsia-200 pointer-events-none">
                  {statusMessage}
                </div>
              )}
            </>
          )}
        </main>
      )}

      <DualScreenModal
        open={dualModalOpen}
        role={dualRole}
        status={dualStatus}
        roomCode={dualRoomCode}
        error={dualError}
        onClose={() => setDualModalOpen(false)}
        onStartDisplay={handleStartDisplayHost}
        onConnectController={handleConnectController}
        onDisconnect={handleDisconnectDual}
      />

      <ProjectManagerModal
        open={projectModalOpen}
        initialTab={projectModalTab}
        projects={savedProjects}
        activeProjectId={activeProjectId}
        activeProjectName={activeProjectName}
        currentBlockCount={blocks.length}
        onClose={() => setProjectModalOpen(false)}
        onSaveProject={handleSaveProject}
        onLoadProject={handleLoadProject}
        onDeleteProject={handleDeleteProject}
        onExportCurrentJson={handleExportCurrentJson}
        onExportProjectJson={handleExportProjectJson}
        onImportProjectJson={handleImportProjectJson}
        onOpenStageSets={() => {
          setProjectModalOpen(false);
          setStageSetsModalOpen(true);
        }}
      />

      <StageSetsModal
        open={stageSetsModalOpen}
        currentBlockCount={blocks.length}
        onClose={() => setStageSetsModalOpen(false)}
        onSelectTemplate={handleSelectStageTemplate}
      />
    </div>
  );
}
