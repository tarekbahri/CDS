export type AppMode = 'builder' | 'fx_setup' | 'console';

export type DmxGroupId = 'A' | 'B' | 'C' | 'D';

export type ActiveDmxGroups = Record<DmxGroupId, boolean>;

export interface FixtureCalibration {
  dmxGroup: DmxGroupId;
  panOffset: number; // -1..+1 Base Home Aim Pan Offset
  tiltOffset: number; // -1..+1 Base Home Aim Tilt Offset
  beamThickness: number; // 0.4..2.2 Beam Divergence / Thickness
  scanSafetyMinTilt: number; // -0.6..0.45 Safety Zone lower pitch limit
  scanSafetyMaxPan: number; // 0.2..1.0 Safety Zone max horizontal scan width
  ledBrightness: number; // 0.2..2.0 LED wall brightness calibration
  ivlCurtainTilt: number; // -0.8..0.8 IVL Photon curtain angle offset
}

export type ProLaserModelId =
  | 'ivl_photon'
  | 'kvant_architect'
  | 'kvant_spectrum'
  | 'tarm_20'
  | 'kvant_logolas'
  | 'pl_10000'
  | 'skywriter_m20'
  | 'beambar_10r'
  | 'scorpion_dual'
  | 'ds_1000rgb';

export type TrussSubType =
  | 'truss_vertical'
  | 'truss_horizontal'
  | 'truss_corner'
  | 'truss_arch'
  | 'truss_gable'
  | 'truss_flybar';

export type TrussSpanLength = 1 | 2 | 4;

export interface TrussConfig {
  subType: TrussSubType;
  spanLength: TrussSpanLength;
  whiteCanopy: boolean;
}

export type BlockType =
  // Stage & LED
  | 'stage_block'
  | 'led_wall'
  // Rigging (6 Open-Frame Box Truss Types + Hoist/Roof)
  | TrussSubType
  | 'chain_hoist'
  | 'stage_roof'
  // Pro Audio
  | 'line_array'
  | 'subwoofer'
  | 'monitor_wedge'
  | 'dj_deck'
  // Pro Laser Hardware Lineup
  | ProLaserModelId
  // Pro Lighting & FX
  | 'beam_mover'
  | 'wash_mover'
  | 'blinder'
  | 'cryo_jet'
  | 'spark_fountain'
  | 'flame_jet'
  | 'haze_machine'
  // Crowd & Barriers
  | 'mojo_barrier'
  | 'crowd_small'
  | 'crowd_row'
  | 'crowd_large'
  | 'foh_booth';

export type BuilderCategory =
  | 'Stage & LED'
  | 'Rigging'
  | 'Pro Audio'
  | 'Pro Lasers'
  | 'Lighting & FX'
  | 'Crowd & Barriers';

export const TRUSS_TYPES: TrussSubType[] = [
  'truss_vertical',
  'truss_horizontal',
  'truss_corner',
  'truss_arch',
  'truss_gable',
  'truss_flybar',
];

const TRUSS_SET = new Set<string>(TRUSS_TYPES);

export function isTrussType(type: string): type is TrussSubType {
  return TRUSS_SET.has(type);
}

export interface TrussSubMenuOption {
  type: TrussSubType;
  label: string;
  shortLabel: string;
  description: string;
}

export const TRUSS_SUBMENU_ITEMS: TrussSubMenuOption[] = [
  {
    type: 'truss_vertical',
    label: 'Vertical Tower Pillar',
    shortLabel: 'Tower Pillar',
    description: '4-chord tower with steel baseplate & outriggers',
  },
  {
    type: 'truss_horizontal',
    label: 'Horizontal Span Beam',
    shortLabel: 'Span Beam',
    description: 'Open-frame horizontal span (1x, 2x, 4x lengths)',
  },
  {
    type: 'truss_corner',
    label: '6-Way Corner Junction Cube',
    shortLabel: '6-Way Cube',
    description: 'Open-frame 6-way coupler junction block',
  },
  {
    type: 'truss_arch',
    label: 'Curved Circular Arch',
    shortLabel: 'Arch / Goal',
    description: 'Curved goalpost truss for DJ booths & stage fronts',
  },
  {
    type: 'truss_gable',
    label: 'Pitched Gable Roof Truss',
    shortLabel: 'Gable Roof',
    description: 'Peaked festival roof truss with white canopy option',
  },
  {
    type: 'truss_flybar',
    label: 'Speaker Fly-Bar / PA Wing',
    shortLabel: 'PA Fly-Bar',
    description: 'Side extension outrigger arm for Line Arrays',
  },
];

export type StageShape = 'cube' | 'wedge' | 'ramp' | 'cylinder' | 'triangle';
export type StageWidthScale = 1 | 2 | 4;
export type StageHeightScale = 0.5 | 1 | 2;

export interface StageBlockConfig {
  shape: StageShape;
  scaleW: StageWidthScale;
  scaleH: StageHeightScale;
}

export interface LedWallConfig {
  width: number;  // 1..12m
  height: number; // 1..8m
  useMedia: boolean;
  videoPlaying?: boolean;
}

export interface LedMediaState {
  kind: 'none' | 'video' | 'image';
  name: string;
  useMedia: boolean;
  error: string | null;
}

export interface CatalogItem {
  type: BlockType;
  label: string;
  shortLabel: string;
  category: BuilderCategory;
  description: string;
}

export const PRO_LASER_MODELS: ProLaserModelId[] = [
  'ivl_photon',
  'kvant_architect',
  'kvant_spectrum',
  'tarm_20',
  'kvant_logolas',
  'pl_10000',
  'skywriter_m20',
  'beambar_10r',
  'scorpion_dual',
  'ds_1000rgb',
];

export const PRO_LASER_SET = new Set<string>(PRO_LASER_MODELS);

export function isProLaserType(type: string): type is ProLaserModelId {
  return PRO_LASER_SET.has(type);
}

export type CrowdBlockType = 'crowd_small' | 'crowd_row' | 'crowd_large';

const CROWD_SET = new Set<string>(['crowd_small', 'crowd_row', 'crowd_large']);
const CROWD_BARRIER_SET = new Set<string>([
  'mojo_barrier',
  'crowd_small',
  'crowd_row',
  'crowd_large',
  'foh_booth',
]);

export function isCrowdBlockType(type: string): type is CrowdBlockType {
  return CROWD_SET.has(type);
}

export function isBarrierBlockType(type: string): type is 'mojo_barrier' {
  return type === 'mojo_barrier';
}

export function isCrowdOrBarrierType(type: string): boolean {
  return CROWD_BARRIER_SET.has(type);
}

export function isCalibratableType(type: BlockType): boolean {
  return (
    isProLaserType(type) ||
    type === 'beam_mover' ||
    type === 'wash_mover' ||
    type === 'led_wall' ||
    type === 'blinder'
  );
}

const BASE_MOUNTED_RIG_SET = new Set<string>([
  'beam_mover',
  'wash_mover',
  'kvant_architect',
  'cryo_jet',
  'spark_fountain',
  'flame_jet',
  'haze_machine',
]);

const FRONT_FACING_RIG_SET = new Set<string>([
  'ivl_photon',
  'kvant_spectrum',
  'tarm_20',
  'kvant_logolas',
  'pl_10000',
  'skywriter_m20',
  'beambar_10r',
  'scorpion_dual',
  'ds_1000rgb',
  'blinder',
]);

const UPRIGHT_AUDIO_RIG_SET = new Set<string>([
  'line_array',
  'subwoofer',
  'monitor_wedge',
  'chain_hoist',
]);

export function isSurfaceRiggableType(type: BlockType): boolean {
  return (
    BASE_MOUNTED_RIG_SET.has(type) ||
    FRONT_FACING_RIG_SET.has(type) ||
    UPRIGHT_AUDIO_RIG_SET.has(type)
  );
}

export function isBaseMountedRigType(type: BlockType): boolean {
  return BASE_MOUNTED_RIG_SET.has(type);
}

export function isUprightAudioRigType(type: BlockType): boolean {
  return UPRIGHT_AUDIO_RIG_SET.has(type);
}

export function getDefaultDmxGroup(type: BlockType): DmxGroupId {
  if (isProLaserType(type)) return 'A';
  if (type === 'beam_mover' || type === 'wash_mover') return 'B';
  if (type === 'led_wall') return 'C';
  return 'D';
}

export function createDefaultCalibration(type: BlockType): FixtureCalibration {
  return {
    dmxGroup: getDefaultDmxGroup(type),
    panOffset: 0,
    tiltOffset: 0,
    beamThickness: 1.0,
    scanSafetyMinTilt: -0.45,
    scanSafetyMaxPan: 1.0,
    ledBrightness: 1.0,
    ivlCurtainTilt: 0,
  };
}

export const CATALOG_ITEMS: CatalogItem[] = [
  // Stage & LED
  {
    type: 'stage_block',
    label: 'Stage Deck / Block',
    shortLabel: 'Stage',
    category: 'Stage & LED',
    description: 'Customizable stage shape (Cube, Wedge, Ramp, Cylinder, Triangle)',
  },
  {
    type: 'led_wall',
    label: 'LED Video Wall',
    shortLabel: 'LED Wall',
    category: 'Stage & LED',
    description: 'Resizable LED screen with VJ visuals or MP4/Image upload',
  },
  // Rigging (Unified Truss Sub-Menu Entry + Chain Hoist)
  {
    type: 'truss_vertical',
    label: 'Aluminum Box Truss',
    shortLabel: 'Truss',
    category: 'Rigging',
    description: 'Select from 6 open-frame silver aluminum box-truss types',
  },
  {
    type: 'chain_hoist',
    label: 'Chain Hoist Motor',
    shortLabel: 'Hoist',
    category: 'Rigging',
    description: '1-ton motorized rigging hoist with steel load chain',
  },
  // Pro Audio
  {
    type: 'line_array',
    label: 'Line Array Hang',
    shortLabel: 'Line Array',
    category: 'Pro Audio',
    description: 'Curved J-array concert PA cluster with rigging bumper',
  },
  {
    type: 'subwoofer',
    label: 'Dual 18" Subwoofer',
    shortLabel: 'Dual 18"',
    category: 'Pro Audio',
    description: 'Touring dual 18-inch bass cabinet with excursion',
  },
  {
    type: 'monitor_wedge',
    label: 'Stage Monitor Wedge',
    shortLabel: 'Wedge',
    category: 'Pro Audio',
    description: 'Angled performer floor monitor wedge',
  },
  {
    type: 'dj_deck',
    label: 'Pro DJ Booth',
    shortLabel: 'DJ Booth',
    category: 'Pro Audio',
    description: 'Dual CDJs + 4-channel club mixer console',
  },
  // Pro Laser Hardware Lineup (10 Real-World Models)
  {
    type: 'ivl_photon',
    label: 'Minuit Une IVL Photon',
    shortLabel: 'IVL Photon',
    category: 'Pro Lasers',
    description: 'Circular futuristic housing projecting 3D volumetric light curtains & geometric sheets',
  },
  {
    type: 'kvant_architect',
    label: 'KVANT Architect W500B',
    shortLabel: 'Architect',
    category: 'Pro Lasers',
    description: 'Massive sky laser projecting ultra-thick vertical columns',
  },
  {
    type: 'kvant_spectrum',
    label: 'KVANT Spectrum 33',
    shortLabel: 'Spectrum 33',
    category: 'Pro Lasers',
    description: 'Stadium-grade RGB laser with razor-sharp long-throw beams',
  },
  {
    type: 'tarm_20',
    label: 'Laserworld tarm 20',
    shortLabel: 'tarm 20',
    category: 'Pro Lasers',
    description: 'High-speed graphics laser projecting crisp 3D wireframes',
  },
  {
    type: 'kvant_logolas',
    label: 'KVANT LogoLas 24',
    shortLabel: 'LogoLas 24',
    category: 'Pro Lasers',
    description: 'Architectural projector casting glowing custom text/logos',
  },
  {
    type: 'pl_10000',
    label: 'Laserworld PL-10.000RGB MK3',
    shortLabel: 'PL-10000',
    category: 'Pro Lasers',
    description: 'Festival laser for wide-angle liquid cones & beam fountains',
  },
  {
    type: 'skywriter_m20',
    label: 'X-Laser Skywriter HPX M-20',
    shortLabel: 'Skywriter',
    category: 'Pro Lasers',
    description: 'Audience scanning laser sweeping soft wide diffused sheets',
  },
  {
    type: 'beambar_10r',
    label: 'Laserworld BeamBar 10R-638',
    shortLabel: 'BeamBar 10',
    category: 'Pro Lasers',
    description: '10-aperture 638nm red bar creating a wall of parallel beams',
  },
  {
    type: 'scorpion_dual',
    label: 'Chauvet DJ Scorpion Dual RGB',
    shortLabel: 'Scorpion Dual',
    category: 'Pro Lasers',
    description: 'Dual-aperture laser shooting crisscrossing RGB patterns',
  },
  {
    type: 'ds_1000rgb',
    label: 'Laserworld DS-1000RGB MK4',
    shortLabel: 'DS-1000',
    category: 'Pro Lasers',
    description: 'Compact diode laser for tight truss angles & sharp beams',
  },
  // Pro Lighting & FX
  {
    type: 'beam_mover',
    label: 'Beam Moving Head',
    shortLabel: 'Beam MH',
    category: 'Lighting & FX',
    description: 'Sharp narrow aerial volumetric beam fixture',
  },
  {
    type: 'wash_mover',
    label: 'Wash Moving Head',
    shortLabel: 'Wash MH',
    category: 'Lighting & FX',
    description: 'Wide-angle soft LED stage wash mover',
  },
  {
    type: 'blinder',
    label: 'Audience Blinder',
    shortLabel: 'Blinder',
    category: 'Lighting & FX',
    description: '4-cell warm tungsten crowd blinder array',
  },
  {
    type: 'cryo_jet',
    label: 'CO2 Cryo Jet',
    shortLabel: 'Cryo Jet',
    category: 'Lighting & FX',
    description: 'Pressurized cryogenic plume cannon',
  },
  {
    type: 'spark_fountain',
    label: 'Cold Spark Fountain',
    shortLabel: 'Sparks',
    category: 'Lighting & FX',
    description: 'Upward golden cold-spark pyrotechnic unit',
  },
  {
    type: 'flame_jet',
    label: 'Stage Flame Thrower',
    shortLabel: 'Flame Jet',
    category: 'Lighting & FX',
    description: 'DMX fire projector shooting tall volumetric orange/gold flame plumes',
  },
  {
    type: 'haze_machine',
    label: 'Haze Machine',
    shortLabel: 'Haze',
    category: 'Lighting & FX',
    description: 'Touring atmospheric haze generator',
  },
  // Crowd & Barriers
  {
    type: 'mojo_barrier',
    label: 'Mojo Aluminum Crowd Barrier',
    shortLabel: 'Barrier',
    category: 'Crowd & Barriers',
    description: 'Folding aluminum front-of-stage barricade with slanted kick-plate & end-to-end snap',
  },
  {
    type: 'crowd_small',
    label: 'Small Crowd Cluster',
    shortLabel: 'Crowd S',
    category: 'Crowd & Barriers',
    description: 'Compact group of 7 stylized light-reactive concertgoers',
  },
  {
    type: 'crowd_row',
    label: 'Front-Row Crowd Line',
    shortLabel: 'Crowd Row',
    category: 'Crowd & Barriers',
    description: 'Front-row concert line (14 fans) sized to pack behind Mojo barricades',
  },
  {
    type: 'crowd_large',
    label: 'Festival Crowd Patch',
    shortLabel: 'Crowd XL',
    category: 'Crowd & Barriers',
    description: 'Dense festival crowd block (32 fans) with subtle sway & rim-light response',
  },
  {
    type: 'foh_booth',
    label: 'FOH Mixing & Lighting Booth',
    shortLabel: 'FOH Booth',
    category: 'Crowd & Barriers',
    description: 'Elevated front-of-house truss canopy riser with dual lighting & audio desks',
  },
];

export interface VoxelBlock {
  id: string;
  type: BlockType;
  gx: number;
  gy: number;
  gz: number;
  rotY: number;
  rotX?: number;
  rotZ?: number;
  shape?: StageShape;
  scaleW?: StageWidthScale;
  scaleH?: StageHeightScale;
  ledW?: number;
  ledH?: number;
  trussLen?: TrussSpanLength;
  whiteCanopy?: boolean;
  calibration?: Partial<FixtureCalibration>;
}

export type PitchFlipMode = 'upright' | 'flip_180' | 'tilt_down' | 'tilt_up';

export function getPitchFlipAngles(mode: PitchFlipMode): {
  rotX: number;
  rotZ: number;
  shortLabel: string;
  title: string;
} {
  switch (mode) {
    case 'flip_180':
      return {
        rotX: 0,
        rotZ: Math.PI,
        shortLabel: '180°',
        title: 'Flipped 180° Upside-Down (Under-Hung Truss Rigging)',
      };
    case 'tilt_down':
      return {
        rotX: Math.PI / 4,
        rotZ: 0,
        shortLabel: '+45°',
        title: 'Tilted +45° Forward / Downward',
      };
    case 'tilt_up':
      return {
        rotX: -Math.PI / 4,
        rotZ: 0,
        shortLabel: '-45°',
        title: 'Tilted -45° Upward',
      };
    default:
      return {
        rotX: 0,
        rotZ: 0,
        shortLabel: '0°',
        title: 'Upright (0°) — Click to flip 180° or tilt ±45°',
      };
  }
}

export type LaserPattern =
  | 'fan'
  | 'x_beams'
  | 'tunnel'
  | 'liquid_sky'
  | 'grid_3d'
  | 'parallel_curtain'
  | 'ivl_curtain'
  | 'cone'
  | 'logo_text'
  | 'double_helix'
  | 'prism_starburst'
  | 'sine_wave_sheet'
  | 'sky_pillars'
  | 'cross_matrix'
  | 'kaleidoscope'
  | 'wave'
  | 'matrix'
  | 'spiral'
  | 'prism_split'
  | 'horizon_sweep'
  | 'blackout';

export type MovementPreset =
  | 'sweep'
  | 'circle'
  | 'tilt_wave'
  | 'strobe_blast'
  | 'center_focus';

export type ColorPaletteId =
  | 'green_532'
  | 'blue_450'
  | 'red_638'
  | 'cyan'
  | 'gold'
  | 'purple'
  | 'white'
  | 'green'
  | 'red'
  | 'rainbow'
  | 'custom';

export type LaserColorBankId =
  | 'toxic_green'
  | 'crimson_red'
  | 'royal_blue'
  | 'cyber_cyan'
  | 'uv_purple'
  | 'gold'
  | 'white'
  | 'rainbow';

export type BeamLightColorBankId =
  | 'pure_white'
  | 'warm_tungsten'
  | 'ice_blue'
  | 'deep_red'
  | 'electric_purple'
  | 'amber'
  | 'cyan'
  | 'color_chase';

export type LedWallColorBankId =
  | 'original'
  | 'cyber_cyan'
  | 'crimson_red'
  | 'toxic_green'
  | 'electric_purple'
  | 'pure_white'
  | 'gold'
  | 'rgb_spectrum';

export type CameraPresetId = 'front' | 'top' | 'dj' | 'crowd' | 'rail';

export type FixtureGroupKey =
  | 'allLasers'
  | 'ivlCurtains'
  | 'skyLasers'
  | 'beamBars'
  | 'movingHeads'
  | 'ledWall';

export type ActiveFixtureGroups = Record<FixtureGroupKey, boolean>;

export interface LaserGroupOverride {
  enabled: boolean;
  colorPalette: ColorPaletteId | 'inherit';
  customColor: string;
  pattern: LaserPattern | 'inherit';
}

export interface CueSnapshot {
  id: number; // 1..8
  name: string;
  occupied: boolean;
  laserPattern: LaserPattern;
  colorPalette: ColorPaletteId;
  laserColorPalette?: LaserColorBankId;
  laserDualSplit?: boolean;
  lightColorPalette?: BeamLightColorBankId;
  ledColorPalette?: LedWallColorBankId;
  customColor: string;
  secondaryCustomColor: string;
  dualColorSplit: boolean;
  masterDimmer: number;
  manualTiltHeight: number;
  beamSpread?: number;
  patternRotate?: number;
  movementSpeed: number;
  hazeDensity: number;
  bloomStrength: number;
  beamZoom: number;
  ivlCurtainTilt: number;
  moverPanOffset: number;
  moverTiltOffset: number;
  manualTiltHold: boolean;
  verticalSweep: boolean;
  horizontalPanScan: boolean;
  beamTwist: boolean;
  prismGobo: boolean;
  chopShutter: boolean;
  logoLasText: string;
  activeGroups: ActiveFixtureGroups;
  dmxGroups: ActiveDmxGroups;
}

export interface ConsoleState {
  masterPower: boolean;
  activeGroups: ActiveFixtureGroups;
  dmxGroups: ActiveDmxGroups;
  laserPattern: LaserPattern;
  movementPreset: MovementPreset;
  // 6 Pro Vertical DMX Faders (0..1)
  masterDimmer: number;
  manualTiltHeight: number;
  beamSpread: number;
  patternRotate: number;
  movementSpeed: number;
  hazeDensity: number;
  // Precision Rotary Dials & Optics
  bpm: number;
  bloomStrength: number;
  beamZoom: number;
  ivlCurtainTilt: number;
  ledBrightness: number;
  // Legacy / Compatibility Unified Color Fields
  colorPalette: ColorPaletteId;
  customColor: string;
  secondaryCustomColor: string;
  dualColorSplit: boolean;
  rainbowSpeed: number;
  // Independent Multi-Channel Color Banks (Lasers vs. Stage Lights/Beams vs. LED Wall)
  laserColorPalette: LaserColorBankId;
  laserDualSplit: boolean;
  lightColorPalette: BeamLightColorBankId;
  ledColorPalette: LedWallColorBankId;
  // Logo / Per-model overrides & FX Rig Calibration
  logoLasText: string;
  laserGroups: Partial<Record<ProLaserModelId, LaserGroupOverride>>;
  modelCalibrations: Partial<Record<BlockType, Partial<FixtureCalibration>>>;
  savedCues: CueSnapshot[];
  activeCueId: number | null;
  // 2D XY Pan / Tilt Touch Pad
  moverPanOffset: number;
  moverTiltOffset: number;
  // Motion & Optics Toggles
  manualTiltHold: boolean;
  verticalSweep: boolean;
  horizontalPanScan: boolean;
  beamTwist: boolean;
  prismGobo: boolean;
  chopShutter: boolean;
  cinemaOrbit: boolean;
  // Instant Momentary Flash Keys (Hold-to-Fire & Triggers)
  laserOverdriveHold: boolean;
  manualBlinderHold: boolean;
  manualStrobeHold: boolean;
  cryoBurst: boolean;
  sparksBurst: boolean;
  flamesBurst: boolean;
  megaSmokeActive: boolean;
  fireworksSeq?: number;
  fakeoutHold: boolean;
  momentaryBlackoutHold: boolean;
  // Live Show Macros, Remote Cam Sync, Bass Shake & Branding
  bassShakeEnabled: boolean;
  ledBrandBanner: boolean;
  calibrationPreview?: boolean;
  heavyDropSeq?: number;
  activeCamPreset?: CameraPresetId;
  camPresetSeq?: number;
  // Legacy / Compatibility fields kept optional-safe
  beatSensitivity: number;
  kickSyncEnabled: boolean;
  snareSyncEnabled: boolean;
  verticalTiltRange: number;
  audioSyncOffsetMs: number;
}

export type AudioSourceType = 'none' | 'synth' | 'file' | 'mic' | 'remote';

export type ControllerSoundOutput = 'display' | 'both';

export interface AudioMetrics {
  bass: number;
  mid: number;
  high: number;
  energy: number;
  beatPulse: number;
  kickPulse: number;
  snarePulse: number;
  kickLift: number;
  snareDip: number;
  kickHit: boolean;
  snareHit: boolean;
  snareSnapStep: number;
}

export interface AudioStatus {
  source: AudioSourceType;
  isPlaying: boolean;
  trackName: string;
  error: string | null;
}

export const COLOR_PALETTES: Record<
  Exclude<ColorPaletteId, 'custom'>,
  { label: string; subLabel?: string; primary: string; secondary: string; swatch: string }
> = {
  green_532: {
    label: 'Pure Green',
    subLabel: '532nm',
    primary: '#00ff44',
    secondary: '#00f0ff',
    swatch: '#00ff44',
  },
  blue_450: {
    label: 'Royal Blue',
    subLabel: '450nm',
    primary: '#1e5eff',
    secondary: '#00d4ff',
    swatch: '#1e5eff',
  },
  red_638: {
    label: 'Crimson Red',
    subLabel: '638nm',
    primary: '#ff1428',
    secondary: '#ff6a00',
    swatch: '#ff1428',
  },
  cyan: {
    label: 'Cyan',
    subLabel: '488nm',
    primary: '#00f0ff',
    secondary: '#1e5eff',
    swatch: '#00f0ff',
  },
  gold: {
    label: 'Amber/Gold',
    subLabel: '589nm',
    primary: '#ffb000',
    secondary: '#ff4d00',
    swatch: '#ffb000',
  },
  purple: {
    label: 'UV Purple',
    subLabel: '405nm',
    primary: '#9d26ff',
    secondary: '#ff1ead',
    swatch: '#9d26ff',
  },
  white: {
    label: 'White',
    subLabel: 'RGB',
    primary: '#f8fafc',
    secondary: '#94a3b8',
    swatch: '#f8fafc',
  },
  green: {
    label: 'Acid',
    primary: '#39ff14',
    secondary: '#00d4aa',
    swatch: '#39ff14',
  },
  red: {
    label: 'Red',
    primary: '#ff1e3c',
    secondary: '#ff6a00',
    swatch: '#ff1e3c',
  },
  rainbow: {
    label: 'RGB',
    primary: '#00f0ff',
    secondary: '#ff1ead',
    swatch: 'conic-gradient(#ff1e3c, #ffb800, #39ff14, #00f0ff, #b829ff, #ff1e3c)',
  },
};

export const LASER_COLOR_BANKS: Record<
  LaserColorBankId,
  { label: string; primary: string; secondary: string; swatch: string; legacyId: ColorPaletteId }
> = {
  toxic_green: {
    label: 'Toxic Green',
    primary: '#39ff14',
    secondary: '#00f0ff',
    swatch: '#39ff14',
    legacyId: 'green_532',
  },
  crimson_red: {
    label: 'Crimson Red',
    primary: '#ff1428',
    secondary: '#ff6a00',
    swatch: '#ff1428',
    legacyId: 'red_638',
  },
  royal_blue: {
    label: 'Royal Blue',
    primary: '#1e5eff',
    secondary: '#00d4ff',
    swatch: '#1e5eff',
    legacyId: 'blue_450',
  },
  cyber_cyan: {
    label: 'Cyber Cyan',
    primary: '#00f0ff',
    secondary: '#1e5eff',
    swatch: '#00f0ff',
    legacyId: 'cyan',
  },
  uv_purple: {
    label: 'UV Purple',
    primary: '#9d26ff',
    secondary: '#ff1ead',
    swatch: '#9d26ff',
    legacyId: 'purple',
  },
  gold: {
    label: 'Gold',
    primary: '#ffb000',
    secondary: '#ff4d00',
    swatch: '#ffb000',
    legacyId: 'gold',
  },
  white: {
    label: 'White',
    primary: '#f8fafc',
    secondary: '#94a3b8',
    swatch: '#f8fafc',
    legacyId: 'white',
  },
  rainbow: {
    label: 'RGB Rainbow',
    primary: '#00f0ff',
    secondary: '#ff1ead',
    swatch: 'conic-gradient(#ff1e3c, #ffb800, #39ff14, #00f0ff, #b829ff, #ff1e3c)',
    legacyId: 'rainbow',
  },
};

export const LIGHT_COLOR_BANKS: Record<
  BeamLightColorBankId,
  { label: string; primary: string; secondary: string; swatch: string }
> = {
  pure_white: {
    label: 'Pure White',
    primary: '#f8fafc',
    secondary: '#cbd5e1',
    swatch: '#f8fafc',
  },
  warm_tungsten: {
    label: 'Warm Tungsten',
    primary: '#ffb454',
    secondary: '#ff8a2b',
    swatch: '#ffb454',
  },
  ice_blue: {
    label: 'Ice Blue',
    primary: '#7dd3fc',
    secondary: '#38bdf8',
    swatch: '#7dd3fc',
  },
  deep_red: {
    label: 'Deep Red',
    primary: '#f41835',
    secondary: '#b91c1c',
    swatch: '#f41835',
  },
  electric_purple: {
    label: 'Electric Purple',
    primary: '#a855f7',
    secondary: '#ec4899',
    swatch: '#a855f7',
  },
  amber: {
    label: 'Amber',
    primary: '#f59e0b',
    secondary: '#fb923c',
    swatch: '#f59e0b',
  },
  cyan: {
    label: 'Cyan',
    primary: '#00f0ff',
    secondary: '#0ea5e9',
    swatch: '#00f0ff',
  },
  color_chase: {
    label: 'Color Chase',
    primary: '#00f0ff',
    secondary: '#f43f5e',
    swatch: 'conic-gradient(#f8fafc, #7dd3fc, #a855f7, #f41835, #f59e0b, #00f0ff, #f8fafc)',
  },
};

export const LED_COLOR_BANKS: Record<
  LedWallColorBankId,
  { label: string; primary: string; secondary: string; swatch: string; tintStrength: number }
> = {
  original: {
    label: 'Original Video',
    primary: '#00f0ff',
    secondary: '#3b82f6',
    swatch: 'linear-gradient(135deg, #334155 0%, #94a3b8 50%, #f8fafc 100%)',
    tintStrength: 0.0,
  },
  cyber_cyan: {
    label: 'Cyber Cyan',
    primary: '#00f0ff',
    secondary: '#0ea5e9',
    swatch: '#00f0ff',
    tintStrength: 0.88,
  },
  crimson_red: {
    label: 'Crimson Red',
    primary: '#ff1428',
    secondary: '#b91c1c',
    swatch: '#ff1428',
    tintStrength: 0.88,
  },
  toxic_green: {
    label: 'Toxic Green',
    primary: '#39ff14',
    secondary: '#10b981',
    swatch: '#39ff14',
    tintStrength: 0.88,
  },
  electric_purple: {
    label: 'Electric Purple',
    primary: '#a855f7',
    secondary: '#ec4899',
    swatch: '#a855f7',
    tintStrength: 0.88,
  },
  pure_white: {
    label: 'Pure White',
    primary: '#f8fafc',
    secondary: '#cbd5e1',
    swatch: '#f8fafc',
    tintStrength: 0.72,
  },
  gold: {
    label: 'Gold',
    primary: '#ffb000',
    secondary: '#ff6a00',
    swatch: '#ffb000',
    tintStrength: 0.88,
  },
  rgb_spectrum: {
    label: 'RGB Spectrum',
    primary: '#00f0ff',
    secondary: '#ff1ead',
    swatch: 'conic-gradient(#ff1e3c, #ffb800, #39ff14, #00f0ff, #b829ff, #ff1e3c)',
    tintStrength: 0.85,
  },
};

export const CAMERA_PRESETS: Record<
  CameraPresetId,
  { label: string; position: [number, number, number]; target: [number, number, number] }
> = {
  front: {
    label: 'Front',
    position: [0, 7.5, 14.5],
    target: [0, 2.0, 0],
  },
  top: {
    label: 'Top',
    position: [0, 20.0, 2.5],
    target: [0, 0, 0],
  },
  dj: {
    label: 'Stage View',
    position: [0, 3.4, -5.5],
    target: [0, 2.2, 6.5],
  },
  crowd: {
    label: 'Angle',
    position: [10.5, 5.5, 11.5],
    target: [0, 2.0, 0],
  },
  rail: {
    label: 'Front Rail POV',
    position: [0, 1.45, 5.2],
    target: [0, 3.8, -2.5],
  },
};

export const GRID_HALF_EXTENT = 19;
export const STAGE_STORAGE_KEY = 'beyond3d_pro_stage_v2';
export const PROJECTS_STORAGE_KEY = 'beyond3d_saved_projects_v1';
export const ACTIVE_PROJECT_ID_KEY = 'beyond3d_active_project_id_v1';

export interface SavedStageProject {
  version: 1;
  id: string;
  name: string;
  updatedAt: number;
  blocks: VoxelBlock[];
  stageConfig: StageBlockConfig;
  ledConfig: LedWallConfig;
  trussConfig: TrussConfig;
  modelCalibrations: Partial<Record<BlockType, Partial<FixtureCalibration>>>;
  laserGroups: Partial<Record<ProLaserModelId, LaserGroupOverride>>;
  logoLasText: string;
  savedCues: CueSnapshot[];
}

