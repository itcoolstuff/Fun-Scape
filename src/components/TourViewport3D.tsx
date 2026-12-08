import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  Calendar,
  Compass,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCw,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { TourHotspot, TourScene, VenueCategory } from '../types/venue';
import { buildEquirectangularTextureFromImage } from '../three/tourMaterials';
import {
  CompassPedestalRig,
  createCompassPedestal,
  createSpatialBeacon,
  SpatialBeaconHandle,
} from '../three/tourProps';
import {
  isCrossOriginHttpUrl,
  normalizeHeadingDeg,
  sanitizeMediaUrl,
} from '../utils/tourSecurity';

interface TourViewport3DProps {
  venueName: string;
  venueCategory: VenueCategory;
  venueSubtitle: string;
  scenes: TourScene[];
  activeSceneId: string;
  onSelectScene: (sceneId: string) => void;
  onHotspotReserve: (seatingArea?: string) => void;
  onHotspotEvent: () => void;
  onSwitchToMap: () => void;
}

interface ProjectedHotspot {
  hotspot: TourHotspot;
  x: number;
  y: number;
  visible: boolean;
}

interface GlCapability {
  supported: boolean;
  isSoftwareGl: boolean;
}

// Pre-allocated scratch math objects (zero GC in animation loop)
const _projVec = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _toTarget = new THREE.Vector3();

// Module-level cached WebGL capability probe to avoid repeated context churn under StrictMode
let cachedGlCapability: GlCapability | null = null;

function detectWebGLCapability(): GlCapability {
  if (cachedGlCapability) return cachedGlCapability;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) {
      cachedGlCapability = { supported: false, isSoftwareGl: true };
      return cachedGlCapability;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedGlCapability = { supported: true, isSoftwareGl };
    return cachedGlCapability;
  } catch {
    cachedGlCapability = { supported: false, isSoftwareGl: true };
    return cachedGlCapability;
  }
}

export const TourViewport3D: React.FC<TourViewport3DProps> = ({
  venueName,
  venueCategory,
  venueSubtitle,
  scenes,
  activeSceneId,
  onSelectScene,
  onHotspotReserve,
  onHotspotEvent,
  onSwitchToMap,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeScene = scenes.find((s) => s.id === activeSceneId) || scenes[0];

  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [fov, setFov] = useState(72);
  const [headingDeg, setHeadingDeg] = useState(0);
  const [videoPlaying, setVideoPlaying] = useState(true);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [mediaStatus, setMediaStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [projectedHotspots, setProjectedHotspots] = useState<ProjectedHotspot[]>([]);
  const [hoveredHotspotId, setHoveredHotspotId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Refs synced into Three.js loop without tearing down WebGL
  const autoOrbitRef = useRef(autoOrbit);
  const targetFovRef = useRef(fov);
  const activeSceneRef = useRef(activeScene);
  const onSelectSceneRef = useRef(onSelectScene);
  const onHotspotReserveRef = useRef(onHotspotReserve);
  const onHotspotEventRef = useRef(onHotspotEvent);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const sceneUpdaterRef = useRef<((sceneData: TourScene) => void) | null>(null);
  const lastProjectedSnapshotRef = useRef<string>('');
  const lastHeadingRef = useRef<number>(-1);

  useEffect(() => {
    autoOrbitRef.current = autoOrbit;
  }, [autoOrbit]);

  useEffect(() => {
    targetFovRef.current = fov;
  }, [fov]);

  useEffect(() => {
    activeSceneRef.current = activeScene;
  }, [activeScene]);

  useEffect(() => {
    onSelectSceneRef.current = onSelectScene;
    onHotspotReserveRef.current = onHotspotReserve;
    onHotspotEventRef.current = onHotspotEvent;
  }, [onSelectScene, onHotspotReserve, onHotspotEvent]);

  // Keyboard shortcut H to toggle Cinema / Zen HUD
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        setControlsCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  // Initialize Three.js WebGL lifecycle once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const capability = detectWebGLCapability();
    if (!capability.supported) {
      setWebglUnavailable(true);
      return;
    }

    const isSoftwareGl = capability.isSoftwareGl;
    const isCompactViewport = window.innerWidth < 768;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    setWebglUnavailable(false);

    const initialW = container.clientWidth > 0 ? container.clientWidth : window.innerWidth || 800;
    const initialH = container.clientHeight > 0 ? container.clientHeight : 560;
    let lastMeasuredW = initialW;
    let lastMeasuredH = initialH;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initialW, initialH, false);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0d11);
    scene.fog = new THREE.FogExp2(0x0b0d11, 0.008);

    const camera = new THREE.PerspectiveCamera(72, initialW / initialH, 0.1, 150);
    camera.position.set(0, 0, 0);

    // Studio environment reflection via RoomEnvironment
    let envTexture: THREE.Texture | null = null;
    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTexture;
      pmremGenerator.dispose();
    } catch {
      envTexture = null;
    }

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xb8d0ff, 0x261e16, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe6c2, 1.8);
    keyLight.position.set(4, 7, 5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x88b4ff, 0.85);
    rimLight.position.set(-5, 3, -6);
    scene.add(rimLight);

    // Inverted high-res 360 panorama sphere: start obsidian dark (never blinding white) and ignore fog
    const sphereGeo = new THREE.SphereGeometry(64, 72, 48);
    sphereGeo.scale(-1, 1, 1);
    const sphereMat = new THREE.MeshBasicMaterial({
      color: 0x10131a,
      fog: false,
    });
    const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
    scene.add(sphereMesh);

    // Grounded composite 7-part architectural floor compass pedestal
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const maxTextureSize = renderer.capabilities.maxTextureSize || 2048;
    const compassRig: CompassPedestalRig = createCompassPedestal(maxAnisotropy, isSoftwareGl);
    compassRig.group.position.set(0, -2.35, 0);
    scene.add(compassRig.group);

    // Spatial beacon handles & media lifecycle
    const beaconGroup = new THREE.Group();
    scene.add(beaconGroup);
    let currentBeacons: SpatialBeaconHandle[] = [];
    let activeTexture: THREE.Texture | null = null;
    let activeVideo: HTMLVideoElement | null = null;
    let activeImage: HTMLImageElement | null = null;
    let videoCleanupFn: (() => void) | null = null;
    let loadSeq = 0;
    let disposed = false;
    let isContextLost = false;
    let hasInitializedCamera = false;

    const clearBeacons = () => {
      currentBeacons.forEach((b) => {
        beaconGroup.remove(b.group);
        b.dispose();
      });
      currentBeacons = [];
    };

    const cleanupMedia = () => {
      if (activeImage) {
        activeImage.onload = null;
        activeImage.onerror = null;
        activeImage = null;
      }
      if (videoCleanupFn) {
        videoCleanupFn();
        videoCleanupFn = null;
      }
      if (activeVideo) {
        activeVideo.pause();
        activeVideo.removeAttribute('src');
        activeVideo.load();
        activeVideo = null;
        videoElRef.current = null;
      }
      // Clear texture reference from material BEFORE disposing GPU texture
      sphereMat.map = null;
      sphereMat.color.setHex(0x10131a);
      sphereMat.needsUpdate = true;
      if (activeTexture) {
        activeTexture.dispose();
        activeTexture = null;
      }
    };

    // Camera spherical look state (smoothly damped)
    let targetYaw = THREE.MathUtils.degToRad(activeSceneRef.current?.initialYawDeg ?? 0);
    let targetPitch = THREE.MathUtils.degToRad(activeSceneRef.current?.initialPitchDeg ?? 0);
    let currentYaw = targetYaw;
    let currentPitch = targetPitch;
    let currentFov = targetFovRef.current;

    const loadSceneMediaAndHotspots = (sceneData: TourScene) => {
      if (disposed) return;
      const seq = ++loadSeq;

      targetYaw = THREE.MathUtils.degToRad(sceneData.initialYawDeg || 0);
      targetPitch = THREE.MathUtils.degToRad(sceneData.initialPitchDeg || 0);
      if (!hasInitializedCamera) {
        currentYaw = targetYaw;
        currentPitch = targetPitch;
        hasInitializedCamera = true;
      }

      clearBeacons();
      (sceneData.hotspots || []).forEach((hs) => {
        const beacon = createSpatialBeacon(hs, 13.5);
        beaconGroup.add(beacon.group);
        currentBeacons.push(beacon);
      });

      cleanupMedia();
      setAutoplayBlocked(false);
      setMediaStatus('loading');
      setMediaError(null);

      const safeUrl = sanitizeMediaUrl(sceneData.mediaUrl, { allowBlob: true });
      if (!safeUrl) {
        setMediaStatus('error');
        setMediaError('Invalid or unsupported media URL for this 3D node.');
        return;
      }

      const needsCors = isCrossOriginHttpUrl(safeUrl);

      if (sceneData.mediaType === 'video') {
        const video = document.createElement('video');
        // Set crossOrigin BEFORE src only for remote cross-origin streams (never for blob:/data:)
        if (needsCors) {
          video.crossOrigin = 'anonymous';
        }
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';

        const onLoadedData = () => {
          if (disposed || seq !== loadSeq) return;
          const videoTex = new THREE.VideoTexture(video);
          videoTex.colorSpace = THREE.SRGBColorSpace;
          videoTex.minFilter = THREE.LinearFilter;
          videoTex.magFilter = THREE.LinearFilter;
          videoTex.generateMipmaps = false;

          activeTexture = videoTex;
          sphereMat.color.setHex(0xffffff);
          sphereMat.map = videoTex;
          sphereMat.needsUpdate = true;
          setMediaStatus('ready');
          setMediaError(null);
        };

        const onVideoError = () => {
          if (disposed || seq !== loadSeq) return;
          setMediaStatus('error');
          setMediaError('Unable to decode or stream this 360° video. Check format (MP4/WebM) or CORS headers.');
        };

        const onPlay = () => {
          if (seq === loadSeq) {
            setVideoPlaying(true);
            setAutoplayBlocked(false);
          }
        };

        const onPause = () => {
          if (seq === loadSeq) {
            setVideoPlaying(false);
          }
        };

        video.addEventListener('loadeddata', onLoadedData);
        video.addEventListener('error', onVideoError);
        video.addEventListener('play', onPlay);
        video.addEventListener('pause', onPause);

        videoCleanupFn = () => {
          video.removeEventListener('loadeddata', onLoadedData);
          video.removeEventListener('error', onVideoError);
          video.removeEventListener('play', onPlay);
          video.removeEventListener('pause', onPause);
        };

        video.src = safeUrl;
        activeVideo = video;
        videoElRef.current = video;

        video.play().catch(() => {
          if (disposed || seq !== loadSeq) return;
          setVideoPlaying(false);
          setAutoplayBlocked(true);
        });
      } else {
        const img = new Image();
        activeImage = img;
        if (needsCors) {
          img.crossOrigin = 'anonymous';
        }

        img.onload = async () => {
          if (disposed || seq !== loadSeq) return;
          try {
            if (typeof img.decode === 'function') {
              await img.decode().catch(() => {});
            }
            if (disposed || seq !== loadSeq) return;
            const panoTex = buildEquirectangularTextureFromImage(img, maxAnisotropy, {
              maxTextureSize,
              lowMemoryMode: isSoftwareGl || isCompactViewport,
            });
            if (disposed || seq !== loadSeq) {
              panoTex.dispose();
              return;
            }
            activeTexture = panoTex;
            sphereMat.color.setHex(0xffffff);
            sphereMat.map = panoTex;
            sphereMat.needsUpdate = true;
            setMediaStatus('ready');
            setMediaError(null);
          } catch {
            if (disposed || seq !== loadSeq) return;
            setMediaStatus('error');
            setMediaError('Failed preparing panoramic texture for WebGL.');
          }
        };

        img.onerror = () => {
          if (disposed || seq !== loadSeq) return;
          setMediaStatus('error');
          setMediaError('Failed loading spherical image. Verify network access or CORS permissions.');
        };

        img.src = safeUrl;
      }
    };

    sceneUpdaterRef.current = loadSceneMediaAndHotspots;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer / drag / wheel / raycast interaction
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let isDragging = false;
    let dragMoved = false;
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
    let lastHoverCheck = 0;

    const triggerHotspot = (hotspot: TourHotspot) => {
      if (hotspot.type === 'portal' && hotspot.targetSceneId) {
        onSelectSceneRef.current(hotspot.targetSceneId);
      } else if (hotspot.type === 'reserve') {
        onHotspotReserveRef.current(hotspot.seatingArea);
      } else if (hotspot.type === 'event') {
        onHotspotEventRef.current();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      dragMoved = false;
      downX = e.clientX;
      downY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isDragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        if (Math.abs(e.clientX - downX) > 5 || Math.abs(e.clientY - downY) > 5) {
          dragMoved = true;
        }
        lastX = e.clientX;
        lastY = e.clientY;
        targetYaw -= dx * 0.0042;
        targetPitch = THREE.MathUtils.clamp(
          targetPitch + dy * 0.0036,
          THREE.MathUtils.degToRad(-55),
          THREE.MathUtils.degToRad(58)
        );
        return;
      }

      if (e.pointerType === 'touch') return;

      const now = performance.now();
      if (now - lastHoverCheck < 48) return;
      lastHoverCheck = now;

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const proxies = currentBeacons.map((b) => b.hitProxy);
      const hits = raycaster.intersectObjects(proxies, false);
      if (hits.length > 0) {
        const hs = hits[0].object.userData.hotspot as TourHotspot | undefined;
        setHoveredHotspotId(hs?.id ?? null);
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoveredHotspotId((prev) => (prev !== null ? null : prev));
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      try {
        if (renderer.domElement.hasPointerCapture(e.pointerId)) {
          renderer.domElement.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      const wasClick = isDragging && !dragMoved;
      isDragging = false;
      renderer.domElement.style.cursor = 'grab';

      if (wasClick) {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(
          currentBeacons.map((b) => b.hitProxy),
          false
        );
        if (hits.length > 0) {
          const hs = hits[0].object.userData.hotspot as TourHotspot | undefined;
          if (hs) triggerHotspot(hs);
        }
      }
    };

    const onPointerCancel = () => {
      isDragging = false;
      renderer.domElement.style.cursor = 'grab';
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const next = THREE.MathUtils.clamp(targetFovRef.current + e.deltaY * 0.04, 48, 92);
      targetFovRef.current = next;
      setFov(Math.round(next));
    };

    // Frame-paced animation loop
    let frameId = 0;
    let lastTime = performance.now();
    let lastHudSync = 0;

    function afterDraw(cb: () => void) {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext | null;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed || isContextLost) return;
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } catch {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function tick() {
      if (disposed || isContextLost) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      if (autoOrbitRef.current && !isDragging) {
        targetYaw += dt * 0.085;
      }

      // Frame-rate independent exponential damping
      currentYaw = THREE.MathUtils.damp(currentYaw, targetYaw, 8.5, dt);
      currentPitch = THREE.MathUtils.damp(currentPitch, targetPitch, 8.5, dt);
      currentFov = THREE.MathUtils.damp(currentFov, targetFovRef.current, 10, dt);

      if (Math.abs(camera.fov - currentFov) > 0.02) {
        camera.fov = currentFov;
        camera.updateProjectionMatrix();
      }

      const lookX = Math.cos(currentPitch) * Math.sin(currentYaw);
      const lookY = Math.sin(currentPitch);
      const lookZ = -Math.cos(currentPitch) * Math.cos(currentYaw);
      camera.lookAt(lookX, lookY, lookZ);

      compassRig.needle.rotation.y = -currentYaw;

      const elapsed = now * 0.001;
      for (let i = 0; i < currentBeacons.length; i++) {
        const b = currentBeacons[i];
        b.ring.rotation.z = elapsed * 0.65 + i;
        b.core.rotation.y = elapsed * 1.1;
        b.group.position.y = b.basePosition.y + Math.sin(elapsed * 2 + i * 1.4) * 0.12;
      }

      renderer.render(scene, camera);

      // Project hotspots to screen overlay at ~20Hz only when coordinates change
      if (now - lastHudSync > 50) {
        lastHudSync = now;
        const w = container?.clientWidth || lastMeasuredW || 1;
        const h = container?.clientHeight || lastMeasuredH || 1;
        camera.getWorldDirection(_camForward);

        const nextProjected: ProjectedHotspot[] = currentBeacons.map((b) => {
          _toTarget.copy(b.group.position).normalize();
          const inFront = _camForward.dot(_toTarget) > 0.18;
          _projVec.copy(b.group.position).project(camera);
          return {
            hotspot: b.hotspot,
            x: Math.round((( _projVec.x + 1) / 2) * w),
            y: Math.round(((-_projVec.y + 1) / 2) * h),
            visible: inFront && _projVec.z < 1,
          };
        });

        const snapshot = nextProjected
          .map((p) => `${p.hotspot.id}:${p.x},${p.y},${p.visible ? 1 : 0}`)
          .join('|');
        if (snapshot !== lastProjectedSnapshotRef.current) {
          lastProjectedSnapshotRef.current = snapshot;
          setProjectedHotspots(nextProjected);
        }

        const normalizedHeading = normalizeHeadingDeg(currentYaw);
        if (normalizedHeading !== lastHeadingRef.current) {
          lastHeadingRef.current = normalizedHeading;
          setHeadingDeg(normalizedHeading);
        }
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    const onContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      setContextLost(true);
    };

    const onContextRestored = () => {
      isContextLost = false;
      setContextLost(false);
      sphereMat.needsUpdate = true;
      lastTime = performance.now();
      frameId = requestAnimationFrame(tick);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const syncContainerSize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      if (w === lastMeasuredW && h === lastMeasuredH) return;
      lastMeasuredW = w;
      lastMeasuredH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        syncContainerSize();
      });
      resizeObserver.observe(container);
    }
    window.addEventListener('resize', syncContainerSize);

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      sceneUpdaterRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', syncContainerSize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      clearBeacons();
      cleanupMedia();
      compassRig.dispose();
      sphereGeo.dispose();
      sphereMat.dispose();
      if (envTexture) envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Single authoritative effect for loading or swapping active scene media & beacons
  useEffect(() => {
    if (activeScene && sceneUpdaterRef.current) {
      sceneUpdaterRef.current(activeScene);
    }
  }, [activeScene, reloadNonce]);

  const toggleVideoPlay = useCallback(() => {
    const vid = videoElRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid
        .play()
        .then(() => {
          setVideoPlaying(true);
          setAutoplayBlocked(false);
        })
        .catch(() => {
          setVideoPlaying(false);
          setAutoplayBlocked(true);
        });
    } else {
      vid.pause();
      setVideoPlaying(false);
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current?.parentElement;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  }, []);

  const handleLabelClick = useCallback(
    (hs: TourHotspot) => {
      if (hs.type === 'portal' && hs.targetSceneId) {
        onSelectScene(hs.targetSceneId);
      } else if (hs.type === 'reserve') {
        onHotspotReserve(hs.seatingArea);
      } else {
        onHotspotEvent();
      }
    },
    [onSelectScene, onHotspotReserve, onHotspotEvent]
  );

  const categoryLabel =
    venueCategory === 'bar'
      ? 'Bar & Lounge'
      : venueCategory === 'hotel'
      ? 'Boutique Hotel'
      : 'Restaurant';

  const safeFallbackUrl = activeScene
    ? sanitizeMediaUrl(activeScene.mediaUrl, { allowBlob: true })
    : null;

  return (
    <div className="relative w-full h-[calc(100vh-64px)] min-h-[560px] bg-[#0B0D11] overflow-hidden select-none">
      {/* Isolated WebGL Mount Container */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Graceful Fallback when WebGL2 is unavailable */}
      {webglUnavailable && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0B0D11]">
          {safeFallbackUrl && activeScene?.mediaType === 'photo' ? (
            <img
              src={safeFallbackUrl}
              alt={activeScene.title}
              className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
          ) : null}
          <div className="relative z-10 max-w-md mx-4 p-6 rounded-xl bg-[#0E1118]/92 border border-white/15 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-[#D4AF63] mx-auto" />
            <h2 className="font-display text-2xl font-semibold text-[#F4F3EE]">
              Interactive 2D Panorama Mode
            </h2>
            <p className="text-xs text-[#C8CCD4] leading-relaxed">
              WebGL hardware acceleration is unavailable in this browser session. You can still inspect rooms, switch nodes, check live events, and reserve tables below.
            </p>
            {activeScene?.hotspots?.length > 0 && (
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {activeScene.hotspots.map((hs) => (
                  <button
                    key={hs.id}
                    type="button"
                    onClick={() => handleLabelClick(hs)}
                    className="px-3 py-1.5 rounded-md bg-[#D4AF63] text-[#0B0D11] text-xs font-semibold"
                  >
                    {hs.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Scene Media Loading Indicator */}
      {!webglUnavailable && !contextLost && mediaStatus === 'loading' && (
        <div className="absolute inset-0 z-15 pointer-events-none flex items-center justify-center">
          <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-[#0E1118]/92 border border-white/12 text-xs text-[#EAE6DC]">
            <Loader2 className="w-4 h-4 text-[#D4AF63] animate-spin" />
            <span>Loading 360° {activeScene?.mediaType === 'video' ? 'video' : 'panorama'}...</span>
          </div>
        </div>
      )}

      {/* Scene Media Error State */}
      {!webglUnavailable && !contextLost && mediaStatus === 'error' && (
        <div className="absolute inset-0 z-25 flex items-center justify-center p-6 bg-[#0B0D11]/85">
          <div className="max-w-md p-5 rounded-xl bg-[#13161D] border border-[#D4AF63]/40 text-center space-y-3">
            <AlertTriangle className="w-7 h-7 text-[#D4AF63] mx-auto" />
            <p className="font-display text-xl font-semibold text-[#F4F3EE]">
              Unable to Load Room Media
            </p>
            <p className="text-xs text-[#B5BCC9]">
              {mediaError || 'The spherical asset for this room could not be loaded.'}
            </p>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF63] text-[#0B0D11] text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Scene</span>
            </button>
          </div>
        </div>
      )}

      {/* Autoplay Prompt for 360 Video */}
      {!webglUnavailable && activeScene?.mediaType === 'video' && autoplayBlocked && (
        <div className="absolute top-5 right-5 z-20">
          <button
            type="button"
            onClick={toggleVideoPlay}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF63] text-[#0B0D11] text-xs font-semibold shadow-lg"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Tap to Play 360° Video</span>
          </button>
        </div>
      )}

      {/* Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#0B0D11] text-center p-6">
          <p className="font-display text-2xl text-[#F4F3EE] mb-2">
            3D Graphics Context Interrupted
          </p>
          <p className="text-sm text-[#9CA3AF] max-w-md">
            Restoring spherical hardware acceleration. Drag or refresh if the view remains paused.
          </p>
        </div>
      )}

      {/* Projected Interactive 3D Hotspot Labels */}
      {!webglUnavailable && (
        <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
          {projectedHotspots.map(({ hotspot, x, y, visible }) => {
            if (!visible) return null;
            const isHovered = hoveredHotspotId === hotspot.id;
            return (
              <button
                key={hotspot.id}
                type="button"
                onClick={() => handleLabelClick(hotspot)}
                style={{
                  transform: `translate(${x}px, ${y - 34}px) translate(-50%, -100%)`,
                }}
                className={`pointer-events-auto absolute top-0 left-0 px-3 py-1.5 rounded-md text-xs font-medium tracking-wide transition-colors duration-150 border whitespace-nowrap ${
                  isHovered
                    ? 'bg-[#D4AF63] text-[#0B0D11] border-[#E7C882] shadow-lg'
                    : 'bg-[#0E1118]/90 text-[#F4F3EE] border-white/15 hover:border-[#D4AF63]'
                }`}
              >
                {hotspot.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Top-Left Minimal Architectural Title Overlay */}
      <div className="absolute top-5 left-5 z-20 max-w-md bg-[#0E1118]/92 border border-white/12 rounded-lg px-4 py-3 pointer-events-auto">
        <div className="flex items-center gap-2 text-xs text-[#D4AF63] tracking-wide">
          <span>{categoryLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{activeScene?.title}</span>
          {activeScene?.mediaType === 'video' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Video className="w-3 h-3" /> 360° Video
              </span>
            </>
          )}
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F3EE] leading-tight mt-0.5 text-balance">
          {venueName}
        </h1>
        <p className="text-xs text-[#9DA4B2] mt-1 line-clamp-1">{venueSubtitle}</p>
      </div>

      {/* Bottom Collapsible Control Dock (Cinema / Zen Drawer) */}
      <div
        className={`absolute left-1/2 -translate-x-1/2 z-20 w-[min(940px,94vw)] transition-transform duration-300 ease-out ${
          controlsCollapsed ? 'bottom-0 translate-y-[calc(100%-36px)]' : 'bottom-5 translate-y-0'
        }`}
      >
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={() => setControlsCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-t-md bg-[#11151E]/95 border border-b-0 border-white/15 text-[11px] font-medium text-[#C8CCD4] hover:text-[#F4F3EE] whitespace-nowrap shrink-0"
          >
            {controlsCollapsed ? (
              <>
                <Eye className="w-3.5 h-3.5" /> Show Tour Controls (H)
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5" /> Hide Controls (H)
              </>
            )}
          </button>
        </div>

        <div className="bg-[#11151E]/95 border border-white/15 rounded-xl px-4 py-3 shadow-2xl flex flex-wrap items-center justify-between gap-3">
          {/* Room Switcher Segmented Tabs */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {scenes.map((sceneItem) => {
              const active = sceneItem.id === activeScene?.id;
              return (
                <button
                  key={sceneItem.id}
                  type="button"
                  onClick={() => onSelectScene(sceneItem.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#D4AF63] text-[#0B0D11]'
                      : 'bg-[#191E29] text-[#C8CCD4] hover:text-[#F4F3EE] hover:bg-[#222836]'
                  }`}
                >
                  {sceneItem.title}
                </button>
              );
            })}
          </div>

          {/* Camera & Playback Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181C26] text-xs text-[#9DA4B2] font-mono-tabular">
              <Compass className="w-3.5 h-3.5 text-[#D4AF63]" />
              <span>{String(headingDeg).padStart(3, '0')}°</span>
              <span aria-hidden="true">/</span>
              <span>FOV {fov}°</span>
            </div>

            <button
              type="button"
              onClick={() => setFov((f) => Math.max(48, f - 8))}
              title="Zoom In"
              className="p-2 rounded-md bg-[#181C26] text-[#C8CCD4] hover:text-[#F4F3EE] hover:bg-[#222836]"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setFov((f) => Math.min(92, f + 8))}
              title="Zoom Out"
              className="p-2 rounded-md bg-[#181C26] text-[#C8CCD4] hover:text-[#F4F3EE] hover:bg-[#222836]"
            >
              <ZoomOut className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setAutoOrbit((a) => !a)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                autoOrbit
                  ? 'bg-[#222836] text-[#D4AF63] border border-[#D4AF63]/40'
                  : 'bg-[#181C26] text-[#C8CCD4] hover:text-[#F4F3EE]'
              }`}
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Auto-Pan</span>
            </button>

            {activeScene?.mediaType === 'video' && (
              <button
                type="button"
                onClick={toggleVideoPlay}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181C26] text-xs font-medium text-[#F4F3EE] hover:bg-[#222836] whitespace-nowrap shrink-0"
              >
                {videoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{videoPlaying ? 'Pause' : 'Play'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              title="Toggle Fullscreen"
              className="p-2 rounded-md bg-[#181C26] text-[#C8CCD4] hover:text-[#F4F3EE] hover:bg-[#222836]"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>

          {/* Primary Venue Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSwitchToMap}
              className="px-3 py-1.5 rounded-md bg-[#181C26] hover:bg-[#222836] text-xs font-medium text-[#EAE6DC] whitespace-nowrap shrink-0"
            >
              Nearby Map
            </button>
            <button
              type="button"
              onClick={onHotspotEvent}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#181C26] hover:bg-[#222836] text-xs font-medium text-[#EAE6DC] whitespace-nowrap shrink-0"
            >
              <Calendar className="w-3.5 h-3.5 text-[#D4AF63]" />
              <span>Events</span>
            </button>
            <button
              type="button"
              onClick={() => onHotspotReserve()}
              className="px-4 py-1.5 rounded-md bg-[#D4AF63] hover:bg-[#E2BE74] text-xs font-semibold text-[#0B0D11] whitespace-nowrap shrink-0"
            >
              Reserve Space
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
