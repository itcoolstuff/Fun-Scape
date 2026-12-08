import { MediaType } from '../types/venue';

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

export const MAX_IMAGE_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_VIDEO_FILE_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_BARCODE_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface MediaValidationResult {
  valid: boolean;
  mediaType?: MediaType;
  error?: string;
}

/**
 * Validates uploaded spherical photo or video files for supported formats and safe size bounds.
 */
export function validateTourMediaFile(file: File): MediaValidationResult {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();

  const isAllowedImage =
    (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime) ||
    (!mime && /\.(jpe?g|png|webp)$/.test(name));
  const isAllowedVideo =
    (ALLOWED_VIDEO_MIME_TYPES as readonly string[]).includes(mime) ||
    (!mime && /\.(mp4|webm|mov)$/.test(name));

  if (!isAllowedImage && !isAllowedVideo) {
    return {
      valid: false,
      error:
        'Unsupported file format. Upload a JPG, PNG, or WebP photo, or an MP4/WebM/MOV video.',
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      error: 'The selected file is empty.',
    };
  }

  if (isAllowedImage && file.size > MAX_IMAGE_FILE_BYTES) {
    return {
      valid: false,
      error: 'Photo exceeds the 15 MB limit. Please compress or choose a smaller image.',
    };
  }

  if (isAllowedVideo && file.size > MAX_VIDEO_FILE_BYTES) {
    return {
      valid: false,
      error: 'Video exceeds the 100 MB limit. Please upload a shorter clip under 100 MB.',
    };
  }

  return {
    valid: true,
    mediaType: isAllowedVideo ? 'video' : 'photo',
  };
}

/**
 * Validates an uploaded barcode/QR image file before client-side decoding.
 */
export function validateBarcodeImageFile(file: File): { valid: boolean; error?: string } {
  const mime = (file.type || '').toLowerCase();
  const isImage = mime.startsWith('image/') && !mime.includes('svg');
  if (!isImage) {
    return {
      valid: false,
      error: 'Please upload a raster image file (PNG, JPG, or WebP) containing the barcode or QR code.',
    };
  }
  if (file.size <= 0 || file.size > MAX_BARCODE_IMAGE_BYTES) {
    return {
      valid: false,
      error: 'Barcode image must be between 1 byte and 10 MB.',
    };
  }
  return { valid: true };
}

/**
 * Sanitizes decoded barcode/QR payloads so control characters or HTML brackets cannot leak into UI/storage.
 */
export function sanitizeBarcodeText(rawCode: string): string {
  return rawCode
    .replace(/[\u0000-\u001F\u007F<>`"'\\]/g, '')
    .trim()
    .slice(0, 128);
}

/**
 * Sanitizes media URLs used for 3D textures and videos.
 * Blocks javascript:, data:text/html, vbscript:, and unknown protocols.
 * Set allowBlob=false when validating persisted database URLs.
 */
export function sanitizeMediaUrl(
  rawUrl: string | undefined | null,
  options: { allowBlob?: boolean } = {}
): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  // Canonical bundled showcase assets
  if (trimmed.startsWith('/src/assets/images/') && !trimmed.includes('..')) {
    return trimmed;
  }

  // Session-only blob: URLs (allowed in local preview, forbidden for cloud persistence)
  if (trimmed.startsWith('blob:')) {
    return options.allowBlob ? trimmed : null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Sanitizes external links such as Google Maps place URIs before rendering <a href>.
 */
export function sanitizeExternalHttpsUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Returns true if the URL is a different origin from the current page (requires CORS attribute for WebGL).
 */
export function isCrossOriginHttpUrl(url: string): boolean {
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return false;
  }
  if (typeof window === 'undefined') return true;
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.origin !== window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Normalizes yaw angle degrees into [0, 360).
 */
export function normalizeHeadingDeg(rad: number): number {
  const deg = Math.round((rad * 180) / Math.PI);
  return ((deg % 360) + 360) % 360;
}
