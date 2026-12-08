import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ARCHITECTURAL_TOURS, PANORAMA_ASSETS } from '../data/tourPresets';
import {
  MAX_IMAGE_FILE_BYTES,
  MAX_VIDEO_FILE_BYTES,
  normalizeHeadingDeg,
  sanitizeBarcodeText,
  sanitizeExternalHttpsUrl,
  sanitizeMediaUrl,
  validateBarcodeImageFile,
  validateTourMediaFile,
} from './tourSecurity';

describe('3D Tour URL & Input Sanitization', () => {
  it('blocks unsafe media URL schemes (javascript:, data:, http:, blob: when disallowed)', () => {
    assert.equal(sanitizeMediaUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeMediaUrl('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(sanitizeMediaUrl('http://example.com/pano.jpg'), null);
    assert.equal(sanitizeMediaUrl('/src/assets/images/../../secret.txt'), null);
    assert.equal(sanitizeMediaUrl('blob:https://app.example/123', { allowBlob: false }), null);
  });

  it('allows canonical showcase paths, HTTPS URLs, and session blob URLs only when opted in', () => {
    assert.equal(sanitizeMediaUrl(PANORAMA_ASSETS.speakeasy_bar), PANORAMA_ASSETS.speakeasy_bar);
    assert.equal(
      sanitizeMediaUrl('https://firebasestorage.googleapis.com/v0/b/demo/o/pano.jpg?alt=media'),
      'https://firebasestorage.googleapis.com/v0/b/demo/o/pano.jpg?alt=media'
    );
    assert.equal(
      sanitizeMediaUrl('blob:https://app.example/123', { allowBlob: true }),
      'blob:https://app.example/123'
    );
  });

  it('blocks unsafe external map URIs and allows only https:// links', () => {
    assert.equal(sanitizeExternalHttpsUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeExternalHttpsUrl('http://maps.google.com/?q=1'), null);
    assert.equal(
      sanitizeExternalHttpsUrl('https://maps.google.com/?cid=123'),
      'https://maps.google.com/?cid=123'
    );
  });

  it('sanitizes decoded barcode payloads against control chars and HTML brackets', () => {
    assert.equal(sanitizeBarcodeText('  SH-BAR-01\n<script>  '), 'SH-BAR-01script');
    assert.equal(sanitizeBarcodeText('A'.repeat(200)).length, 128);
  });

  it('normalizes yaw heading degrees cleanly into [0, 360)', () => {
    assert.equal(normalizeHeadingDeg(0), 0);
    assert.equal(normalizeHeadingDeg(-Math.PI / 2), 270);
    assert.equal(normalizeHeadingDeg(Math.PI * 2.5), 90);
  });
});

describe('Uploaded Tour Photo/Video & Barcode File Validation', () => {
  it('accepts valid JPEG/PNG/WebP images and MP4/WebM videos within limits', () => {
    const img = new File([new Uint8Array(1024)], 'lobby.jpg', { type: 'image/jpeg' });
    const vid = new File([new Uint8Array(2048)], 'lounge360.mp4', { type: 'video/mp4' });
    assert.deepEqual(validateTourMediaFile(img), { valid: true, mediaType: 'photo' });
    assert.deepEqual(validateTourMediaFile(vid), { valid: true, mediaType: 'video' });
  });

  it('rejects SVG, HTML, empty, and oversized files', () => {
    const svg = new File(['<svg onload=alert(1)/>'], 'evil.svg', { type: 'image/svg+xml' });
    const empty = new File([], 'empty.jpg', { type: 'image/jpeg' });
    const bigImg = { name: 'huge.png', type: 'image/png', size: MAX_IMAGE_FILE_BYTES + 1 } as File;
    const bigVid = { name: 'huge.mp4', type: 'video/mp4', size: MAX_VIDEO_FILE_BYTES + 1 } as File;

    assert.equal(validateTourMediaFile(svg).valid, false);
    assert.equal(validateTourMediaFile(empty).valid, false);
    assert.equal(validateTourMediaFile(bigImg).valid, false);
    assert.equal(validateTourMediaFile(bigVid).valid, false);
    assert.equal(validateBarcodeImageFile(svg).valid, false);
  });
});

describe('Showcase 3D Tour Integrity & Local Assets', () => {
  it('verifies all showcase scenes reference existing JPEG assets and valid portal targets', () => {
    Object.values(ARCHITECTURAL_TOURS).forEach((tour) => {
      const sceneIds = new Set(tour.scenes.map((s) => s.id));
      assert.ok(tour.scenes.length >= 2);

      tour.scenes.forEach((scene) => {
        assert.equal(sanitizeMediaUrl(scene.mediaUrl, { allowBlob: false }), scene.mediaUrl);
        const diskPath = path.resolve(process.cwd(), scene.mediaUrl.replace(/^\//, ''));
        assert.equal(fs.existsSync(diskPath), true);

        scene.hotspots.forEach((hs) => {
          if (hs.type === 'portal') {
            assert.ok(hs.targetSceneId);
            assert.equal(sceneIds.has(hs.targetSceneId!), true);
          }
        });
      });
    });
  });
});
