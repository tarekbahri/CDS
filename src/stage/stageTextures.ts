import * as THREE from 'three';

export function createArenaFloorTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  ctx.fillStyle = '#0b0d13';
  ctx.fillRect(0, 0, size, size);

  // Subtle stage-arena floor seam lines for glossy reflection scale
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 2;
  const step = 128;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Subtle micro-scuff & speckle variation
  for (let i = 0; i < 700; i++) {
    const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1);
    const y = Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1);
    const px = x * size;
    const py = y * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(px, py, 2, 2);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(22, 22);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  // Roughness variation map (wet/glossy black Marley/vinyl arena surface ~0.22 effective roughness)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#c8c8c8'; // Multiplies material roughness (~0.22 * 0.78..1.0)
  rctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = Math.abs((Math.sin(i * 41.123) * 19283.71) % 1) * size;
    const y = Math.abs((Math.sin(i * 93.719) * 37192.13) % 1) * size;
    const r = 10 + (i % 24);
    rctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(140,140,140,0.12)';
    rctx.beginPath();
    rctx.arc(x, y, r, 0, Math.PI * 2);
    rctx.fill();
  }

  rctx.strokeStyle = '#ffffff';
  rctx.lineWidth = 3;
  for (let i = 0; i <= size; i += step) {
    rctx.beginPath();
    rctx.moveTo(i, 0);
    rctx.lineTo(i, size);
    rctx.stroke();
    rctx.beginPath();
    rctx.moveTo(0, i);
    rctx.lineTo(size, i);
    rctx.stroke();
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(22, 22);
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap };
}

export function createStageDeckTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#10141c';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  // Phenolic deck grip dots
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  for (let y = 16; y < size; y += 32) {
    for (let x = 16; x < size; x += 32) {
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createPolyureaBumpTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Pro touring speaker textured polyurea coat (L-Acoustics / d&b stipple)
  for (let i = 0; i < 3600; i++) {
    const rx = Math.abs((Math.sin(i * 19.31 + 0.7) * 43758.5453) % 1);
    const ry = Math.abs((Math.sin(i * 63.17 + 1.3) * 24634.6345) % 1);
    const r = 1 + (i % 3);
    const lum = i % 2 === 0 ? 185 + (i % 45) : 65 + (i % 45);
    ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
    ctx.beginPath();
    ctx.arc(rx * size, ry * size, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createHexGrilleTextures(maxAnisotropy = 4): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = size;
  mapCanvas.height = size;
  const mctx = mapCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // Metallic powder-coated steel grille frame color
  mctx.fillStyle = '#313742';
  mctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#e5e5e5';
  bctx.fillRect(0, 0, size, size);

  // Perforated honeycomb hex holes revealing dark acoustic foam behind
  const hexR = 6.2;
  const dx = hexR * 2.15;
  const dy = hexR * 1.88;
  let row = 0;
  for (let y = -dy; y < size + dy; y += dy) {
    const xOff = (row % 2) * (dx * 0.5);
    for (let x = -dx; x < size + dx; x += dx) {
      const cx = x + xOff;
      const cy = y;
      // Draw hex hole on both albedo and bump maps
      for (const [ctx, fill] of [
        [mctx, '#090b0f'],
        [bctx, '#181818'],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
          const px = cx + Math.cos(a) * hexR;
          const py = cy + Math.sin(a) * hexR;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
    row++;
  }

  const map = new THREE.CanvasTexture(mapCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 2);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    2,
    size / 2,
    size / 2,
    size / 2
  );
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.75)');
  grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.2)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDjFasciaTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#05070a';
  ctx.fillRect(0, 0, w, h);

  // Geometric stage LED pixel bars
  const cols = 32;
  const rows = 12;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const distCenter = Math.abs(c - cols / 2 + 0.5) / (cols / 2);
      const distRow = Math.abs(r - rows / 2 + 0.5) / (rows / 2);
      const intensity = Math.max(0.08, 1 - (distCenter * 0.7 + distRow * 0.5));
      ctx.fillStyle = `rgba(255, 255, 255, ${(intensity * 0.85).toFixed(2)})`;
      ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createSmokeCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  // Layer soft turbulent off-center puffs for organic volumetric stage smoke
  const puffs = [
    { x: 0.5, y: 0.5, r: 0.44, a: 0.34 },
    { x: 0.38, y: 0.44, r: 0.31, a: 0.28 },
    { x: 0.62, y: 0.46, r: 0.29, a: 0.26 },
    { x: 0.46, y: 0.62, r: 0.32, a: 0.26 },
    { x: 0.58, y: 0.36, r: 0.26, a: 0.22 },
    { x: 0.34, y: 0.58, r: 0.24, a: 0.2 },
    { x: 0.65, y: 0.6, r: 0.25, a: 0.2 },
    { x: 0.5, y: 0.48, r: 0.22, a: 0.25 },
  ];

  for (const p of puffs) {
    const cx = p.x * size;
    const cy = p.y * size;
    const rad = p.r * size;
    const grad = ctx.createRadialGradient(cx, cy, rad * 0.08, cx, cy, rad);
    grad.addColorStop(0, `rgba(255, 255, 255, ${p.a})`);
    grad.addColorStop(0.45, `rgba(240, 246, 255, ${(p.a * 0.62).toFixed(3)})`);
    grad.addColorStop(0.8, `rgba(220, 232, 248, ${(p.a * 0.18).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(200, 220, 245, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
