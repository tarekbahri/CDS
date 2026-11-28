import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Crosshair,
  Film,
  Layers,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import {
  COLOR_PALETTES,
  LASER_COLOR_BANKS,
  createDefaultCalibration,
  isCalibratableType,
  type BlockType,
  type ConsoleState,
  type CueSnapshot,
  type DmxGroupId,
  type FixtureCalibration,
  type LedMediaState,
  type LedWallConfig,
  type VoxelBlock,
} from '../types/stage';
import { resolveEffectiveCalibration } from '../stage/calibration';

interface FxRigSetupOverlayProps {
  blocks: VoxelBlock[];
  selectedFxBlockId: string | null;
  selectedFxModelType: BlockType;
  consoleState: ConsoleState;
  ledConfig: LedWallConfig;
  ledMediaState: LedMediaState;
  onSelectFxBlock: (id: string | null) => void;
  onSelectFxModelType: (type: BlockType) => void;
  onUpdateBlockCalibration: (blockId: string, patch: Partial<FixtureCalibration>) => void;
  onUpdateModelCalibration: (type: BlockType, patch: Partial<FixtureCalibration>) => void;
  onChangeConsole: (patch: Partial<ConsoleState>) => void;
  onChangeLedConfig: (patch: Partial<LedWallConfig>) => void;
  onUploadLedMedia: (file: File) => void;
  onSaveCue: (slotId: number, name: string) => void;
  onLoadCue: (cue: CueSnapshot) => void;
  onClearCue: (slotId: number) => void;
}

const DMX_CHANNELS: Array<{
  id: DmxGroupId;
  label: string;
  dotClass: string;
  activeClass: string;
}> = [
  {
    id: 'A',
    label: 'CH A',
    dotClass: 'bg-cyan-400',
    activeClass: 'bg-cyan-500/30 border-cyan-300 text-cyan-100 shadow-[0_0_10px_rgba(34,211,238,0.28)]',
  },
  {
    id: 'B',
    label: 'CH B',
    dotClass: 'bg-amber-400',
    activeClass: 'bg-amber-500/30 border-amber-300 text-amber-100 shadow-[0_0_10px_rgba(251,191,36,0.28)]',
  },
  {
    id: 'C',
    label: 'CH C',
    dotClass: 'bg-emerald-400',
    activeClass: 'bg-emerald-500/30 border-emerald-300 text-emerald-100 shadow-[0_0_10px_rgba(52,211,153,0.28)]',
  },
  {
    id: 'D',
    label: 'CH D',
    dotClass: 'bg-fuchsia-400',
    activeClass: 'bg-fuchsia-500/30 border-fuchsia-300 text-fuchsia-100 shadow-[0_0_10px_rgba(232,121,249,0.28)]',
  },
];

const FRIENDLY_GEAR_LABELS: Partial<Record<BlockType, string>> = {
  kvant_spectrum: 'Lasers (Spectrum)',
  beambar_10r: 'BeamBars',
  ivl_photon: 'IVL Curtains',
  kvant_architect: 'Sky Lasers',
  kvant_logolas: 'KVANT LogoLas',
  tarm_20: 'tarm 20 Lasers',
  pl_10000: 'PL-10000 Lasers',
  skywriter_m20: 'Skywriter Lasers',
  scorpion_dual: 'Scorpion Dual',
  ds_1000rgb: 'DS-1000 Lasers',
  beam_mover: 'Moving Heads',
  wash_mover: 'Wash Lights',
  blinder: 'Blinders',
  led_wall: 'LED Video Wall',
};

export const FxRigSetupOverlay: React.FC<FxRigSetupOverlayProps> = ({
  blocks,
  selectedFxBlockId,
  selectedFxModelType,
  consoleState,
  ledConfig,
  ledMediaState,
  onSelectFxBlock,
  onSelectFxModelType,
  onUpdateBlockCalibration,
  onUpdateModelCalibration,
  onChangeConsole,
  onChangeLedConfig,
  onUploadLedMedia,
  onSaveCue,
  onLoadCue,
  onClearCue,
}) => {
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [activeCueSlot, setActiveCueSlot] = useState<number>(1);
  const [cueNameDraft, setCueNameDraft] = useState<string>('Cue 1');

  const calibratableBlocks = useMemo(
    () => blocks.filter((b) => isCalibratableType(b.type)),
    [blocks]
  );

  const placedGear = useMemo(() => {
    const counts = new Map<BlockType, number>();
    for (const b of calibratableBlocks) {
      counts.set(b.type, (counts.get(b.type) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([type, count]) => ({
      type,
      count,
      label: FRIENDLY_GEAR_LABELS[type] ?? type,
    }));
  }, [calibratableBlocks]);

  const selectedBlock = useMemo(
    () => calibratableBlocks.find((b) => b.id === selectedFxBlockId) ?? null,
    [calibratableBlocks, selectedFxBlockId]
  );

  const activeGearType: BlockType = useMemo(() => {
    if (selectedBlock) return selectedBlock.type;
    if (placedGear.some((g) => g.type === selectedFxModelType)) {
      return selectedFxModelType;
    }
    if (placedGear.length > 0) {
      return placedGear[0].type;
    }
    return selectedFxModelType;
  }, [selectedBlock, placedGear, selectedFxModelType]);

  const activeCal: FixtureCalibration = useMemo(() => {
    if (selectedBlock) {
      return resolveEffectiveCalibration(selectedBlock, consoleState);
    }
    const base = createDefaultCalibration(activeGearType);
    const modelPatch = consoleState.modelCalibrations?.[activeGearType];
    return {
      ...base,
      ...(modelPatch ?? {}),
    };
  }, [selectedBlock, activeGearType, consoleState]);

  const updateCal = (patch: Partial<FixtureCalibration>) => {
    if (selectedBlock) {
      onUpdateBlockCalibration(selectedBlock.id, patch);
    } else {
      onUpdateModelCalibration(activeGearType, patch);
    }
  };

  const handleResetAim = () => {
    updateCal({
      panOffset: 0,
      tiltOffset: 0,
      beamThickness: 1.0,
    });
  };

  const handleMediaChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadLedMedia(file);
    e.target.value = '';
  };

  const selectedCue = consoleState.savedCues.find((c) => c.id === activeCueSlot);
  const isVideoPlaying = ledConfig.videoPlaying ?? true;
  const activeGearLabel = FRIENDLY_GEAR_LABELS[activeGearType] ?? activeGearType;

  return (
    <>
      <input
        ref={mediaInputRef}
        type="file"
        accept="video/*,image/*"
        onChange={handleMediaChange}
        className="hidden"
      />

      {/* Slim Translucent Top-Left Status Badge (keeps 3D stage clear) */}
      <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 max-w-[calc(100vw-20px)] sm:max-w-md pointer-events-auto">
        <div className="px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-md border border-violet-400/30 shadow-lg flex items-center gap-2 text-[11px] text-slate-200">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] shrink-0" />
          <span className="font-semibold text-emerald-200 whitespace-nowrap">
            Live Preview ON
          </span>
          <span className="text-slate-400">·</span>
          <span className="truncate text-slate-200">
            {selectedBlock
              ? `1x ${activeGearLabel}`
              : calibratableBlocks.length > 0
              ? `${activeGearLabel} (CH ${activeCal.dmxGroup})`
              : 'Tap gear in 3D or build first'}
          </span>
          {selectedBlock && (
            <button
              type="button"
              onClick={() => onSelectFxBlock(null)}
              className="px-1.5 py-0.5 rounded bg-white/12 hover:bg-white/22 text-[10px] font-semibold text-violet-200 cursor-pointer whitespace-nowrap"
            >
              All {activeGearLabel}
            </button>
          )}
        </div>
      </div>

      {/* Single Translucent Compact Drawer: Bottom on Mobile (<=38dvh), Side on Desktop */}
      <aside
        aria-label="FX Setup Drawer"
        className={`fixed z-20 transition-all duration-200 bg-black/65 backdrop-blur-md border border-violet-400/30 rounded-xl shadow-2xl flex flex-col overflow-hidden ${
          panelCollapsed
            ? 'bottom-2 right-2 md:top-16 md:bottom-auto md:right-3 w-auto'
            : 'bottom-2 left-2 right-2 max-h-[38dvh] md:top-16 md:bottom-auto md:left-auto md:right-3 md:w-[308px] md:max-h-[calc(100dvh-76px)]'
        }`}
      >
        {/* Header */}
        <div className="px-3 py-1.5 border-b border-white/10 bg-black/40 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sliders className="w-3.5 h-3.5 text-violet-300 shrink-0" />
            <span className="font-display text-[11px] font-bold tracking-wider text-white uppercase truncate">
              {panelCollapsed ? 'FX Setup' : '2. FX Setup · Live Stage'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPanelCollapsed((v) => !v)}
            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-slate-200 cursor-pointer flex items-center gap-1 shrink-0"
          >
            <ChevronDown
              className={`w-3 h-3 transition-transform ${panelCollapsed ? 'rotate-180' : ''}`}
            />
            <span>{panelCollapsed ? 'Open' : 'Hide'}</span>
          </button>
        </div>

        {!panelCollapsed && (
          <div className="p-2.5 overflow-y-auto console-scroll flex flex-col gap-2.5">
            {/* 1. Select Gear */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                  1. Select Gear
                </span>
                <span className="text-[9.5px] text-slate-400">
                  {selectedBlock ? 'Pinned 1 unit' : 'Tap 3D unit or group'}
                </span>
              </div>

              {placedGear.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {placedGear.map((g) => {
                    const active = !selectedBlock && activeGearType === g.type;
                    return (
                      <button
                        key={g.type}
                        type="button"
                        onClick={() => {
                          onSelectFxBlock(null);
                          onSelectFxModelType(g.type);
                        }}
                        className={`px-2 py-1 rounded-md border text-[10px] font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-violet-500/35 border-violet-300 text-white'
                            : 'bg-white/6 border-white/12 text-slate-300 hover:bg-white/14'
                        }`}
                      >
                        {g.label} <span className="text-slate-400">({g.count})</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[11px] text-slate-400 py-0.5">
                  Place lights, lasers, or an LED wall in 1. Builder to adjust them live here.
                </div>
              )}
            </div>

            {/* 2. Assign Channel (CH A - CH D) */}
            <div className="flex flex-col gap-1 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-violet-300 flex items-center gap-1">
                  <Layers className="w-3 h-3" />
                  2. Assign Channel
                </span>
                <span className="text-[9.5px] text-slate-300">
                  Highlighted in 3D
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {DMX_CHANNELS.map((ch) => {
                  const active = activeCal.dmxGroup === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => updateCal({ dmxGroup: ch.id })}
                      className={`py-1.5 rounded-md border text-[11px] font-display font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        active
                          ? ch.activeClass
                          : 'bg-white/5 border-white/12 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${ch.dotClass}`} />
                      <span>{ch.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Aim & Beam Size */}
            <div className="flex flex-col gap-1.5 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1">
                  <Crosshair className="w-3 h-3" />
                  3. Aim &amp; Beam Size
                </span>
                <button
                  type="button"
                  onClick={handleResetAim}
                  className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>🎯 Reset Aim</span>
                </button>
              </div>

              <label className="flex flex-col gap-0.5">
                <div className="flex justify-between text-[10.5px] text-slate-200">
                  <span>Horizontal Aim (Pan)</span>
                  <span className="font-mono-tabular text-cyan-300">
                    {Math.round(activeCal.panOffset * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={activeCal.panOffset}
                  onChange={(e) => updateCal({ panOffset: parseFloat(e.target.value) })}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <div className="flex justify-between text-[10.5px] text-slate-200">
                  <span>Vertical Height (Tilt)</span>
                  <span className="font-mono-tabular text-cyan-300">
                    {Math.round(activeCal.tiltOffset * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={activeCal.tiltOffset}
                  onChange={(e) => updateCal({ tiltOffset: parseFloat(e.target.value) })}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <div className="flex justify-between text-[10.5px] text-slate-200">
                  <span>Beam Thickness</span>
                  <span className="font-mono-tabular text-amber-300">
                    {activeCal.beamThickness.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.2}
                  step={0.05}
                  value={activeCal.beamThickness}
                  onChange={(e) => updateCal({ beamThickness: parseFloat(e.target.value) })}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </label>
            </div>

            {/* Contextual Media Box: LED Video Wall */}
            {activeGearType === 'led_wall' && (
              <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                  <Monitor className="w-3 h-3" />
                  LED Video Wall Media
                </span>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => mediaInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-md bg-indigo-500/85 hover:bg-indigo-500 text-white text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>🎬 Upload Video (MP4)</span>
                  </button>

                  {ledMediaState.kind === 'video' && (
                    <button
                      type="button"
                      onClick={() => onChangeLedConfig({ videoPlaying: !isVideoPlaying })}
                      className="px-2 py-1.5 rounded-md bg-white/12 hover:bg-white/22 text-emerald-300 text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      {isVideoPlaying ? (
                        <Pause className="w-3 h-3" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                      <span>{isVideoPlaying ? 'Pause' : 'Play'}</span>
                    </button>
                  )}

                  {ledMediaState.kind !== 'none' && (
                    <button
                      type="button"
                      onClick={() => onChangeLedConfig({ useMedia: !ledConfig.useMedia })}
                      className={`px-2 py-1.5 rounded-md border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                        ledConfig.useMedia
                          ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                          : 'bg-white/8 border-white/15 text-slate-300'
                      }`}
                    >
                      <Film className="w-3 h-3" />
                      <span>{ledConfig.useMedia ? 'Video ON' : 'VJ Shader'}</span>
                    </button>
                  )}
                </div>

                <label className="flex flex-col gap-0.5">
                  <div className="flex justify-between text-[10.5px] text-slate-200">
                    <span>Screen Brightness</span>
                    <span className="font-mono-tabular text-emerald-300">
                      {Math.round((consoleState.ledBrightness ?? 1.0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={2.0}
                    step={0.05}
                    value={consoleState.ledBrightness ?? 1.0}
                    onChange={(e) =>
                      onChangeConsole({ ledBrightness: parseFloat(e.target.value) })
                    }
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </label>
              </div>
            )}

            {/* Contextual Text Box: KVANT LogoLas */}
            {activeGearType === 'kvant_logolas' && (
              <div className="flex flex-col gap-1.5 pt-2 border-t border-white/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                  <Type className="w-3 h-3" />
                  ✍️ Laser Text
                </span>
                <input
                  type="text"
                  maxLength={18}
                  value={consoleState.logoLasText}
                  onChange={(e) => onChangeConsole({ logoLasText: e.target.value })}
                  placeholder="BEYOND3D"
                  aria-label="Laser Text"
                  className="h-8 px-2.5 rounded-md bg-black/70 border border-amber-400/40 text-xs font-display font-bold tracking-wider text-white outline-none focus:border-amber-400"
                />
              </div>
            )}

            {/* Compact Scene Cues (Cue 1–8) synced with 3. LIVE & Stage Display */}
            <div className="flex flex-col gap-1.5 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-violet-300 flex items-center gap-1 shrink-0">
                  <Sparkles className="w-3 h-3" />
                  Scene Cues
                </span>
                <div className="flex items-center gap-1 min-w-0">
                  <input
                    type="text"
                    maxLength={16}
                    value={cueNameDraft}
                    onChange={(e) => setCueNameDraft(e.target.value)}
                    placeholder={`Cue ${activeCueSlot}`}
                    aria-label="Scene cue name"
                    className="w-24 h-6 px-1.5 rounded bg-black/60 border border-white/15 text-[10.5px] text-white outline-none focus:border-violet-400"
                  />
                  <button
                    type="button"
                    onClick={() => onSaveCue(activeCueSlot, cueNameDraft)}
                    className="h-6 px-2 rounded bg-violet-500 hover:bg-violet-400 text-white text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Save className="w-2.5 h-2.5" />
                    <span>Save {activeCueSlot}</span>
                  </button>
                  {selectedCue?.occupied && (
                    <button
                      type="button"
                      onClick={() => onClearCue(activeCueSlot)}
                      title={`Clear Cue ${activeCueSlot}`}
                      className="h-6 px-1.5 rounded bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 cursor-pointer flex items-center"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {consoleState.savedCues.map((cue) => {
                  const isSelected = activeCueSlot === cue.id;
                  const isActiveLook = consoleState.activeCueId === cue.id && cue.occupied;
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
                        setActiveCueSlot(cue.id);
                        setCueNameDraft(cue.name || `Cue ${cue.id}`);
                        if (cue.occupied) {
                          onLoadCue(cue);
                        }
                      }}
                      className={`min-h-[30px] px-1.5 py-1 rounded border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-violet-500/30 border-violet-300 text-white'
                          : cue.occupied
                          ? 'bg-white/8 border-white/15 text-slate-200 hover:border-white/35'
                          : 'bg-black/35 border-white/8 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      <div className="w-full flex items-center justify-between gap-1">
                        <span
                          className="w-3.5 h-[2.5px] rounded-full"
                          style={{
                            background: cue.occupied ? swatch : 'rgba(255,255,255,0.14)',
                          }}
                        />
                        {isActiveLook && <Check className="w-2.5 h-2.5 text-emerald-300" />}
                      </div>
                      <span className="text-[9.5px] font-semibold leading-tight truncate w-full">
                        {cue.occupied ? cue.name : `Cue ${cue.id}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </aside>
    </>
  );
};
