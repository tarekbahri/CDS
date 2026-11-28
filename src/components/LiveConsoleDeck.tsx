import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CloudFog,
  Crosshair,
  EyeOff,
  Flame,
  FolderOpen,
  Hammer,
  Lightbulb,
  LogOut,
  Maximize2,
  Minimize2,
  Monitor,
  Music,
  Pause,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Speaker,
  TrendingUp,
  Type,
  Upload,
  Volume2,
  Wifi,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  COLOR_PALETTES,
  LASER_COLOR_BANKS,
  LED_COLOR_BANKS,
  LIGHT_COLOR_BANKS,
  type AppMode,
  type AudioStatus,
  type BeamLightColorBankId,
  type CameraPresetId,
  type ConsoleState,
  type ControllerSoundOutput,
  type CueSnapshot,
  type DmxGroupId,
  type LaserColorBankId,
  type LaserPattern,
  type LedWallColorBankId,
} from '../types/stage';
import type { DualConnectionStatus, DualScreenRole } from '../sync/DualScreenPeer';

interface LiveConsoleDeckProps {
  consoleState: ConsoleState;
  onChangeConsole: (patch: Partial<ConsoleState>) => void;
  onLiveChangeConsole?: (patch: Partial<ConsoleState>) => void;
  onTogglePower: () => void;
  activeCamPreset?: CameraPresetId;
  onSelectCameraPreset?: (id: CameraPresetId) => void;
  onLoadCue?: (cue: CueSnapshot) => void;
  onSaveCue?: (slotId: number, name: string) => void;
  // Track Deck
  audioStatus: AudioStatus;
  playbackCurrentTime: number;
  playbackDuration: number;
  soundOutput: ControllerSoundOutput;
  onUploadMusic: (file: File) => void;
  onToggleAudioPlayPause: () => void;
  onSeekAudio: (seconds: number) => void;
  onChangeSoundOutput: (next: ControllerSoundOutput) => void;
  // Project Manager
  onOpenSaveProject: () => void;
  onOpenLoadProject: () => void;
  // Dual Screen & Navigation
  dualRole: DualScreenRole;
  dualStatus: DualConnectionStatus;
  dualRoomCode: string;
  isControllerLinked: boolean;
  onOpenDualScreen: () => void;
  onResyncStage: () => void;
  onDisconnectDual: () => void;
  onChangeMode?: (mode: AppMode) => void;
}

const LASER_PATTERNS: Array<{
  id: LaserPattern;
  label: string;
}> = [
  { id: 'fan', label: 'Flat Fan' },
  { id: 'x_beams', label: 'X-Beams' },
  { id: 'tunnel', label: '3D Tunnel' },
  { id: 'liquid_sky', label: 'Liquid Sky' },
  { id: 'grid_3d', label: '3D Grid' },
  { id: 'parallel_curtain', label: 'BeamBar Wall' },
  { id: 'ivl_curtain', label: 'IVL Curtain' },
  { id: 'cone', label: 'Cones' },
  { id: 'logo_text', label: 'Logo / Text' },
  { id: 'double_helix', label: 'Double Helix / DNA' },
  { id: 'prism_starburst', label: 'Prism Starburst' },
  { id: 'sine_wave_sheet', label: 'Sine Wave Sheet' },
  { id: 'sky_pillars', label: 'Sky Pillars' },
  { id: 'cross_matrix', label: 'Cross-Matrix' },
  { id: 'kaleidoscope', label: 'Kaleidoscope' },
];

const LASER_COLOR_SWATCHES: LaserColorBankId[] = [
  'toxic_green',
  'crimson_red',
  'royal_blue',
  'cyber_cyan',
  'uv_purple',
  'gold',
  'white',
];

const LIGHT_COLOR_SWATCHES: BeamLightColorBankId[] = [
  'pure_white',
  'warm_tungsten',
  'ice_blue',
  'deep_red',
  'electric_purple',
  'amber',
  'cyan',
  'color_chase',
];

const LED_COLOR_SWATCHES: LedWallColorBankId[] = [
  'original',
  'cyber_cyan',
  'crimson_red',
  'toxic_green',
  'electric_purple',
  'pure_white',
  'gold',
  'rgb_spectrum',
];

const DMX_CHANNELS: Array<{
  id: DmxGroupId;
  dotClass: string;
  activeClass: string;
}> = [
  {
    id: 'A',
    dotClass: 'bg-cyan-400 shadow-[0_0_6px_#22d3ee]',
    activeClass: 'bg-[#122632] border-cyan-400/75 text-cyan-100',
  },
  {
    id: 'B',
    dotClass: 'bg-amber-400 shadow-[0_0_6px_#fbbf24]',
    activeClass: 'bg-[#282010] border-amber-400/75 text-amber-100',
  },
  {
    id: 'C',
    dotClass: 'bg-emerald-400 shadow-[0_0_6px_#34d399]',
    activeClass: 'bg-[#112620] border-emerald-400/75 text-emerald-100',
  },
  {
    id: 'D',
    dotClass: 'bg-fuchsia-400 shadow-[0_0_6px_#e879f9]',
    activeClass: 'bg-[#2a1333] border-fuchsia-400/75 text-fuchsia-100',
  },
];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

interface VerticalFaderProps {
  label: string;
  value: number;
  accentHex: string;
  onChange: (next: number) => void;
  onLiveChange?: (next: number) => void;
}

const VerticalFader: React.FC<VerticalFaderProps> = ({
  label,
  value,
  accentHex,
  onChange,
  onLiveChange,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const capRef = useRef<HTMLDivElement | null>(null);
  const pctRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const latestValRef = useRef(value);

  const applyDomVisual = (val: number) => {
    const pct = Math.round(val * 100);
    if (pctRef.current) pctRef.current.textContent = `${pct}%`;
    if (fillRef.current) fillRef.current.style.height = `${pct}%`;
    if (capRef.current) capRef.current.style.top = `calc(${(1 - val) * 78 + 11}%)`;
    if (trackRef.current) trackRef.current.setAttribute('aria-valuenow', String(pct));
  };

  useEffect(() => {
    if (!draggingRef.current) {
      latestValRef.current = value;
      applyDomVisual(value);
    }
  }, [value]);

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = 1 - (clientY - rect.top) / rect.height;
    const clamped = Number(Math.max(0, Math.min(1, ratio)).toFixed(3));
    latestValRef.current = clamped;
    applyDomVisual(clamped);
    (onLiveChange ?? onChange)(clamped);
  };

  const pct = Math.round(value * 100);

  return (
    <div className="h-full min-h-0 flex flex-col items-center gap-0.5 select-none">
      <div
        ref={pctRef}
        className="w-full py-0.5 rounded bg-[#050608] border border-white/10 font-mono-tabular text-[8.5px] sm:text-[10px] font-bold text-slate-100 text-center shrink-0 leading-none"
      >
        {pct}%
      </div>

      <div
        ref={trackRef}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientY(e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateFromClientY(e.clientY);
        }}
        onPointerUp={() => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          onChange(latestValRef.current);
        }}
        onPointerCancel={() => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          onChange(latestValRef.current);
        }}
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(Math.min(1, Number((value + 0.05).toFixed(3))));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(Math.max(0, Number((value - 0.05).toFixed(3))));
          }
        }}
        className="relative flex-1 min-h-[64px] w-full max-w-[40px] rounded-md bg-[#050608] border border-white/12 shadow-[inset_0_2px_8px_rgba(0,0,0,0.9)] flex items-center justify-center touch-none cursor-ns-resize overflow-hidden"
      >
        <div className="absolute inset-y-2 left-0.5 flex flex-col justify-between pointer-events-none">
          {[0, 1, 2, 3, 4].map((t) => (
            <span key={t} className="w-1 h-px bg-white/20" />
          ))}
        </div>
        <div className="absolute inset-y-2 right-0.5 flex flex-col justify-between pointer-events-none">
          {[0, 1, 2, 3, 4].map((t) => (
            <span key={t} className="w-1 h-px bg-white/20" />
          ))}
        </div>

        <div className="relative w-1.5 h-[calc(100%-12px)] rounded-full bg-[#020304] border border-white/10 overflow-hidden pointer-events-none">
          <div
            ref={fillRef}
            className="absolute inset-x-0 bottom-0 rounded-full"
            style={{
              height: `${pct}%`,
              background: accentHex,
              boxShadow: `0 0 8px ${accentHex}`,
            }}
          />
        </div>

        <div
          ref={capRef}
          className="absolute left-0.5 right-0.5 h-4 -translate-y-1/2 rounded bg-gradient-to-b from-[#3f4656] via-[#222731] to-[#13161d] border border-white/25 shadow-[0_2px_6px_rgba(0,0,0,0.9)] flex items-center justify-center pointer-events-none"
          style={{
            top: `calc(${(1 - value) * 78 + 11}%)`,
          }}
        >
          <span
            className="w-4 h-[2px] rounded-full"
            style={{ background: accentHex, boxShadow: `0 0 6px ${accentHex}` }}
          />
        </div>
      </div>

      <span className="font-display text-[7px] min-[390px]:text-[8px] sm:text-[9px] font-bold tracking-tight sm:tracking-wider text-slate-300 uppercase whitespace-nowrap shrink-0 leading-none">
        {label}
      </span>
    </div>
  );
};

export const LiveConsoleDeck: React.FC<LiveConsoleDeckProps> = ({
  consoleState,
  onChangeConsole,
  onLiveChangeConsole,
  onTogglePower,
  activeCamPreset,
  onSelectCameraPreset,
  onLoadCue,
  onSaveCue,
  audioStatus,
  playbackCurrentTime,
  playbackDuration,
  soundOutput,
  onUploadMusic,
  onToggleAudioPlayPause,
  onSeekAudio,
  onChangeSoundOutput,
  onOpenSaveProject,
  onOpenLoadProject,
  dualRole,
  dualStatus,
  dualRoomCode,
  isControllerLinked,
  onOpenDualScreen,
  onResyncStage,
  onDisconnectDual,
  onChangeMode,
}) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const padRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLDivElement | null>(null);
  const coordsRef = useRef<HTMLSpanElement | null>(null);
  const padDraggingRef = useRef(false);
  const latestPadRef = useRef({
    pan: consoleState.moverPanOffset,
    tilt: consoleState.moverTiltOffset,
  });
  const musicInputRef = useRef<HTMLInputElement | null>(null);
  const [scrubbingTime, setScrubbingTime] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [immersiveFallback, setImmersiveFallback] = useState<boolean>(false);
  const [cueSaveArmed, setCueSaveArmed] = useState<boolean>(false);

  // Show Macro: 4-second Build-Up state, Heavy Drop burst timer, Mega Smoke & Fireworks flash
  const [buildupActive, setBuildupActive] = useState<boolean>(false);
  const [buildupProgress, setBuildupProgress] = useState<number>(0);
  const [dropFlashActive, setDropFlashActive] = useState<boolean>(false);
  const [fwFlashActive, setFwFlashActive] = useState<boolean>(false);
  const buildupRafRef = useRef<number | null>(null);
  const buildupDownTimeRef = useRef<number>(0);
  const buildupWasActiveAtDownRef = useRef<boolean>(false);
  const megaSmokeDownTimeRef = useRef<number>(0);
  const megaSmokeWasActiveRef = useRef<boolean>(false);
  const dropTimerRef = useRef<number | null>(null);
  const fwTimerRef = useRef<number | null>(null);
  const consoleStateLatestRef = useRef<ConsoleState>(consoleState);
  consoleStateLatestRef.current = consoleState;

  const liveChange = onLiveChangeConsole ?? onChangeConsole;
  const hasAudioTrack = audioStatus.source === 'file' && Boolean(audioStatus.trackName);
  const displayTime = scrubbingTime !== null ? scrubbingTime : playbackCurrentTime;
  const maxDuration = playbackDuration > 0 ? playbackDuration : 100;

  const anyLaserActive =
    consoleState.activeGroups.allLasers ||
    consoleState.activeGroups.ivlCurtains ||
    consoleState.activeGroups.skyLasers ||
    consoleState.activeGroups.beamBars;

  useEffect(() => {
    const syncFsState = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const active = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
      setIsFullscreen(active);
      if (active) setImmersiveFallback(false);
    };
    document.addEventListener('fullscreenchange', syncFsState);
    document.addEventListener('webkitfullscreenchange', syncFsState);
    return () => {
      document.removeEventListener('fullscreenchange', syncFsState);
      document.removeEventListener('webkitfullscreenchange', syncFsState);
    };
  }, []);

  const handleToggleFullscreen = async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const target = (sectionRef.current ?? document.documentElement) as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    try {
      const currentlyFs = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
      if (currentlyFs) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        setImmersiveFallback(false);
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
      } else if (target.webkitRequestFullscreen) {
        await target.webkitRequestFullscreen();
      } else {
        window.scrollTo(0, 1);
        setImmersiveFallback((prev) => !prev);
      }
    } catch {
      window.scrollTo(0, 1);
      setImmersiveFallback((prev) => !prev);
    }
  };

  const applyPadDomVisual = (pan: number, tilt: number) => {
    if (dotRef.current) {
      dotRef.current.style.left = `${(pan * 0.5 + 0.5) * 100}%`;
      dotRef.current.style.top = `${(tilt * 0.5 + 0.5) * 100}%`;
    }
    if (coordsRef.current) {
      coordsRef.current.textContent = `X:${Math.round(pan * 100)} Y:${Math.round(tilt * 100)}`;
    }
  };

  useEffect(() => {
    if (!padDraggingRef.current) {
      latestPadRef.current = {
        pan: consoleState.moverPanOffset,
        tilt: consoleState.moverTiltOffset,
      };
      applyPadDomVisual(consoleState.moverPanOffset, consoleState.moverTiltOffset);
    }
  }, [consoleState.moverPanOffset, consoleState.moverTiltOffset]);

  const updatePanTiltFromPointer = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const pan = Number(((nx - 0.5) * 2).toFixed(2));
    const tilt = Number(((ny - 0.5) * 2).toFixed(2));
    latestPadRef.current = { pan, tilt };
    applyPadDomVisual(pan, tilt);
    liveChange({ moverPanOffset: pan, moverTiltOffset: tilt });
  };

  const handleToggleAllLasers = () => {
    const next = !anyLaserActive;
    onChangeConsole({
      activeGroups: {
        ...consoleState.activeGroups,
        allLasers: next,
        ivlCurtains: next,
        skyLasers: next,
        beamBars: next,
      },
    });
  };

  const handleMusicFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadMusic(file);
    e.target.value = '';
  };

  const spreadValue = consoleState.beamSpread ?? 0.5;
  const rotateValue = consoleState.patternRotate ?? 0.0;
  const fullscreenActive = isFullscreen || immersiveFallback;
  const currentCamPreset = consoleState.activeCamPreset ?? activeCamPreset ?? 'front';

  const stopBuildupRamp = (commitFinal = true) => {
    if (buildupRafRef.current !== null) {
      cancelAnimationFrame(buildupRafRef.current);
      buildupRafRef.current = null;
    }
    setBuildupActive(false);
    setBuildupProgress(0);
    if (commitFinal) {
      const cur = consoleStateLatestRef.current;
      onChangeConsole({
        beamSpread: cur.beamSpread,
        beamZoom: cur.beamZoom,
        movementSpeed: cur.movementSpeed,
        patternRotate: cur.patternRotate,
        manualTiltHeight: cur.manualTiltHeight,
      });
    }
  };

  const startBuildupRamp = () => {
    if (buildupRafRef.current !== null) {
      cancelAnimationFrame(buildupRafRef.current);
      buildupRafRef.current = null;
    }
    const startSnap = consoleStateLatestRef.current;
    const startSpread = startSnap.beamSpread ?? 0.5;
    const startSpeed = startSnap.movementSpeed;
    const startRotate = startSnap.patternRotate ?? 0;
    const startTilt = startSnap.manualTiltHeight;
    const startAt = performance.now();
    const DURATION_MS = 4000;

    setBuildupActive(true);
    setBuildupProgress(0);

    const step = (now: number) => {
      const t = Math.min(1, (now - startAt) / DURATION_MS);
      const ease = t * (2 - t);
      const nextSpread = Number((startSpread + (0.12 - startSpread) * ease).toFixed(3));
      const nextZoom = Number((0.35 + nextSpread * 1.3).toFixed(3));
      const nextSpeed = Number((startSpeed + (0.96 - startSpeed) * ease).toFixed(3));
      const nextRotate = Number((startRotate + (0.72 - startRotate) * ease).toFixed(3));
      const nextTilt = Number((startTilt + (0.88 - startTilt) * ease).toFixed(3));

      setBuildupProgress(t);
      const patch: Partial<ConsoleState> = {
        beamSpread: nextSpread,
        beamZoom: nextZoom,
        movementSpeed: nextSpeed,
        patternRotate: nextRotate,
        manualTiltHeight: nextTilt,
      };

      if (t >= 1) {
        buildupRafRef.current = null;
        setBuildupActive(false);
        setBuildupProgress(1);
        onChangeConsole(patch);
        return;
      }

      liveChange(patch);
      buildupRafRef.current = requestAnimationFrame(step);
    };

    buildupRafRef.current = requestAnimationFrame(step);
  };

  const clearDropTimer = () => {
    if (dropTimerRef.current !== null) {
      window.clearTimeout(dropTimerRef.current);
      dropTimerRef.current = null;
    }
    setDropFlashActive(false);
  };

  useEffect(() => {
    return () => {
      if (buildupRafRef.current !== null) cancelAnimationFrame(buildupRafRef.current);
      if (dropTimerRef.current !== null) window.clearTimeout(dropTimerRef.current);
      if (fwTimerRef.current !== null) window.clearTimeout(fwTimerRef.current);
    };
  }, []);

  const handleLaunchFireworks = () => {
    if (fwTimerRef.current !== null) {
      window.clearTimeout(fwTimerRef.current);
    }
    setFwFlashActive(true);
    const cur = consoleStateLatestRef.current;
    onChangeConsole({
      fireworksSeq: (cur.fireworksSeq ?? 0) + 1,
    });
    fwTimerRef.current = window.setTimeout(() => {
      fwTimerRef.current = null;
      setFwFlashActive(false);
    }, 650);
  };

  const handleHeavyDrop = () => {
    stopBuildupRamp(false);
    clearDropTimer();
    setDropFlashActive(true);
    const cur = consoleStateLatestRef.current;
    onChangeConsole({
      laserPattern: 'x_beams',
      laserOverdriveHold: true,
      cryoBurst: true,
      flamesBurst: true,
      fakeoutHold: false,
      beamSpread: 0.62,
      beamZoom: 1.15,
      masterDimmer: Math.max(cur.masterDimmer, 0.95),
      heavyDropSeq: (cur.heavyDropSeq ?? 0) + 1,
      fireworksSeq: (cur.fireworksSeq ?? 0) + 1,
    });
    dropTimerRef.current = window.setTimeout(() => {
      dropTimerRef.current = null;
      setDropFlashActive(false);
      onChangeConsole({
        laserOverdriveHold: false,
        cryoBurst: false,
        flamesBurst: false,
      });
    }, 1650);
  };

  const handleSelectRemoteCamAngle = (preset: CameraPresetId) => {
    if (onSelectCameraPreset) {
      onSelectCameraPreset(preset);
    } else {
      onChangeConsole({
        cinemaOrbit: false,
        activeCamPreset: preset,
        camPresetSeq: (consoleState.camPresetSeq ?? 0) + 1,
      });
    }
  };

  const updateSpreadFader = (next: number, commit: boolean) => {
    const patch: Partial<ConsoleState> = {
      beamSpread: next,
      beamZoom: Number((0.35 + next * 1.3).toFixed(3)),
    };
    if (commit) onChangeConsole(patch);
    else liveChange(patch);
  };

  return (
    <section
      ref={sectionRef}
      aria-label="Pro Hardware Lighting & Laser Console"
      className="h-dvh w-screen bg-[#090b0e] text-slate-100 flex flex-col overflow-hidden select-none safe-area-bottom"
    >
      <input
        ref={musicInputRef}
        type="file"
        accept=".mp3,.wav,.m4a,.aac,.ogg,audio/mpeg,audio/wav,audio/*"
        onChange={handleMusicFileChange}
        className="hidden"
        aria-label="Upload MP3 or WAV Music File"
      />

      {/* TOP SLIM STRIP: Compact Portrait-First Bar with MP3, POWER ON, Save, Load, 4-Digit Room Code & Fullscreen */}
      <header className="safe-area-header shrink-0 bg-[#0d1016] border-b border-white/10 px-2 py-1 flex flex-wrap md:flex-nowrap items-center justify-between gap-1">
        {/* Row 1 on Portrait: Mode Nav (Standalone) + Track Deck + Output */}
        <div className="w-full md:w-auto flex items-center gap-1 min-w-0 flex-1">
          {!isControllerLinked && onChangeMode && (
            <div className="flex items-center gap-1 shrink-0 pr-1 border-r border-white/10">
              <button
                type="button"
                onClick={() => onChangeMode('builder')}
                title="Switch to 1. Builder"
                aria-label="Builder"
                className="h-7 px-1.5 rounded bg-[#131720] hover:bg-white/10 border border-white/12 text-[10px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Hammer className="w-3 h-3 text-cyan-400 shrink-0" />
                <span className="hidden lg:inline">Builder</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('fx_setup')}
                title="Switch to 2. FX & Rig Setup"
                aria-label="FX Setup"
                className="h-7 px-1.5 rounded bg-[#131720] hover:bg-white/10 border border-white/12 text-[10px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Wrench className="w-3 h-3 text-violet-400 shrink-0" />
                <span className="hidden lg:inline">FX Rig</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => musicInputRef.current?.click()}
            title={hasAudioTrack ? `Loaded: ${audioStatus.trackName}` : 'Upload MP3 / WAV'}
            className="h-7 px-2 rounded bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-400/45 text-[10px] font-semibold text-fuchsia-200 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3 h-3 text-fuchsia-300 shrink-0" />
            <span>MP3</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!hasAudioTrack) {
                musicInputRef.current?.click();
              } else {
                onToggleAudioPlayPause();
              }
            }}
            aria-label={audioStatus.isPlaying ? 'Pause Track' : 'Play Track'}
            className={`h-7 px-2 rounded border text-[10px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
              audioStatus.isPlaying
                ? 'bg-emerald-500 border-emerald-300 text-slate-950'
                : 'bg-[#161a24] hover:bg-white/10 border-white/15 text-slate-100'
            }`}
          >
            {audioStatus.isPlaying ? (
              <Pause className="w-3 h-3 fill-current" />
            ) : (
              <Play className="w-3 h-3 fill-current" />
            )}
          </button>

          <div className="hidden sm:flex items-center gap-1 px-1.5 h-7 rounded bg-[#06080b] border border-white/10 max-w-[120px] shrink-0">
            <Music className="w-3 h-3 text-fuchsia-300 shrink-0" />
            <span className="text-[10px] text-slate-200 truncate">
              {hasAudioTrack ? audioStatus.trackName : 'No Track'}
            </span>
          </div>

          <div className="flex items-center gap-1 flex-1 min-w-[54px] max-w-[190px]">
            <span className="font-mono-tabular text-[9px] text-slate-300 w-7 text-right shrink-0">
              {formatTime(displayTime)}
            </span>
            <input
              type="range"
              aria-label="Track Seek Bar"
              min={0}
              max={maxDuration}
              step={0.1}
              disabled={!hasAudioTrack || playbackDuration <= 0}
              value={Math.min(displayTime, maxDuration)}
              onChange={(e) => {
                const val = Number(e.target.value);
                setScrubbingTime(val);
                onSeekAudio(val);
              }}
              onPointerUp={() => setScrubbingTime(null)}
              onBlur={() => setScrubbingTime(null)}
              className="w-full accent-fuchsia-400 h-1.5 bg-white/15 rounded-lg cursor-pointer disabled:opacity-40"
            />
          </div>

          {/* Audio Output Switch (iPhone / Both) */}
          <div
            role="group"
            aria-label="Audio Output"
            className="h-7 p-0.5 rounded bg-[#050608] border border-white/12 flex items-center shrink-0"
          >
            <button
              type="button"
              onClick={() => onChangeSoundOutput('display')}
              aria-pressed={soundOutput === 'display'}
              title="Output audio to iPhone Stage Display"
              className={`h-full px-1.5 rounded text-[9.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                soundOutput === 'display'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Smartphone className="w-3 h-3" />
              <span className="hidden sm:inline">iPhone</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeSoundOutput('both')}
              aria-pressed={soundOutput === 'both'}
              title="Output audio on Both Controller and iPhone"
              className={`h-full px-1.5 rounded text-[9.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                soundOutput === 'both'
                  ? 'bg-amber-400 text-slate-950 font-bold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Speaker className="w-3 h-3" />
              <span className="hidden sm:inline">Both</span>
            </button>
          </div>
        </div>

        {/* Row 2 on Portrait: POWER ON, Save, Load, 4-Digit Room Code & Fullscreen Toggle */}
        <div className="w-full md:w-auto flex items-center justify-between md:justify-end gap-1 shrink-0">
          <button
            type="button"
            onClick={onTogglePower}
            className={`h-7 px-2.5 rounded text-[10px] font-display font-bold tracking-wider border flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              consoleState.masterPower
                ? 'bg-emerald-500 border-emerald-300 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                : 'bg-[#1a1115] border-rose-500/50 text-rose-300'
            }`}
          >
            {consoleState.masterPower ? (
              <Zap className="w-3 h-3 fill-current" />
            ) : (
              <Power className="w-3 h-3" />
            )}
            <span>{consoleState.masterPower ? 'POWER ON' : 'BLACKOUT'}</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenSaveProject}
              title="Save Project"
              aria-label="Save Project"
              className="h-7 px-2 rounded bg-[#131720] hover:bg-emerald-500/20 border border-white/12 text-[10px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3 h-3 text-emerald-400 shrink-0" />
              <span>Save</span>
            </button>

            <button
              type="button"
              onClick={onOpenLoadProject}
              title="Load Project"
              aria-label="Load Project"
              className="h-7 px-2 rounded bg-[#131720] hover:bg-amber-500/20 border border-white/12 text-[10px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <FolderOpen className="w-3 h-3 text-amber-400 shrink-0" />
              <span>Load</span>
            </button>

            {isControllerLinked ? (
              <div className="flex items-center gap-1">
                <span
                  aria-label={`Room Code ${dualRoomCode}`}
                  className="h-7 px-2 rounded bg-emerald-500/15 border border-emerald-400/45 text-[10px] font-mono-tabular font-bold text-emerald-300 flex items-center gap-1 whitespace-nowrap"
                >
                  <Wifi className="w-3 h-3 shrink-0" />
                  <span>{dualRoomCode}</span>
                </span>
                <button
                  type="button"
                  onClick={onResyncStage}
                  title="Resync Stage"
                  aria-label="Resync Stage"
                  className="h-7 px-1.5 rounded bg-[#131720] hover:bg-white/12 border border-white/12 text-cyan-300 cursor-pointer flex items-center"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={onDisconnectDual}
                  title="Disconnect Dual-Screen"
                  aria-label="Disconnect Dual-Screen"
                  className="h-7 px-1.5 rounded bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/45 text-rose-200 cursor-pointer flex items-center"
                >
                  <LogOut className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenDualScreen}
                title="Dual-Screen Status & Pairing"
                className={`h-7 px-2 rounded border text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  dualRole !== 'none' && dualStatus === 'connected'
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                    : 'bg-[#131720] hover:bg-white/10 border-cyan-500/35 text-cyan-200'
                }`}
              >
                <Wifi className="w-3 h-3 text-cyan-300 shrink-0" />
                <span className="font-mono-tabular">
                  {dualRoomCode ? dualRoomCode : 'Sync'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-pressed={fullscreenActive}
              aria-label={fullscreenActive ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              title={fullscreenActive ? 'Exit Fullscreen' : 'Fullscreen'}
              className={`h-7 px-2 rounded border text-[10px] font-semibold flex items-center justify-center cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                fullscreenActive
                  ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200'
                  : 'bg-[#131720] hover:bg-white/12 border-white/15 text-slate-200'
              }`}
            >
              {fullscreenActive ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* REMOTE LIVE CAMERA ANGLES & SUBWOOFER BASS SHAKE STRIP (Synced to iPhone Display) */}
      <div
        aria-label="Remote Camera Angles & Bass Shake"
        className="shrink-0 bg-[#0a0d12] border-b border-white/10 px-2 py-1 flex items-center justify-between gap-1.5 overflow-x-auto console-scroll"
      >
        <div className="flex items-center gap-1 shrink-0">
          <span className="font-display text-[9px] font-bold tracking-widest text-cyan-300 uppercase flex items-center gap-1 mr-0.5 whitespace-nowrap">
            <Camera className="w-3 h-3 text-cyan-300 shrink-0" />
            <span className="hidden sm:inline">CAM ANGLES</span>
            <span className="sm:hidden">CAM</span>
          </span>

          {(
            [
              { id: 'front', label: 'FOH Wide' },
              { id: 'dj', label: 'DJ Booth POV' },
              { id: 'rail', label: 'Front Rail POV' },
            ] as Array<{ id: CameraPresetId; label: string }>
          ).map((cam) => {
            const active = !consoleState.cinemaOrbit && currentCamPreset === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => handleSelectRemoteCamAngle(cam.id)}
                className={`h-6 px-2 rounded border text-[9.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100 shadow-[0_0_8px_rgba(34,211,238,0.2)]'
                    : 'bg-[#131720] border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                }`}
              >
                {cam.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onChangeConsole({ cinemaOrbit: !consoleState.cinemaOrbit })}
            aria-pressed={consoleState.cinemaOrbit}
            className={`h-6 px-2 rounded border text-[9.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              consoleState.cinemaOrbit
                ? 'bg-fuchsia-500/25 border-fuchsia-400 text-fuchsia-100 shadow-[0_0_8px_rgba(232,121,249,0.25)]'
                : 'bg-[#131720] border-white/10 text-slate-300 hover:text-white hover:border-white/25'
            }`}
          >
            Cinema Orbit
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            onChangeConsole({ bassShakeEnabled: !consoleState.bassShakeEnabled })
          }
          aria-pressed={consoleState.bassShakeEnabled}
          title="Subwoofer Bass Camera Shake on Heavy Drop, Overdrive, Cryo & Flame Jets"
          className={`h-6 px-2 rounded border text-[9.5px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            consoleState.bassShakeEnabled
              ? 'bg-amber-500/25 border-amber-400/70 text-amber-200'
              : 'bg-[#131720] border-white/10 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Volume2 className="w-3 h-3 shrink-0" />
          <span>Bass Shake</span>
        </button>
      </div>

      {/* SCENE CUES QUICK TRIGGER / SAVE STRIP (Synced from 2. FX Setup & to Stage Display) */}
      <div
        aria-label="Scene Cues"
        className="shrink-0 bg-[#0b0e14] border-b border-white/10 px-2 py-0.5 flex items-center gap-1"
      >
        <div className="flex items-center gap-1 shrink-0">
          <span className="font-display text-[8.5px] font-bold tracking-widest text-violet-300 uppercase flex items-center gap-1 whitespace-nowrap">
            <Sparkles className="w-2.5 h-2.5 text-violet-300 shrink-0" />
            <span>CUES</span>
          </span>
          {onSaveCue && (
            <button
              type="button"
              onClick={() => setCueSaveArmed((v) => !v)}
              aria-pressed={cueSaveArmed}
              title="Tap Save, then tap Cue 1–8 to snapshot the current stage look"
              className={`h-5 px-1.5 rounded border text-[8.5px] font-bold uppercase cursor-pointer whitespace-nowrap ${
                cueSaveArmed
                  ? 'bg-violet-500 border-violet-200 text-white shadow-[0_0_8px_rgba(167,139,250,0.5)]'
                  : 'bg-[#131720] border-white/15 text-slate-300 hover:text-white'
              }`}
            >
              {cueSaveArmed ? 'Tap Cue…' : 'Save'}
            </button>
          )}
        </div>

        <div className="flex-1 min-w-0 grid grid-cols-8 gap-1">
          {consoleState.savedCues.map((cue) => {
            const isActive = consoleState.activeCueId === cue.id && cue.occupied;
            const swatch = cue.laserColorPalette
              ? LASER_COLOR_BANKS[cue.laserColorPalette]?.primary ?? '#22d3ee'
              : cue.colorPalette === 'custom'
              ? cue.customColor
              : COLOR_PALETTES[cue.colorPalette]?.primary ?? '#22d3ee';
            return (
              <button
                key={cue.id}
                type="button"
                onClick={() => {
                  if (cueSaveArmed && onSaveCue) {
                    onSaveCue(cue.id, cue.occupied ? cue.name : `Cue ${cue.id}`);
                    setCueSaveArmed(false);
                  } else if (cue.occupied && onLoadCue) {
                    onLoadCue(cue);
                  }
                }}
                disabled={!cueSaveArmed && !cue.occupied}
                title={
                  cueSaveArmed
                    ? `Save current look into Cue ${cue.id}`
                    : cue.occupied
                    ? `Trigger ${cue.name}`
                    : `Cue ${cue.id} (Empty)`
                }
                className={`h-5 px-1 rounded border text-[8.5px] font-semibold flex items-center justify-center gap-1 truncate transition-colors ${
                  cueSaveArmed
                    ? 'bg-violet-500/20 border-violet-300/70 text-violet-100 cursor-pointer hover:bg-violet-500/35'
                    : isActive
                    ? 'bg-violet-500/30 border-violet-300 text-white shadow-[0_0_8px_rgba(167,139,250,0.3)] cursor-pointer'
                    : cue.occupied
                    ? 'bg-[#141822] border-white/15 text-slate-200 hover:border-white/35 cursor-pointer'
                    : 'bg-[#080a0e] border-white/6 text-slate-600 cursor-default'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    background: cue.occupied ? swatch : 'rgba(255,255,255,0.14)',
                  }}
                />
                <span className="truncate">
                  {cue.occupied ? cue.name : cue.id}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* STRICT PORTRAIT FULLSCREEN CONSOLE BODY (100dvh, p-2, gap-1.5, Zero Scroll) */}
      <div className="flex-1 min-h-0 p-2 flex flex-col lg:grid lg:grid-cols-12 gap-1.5 overflow-hidden">
        {/* TOP / LEFT PANEL: 15 Laser Patterns (3x5), Fixture Toggles, 3 Independent Color Banks */}
        <div className="lg:col-span-5 shrink-0 lg:min-h-0 p-1.5 sm:p-2 rounded-lg bg-[#0d1016] border border-white/10 flex flex-col justify-between gap-1 overflow-hidden">
          {/* 1. Laser Patterns (Compact 3x5 Grid = 15 Pro Patterns) */}
          <div className="flex flex-col gap-0.5 lg:flex-1 lg:min-h-0">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="font-display text-[9.5px] font-bold tracking-widest text-cyan-300 uppercase whitespace-nowrap">
                Laser Patterns
              </span>
              {consoleState.laserPattern === 'logo_text' ? (
                <div className="flex items-center gap-1">
                  <Type className="w-3 h-3 text-amber-300 shrink-0" />
                  <input
                    type="text"
                    maxLength={18}
                    value={consoleState.logoLasText}
                    onChange={(e) => onChangeConsole({ logoLasText: e.target.value })}
                    placeholder="BEYOND3D"
                    aria-label="LogoLas Projected Text"
                    className="w-24 sm:w-28 h-5 px-1.5 rounded bg-[#050608] border border-amber-400/40 text-[10px] font-display font-bold text-white outline-none focus:border-amber-400"
                  />
                </div>
              ) : (
                <span className="font-mono-tabular text-[8.5px] text-slate-400 whitespace-nowrap">
                  15 PRO PATTERNS
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-0.5 sm:gap-1 lg:flex-1 lg:min-h-0 lg:grid-rows-5">
              {LASER_PATTERNS.map((pat) => {
                const active = consoleState.laserPattern === pat.id;
                return (
                  <button
                    key={pat.id}
                    type="button"
                    onClick={() => onChangeConsole({ laserPattern: pat.id })}
                    className={`min-h-[19px] sm:min-h-[22px] lg:min-h-0 px-1.5 py-0.5 rounded border text-left flex items-center gap-1 transition-colors cursor-pointer overflow-hidden ${
                      active
                        ? 'bg-gradient-to-b from-[#173342] to-[#0e202b] border-cyan-400 text-white shadow-[0_0_10px_rgba(34,211,238,0.22)]'
                        : 'bg-[#12161f] border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span
                      className={`w-[3px] h-2.5 rounded-full shrink-0 ${
                        active ? 'bg-cyan-400 shadow-[0_0_6px_#22d3ee]' : 'bg-white/15'
                      }`}
                    />
                    <span className="text-[8.5px] sm:text-[10px] font-semibold leading-tight truncate">
                      {pat.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Fixture Toggles (Lasers, Moving Heads, LED Wall) + DMX Channels (CH A-D) */}
          <div className="shrink-0 flex flex-col gap-1">
            <span className="font-display text-[9px] font-bold tracking-widest text-slate-300 uppercase leading-none">
              Fixtures &amp; Channels
            </span>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={handleToggleAllLasers}
                aria-pressed={anyLaserActive}
                className={`min-h-[24px] px-2 py-0.5 rounded border text-[9.5px] font-display font-bold tracking-wide uppercase flex items-center gap-1.5 cursor-pointer transition-colors ${
                  anyLaserActive
                    ? 'bg-[#172230] border-cyan-400/70 text-white'
                    : 'bg-[#07080b] border-white/10 text-slate-500 hover:text-slate-300'
                }`}
              >
                <span
                  className={`w-[3px] h-3 rounded-full shrink-0 ${
                    anyLaserActive ? 'bg-cyan-400 shadow-[0_0_6px_#22d3ee]' : 'bg-white/10'
                  }`}
                />
                <span className="truncate">Lasers</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeConsole({
                    activeGroups: {
                      ...consoleState.activeGroups,
                      movingHeads: !consoleState.activeGroups.movingHeads,
                    },
                  })
                }
                aria-pressed={consoleState.activeGroups.movingHeads}
                className={`min-h-[24px] px-2 py-0.5 rounded border text-[9.5px] font-display font-bold tracking-wide uppercase flex items-center gap-1.5 cursor-pointer transition-colors ${
                  consoleState.activeGroups.movingHeads
                    ? 'bg-[#261f12] border-amber-400/70 text-white'
                    : 'bg-[#07080b] border-white/10 text-slate-500 hover:text-slate-300'
                }`}
              >
                <span
                  className={`w-[3px] h-3 rounded-full shrink-0 ${
                    consoleState.activeGroups.movingHeads
                      ? 'bg-amber-400 shadow-[0_0_6px_#fbbf24]'
                      : 'bg-white/10'
                  }`}
                />
                <span className="truncate">Moving Heads</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeConsole({
                    activeGroups: {
                      ...consoleState.activeGroups,
                      ledWall: !consoleState.activeGroups.ledWall,
                    },
                  })
                }
                aria-pressed={consoleState.activeGroups.ledWall}
                className={`min-h-[24px] px-2 py-0.5 rounded border text-[9.5px] font-display font-bold tracking-wide uppercase flex items-center gap-1.5 cursor-pointer transition-colors ${
                  consoleState.activeGroups.ledWall
                    ? 'bg-[#122620] border-emerald-400/70 text-white'
                    : 'bg-[#07080b] border-white/10 text-slate-500 hover:text-slate-300'
                }`}
              >
                <span
                  className={`w-[3px] h-3 rounded-full shrink-0 ${
                    consoleState.activeGroups.ledWall
                      ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                      : 'bg-white/10'
                  }`}
                />
                <span className="truncate">LED Wall</span>
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {DMX_CHANNELS.map((ch) => {
                const isOn = consoleState.dmxGroups ? consoleState.dmxGroups[ch.id] !== false : true;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    aria-pressed={isOn}
                    onClick={() =>
                      onChangeConsole({
                        dmxGroups: {
                          ...consoleState.dmxGroups,
                          [ch.id]: !isOn,
                        },
                      })
                    }
                    className={`min-h-[20px] px-1.5 py-0.5 rounded border text-[9px] font-display font-bold tracking-wide uppercase flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      isOn
                        ? ch.activeClass
                        : 'bg-[#07080b] border-white/10 text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isOn ? ch.dotClass : 'bg-white/15'
                      }`}
                    />
                    <span>CH {ch.id}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Independent Multi-Channel Color Banks: LASER vs LIGHTS vs LED WALL */}
          <div className="shrink-0 flex flex-col gap-1">
            {/* Bank A: Laser Color */}
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between">
                <span className="font-display text-[8.5px] font-bold tracking-widest text-cyan-300 uppercase leading-none flex items-center gap-1">
                  <Zap className="w-2.5 h-2.5 text-cyan-300 shrink-0" />
                  Laser Color
                </span>
                <span className="font-mono-tabular text-[7.5px] text-slate-400 leading-none">
                  PROJECTORS ONLY
                </span>
              </div>
              <div className="grid grid-cols-3 gap-0.5 sm:gap-1">
                {LASER_COLOR_SWATCHES.map((id) => {
                  const bank = LASER_COLOR_BANKS[id];
                  const active = (consoleState.laserColorPalette ?? 'cyber_cyan') === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        onChangeConsole({
                          laserColorPalette: id,
                        })
                      }
                      className={`min-h-[20px] px-1.5 py-0.5 rounded border text-left flex items-center gap-1 cursor-pointer transition-colors overflow-hidden ${
                        active
                          ? 'bg-[#212836] border-cyan-300 text-white'
                          : 'bg-[#12161f] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span
                        className="w-2 h-2.5 rounded-xs shrink-0 border border-white/25"
                        style={{
                          background: bank.swatch,
                          boxShadow: active ? `0 0 8px ${bank.primary}` : undefined,
                        }}
                      />
                      <span className="text-[8px] sm:text-[9px] font-semibold truncate">
                        {bank.label}
                      </span>
                    </button>
                  );
                })}

                {/* Dual-Split Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    const nextSplit = !(consoleState.laserDualSplit ?? consoleState.dualColorSplit);
                    onChangeConsole({
                      laserDualSplit: nextSplit,
                    });
                  }}
                  aria-pressed={consoleState.laserDualSplit ?? consoleState.dualColorSplit}
                  className={`min-h-[20px] px-1.5 py-0.5 rounded border text-left flex items-center gap-1 cursor-pointer transition-colors overflow-hidden ${
                    (consoleState.laserDualSplit ?? consoleState.dualColorSplit)
                      ? 'bg-[#2d1638] border-fuchsia-400 text-white'
                      : 'bg-[#12161f] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <span
                    className={`w-2 h-2.5 rounded-xs shrink-0 ${
                      (consoleState.laserDualSplit ?? consoleState.dualColorSplit)
                        ? 'bg-fuchsia-400'
                        : 'bg-white/15'
                    }`}
                  />
                  <span className="text-[8px] sm:text-[9px] font-semibold truncate">
                    Dual-Split
                  </span>
                </button>

                {/* RGB Rainbow */}
                <button
                  type="button"
                  onClick={() =>
                    onChangeConsole({
                      laserColorPalette: 'rainbow',
                    })
                  }
                  className={`min-h-[20px] px-1.5 py-0.5 rounded border text-left flex items-center gap-1 cursor-pointer transition-colors overflow-hidden ${
                    (consoleState.laserColorPalette ?? 'cyber_cyan') === 'rainbow'
                      ? 'bg-[#212836] border-cyan-300 text-white'
                      : 'bg-[#12161f] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <span
                    className="w-2 h-2.5 rounded-xs shrink-0 border border-white/25"
                    style={{
                      background: LASER_COLOR_BANKS.rainbow.swatch,
                    }}
                  />
                  <span className="text-[8px] sm:text-[9px] font-semibold truncate">
                    RGB Rainbow
                  </span>
                </button>
              </div>
            </div>

            {/* Bank B: Lights / Beam Color */}
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between">
                <span className="font-display text-[8.5px] font-bold tracking-widest text-amber-300 uppercase leading-none flex items-center gap-1">
                  <Lightbulb className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                  Lights / Beam Color
                </span>
                <span className="font-mono-tabular text-[7.5px] text-slate-400 leading-none">
                  MOVERS · WASH · BLINDERS
                </span>
              </div>
              <div className="grid grid-cols-4 gap-0.5 sm:gap-1">
                {LIGHT_COLOR_SWATCHES.map((id) => {
                  const bank = LIGHT_COLOR_BANKS[id];
                  const active = (consoleState.lightColorPalette ?? 'pure_white') === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChangeConsole({ lightColorPalette: id })}
                      className={`min-h-[20px] px-1 py-0.5 rounded border text-left flex items-center gap-1 cursor-pointer transition-colors overflow-hidden ${
                        active
                          ? 'bg-[#2a2315] border-amber-300 text-white'
                          : 'bg-[#12161f] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span
                        className="w-2 h-2.5 rounded-xs shrink-0 border border-white/25"
                        style={{
                          background: bank.swatch,
                          boxShadow: active ? `0 0 8px ${bank.primary}` : undefined,
                        }}
                      />
                      <span className="text-[8px] sm:text-[9px] font-semibold truncate">
                        {bank.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bank C: LED Wall Color / Theme */}
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between">
                <span className="font-display text-[8.5px] font-bold tracking-widest text-emerald-300 uppercase leading-none flex items-center gap-1">
                  <Monitor className="w-2.5 h-2.5 text-emerald-300 shrink-0" />
                  LED Wall Color / Theme
                </span>
                <span className="font-mono-tabular text-[7.5px] text-slate-400 leading-none">
                  LED SCREEN ONLY
                </span>
              </div>
              <div className="grid grid-cols-4 gap-0.5 sm:gap-1">
                {LED_COLOR_SWATCHES.map((id) => {
                  const bank = LED_COLOR_BANKS[id];
                  const active = (consoleState.ledColorPalette ?? 'original') === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChangeConsole({ ledColorPalette: id })}
                      className={`min-h-[20px] px-1 py-0.5 rounded border text-left flex items-center gap-1 cursor-pointer transition-colors overflow-hidden ${
                        active
                          ? 'bg-[#122620] border-emerald-300 text-white'
                          : 'bg-[#12161f] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span
                        className="w-2 h-2.5 rounded-xs shrink-0 border border-white/25"
                        style={{
                          background: bank.swatch,
                          boxShadow: active ? `0 0 8px ${bank.primary}` : undefined,
                        }}
                      />
                      <span className="text-[8px] sm:text-[9px] font-semibold truncate">
                        {bank.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* MIDDLE PANEL: SHOW MACROS + INSTANT FX BANK (Hold-to-Fire Tactile Pads) */}
        <div className="lg:col-span-2 shrink-0 lg:min-h-0 p-2 rounded-lg bg-[#0d1016] border border-white/10 flex flex-col gap-1.5 overflow-hidden">
          {/* Pro Riddim / Dubstep Show Macros */}
          <div className="shrink-0 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="font-display text-[9px] font-bold tracking-widest text-amber-300 uppercase leading-none">
                Show Macros
              </span>
              <span className="font-mono-tabular text-[8px] text-slate-400 leading-none">
                RIDDIM / DROP
              </span>
            </div>

            <div className="grid grid-cols-3 lg:grid-cols-1 gap-1">
              {/* BUILD-UP (Hold or Toggle: 4s smooth ramp) */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  buildupDownTimeRef.current = performance.now();
                  buildupWasActiveAtDownRef.current = buildupActive;
                  if (!buildupActive) {
                    startBuildupRamp();
                  }
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  const heldMs = performance.now() - buildupDownTimeRef.current;
                  if (buildupWasActiveAtDownRef.current || heldMs >= 320) {
                    stopBuildupRamp(true);
                  }
                }}
                onPointerCancel={() => stopBuildupRamp(true)}
                className={`relative overflow-hidden min-h-[34px] px-1.5 py-1 rounded-md border font-display text-[9px] sm:text-[10px] font-bold tracking-wide flex items-center justify-center gap-1 touch-none cursor-pointer transition-colors ${
                  buildupActive
                    ? 'bg-amber-500/25 border-amber-300 text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                    : 'bg-gradient-to-b from-[#241b11] to-[#140f09] border-amber-500/40 text-amber-200 hover:border-amber-300'
                }`}
                title="Hold or Tap: Tightens beam spread, ramps scan speed & lifts tilt over 4s"
              >
                {buildupActive && (
                  <span
                    className="absolute inset-y-0 left-0 bg-amber-400/25 pointer-events-none"
                    style={{ width: `${Math.round(buildupProgress * 100)}%` }}
                  />
                )}
                <TrendingUp className="w-3.5 h-3.5 shrink-0 relative z-10 text-amber-300" />
                <span className="relative z-10 truncate">
                  {buildupActive
                    ? `BUILD ${Math.round(buildupProgress * 100)}%`
                    : 'BUILD-UP'}
                </span>
              </button>

              {/* HEAVY DROP (Instant Trigger) */}
              <button
                type="button"
                onClick={handleHeavyDrop}
                className={`min-h-[34px] px-1.5 py-1 rounded-md border font-display text-[9px] sm:text-[10px] font-bold tracking-wide flex items-center justify-center gap-1 cursor-pointer transition-transform ${
                  dropFlashActive
                    ? 'bg-rose-500 border-white text-white shadow-[0_0_20px_rgba(244,63,94,0.85)] scale-[0.98]'
                    : 'bg-gradient-to-b from-[#33131d] to-[#1b0a10] border-rose-500/55 text-rose-100 hover:border-rose-300'
                }`}
                title="Instant Trigger: Overdrive + X-Beams + CO2 Cryo + Flame Jets + Bass Punch"
              >
                <Zap className="w-3.5 h-3.5 shrink-0 text-rose-300" />
                <span className="truncate">HEAVY DROP</span>
              </button>

              {/* FAKE-OUT (Hold-to-95%-Blackout, instant snap back on release) */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  onChangeConsole({ fakeoutHold: true });
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  onChangeConsole({ fakeoutHold: false });
                }}
                onPointerLeave={(e) => {
                  if (!e.currentTarget.hasPointerCapture?.(e.pointerId) && consoleState.fakeoutHold) {
                    onChangeConsole({ fakeoutHold: false });
                  }
                }}
                onPointerCancel={() => onChangeConsole({ fakeoutHold: false })}
                className={`min-h-[34px] px-1.5 py-1 rounded-md border font-display text-[9px] sm:text-[10px] font-bold tracking-wide flex items-center justify-center gap-1 touch-none cursor-pointer transition-colors ${
                  consoleState.fakeoutHold
                    ? 'bg-slate-950 border-white text-white shadow-[inset_0_0_12px_rgba(255,255,255,0.3)] scale-[0.98]'
                    : 'bg-gradient-to-b from-[#1a1d26] to-[#0b0d12] border-white/25 text-slate-200 hover:border-white/50'
                }`}
                title="Hold-to-Blackout: Drops stage & lasers to 95% darkness while held, snaps back on release"
              >
                <EyeOff className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                <span className="truncate">FAKE-OUT</span>
              </button>
            </div>
          </div>

          <div className="h-px bg-white/10 shrink-0" />

          <div className="flex items-center justify-between shrink-0">
            <span className="font-display text-[9.5px] font-bold tracking-widest text-rose-300 uppercase leading-none">
              Instant FX Bank
            </span>
            <span className="font-mono-tabular text-[8px] text-slate-400 leading-none">
              HOLD / FIRE
            </span>
          </div>

          <div className="grid grid-cols-4 lg:flex-1 lg:min-h-0 lg:grid-cols-2 lg:grid-rows-4 gap-1">
            {/* STROBE */}
            <button
              type="button"
              onPointerDown={() => onChangeConsole({ manualStrobeHold: true })}
              onPointerUp={() => onChangeConsole({ manualStrobeHold: false })}
              onPointerLeave={() => {
                if (consoleState.manualStrobeHold) onChangeConsole({ manualStrobeHold: false });
              }}
              onPointerCancel={() => onChangeConsole({ manualStrobeHold: false })}
              className={`min-h-[34px] px-1 py-1 rounded-md border font-display text-[8px] sm:text-[9.5px] font-bold tracking-tight flex flex-col items-center justify-center gap-0.5 touch-none cursor-pointer transition-transform ${
                consoleState.manualStrobeHold
                  ? 'bg-white border-cyan-200 text-slate-950 shadow-[0_0_20px_rgba(255,255,255,0.9)] scale-[0.98]'
                  : 'bg-gradient-to-b from-[#232834] to-[#13161f] border-white/25 text-white hover:border-white/50'
              }`}
            >
              <Zap className="w-3.5 h-3.5 shrink-0" />
              <span className="text-center leading-tight">STROBE</span>
            </button>

            {/* CO2 CRYO JET */}
            <button
              type="button"
              onPointerDown={() => {
                clearDropTimer();
                onChangeConsole({ cryoBurst: true });
              }}
              onPointerUp={() => onChangeConsole({ cryoBurst: false })}
              onPointerLeave={() => {
                if (consoleState.cryoBurst && dropTimerRef.current === null) {
                  onChangeConsole({ cryoBurst: false });
                }
              }}
              onPointerCancel={() => onChangeConsole({ cryoBurst: false })}
              className={`min-h-[34px] px-1 py-1 rounded-md border font-display text-[8px] sm:text-[9.5px] font-bold tracking-tight flex flex-col items-center justify-center gap-0.5 touch-none cursor-pointer transition-transform ${
                consoleState.cryoBurst
                  ? 'bg-sky-300 border-white text-slate-950 shadow-[0_0_18px_rgba(125,211,252,0.85)] scale-[0.98]'
                  : 'bg-gradient-to-b from-[#162534] to-[#0d161f] border-sky-400/40 text-sky-200 hover:border-sky-300'
              }`}
            >
              <Wind className="w-3.5 h-3.5 shrink-0" />
              <span className="text-center leading-tight">CRYO JET</span>
            </button>

            {/* COLD SPARKS */}
            <button
              type="button"
              onPointerDown={() => onChangeConsole({ sparksBurst: true })}
              onPointerUp={() => onChangeConsole({ sparksBurst: false })}
              onPointerLeave={() => {
                if (consoleState.sparksBurst) onChangeConsole({ sparksBurst: false });
              }}
              onPointerCancel={() => onChangeConsole({ sparksBurst: false })}
              className={`min-h-[34px] px-1 py-1 rounded-md border font-display text-[8px] sm:text-[9.5px] font-bold tracking-tight flex flex-col items-center justify-center gap-0.5 touch-none cursor-pointer transition-transform ${
                consoleState.sparksBurst
                  ? 'bg-amber-300 border-white text-slate-950 shadow-[0_0_18px_rgba(252,211,77,0.85)] scale-[0.98]'
                  : 'bg-gradient-to-b from-[#2b2212] to-[#18130a] border-amber-400/40 text-amber-200 hover:border-amber-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="text-center leading-tight">SPARKS</span>
            </button>

            {/* FLAME JETS */}
            <button
              type="button"
              onPointerDown={() => {
                clearDropTimer();
                onChangeConsole({ flamesBurst: true });
              }}
              onPointerUp={() => onChangeConsole({ flamesBurst: false })}
              onPointerLeave={() => {
                if (consoleState.flamesBurst && dropTimerRef.current === null) {
                  onChangeConsole({ flamesBurst: false });
                }
              }}
              onPointerCancel={() => onChangeConsole({ flamesBurst: false })}
              className={`min-h-[34px] px-1 py-1 rounded-md border font-display text-[8px] sm:text-[9.5px] font-bold tracking-tight flex flex-col items-center justify-center gap-0.5 touch-none cursor-pointer transition-transform ${
                consoleState.flamesBurst
                  ? 'bg-orange-500 border-amber-200 text-slate-950 shadow-[0_0_22px_rgba(249,115,22,0.9)] scale-[0.98]'
                  : 'bg-gradient-to-b from-[#34180d] to-[#1e0d07] border-orange-500/45 text-orange-200 hover:border-orange-300'
              }`}
            >
              <Flame className="w-3.5 h-3.5 shrink-0" />
              <span className="text-center leading-tight">FLAME JETS</span>
            </button>

            {/* MEGA SMOKE (Hold or Tap Toggle) */}
            <button
              type="button"
              aria-pressed={consoleState.megaSmokeActive}
              title="Hold or Tap Toggle: Blasts thick billowing volumetric smoke clouds across stage & crowd"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                megaSmokeDownTimeRef.current = performance.now();
                megaSmokeWasActiveRef.current = Boolean(consoleState.megaSmokeActive);
                if (!consoleState.megaSmokeActive) {
                  onChangeConsole({ megaSmokeActive: true });
                }
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                const heldMs = performance.now() - megaSmokeDownTimeRef.current;
                if (megaSmokeWasActiveRef.current || heldMs >= 280) {
                  onChangeConsole({ megaSmokeActive: false });
                }
              }}
              onPointerCancel={() => onChangeConsole({ megaSmokeActive: false })}
              className={`min-h-[34px] px-1 py-1 rounded-md border font-display text-[8px] sm:text-[9.5px] font-bold tracking-tight flex flex-col items-center justify-center gap-0.5 touch-none cursor-pointer transition-transform ${
                consoleState.megaSmokeActive
                  ? 'bg-slate-200 border-cyan-200 text-slate-950 shadow-[0_0_20px_rgba(226,232,240,0.75)] scale-[0.98]'
                  : 'bg-gradient-to-b from-[#1e242d] to-[#10141a] border-slate-400/40 text-slate-200 hover:border-slate-200'
              }`}
            >
              <CloudFog className="w-3.5 h-3.5 shrink-0" />
              <span className="text-center leading-tight">MEGA SMOKE</span>
            </button>

            {/* SKY FIREWORKS (Tap Salvo Launch) */}
            <button
              type="button"
              title="Launches Gold Peony, Red/White Chrysanthemum & Cyan Willow fireworks high above the stage"
              onClick={handleLaunchFireworks}
              className={`min-h-[34px] px-1 py-1 rounded-md border font-display text-[8px] sm:text-[9.5px] font-bold tracking-tight flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-transform ${
                fwFlashActive
                  ? 'bg-fuchsia-400 border-white text-slate-950 shadow-[0_0_22px_rgba(232,121,249,0.9)] scale-[0.98]'
                  : 'bg-gradient-to-b from-[#2e1538] to-[#180a1f] border-fuchsia-400/45 text-fuchsia-200 hover:border-fuchsia-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="text-center leading-tight">FIREWORKS</span>
            </button>

            {/* AUDIENCE BLINDER */}
            <button
              type="button"
              onPointerDown={() => onChangeConsole({ manualBlinderHold: true })}
              onPointerUp={() => onChangeConsole({ manualBlinderHold: false })}
              onPointerLeave={() => {
                if (consoleState.manualBlinderHold) {
                  onChangeConsole({ manualBlinderHold: false });
                }
              }}
              onPointerCancel={() => onChangeConsole({ manualBlinderHold: false })}
              className={`min-h-[34px] px-1 py-1 rounded-md border font-display text-[8px] sm:text-[9.5px] font-bold tracking-tight flex flex-col items-center justify-center gap-0.5 touch-none cursor-pointer transition-transform ${
                consoleState.manualBlinderHold
                  ? 'bg-amber-400 border-white text-slate-950 shadow-[0_0_18px_rgba(251,191,36,0.85)] scale-[0.98]'
                  : 'bg-gradient-to-b from-[#2b2212] to-[#18130a] border-amber-400/40 text-amber-200 hover:border-amber-300'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5 shrink-0" />
              <span className="text-center leading-tight">BLINDER</span>
            </button>

            {/* LASER OVERDRIVE */}
            <button
              type="button"
              onPointerDown={() => {
                clearDropTimer();
                onChangeConsole({ laserOverdriveHold: true });
              }}
              onPointerUp={() => onChangeConsole({ laserOverdriveHold: false })}
              onPointerLeave={() => {
                if (consoleState.laserOverdriveHold && dropTimerRef.current === null) {
                  onChangeConsole({ laserOverdriveHold: false });
                }
              }}
              onPointerCancel={() => onChangeConsole({ laserOverdriveHold: false })}
              className={`min-h-[34px] px-1 py-1 rounded-md border font-display text-[8px] sm:text-[9.5px] font-bold tracking-tight flex flex-col items-center justify-center gap-0.5 touch-none cursor-pointer transition-transform ${
                consoleState.laserOverdriveHold
                  ? 'bg-cyan-400 border-white text-slate-950 shadow-[0_0_18px_rgba(34,211,238,0.85)] scale-[0.98]'
                  : 'bg-gradient-to-b from-[#162933] to-[#0d1920] border-cyan-400/40 text-cyan-200 hover:border-cyan-300'
              }`}
            >
              <Zap className="w-3.5 h-3.5 shrink-0" />
              <span className="text-center leading-tight">OVERDRIVE</span>
            </button>
          </div>
        </div>

        {/* BOTTOM / RIGHT PANEL: Pan / Tilt XY Pad + 6-Channel Pro DMX Faders Bank */}
        <div className="lg:col-span-5 flex-1 min-h-[120px] p-2 rounded-lg bg-[#0d1016] border border-white/10 grid grid-cols-[minmax(0,0.72fr)_minmax(0,1.55fr)] gap-1.5 overflow-hidden">
          {/* 2D Pan / Tilt XY Pad */}
          <div className="min-h-0 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1 shrink-0">
              <span className="font-display text-[9.5px] font-bold tracking-wider text-amber-300 uppercase flex items-center gap-1 truncate leading-none">
                <Crosshair className="w-3 h-3 shrink-0" />
                <span>XY Aim</span>
              </span>
              <button
                type="button"
                onClick={() => onChangeConsole({ moverPanOffset: 0, moverTiltOffset: 0 })}
                className="px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/15 border border-white/12 text-[8.5px] font-semibold text-slate-300 flex items-center gap-0.5 cursor-pointer shrink-0 leading-none"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Center</span>
              </button>
            </div>

            <div
              ref={padRef}
              onPointerDown={(e) => {
                padDraggingRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                updatePanTiltFromPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!padDraggingRef.current) return;
                updatePanTiltFromPointer(e.clientX, e.clientY);
              }}
              onPointerUp={() => {
                if (!padDraggingRef.current) return;
                padDraggingRef.current = false;
                onChangeConsole({
                  moverPanOffset: latestPadRef.current.pan,
                  moverTiltOffset: latestPadRef.current.tilt,
                });
              }}
              onPointerCancel={() => {
                if (!padDraggingRef.current) return;
                padDraggingRef.current = false;
                onChangeConsole({
                  moverPanOffset: latestPadRef.current.pan,
                  moverTiltOffset: latestPadRef.current.tilt,
                });
              }}
              aria-label="Pan Tilt XY Pad"
              className="relative flex-1 min-h-[76px] rounded-md bg-[#040507] border border-white/15 shadow-[inset_0_2px_10px_rgba(0,0,0,0.9)] overflow-hidden touch-none cursor-crosshair"
            >
              <div className="absolute inset-x-0 top-1/2 h-px bg-white/12 pointer-events-none" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-white/12 pointer-events-none" />
              <div className="absolute inset-2 border border-dashed border-white/8 rounded-sm pointer-events-none" />

              <div
                ref={dotRef}
                className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full bg-amber-400 border-2 border-white shadow-[0_0_12px_rgba(251,191,36,0.95)] pointer-events-none"
                style={{
                  left: `${(consoleState.moverPanOffset * 0.5 + 0.5) * 100}%`,
                  top: `${(consoleState.moverTiltOffset * 0.5 + 0.5) * 100}%`,
                }}
              />
              <span
                ref={coordsRef}
                className="absolute bottom-1 right-1 font-mono-tabular text-[8.5px] text-slate-400 pointer-events-none"
              >
                X:{Math.round(consoleState.moverPanOffset * 100)} Y:
                {Math.round(consoleState.moverTiltOffset * 100)}
              </span>
            </div>
          </div>

          {/* 6-Channel Pro DMX Faders Bank */}
          <div className="min-h-0 flex flex-col gap-1">
            <span className="font-display text-[9.5px] font-bold tracking-wider text-slate-300 uppercase shrink-0 leading-none">
              DMX Faders (6CH)
            </span>
            <div className="flex-1 min-h-0 grid grid-cols-6 gap-0.5 sm:gap-1 px-1 py-1 rounded-md bg-[#080a0e] border border-white/10">
              <VerticalFader
                label="MASTER"
                value={consoleState.masterDimmer}
                accentHex="#34d399"
                onLiveChange={(next) => liveChange({ masterDimmer: next })}
                onChange={(next) => onChangeConsole({ masterDimmer: next })}
              />
              <VerticalFader
                label="TILT / Y"
                value={consoleState.manualTiltHeight}
                accentHex="#fbbf24"
                onLiveChange={(next) => liveChange({ manualTiltHeight: next })}
                onChange={(next) => onChangeConsole({ manualTiltHeight: next })}
              />
              <VerticalFader
                label="SPREAD"
                value={spreadValue}
                accentHex="#a78bfa"
                onLiveChange={(next) => updateSpreadFader(next, false)}
                onChange={(next) => updateSpreadFader(next, true)}
              />
              <VerticalFader
                label="ROTATE"
                value={rotateValue}
                accentHex="#e879f9"
                onLiveChange={(next) => liveChange({ patternRotate: next })}
                onChange={(next) => onChangeConsole({ patternRotate: next })}
              />
              <VerticalFader
                label="SPEED"
                value={consoleState.movementSpeed}
                accentHex="#22d3ee"
                onLiveChange={(next) => liveChange({ movementSpeed: next })}
                onChange={(next) => onChangeConsole({ movementSpeed: next })}
              />
              <VerticalFader
                label="HAZE"
                value={consoleState.hazeDensity}
                accentHex="#94a3b8"
                onLiveChange={(next) => liveChange({ hazeDensity: next })}
                onChange={(next) => onChangeConsole({ hazeDensity: next })}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
