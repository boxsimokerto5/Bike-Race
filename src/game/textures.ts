import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  bannerMap: THREE.CanvasTexture;
  boostMap: THREE.CanvasTexture;
  shadowMap: THREE.CanvasTexture;
  gravelMap: THREE.CanvasTexture;
  jerseyPatterns: Map<string, THREE.CanvasTexture>;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Base asphalt
  ctx.fillStyle = '#2c313a';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const rand = seededRand(4207);
  // Subtle tire wear tracks along lanes
  const gradLeft = ctx.createLinearGradient(size * 0.16, 0, size * 0.44, 0);
  gradLeft.addColorStop(0, 'rgba(18,22,28,0)');
  gradLeft.addColorStop(0.5, 'rgba(18,22,28,0.28)');
  gradLeft.addColorStop(1, 'rgba(18,22,28,0)');
  ctx.fillStyle = gradLeft;
  ctx.fillRect(0, 0, size, size);

  const gradRight = ctx.createLinearGradient(size * 0.56, 0, size * 0.84, 0);
  gradRight.addColorStop(0, 'rgba(18,22,28,0)');
  gradRight.addColorStop(0.5, 'rgba(18,22,28,0.28)');
  gradRight.addColorStop(1, 'rgba(18,22,28,0)');
  ctx.fillStyle = gradRight;
  ctx.fillRect(0, 0, size, size);

  // Aggregate speckles
  for (let i = 0; i < 11000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 2.2;
    const shade = Math.floor(34 + rand() * 44);
    ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 6}, 0.55)`;
    ctx.fillRect(x, y, s, s);

    const bShade = Math.floor(90 + rand() * 80);
    bCtx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
    bCtx.fillRect(x, y, s, s);
  }

  // Crisp outer white edge lines (left & right shoulders)
  ctx.fillStyle = '#e8edf2';
  ctx.fillRect(14, 0, 12, size);
  ctx.fillRect(size - 26, 0, 12, size);

  // Subtle bike lane inner dashed lines
  ctx.fillStyle = 'rgba(241, 245, 249, 0.35)';
  for (let y = 0; y < size; y += 64) {
    ctx.fillRect(size * 0.27, y, 4, 28);
    ctx.fillRect(size * 0.73 - 4, y, 4, 28);
  }

  // Center warm-amber dashed racing line
  ctx.fillStyle = '#f5b82e';
  for (let y = 16; y < size; y += 128) {
    ctx.fillRect(size / 2 - 5, y, 10, 70);
  }

  return {
    map: configureTexture(colorCanvas, true, anisotropy, 1, 1),
    bump: configureTexture(bumpCanvas, false, anisotropy, 1, 1),
  };
}

function createCurbTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const stripes = 4;
  const stripeH = canvas.height / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f1f5f9';
    ctx.fillRect(0, i * stripeH, canvas.width, stripeH);
  }
  // Subtle concrete bevel shading
  const shade = ctx.createLinearGradient(0, 0, canvas.width, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.22)');
  shade.addColorStop(0.25, 'rgba(255,255,255,0.12)');
  shade.addColorStop(0.8, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  return configureTexture(canvas, true, anisotropy, 1, 1);
}

function createGrassTexture(anisotropy: number, baseHex: string, lightHex: string, darkHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const rand = seededRand(9181);
  for (let i = 0; i < 4500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1 + rand() * 3.5;
    const h = 3 + rand() * 7;
    ctx.fillStyle = rand() > 0.45 ? lightHex : darkHex;
    ctx.globalAlpha = 0.25 + rand() * 0.22;
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalAlpha = 1;
  return configureTexture(canvas, true, anisotropy, 24, 24);
}

function createBannerTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  // Dark obsidian header band
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Checkered left & right columns
  const sq = 24;
  for (let row = 0; row < canvas.height / sq; row++) {
    for (let col = 0; col < 6; col++) {
      const isWhite = (row + col) % 2 === 0;
      ctx.fillStyle = isWhite ? '#f8fafc' : '#111827';
      ctx.fillRect(col * sq, row * sq, sq, sq);
      ctx.fillRect(canvas.width - (col + 1) * sq, row * sq, sq, sq);
    }
  }

  // Amber & red racing stripes
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(144, 0, canvas.width - 288, 12);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(144, canvas.height - 12, canvas.width - 288, 12);

  // Title text
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 72px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START  ·  FINISH', canvas.width / 2, canvas.height / 2 + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createBoostTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Subtle glowing backing
  const bg = ctx.createLinearGradient(0, canvas.height, 0, 0);
  bg.addColorStop(0, 'rgba(245, 158, 11, 0.25)');
  bg.addColorStop(0.5, 'rgba(251, 191, 36, 0.55)');
  bg.addColorStop(1, 'rgba(245, 158, 11, 0.25)');
  ctx.fillStyle = bg;
  ctx.fillRect(18, 0, canvas.width - 36, canvas.height);

  // 3 forward chevrons pointing -Y (toward forward texture UV)
  for (let i = 0; i < 3; i++) {
    const yBase = 110 + i * 145;
    ctx.strokeStyle = i === 1 ? '#ffffff' : '#fbbf24';
    ctx.lineWidth = 28;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(48, yBase + 62);
    ctx.lineTo(canvas.width / 2, yBase - 18);
    ctx.lineTo(canvas.width - 48, yBase + 62);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.5,
  );
  grad.addColorStop(0, 'rgba(10, 14, 22, 0.85)');
  grad.addColorStop(0.55, 'rgba(10, 14, 22, 0.42)');
  grad.addColorStop(1, 'rgba(10, 14, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createGravelTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.12,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, 'rgba(168, 134, 92, 0.92)');
  grad.addColorStop(0.75, 'rgba(148, 118, 82, 0.72)');
  grad.addColorStop(1, 'rgba(148, 118, 82, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const rand = seededRand(5513);
  for (let i = 0; i < 650; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * size * 0.42;
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    const s = 1.5 + rand() * 3.5;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(92,72,50,0.65)' : 'rgba(220,196,158,0.6)';
    ctx.fillRect(x, y, s, s);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

export function createJerseyTexture(jerseyHex: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = jerseyHex;
  ctx.fillRect(0, 0, 256, 256);

  // Diagonal racing chest sash & shoulder stripes
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 108, 256, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 96, 256, 8);
  ctx.fillRect(0, 140, 256, 6);

  // Subtle dark lower trim & bib number plate on back
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.fillRect(0, 210, 256, 46);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildTextureSet(
  anisotropy: number,
  groundBase: string,
  groundLight: string,
  groundDark: string,
): ProceduralTextureSet {
  const asphalt = createAsphaltTextures(anisotropy);
  const curbMap = createCurbTexture(anisotropy);
  const grassMap = createGrassTexture(anisotropy, groundBase, groundLight, groundDark);
  const bannerMap = createBannerTexture(anisotropy);
  const boostMap = createBoostTexture(anisotropy);
  const shadowMap = createContactShadowTexture();
  const gravelMap = createGravelTexture(anisotropy);
  const jerseyPatterns = new Map<string, THREE.CanvasTexture>();

  return {
    asphaltMap: asphalt.map,
    asphaltBump: asphalt.bump,
    curbMap,
    grassMap,
    bannerMap,
    boostMap,
    shadowMap,
    gravelMap,
    jerseyPatterns,
    dispose() {
      asphalt.map.dispose();
      asphalt.bump.dispose();
      curbMap.dispose();
      grassMap.dispose();
      bannerMap.dispose();
      boostMap.dispose();
      shadowMap.dispose();
      gravelMap.dispose();
      jerseyPatterns.forEach((t) => t.dispose());
      jerseyPatterns.clear();
    },
  };
}
