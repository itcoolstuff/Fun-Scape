import * as THREE from 'three';

export interface EquirectangularOptions {
  maxTextureSize?: number;
  lowMemoryMode?: boolean;
}

/**
 * Converts any panoramic or wide photo into a seamless 2:1 equirectangular
 * spherical texture with mirrored seam blending and zenith/nadir grading
 * so there are zero harsh seams or polar tears on the 3D sphere.
 */
export function buildEquirectangularTextureFromImage(
  img: HTMLImageElement,
  maxAnisotropy: number,
  options: EquirectangularOptions = {}
): THREE.CanvasTexture {
  const maxTex = options.maxTextureSize && options.maxTextureSize > 0 ? options.maxTextureSize : 4096;
  const preferredWidth = options.lowMemoryMode ? 1024 : 2048;
  const width = Math.min(preferredWidth, maxTex);
  const height = Math.round(width / 2);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context for panorama texture.');
  }

  // Rich warm-dark architectural base fill
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#0C0E14');
  bgGrad.addColorStop(0.22, '#171922');
  bgGrad.addColorStop(0.5, '#1D1A16');
  bgGrad.addColorStop(0.82, '#141312');
  bgGrad.addColorStop(1, '#090A0E');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const srcWidth = img.naturalWidth || img.width || width;
  const srcHeight = img.naturalHeight || img.height || height;
  const aspectRatio = srcWidth / Math.max(srcHeight, 1);

  const bandTop = Math.round(height * 0.14);
  const bandHeight = Math.round(height * 0.72);
  const fadePad = Math.round(height * 0.11);

  if (aspectRatio >= 1.9 && aspectRatio <= 2.15) {
    // True 2:1 equirectangular panorama: draw full frame directly
    ctx.drawImage(img, 0, 0, width, height);
  } else {
    // Wide/standard photo: mirror-tile horizontally so there is zero 180-degree seam
    const halfW = width / 2;
    ctx.save();
    ctx.drawImage(img, 0, bandTop, halfW, bandHeight);
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, bandTop, halfW, bandHeight);
    ctx.restore();

    // Soft zenith vignette
    const topFade = ctx.createLinearGradient(0, 0, 0, bandTop + fadePad);
    topFade.addColorStop(0, 'rgba(11, 13, 18, 0.96)');
    topFade.addColorStop(0.55, 'rgba(14, 16, 22, 0.65)');
    topFade.addColorStop(1, 'rgba(14, 16, 22, 0)');
    ctx.fillStyle = topFade;
    ctx.fillRect(0, 0, width, bandTop + fadePad);

    // Soft nadir floor fade
    const bottomStart = bandTop + bandHeight - fadePad;
    const bottomFade = ctx.createLinearGradient(0, bottomStart, 0, height);
    bottomFade.addColorStop(0, 'rgba(12, 11, 10, 0)');
    bottomFade.addColorStop(0.55, 'rgba(12, 11, 10, 0.72)');
    bottomFade.addColorStop(1, 'rgba(9, 10, 14, 0.98)');
    ctx.fillStyle = bottomFade;
    ctx.fillRect(0, bottomStart, width, height - bottomStart);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.max(1, maxAnisotropy);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function createCompassDialTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Deep matte obsidian dial face
  const rad = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.48);
  rad.addColorStop(0, '#1B1E26');
  rad.addColorStop(0.75, '#111319');
  rad.addColorStop(1, '#0A0B0F');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Concentric brass hairlines
  ctx.strokeStyle = 'rgba(212, 175, 99, 0.42)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 430, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(212, 175, 99, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 330, 0, Math.PI * 2);
  ctx.stroke();

  // Azimuth degree ticks
  for (let deg = 0; deg < 360; deg += 5) {
    const angle = (deg * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const isMedium = deg % 15 === 0;
    const rOuter = 420;
    const rInner = isMajor ? 380 : isMedium ? 394 : 406;

    ctx.strokeStyle = isMajor ? '#D4AF63' : 'rgba(244, 243, 238, 0.35)';
    ctx.lineWidth = isMajor ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * rInner, cy + Math.sin(angle) * rInner);
    ctx.lineTo(cx + Math.cos(angle) * rOuter, cy + Math.sin(angle) * rOuter);
    ctx.stroke();
  }

  // Cardinal markings
  const cardinals: Array<{ label: string; angle: number }> = [
    { label: 'N', angle: -Math.PI / 2 },
    { label: 'E', angle: 0 },
    { label: 'S', angle: Math.PI / 2 },
    { label: 'W', angle: Math.PI },
  ];
  ctx.font = '600 54px "Cormorant Garamond", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  cardinals.forEach(({ label, angle }) => {
    const r = 278;
    ctx.fillStyle = label === 'N' ? '#D4AF63' : '#EAE6DC';
    ctx.fillText(label, cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createBrushedMetalRoughnessMap(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#555555';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const v = Math.floor(70 + Math.random() * 65);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
