import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Calendar,
  Compass,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Pause,
  Play,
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

// Pre-allocated scratch math objects (zero GC in animation loop)
const _projVec = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _toTarget = new THREE.Vector3();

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
  const [contextLost, setContextLost] = useState(false);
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

  // Scene imperative controller refs
  const sceneUpdaterRef = useRef<((sceneData: TourScene) => void) | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Detect software WebGL cleanly via renderer string
    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.cursor = 'grab';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0d11);
    scene.fog = new THREE.FogExp2(0x0b0d11, 0.008);

    const camera = new THREE.PerspectiveCamera(72, width / height, 0.1, 150);
    camera.position.set(0, 0, 0);

    // Mandatory studio environment reflection via RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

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

    // Inverted high-res 360 panorama sphere
    const sphereGeo = new THREE.SphereGeometry(64, 72, 48);
    sphereGeo.scale(-1, 1, 1);
    const sphereMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
    scene.add(sphereMesh);

    // Grounded composite 7-part architectural floor compass pedestal
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const compassRig: CompassPedestalRig = createCompassPedestal(maxAnisotropy, isSoftwareGl);
    compassRig.group.position.set(0, -2.35, 0);
    scene.add(compassRig.group);

    // Spatial beacon handles
    const beaconGroup = new THREE.Group();
    scene.add(beaconGroup);
    let currentBeacons: SpatialBeaconHandle[] = [];
    let activeTexture: THREE.Texture | null = null;
    let activeVideo: HTMLVideoElement | null = null;
    let loadSeq = 0;

    const clearBeacons = () => {
      currentBeacons.forEach((b) => {
        beaconGroup.remove(b.group);
        b.dispose();
      });
      currentBeacons = [];
    };

    const cleanupMedia = () => {
      if (activeVideo) {
        activeVideo.pause();
        activeVideo.removeAttribute('src');
        activeVideo.load();
        activeVideo = null;
        videoElRef.current = null;
      }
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
      const seq = ++loadSeq;
      targetYaw = THREE.MathUtils.degToRad(sceneData.initialYawDeg);
      targetPitch = THREE.MathUtils.degToRad(sceneData.initialPitchDeg);

      clearBeacons();
      sceneData.hotspots.forEach((hs) => {
        const beacon = createSpatialBeacon(hs, 13.5);
        beaconGroup.add(beacon.group);
        currentBeacons.push(beacon);
      });

      cleanupMedia();

      if (sceneData.mediaType === 'video') {
        const video = document.createElement('video');
        video.src = sceneData.mediaUrl;
        video.crossOrigin = 'anonymous';
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        video.play().catch(() => {
          // Autoplay may wait for user gesture; toggle button handles playback
        });
        activeVideo = video;
        videoElRef.current = video;
        setVideoPlaying(true);

        const videoTex = new THREE.VideoTexture(video);
        videoTex.colorSpace = THREE.SRGBColorSpace;
        videoTex.minFilter = THREE.LinearFilter;
        videoTex.magFilter = THREE.LinearFilter;
        activeTexture = videoTex;
        sphereMat.map = videoTex;
        sphereMat.needsUpdate = true;
      } else {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (seq !== loadSeq) return;
          const panoTex = buildEquirectangularTextureFromImage(img, maxAnisotropy);
          activeTexture = panoTex;
          sphereMat.map = panoTex;
          sphereMat.needsUpdate = true;
        };
        img.src = sceneData.mediaUrl;
      }
    };

    sceneUpdaterRef.current = loadSceneMediaAndHotspots;
    if (activeSceneRef.current) {
      loadSceneMediaAndHotspots(activeSceneRef.current);
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer / drag / wheel / raycast interaction
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let isDragging = false;
    let dragMoved = false;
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
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isDragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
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

      const now = performance.now();
      if (now - lastHoverCheck < 48) return;
      lastHoverCheck = now;

      const rect = renderer.domElement.getBoundingClientRect();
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
        setHoveredHotspotId(null);
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
      const wasClick = isDragging && !dragMoved;
      isDragging = false;
      renderer.domElement.style.cursor = 'grab';

      if (wasClick) {
        const rect = renderer.domElement.getBoundingClientRect();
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

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const next = THREE.MathUtils.clamp(targetFovRef.current + e.deltaY * 0.04, 48, 92);
      targetFovRef.current = next;
      setFov(Math.round(next));
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };

    const onContextRestored = () => {
      setContextLost(false);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Lossless frame-paced animation loop with software WebGL pacing
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let lastHudSync = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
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

      // Update compass needle counter-rotation
      compassRig.needle.rotation.y = -currentYaw;

      // Animate spatial beacons subtly
      const elapsed = now * 0.001;
      for (let i = 0; i < currentBeacons.length; i++) {
        const b = currentBeacons[i];
        b.ring.rotation.z = elapsed * 0.65 + i;
        b.core.rotation.y = elapsed * 1.1;
        b.group.position.y = b.basePosition.y + Math.sin(elapsed * 2 + i * 1.4) * 0.12;
      }

      renderer.render(scene, camera);

      // Project hotspots to screen overlay at ~20Hz
      if (now - lastHudSync > 50) {
        lastHudSync = now;
        const w = container?.clientWidth ?? 1;
        const h = container?.clientHeight ?? 1;
        camera.getWorldDirection(_camForward);

        const nextProjected: ProjectedHotspot[] = currentBeacons.map((b) => {
          _toTarget.copy(b.group.position).normalize();
          const inFront = _camForward.dot(_toTarget) > 0.18;
          _projVec.copy(b.group.position).project(camera);
          return {
            hotspot: b.hotspot,
            x: ((_projVec.x + 1) / 2) * w,
            y: ((-_projVec.y + 1) / 2) * h,
            visible: inFront && _projVec.z < 1,
          };
        });
        setProjectedHotspots(nextProjected);
        const normalizedHeading =
          ((Math.round(THREE.MathUtils.radToDeg(currentYaw)) % 360) + 360) % 360;
        setHeadingDeg(normalizedHeading);
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      clearBeacons();
      cleanupMedia();
      compassRig.dispose();
      sphereGeo.dispose();
      sphereMat.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Swap texture & beacons smoothly when activeScene changes
  useEffect(() => {
    if (activeScene && sceneUpdaterRef.current) {
      sceneUpdaterRef.current(activeScene);
    }
  }, [activeScene]);

  const toggleVideoPlay = () => {
    const vid = videoElRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => {});
      setVideoPlaying(true);
    } else {
      vid.pause();
      setVideoPlaying(false);
    }
  };

  const toggleFullscreen = () => {
    const el = containerRef.current?.parentElement;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleLabelClick = (hs: TourHotspot) => {
    if (hs.type === 'portal' && hs.targetSceneId) {
      onSelectScene(hs.targetSceneId);
    } else if (hs.type === 'reserve') {
      onHotspotReserve(hs.seatingArea);
    } else {
      onHotspotEvent();
    }
  };

  const categoryLabel =
    venueCategory === 'bar'
      ? 'Bar & Lounge'
      : venueCategory === 'hotel'
      ? 'Boutique Hotel'
      : 'Restaurant';

  return (
    <div className="relative w-full h-[calc(100vh-64px)] min-h-[560px] bg-[#0B0D11] overflow-hidden select-none">
      {/* Isolated WebGL Mount Container */}
      <div ref={containerRef} className="w-full h-full" />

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
                transform: `translate(${Math.round(x)}px, ${Math.round(y - 34)}px) translate(-50%, -100%)`,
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

      {/* Top-Left Minimal Architectural Title Overlay (Solid/RGBA, zero backdrop-filter over WebGL) */}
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
        {/* Collapse Toggle Tab */}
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

        {/* Unified Dock Surface */}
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
