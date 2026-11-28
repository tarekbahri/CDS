import * as THREE from 'three';
import type { BlockType, TrussSpanLength, TrussSubType, VoxelBlock } from '../types/stage';
import type { VoxelBlockInstance } from './fixtureBuilders';
import { getOrBuildBatchedTemplate } from './mergedTemplates';
import {
  SHARED_ALUMINUM_TRUSS_MAT,
  SHARED_UNIT_BOX_GEO,
  SHARED_UNIT_WIRE_GEO,
} from './sharedMaterials';

export const TRUSS_HALF_OUTER = 0.272; // 0.24 chord offset + 0.032 chord radius

export interface TrussPort {
  pos: [number, number, number];
  normal: [number, number, number];
  kind: 'end' | 'side';
}

export function getTrussLocalPorts(
  type: BlockType,
  trussLen: TrussSpanLength = 1
): TrussPort[] {
  const H = TRUSS_HALF_OUTER;
  switch (type) {
    case 'truss_vertical':
      return [
        { pos: [0, 1.0, 0], normal: [0, 1, 0], kind: 'end' },
        { pos: [0, 0.0, 0], normal: [0, -1, 0], kind: 'end' },
        { pos: [H, 0.5, 0], normal: [1, 0, 0], kind: 'side' },
        { pos: [-H, 0.5, 0], normal: [-1, 0, 0], kind: 'side' },
        { pos: [0, 0.5, H], normal: [0, 0, 1], kind: 'side' },
        { pos: [0, 0.5, -H], normal: [0, 0, -1], kind: 'side' },
      ];
    case 'truss_horizontal':
      return [
        { pos: [-trussLen / 2, 0.5, 0], normal: [-1, 0, 0], kind: 'end' },
        { pos: [trussLen / 2, 0.5, 0], normal: [1, 0, 0], kind: 'end' },
        { pos: [0, 0.5 + H, 0], normal: [0, 1, 0], kind: 'side' },
        { pos: [0, 0.5 - H, 0], normal: [0, -1, 0], kind: 'side' },
      ];
    case 'truss_corner':
      return [
        { pos: [H, 0.5, 0], normal: [1, 0, 0], kind: 'end' },
        { pos: [-H, 0.5, 0], normal: [-1, 0, 0], kind: 'end' },
        { pos: [0, 0.5 + H, 0], normal: [0, 1, 0], kind: 'end' },
        { pos: [0, 0.5 - H, 0], normal: [0, -1, 0], kind: 'end' },
        { pos: [0, 0.5, H], normal: [0, 0, 1], kind: 'end' },
        { pos: [0, 0.5, -H], normal: [0, 0, -1], kind: 'end' },
      ];
    case 'truss_arch':
      return [
        { pos: [-1.65, 0.0, 0], normal: [0, -1, 0], kind: 'end' },
        { pos: [1.65, 0.0, 0], normal: [0, -1, 0], kind: 'end' },
        { pos: [0, 3.028, 0], normal: [0, 1, 0], kind: 'side' },
      ];
    case 'truss_gable':
      return [
        { pos: [-1.9, 0.166, 0.78], normal: [0, -1, 0], kind: 'end' },
        { pos: [1.9, 0.166, 0.78], normal: [0, -1, 0], kind: 'end' },
        { pos: [-1.9, 0.166, -0.78], normal: [0, -1, 0], kind: 'end' },
        { pos: [1.9, 0.166, -0.78], normal: [0, -1, 0], kind: 'end' },
        { pos: [-2.13, 0.35, 0], normal: [-1, 0, 0], kind: 'side' },
        { pos: [2.13, 0.35, 0], normal: [1, 0, 0], kind: 'side' },
      ];
    case 'truss_flybar':
      return [
        { pos: [-0.99, 0.62, 0], normal: [-1, 0, 0], kind: 'end' },
        { pos: [0.78, 0.19, 0], normal: [0, -1, 0], kind: 'side' },
      ];
    default:
      return [];
  }
}

export function createAluminumTrussMaterial(): THREE.MeshStandardMaterial {
  return SHARED_ALUMINUM_TRUSS_MAT;
}

function getTrussFallbackDims(type: TrussSubType, data: VoxelBlock): [number, number, number] {
  switch (type) {
    case 'truss_horizontal':
      return [data.trussLen ?? 1, 1, 1];
    case 'truss_arch':
      return [4, 3, 1];
    case 'truss_gable':
      return [4, 1.8, 2];
    case 'truss_flybar':
      return [2, 1, 1];
    default:
      return [1, 1, 1];
  }
}

// All truss visuals are merged & rendered globally via InstancedStageBatcher.
// Each truss instance retains only a shared-geometry hitbox + localSolidBox for O(1) bounds & raycasting.
export function createTrussBlockInstance(
  type: TrussSubType,
  data: VoxelBlock
): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const tmpl = getOrBuildBatchedTemplate(data);
  const [fbW, fbH, fbD] = getTrussFallbackDims(type, data);
  const boxW = tmpl?.boxW ?? fbW;
  const boxH = tmpl?.boxH ?? fbH;
  const boxD = tmpl?.boxD ?? fbD;

  if (tmpl) {
    root.userData.localSolidBox = tmpl.localBox;
  }

  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitBox = new THREE.Mesh(SHARED_UNIT_BOX_GEO, hitMat);
  hitBox.scale.set(boxW, boxH, boxD);
  hitBox.position.set(0, boxH / 2, 0);
  hitBox.userData.blockId = data.id;
  hitBox.userData.isCollider = true;
  hitBox.userData.excludeFromBounds = true;
  root.add(hitBox);

  const wireMat = new THREE.LineBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.95,
  });
  const highlightWire = new THREE.LineSegments(SHARED_UNIT_WIRE_GEO, wireMat);
  highlightWire.scale.set(boxW + 0.03, boxH + 0.03, boxD + 0.03);
  highlightWire.position.set(0, boxH / 2, 0);
  highlightWire.visible = false;
  highlightWire.userData.excludeFromBounds = true;
  root.add(highlightWire);

  return {
    data,
    root,
    hitBox,
    highlightWire,
    boxW,
    boxH,
    boxD,
    setEraserHover(h) {
      highlightWire.visible = h;
    },
    update() {},
    dispose() {
      hitMat.dispose();
      wireMat.dispose();
    },
  };
}
