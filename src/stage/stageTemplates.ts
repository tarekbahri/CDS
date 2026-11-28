import type { VoxelBlock } from '../types/stage';

export type StageTemplateId =
  | 'boiler_room_cage'
  | 'festival_mega_rig'
  | 'techno_laser_tunnel'
  | 'sky_laser_monument'
  | 'empty_arena';

export interface StageTemplateMeta {
  id: StageTemplateId;
  name: string;
  subtitle: string;
  vibe: string;
  accent: string;
  itemCount: number;
  highlights: string;
}

type TemplateBlockSpec = Omit<VoxelBlock, 'id'>;

function buildBoilerRoomCage(): TemplateBlockSpec[] {
  const b: TemplateBlockSpec[] = [];

  // Central 360° 4m x 4m elevated DJ island (1m tall)
  for (const gz of [-1.5, -0.5, 0.5, 1.5]) {
    b.push({
      type: 'stage_block',
      gx: 0,
      gy: 0,
      gz,
      rotY: 0,
      shape: 'cube',
      scaleW: 4,
      scaleH: 1,
    });
  }

  // Central DJ Booth + Monitor Wedges + Dual 18" Subs
  b.push({ type: 'dj_deck', gx: 0, gy: 1, gz: 0.4, rotY: 0 });
  b.push({ type: 'monitor_wedge', gx: -1.15, gy: 1, gz: 0.25, rotY: -0.45 });
  b.push({ type: 'monitor_wedge', gx: 1.15, gy: 1, gz: 0.25, rotY: 0.45 });
  for (const gx of [-1.5, -0.5, 0.5, 1.5]) {
    b.push({ type: 'subwoofer', gx, gy: 0, gz: 2.45, rotY: 0 });
  }

  // 4 Open-Frame Box-Truss Corner Pillars (4m tall + top 6-way corner cubes)
  const corners: Array<[number, number]> = [
    [-4.272, -4.272],
    [4.272, -4.272],
    [-4.272, 4.272],
    [4.272, 4.272],
  ];
  for (const [cx, cz] of corners) {
    for (let gy = 0; gy < 4; gy++) {
      b.push({ type: 'truss_vertical', gx: cx, gy, gz: cz, rotY: 0 });
    }
    b.push({ type: 'truss_corner', gx: cx, gy: 3.772, gz: cz, rotY: 0 });
  }

  // Top 360° Cage Perimeter Beams (two 4x spans per side)
  for (const cz of [-4.272, 4.272]) {
    b.push({ type: 'truss_horizontal', gx: -2, gy: 3.772, gz: cz, rotY: 0, trussLen: 4 });
    b.push({ type: 'truss_horizontal', gx: 2, gy: 3.772, gz: cz, rotY: 0, trussLen: 4 });
  }
  for (const cx of [-4.272, 4.272]) {
    b.push({ type: 'truss_horizontal', gx: cx, gy: 3.772, gz: -2, rotY: Math.PI / 2, trussLen: 4 });
    b.push({ type: 'truss_horizontal', gx: cx, gy: 3.772, gz: 2, rotY: Math.PI / 2, trussLen: 4 });
  }

  // Mid-height BeamBar 10R Side Walls + Strobe Blinders mounted flush on Cage Pillars
  for (const cx of [-4.272, 4.272]) {
    const faceRot = cx < 0 ? Math.PI / 2 : -Math.PI / 2;
    const mountX = cx < 0 ? cx + 0.392 : cx - 0.392;
    for (const gz of [-2.0, 0, 2.0]) {
      b.push({ type: 'beambar_10r', gx: mountX, gy: 2.35, gz, rotY: faceRot });
    }
    b.push({ type: 'blinder', gx: mountX, gy: 3.1, gz: -1.0, rotY: faceRot });
    b.push({ type: 'blinder', gx: mountX, gy: 3.1, gz: 1.0, rotY: faceRot });
  }

  // Under-hung IVL Photon Curtains, Beam Moving Heads & Blinders on Front/Rear Overhead Cage
  for (const gx of [-3, -1, 1, 3]) {
    b.push({ type: 'ivl_photon', gx, gy: 4.0, gz: -4.272, rotY: 0, rotZ: Math.PI });
    b.push({ type: 'beam_mover', gx, gy: 4.0, gz: 4.272, rotY: 0, rotZ: Math.PI });
  }
  for (const gx of [-2, 0, 2]) {
    b.push({ type: 'blinder', gx, gy: 4.07, gz: 4.272, rotY: 0, rotZ: Math.PI });
    b.push({ type: 'beambar_10r', gx, gy: 4.12, gz: -4.272, rotY: 0, rotZ: Math.PI });
  }

  // Side Overhead Truss Wash Movers + Scorpion Dual Lasers aiming into the cage
  for (const cx of [-4.272, 4.272]) {
    const inwardYaw = cx < 0 ? Math.PI / 2 : -Math.PI / 2;
    b.push({ type: 'wash_mover', gx: cx, gy: 4.0, gz: -2.0, rotY: inwardYaw, rotZ: Math.PI });
    b.push({ type: 'wash_mover', gx: cx, gy: 4.0, gz: 2.0, rotY: inwardYaw, rotZ: Math.PI });
    b.push({ type: 'scorpion_dual', gx: cx, gy: 4.08, gz: 0, rotY: inwardYaw, rotZ: Math.PI });
  }

  // Haze & CO2 Cryo Jets on cage floor corners
  b.push({ type: 'haze_machine', gx: -3.2, gy: 0, gz: -3.2, rotY: Math.PI / 4 });
  b.push({ type: 'haze_machine', gx: 3.2, gy: 0, gz: -3.2, rotY: -Math.PI / 4 });
  b.push({ type: 'cryo_jet', gx: -1.8, gy: 1, gz: 1.8, rotY: 0 });
  b.push({ type: 'cryo_jet', gx: 1.8, gy: 1, gz: 1.8, rotY: 0 });

  // 360° Close-Range Mojo Barricade Perimeter + Crowd
  for (let x = -3; x <= 3; x++) {
    b.push({ type: 'mojo_barrier', gx: x, gy: 0, gz: 5.5, rotY: 0 });
    b.push({ type: 'mojo_barrier', gx: x, gy: 0, gz: -5.5, rotY: Math.PI });
  }
  for (let z = -4; z <= 4; z++) {
    b.push({ type: 'mojo_barrier', gx: -5.5, gy: 0, gz: z, rotY: -Math.PI / 2 });
    b.push({ type: 'mojo_barrier', gx: 5.5, gy: 0, gz: z, rotY: Math.PI / 2 });
  }
  b.push({ type: 'crowd_row', gx: -2, gy: 0, gz: 7.1, rotY: 0 });
  b.push({ type: 'crowd_row', gx: 2, gy: 0, gz: 7.1, rotY: 0 });
  b.push({ type: 'crowd_small', gx: -7.1, gy: 0, gz: 0, rotY: Math.PI / 2 });
  b.push({ type: 'crowd_small', gx: 7.1, gy: 0, gz: 0, rotY: -Math.PI / 2 });
  b.push({ type: 'crowd_large', gx: -2.4, gy: 0, gz: 10.6, rotY: 0 });
  b.push({ type: 'crowd_large', gx: 2.4, gy: 0, gz: 10.6, rotY: 0 });

  return b;
}

function buildFestivalMegaRig(): TemplateBlockSpec[] {
  const b: TemplateBlockSpec[] = [];

  // Multi-tier Stage Deck (12m wide x 5m deep, 1m base + 0.5m elevated DJ riser)
  for (const gx of [-4, 0, 4]) {
    for (const gz of [-4.5, -3.5, -2.5, -1.5, -0.5]) {
      b.push({
        type: 'stage_block',
        gx,
        gy: 0,
        gz,
        rotY: 0,
        shape: 'cube',
        scaleW: 4,
        scaleH: 1,
      });
    }
  }
  // Upper DJ / Laser Riser Tier
  b.push({
    type: 'stage_block',
    gx: 0,
    gy: 1,
    gz: -2.2,
    rotY: 0,
    shape: 'cube',
    scaleW: 4,
    scaleH: 0.5,
  });
  b.push({
    type: 'stage_block',
    gx: 0,
    gy: 1,
    gz: -1.2,
    rotY: 0,
    shape: 'cube',
    scaleW: 4,
    scaleH: 0.5,
  });
  b.push({ type: 'dj_deck', gx: 0, gy: 1.5, gz: -0.95, rotY: 0 });
  b.push({ type: 'monitor_wedge', gx: -1.2, gy: 1.5, gz: -1.1, rotY: -0.35 });
  b.push({ type: 'monitor_wedge', gx: 1.2, gy: 1.5, gz: -1.1, rotY: 0.35 });

  // Giant Central LED Video Wall (10m x 4m)
  b.push({ type: 'led_wall', gx: 0, gy: 1, gz: -4.2, rotY: 0, ledW: 10, ledH: 4 });

  // 4 Main Tower Pillars (6m tall) supporting front & rear grid + Pitched Gable Canopy Roof
  const towers: Array<[number, number]> = [
    [-6.272, -4.5],
    [6.272, -4.5],
    [-6.272, 0.2],
    [6.272, 0.2],
  ];
  for (const [tx, tz] of towers) {
    for (let gy = 0; gy < 6; gy++) {
      b.push({ type: 'truss_vertical', gx: tx, gy, gz: tz, rotY: 0 });
    }
    b.push({ type: 'truss_corner', gx: tx, gy: 5.772, gz: tz, rotY: 0 });
  }

  // Front & Rear Overhead Span Bridges (3 x 4m beams = 12m clear span)
  for (const tz of [-4.5, 0.2]) {
    for (const gx of [-4, 0, 4]) {
      b.push({ type: 'truss_horizontal', gx, gy: 5.772, gz: tz, rotY: 0, trussLen: 4 });
    }
  }
  // Side Tie Beams
  for (const tx of [-6.272, 6.272]) {
    b.push({ type: 'truss_horizontal', gx: tx, gy: 5.772, gz: -2.15, rotY: Math.PI / 2, trussLen: 4 });
  }

  // Pitched Gable Truss Roof Canopy across stage
  for (const gx of [-4, 0, 4]) {
    b.push({
      type: 'truss_gable',
      gx,
      gy: 6.38,
      gz: -2.15,
      rotY: 0,
      whiteCanopy: true,
    });
  }

  // PA Wings: Fly-Bars + Curved Line Array Speaker Hangs (Left & Right)
  b.push({ type: 'truss_flybar', gx: -7.26, gy: 5.65, gz: 0.2, rotY: Math.PI });
  b.push({ type: 'line_array', gx: -8.04, gy: 4.89, gz: 0.2, rotY: 0 });
  b.push({ type: 'truss_flybar', gx: 7.26, gy: 5.65, gz: 0.2, rotY: 0 });
  b.push({ type: 'line_array', gx: 8.04, gy: 4.89, gz: 0.2, rotY: 0 });

  // Dual 18" Ground Sub Array across the stage apron
  for (const gx of [-6, -5, -4, -3, 3, 4, 5, 6]) {
    b.push({ type: 'subwoofer', gx, gy: 0, gz: 0.45, rotY: 0 });
  }

  // Under-hung Moving Head Beams, Washes, Blinders & KVANT Spectrum 33 Stadium Lasers
  for (const gx of [-5, -3, -1, 1, 3, 5]) {
    b.push({ type: 'beam_mover', gx, gy: 6.0, gz: 0.2, rotY: 0, rotZ: Math.PI });
  }
  for (const gx of [-4, -2, 0, 2, 4]) {
    b.push({ type: 'blinder', gx, gy: 6.07, gz: 0.2, rotY: 0, rotZ: Math.PI });
    b.push({ type: 'wash_mover', gx, gy: 6.0, gz: -4.5, rotY: 0, rotZ: Math.PI });
  }
  for (const gx of [-4.5, -1.5, 1.5, 4.5]) {
    b.push({ type: 'kvant_spectrum', gx, gy: 6.08, gz: 0.2, rotY: 0, rotZ: Math.PI });
  }
  // Upright Stage-Edge Lasers, Cold Sparks & CO2 Cryo Jets
  for (const gx of [-3.5, 3.5]) {
    b.push({ type: 'kvant_spectrum', gx, gy: 1, gz: -0.25, rotY: 0 });
    b.push({ type: 'cryo_jet', gx: gx * 0.7, gy: 1, gz: -0.2, rotY: 0 });
  }
  for (const gx of [-5, -2.5, 2.5, 5]) {
    b.push({ type: 'spark_fountain', gx, gy: 1, gz: -0.2, rotY: 0 });
  }
  for (const gx of [-4.2, -1.5, 1.5, 4.2]) {
    b.push({ type: 'flame_jet', gx, gy: 1, gz: -0.15, rotY: 0 });
  }
  b.push({ type: 'haze_machine', gx: -5.2, gy: 1, gz: -3.2, rotY: 0 });
  b.push({ type: 'haze_machine', gx: 5.2, gy: 1, gz: -3.2, rotY: 0 });

  // Full Mojo Front-of-Stage Barricade Line + Arena Crowd + FOH Booth
  for (let x = -8; x <= 8; x++) {
    b.push({ type: 'mojo_barrier', gx: x, gy: 0, gz: 2.3, rotY: 0 });
  }
  for (const gx of [-6, -2, 2, 6]) {
    b.push({ type: 'crowd_row', gx, gy: 0, gz: 3.85, rotY: 0 });
  }
  for (const gx of [-5, 0, 5]) {
    b.push({ type: 'crowd_large', gx, gy: 0, gz: 7.4, rotY: 0 });
  }
  b.push({ type: 'crowd_large', gx: -5.2, gy: 0, gz: 12.2, rotY: 0 });
  b.push({ type: 'crowd_large', gx: 5.2, gy: 0, gz: 12.2, rotY: 0 });
  b.push({ type: 'foh_booth', gx: 0, gy: 0, gz: 13.0, rotY: 0 });

  return b;
}

function buildTechnoLaserTunnel(): TemplateBlockSpec[] {
  const b: TemplateBlockSpec[] = [];

  // Industrial Low-Slung DJ Riser at Head of Tunnel
  b.push({
    type: 'stage_block',
    gx: 0,
    gy: 0,
    gz: -7.5,
    rotY: 0,
    shape: 'cube',
    scaleW: 4,
    scaleH: 0.5,
  });
  b.push({ type: 'dj_deck', gx: 0, gy: 0.5, gz: -7.3, rotY: 0 });
  b.push({ type: 'subwoofer', gx: -2.6, gy: 0, gz: -7.2, rotY: 0 });
  b.push({ type: 'subwoofer', gx: 2.6, gy: 0, gz: -7.2, rotY: 0 });

  // 5 Industrial Truss Goalpost Portals running down the warehouse Z-axis (-8m -> +8m)
  const portalZs = [-8, -4, 0, 4, 8];
  for (let idx = 0; idx < portalZs.length; idx++) {
    const pz = portalZs[idx];
    for (const px of [-4.272, 4.272]) {
      for (let gy = 0; gy < 4; gy++) {
        b.push({ type: 'truss_vertical', gx: px, gy, gz: pz, rotY: 0 });
      }
      b.push({ type: 'truss_corner', gx: px, gy: 3.772, gz: pz, rotY: 0 });
    }
    b.push({ type: 'truss_horizontal', gx: -2, gy: 3.772, gz: pz, rotY: 0, trussLen: 4 });
    b.push({ type: 'truss_horizontal', gx: 2, gy: 3.772, gz: pz, rotY: 0, trussLen: 4 });

    // Alternating Laserworld tarm 20, PL-10.000RGB, & Beam Movers under-hung on every portal
    if (idx % 2 === 0) {
      b.push({ type: 'tarm_20', gx: -1.8, gy: 4.07, gz: pz, rotY: 0, rotZ: Math.PI });
      b.push({ type: 'tarm_20', gx: 1.8, gy: 4.07, gz: pz, rotY: 0, rotZ: Math.PI });
      b.push({ type: 'pl_10000', gx: 0, gy: 4.08, gz: pz, rotY: 0, rotZ: Math.PI });
    } else {
      b.push({ type: 'pl_10000', gx: -1.8, gy: 4.08, gz: pz, rotY: 0, rotZ: Math.PI });
      b.push({ type: 'pl_10000', gx: 1.8, gy: 4.08, gz: pz, rotY: 0, rotZ: Math.PI });
      b.push({ type: 'tarm_20', gx: 0, gy: 4.07, gz: pz, rotY: 0, rotZ: Math.PI });
    }

    b.push({ type: 'beam_mover', gx: -3.1, gy: 4.0, gz: pz, rotY: 0, rotZ: Math.PI });
    b.push({ type: 'beam_mover', gx: 3.1, gy: 4.0, gz: pz, rotY: 0, rotZ: Math.PI });
  }

  // Longitudinal Overhead Catwalk Spans connecting all 5 Portals along X = ±4.272
  for (const px of [-4.272, 4.272]) {
    for (const midZ of [-6, -2, 2, 6]) {
      b.push({
        type: 'truss_horizontal',
        gx: px,
        gy: 3.772,
        gz: midZ,
        rotY: Math.PI / 2,
        trussLen: 4,
      });
      // Inward side-mounted BeamBar 10Rs along the tunnel walls
      const inwardYaw = px < 0 ? Math.PI / 2 : -Math.PI / 2;
      b.push({
        type: 'beambar_10r',
        gx: px,
        gy: 4.12,
        gz: midZ,
        rotY: inwardYaw,
        rotZ: Math.PI,
      });
    }
  }

  // 4 Haze Machines saturating the warehouse tunnel
  b.push({ type: 'haze_machine', gx: -3.2, gy: 0, gz: -5.5, rotY: Math.PI / 4 });
  b.push({ type: 'haze_machine', gx: 3.2, gy: 0, gz: -5.5, rotY: -Math.PI / 4 });
  b.push({ type: 'haze_machine', gx: -3.2, gy: 0, gz: 2.5, rotY: Math.PI / 4 });
  b.push({ type: 'haze_machine', gx: 3.2, gy: 0, gz: 2.5, rotY: -Math.PI / 4 });

  // Crowd lined down the central tunnel corridor
  for (const gz of [-2.0, 2.5, 7.0]) {
    b.push({ type: 'crowd_large', gx: 0, gy: 0, gz, rotY: 0 });
  }

  return b;
}

function buildSkyLaserMonument(): TemplateBlockSpec[] {
  const b: TemplateBlockSpec[] = [];

  // Stepped Central Architectural Monument Pedestal (10m outer deck + 4m raised crown)
  for (const gx of [-4, 0, 4]) {
    for (const gz of [-4.5, -3.5]) {
      b.push({
        type: 'stage_block',
        gx,
        gy: 0,
        gz,
        rotY: 0,
        shape: 'cube',
        scaleW: 4,
        scaleH: 1,
      });
    }
  }
  b.push({
    type: 'stage_block',
    gx: 0,
    gy: 1,
    gz: -4.0,
    rotY: 0,
    shape: 'cube',
    scaleW: 4,
    scaleH: 1,
  });
  b.push({ type: 'dj_deck', gx: 0, gy: 2, gz: -3.9, rotY: 0 });

  // 4 Elevated Architectural Truss Towers flanking the Monument (5m & 7m stepped heights)
  const towerDefs: Array<{ x: number; z: number; h: number }> = [
    { x: -7.5, z: -4.5, h: 5 },
    { x: 7.5, z: -4.5, h: 5 },
    { x: -4.5, z: -6.5, h: 7 },
    { x: 4.5, z: -6.5, h: 7 },
  ];
  for (const td of towerDefs) {
    for (let gy = 0; gy < td.h; gy++) {
      b.push({ type: 'truss_vertical', gx: td.x, gy, gz: td.z, rotY: 0 });
    }
    b.push({ type: 'truss_corner', gx: td.x, gy: td.h - 0.228, gz: td.z, rotY: 0 });
    // KVANT Architect W500B Sky Laser crowning each tower
    b.push({ type: 'kvant_architect', gx: td.x, gy: td.h + 0.544, gz: td.z, rotY: 0 });
    // Cold Spark Fountains & CO2 Cryo Jets at tower bases
    b.push({ type: 'spark_fountain', gx: td.x, gy: 0, gz: td.z + 1.0, rotY: 0 });
  }

  // Central Twin Sky Laser & LogoLas 24 Monument Bridge
  b.push({ type: 'truss_horizontal', gx: -2, gy: 6.772, gz: -6.5, rotY: 0, trussLen: 4 });
  b.push({ type: 'truss_horizontal', gx: 2, gy: 6.772, gz: -6.5, rotY: 0, trussLen: 4 });
  b.push({ type: 'kvant_architect', gx: 0, gy: 7.544, gz: -6.5, rotY: 0 });
  b.push({ type: 'kvant_logolas', gx: -2.2, gy: 7.07, gz: -6.5, rotY: 0, rotZ: Math.PI });
  b.push({ type: 'kvant_logolas', gx: 2.2, gy: 7.07, gz: -6.5, rotY: 0, rotZ: Math.PI });
  b.push({ type: 'kvant_logolas', gx: 0, gy: 2.0, gz: -3.2, rotY: 0 });

  // Monument Deck CO2 Cryo Jets, Cold Sparks & Wash Movers
  for (const gx of [-4.8, -2.6, 2.6, 4.8]) {
    b.push({ type: 'cryo_jet', gx, gy: 1, gz: -3.3, rotY: 0 });
    b.push({ type: 'spark_fountain', gx, gy: 1, gz: -4.6, rotY: 0 });
  }
  for (const gx of [-3.5, 3.5]) {
    b.push({ type: 'beam_mover', gx, gy: 1, gz: -3.4, rotY: 0 });
    b.push({ type: 'kvant_architect', gx, gy: 1, gz: -4.4, rotY: 0 });
    b.push({ type: 'flame_jet', gx: gx * 1.15, gy: 1, gz: -3.1, rotY: 0 });
  }
  b.push({ type: 'flame_jet', gx: -5.9, gy: 0, gz: -2.4, rotY: 0 });
  b.push({ type: 'flame_jet', gx: 5.9, gy: 0, gz: -2.4, rotY: 0 });
  b.push({ type: 'haze_machine', gx: -5.2, gy: 0, gz: -2.2, rotY: 0 });
  b.push({ type: 'haze_machine', gx: 5.2, gy: 0, gz: -2.2, rotY: 0 });

  // Outdoor Crowd & Barricade Viewing Plaza
  for (let x = -6; x <= 6; x++) {
    b.push({ type: 'mojo_barrier', gx: x, gy: 0, gz: -1.4, rotY: 0 });
  }
  for (const gx of [-4, 0, 4]) {
    b.push({ type: 'crowd_row', gx, gy: 0, gz: 0.2, rotY: 0 });
    b.push({ type: 'crowd_large', gx, gy: 0, gz: 4.0, rotY: 0 });
  }

  return b;
}

const RAW_TEMPLATE_BUILDERS: Record<
  StageTemplateId,
  { meta: Omit<StageTemplateMeta, 'itemCount'>; build: () => TemplateBlockSpec[] }
> = {
  boiler_room_cage: {
    meta: {
      id: 'boiler_room_cage',
      name: 'Dubstep / Riddim Boiler Room Cage',
      subtitle: '360° central DJ island locked inside an aluminum truss & laser cage',
      vibe: '360° Club Cage',
      accent: 'rose',
      highlights: 'BeamBar 10R walls · IVL Photon curtains · Under-hung blinders · Mojo perimeter',
    },
    build: buildBoilerRoomCage,
  },
  festival_mega_rig: {
    meta: {
      id: 'festival_mega_rig',
      name: 'Mainstage Festival Mega-Rig',
      subtitle: '12m festival truss canopy, giant LED wall, PA line arrays & stadium lasers',
      vibe: 'Festival Mainstage',
      accent: 'cyan',
      highlights: 'Pitched Gable canopy · 10m LED wall · Fly-bar Line Arrays · KVANT Spectrum 33',
    },
    build: buildFestivalMegaRig,
  },
  techno_laser_tunnel: {
    meta: {
      id: 'techno_laser_tunnel',
      name: 'Warehouse Techno & Laser Tunnel',
      subtitle: '5 consecutive overhead truss portals lined for deep volumetric beam depth',
      vibe: 'Warehouse Tunnel',
      accent: 'emerald',
      highlights: 'tarm 20 wireframes · PL-10.000RGB cones · Beam movers · Quad haze machines',
    },
    build: buildTechnoLaserTunnel,
  },
  sky_laser_monument: {
    meta: {
      id: 'sky_laser_monument',
      name: 'Outdoor Sky-Laser Monument',
      subtitle: 'Stepped architectural truss towers with sky beams, text projectors & pyro',
      vibe: 'Outdoor Monument',
      accent: 'amber',
      highlights: 'KVANT Architect W500B · LogoLas 24 · CO2 Cryo jets · Cold spark fountains',
    },
    build: buildSkyLaserMonument,
  },
  empty_arena: {
    meta: {
      id: 'empty_arena',
      name: 'Empty Arena (Start From Scratch)',
      subtitle: 'Clears the 3D stage grid so you can rig and build every fixture from zero',
      vibe: 'Blank Grid',
      accent: 'slate',
      highlights: 'Clean slate · Multi-face surface rigging · Magnetic truss snap',
    },
    build: () => [],
  },
};

export const STAGE_TEMPLATES: StageTemplateMeta[] = (
  [
    'boiler_room_cage',
    'festival_mega_rig',
    'techno_laser_tunnel',
    'sky_laser_monument',
    'empty_arena',
  ] as StageTemplateId[]
).map((id) => ({
  ...RAW_TEMPLATE_BUILDERS[id].meta,
  itemCount: RAW_TEMPLATE_BUILDERS[id].build().length,
}));

export function instantiateStageTemplate(
  id: StageTemplateId,
  seqStart = 1
): { blocks: VoxelBlock[]; name: string; nextSeq: number } {
  const entry = RAW_TEMPLATE_BUILDERS[id];
  const raw = entry.build();
  const stamp = Date.now().toString(36);
  let seq = seqStart;
  const blocks: VoxelBlock[] = raw.map((spec) => ({
    ...spec,
    id: `tpl-${id}-${++seq}-${stamp}`,
  }));
  return {
    blocks,
    name: entry.meta.name,
    nextSeq: seq,
  };
}
