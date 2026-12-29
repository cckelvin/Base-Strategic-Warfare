import { useEffect, useRef } from 'react';
import * as L from 'leaflet';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { MilitaryBase } from './militaryBases';
import type { ActiveMission } from './missionService';
import { getMissionLineColor } from './missionService';
import type { BaseIntegrityRecord, DiplomacyState } from './diplomacyStore';
import { getBaseIntegrity } from './diplomacyStore';

export type ModelKey = 'battletank' | 'jet' | 'militarybase' | 'missile' | 'troop';

interface ModelSpec {
  localUrl: string;
  fallbackUrl: string;
  // Euler applied to inner model so native forward points to +Y (North) and native up points to +Z (toward camera)
  orient: (inner: THREE.Object3D) => void;
  tiltX: number; // subtle side-tilted diorama angle in radians
  basePixelSize: number; // target pixel width/length at zoom 5
}

const MODEL_SPECS: Record<ModelKey, ModelSpec> = {
  battletank: {
    localUrl: '/models/battletank.glb',
    fallbackUrl:
      'https://www.dropbox.com/scl/fi/xq0wa3dmam1t5mae1acoc/Battletank.glb?rlkey=krxh5pykqfzifn8rdrdflhied&st=btsng6q0&dl=1',
    // Native: nose +Z (cannon barrel tapers toward +Z), up +Y
    orient: (obj) => {
      obj.rotation.set(Math.PI / 2, Math.PI, 0);
    },
    tiltX: 0.32,
    basePixelSize: 20,
  },
  jet: {
    localUrl: '/models/jet.glb',
    fallbackUrl:
      'https://www.dropbox.com/scl/fi/yhgyl33f84ninaqofpu2r/Jet.glb?rlkey=wulh4rmkg4cuoo2yrqtb4ke88&st=ktjcdox4&dl=1',
    // Native: nose +X, up +Y -> Rx(90) then Rz(90) puts nose at +Y and up at +Z
    orient: (obj) => {
      obj.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    },
    tiltX: 0.25,
    basePixelSize: 22,
  },
  militarybase: {
    localUrl: '/models/militarybase.glb',
    fallbackUrl:
      'https://www.dropbox.com/scl/fi/m5mmcwyrcoy418o0y2trt/Militarybase.glb?rlkey=nhlbthzvwqvn1jdtj7gcdgon2&st=bqb1mdz5&dl=1',
    // Native: flat XZ footprint, up +Y -> Rx(90) puts roof at +Z
    orient: (obj) => {
      obj.rotation.set(Math.PI / 2, 0, 0);
    },
    tiltX: -0.45,
    basePixelSize: 22,
  },
  missile: {
    localUrl: '/models/missile.glb',
    fallbackUrl:
      'https://www.dropbox.com/scl/fi/2rlsce2uuxhjnh5su2y2b/Missile.glb?rlkey=7vn233rwjpeu0nqbc0kh711bn&st=y9f8no8o&dl=1',
    // Native: nose -X, up +Y -> Rx(90) then Rz(-90) puts nose at +Y and up at +Z
    orient: (obj) => {
      obj.rotation.set(Math.PI / 2, -Math.PI / 2, 0);
    },
    tiltX: 0.22,
    basePixelSize: 18,
  },
  troop: {
    localUrl: '/models/troop.glb',
    fallbackUrl:
      'https://www.dropbox.com/scl/fi/b9zkd3qc9p0clyve9gpl2/Troop.glb?rlkey=02q7jsf1c784yzmi3jho50i7z&st=vlawire9&dl=1',
    // Native: upright along +Y -> Rx(90) puts head toward +Z; tilt forward so standing figure reads crisply
    orient: (obj) => {
      obj.rotation.set(Math.PI / 2, 0, 0);
    },
    tiltX: -0.95,
    basePixelSize: 16,
  },
};

// Zoom visibility thresholds: keep map clean from orbit, reveal small crisp 3D units when zoomed in closely
const UNIT_VISIBLE_ZOOM = 6;
const BASE_VISIBLE_ZOOM = 4;

function getMissionModelKey(category: ActiveMission['primaryCategory']): ModelKey {
  if (category === 'missile') return 'missile';
  if (category === 'air') return 'jet';
  if (category === 'armor' || category === 'air-defense' || category === 'naval') {
    return 'battletank';
  }
  return 'troop';
}

interface Map3DOverlayProps {
  map: L.Map | null;
  bases: MilitaryBase[];
  baseIntegrityMap: Record<string, BaseIntegrityRecord>;
  activeMissions: ActiveMission[];
  missionsRef: React.MutableRefObject<ActiveMission[]>;
  diplomacyState: DiplomacyState;
  playerCountryCode: string;
}

interface InstanceEntry {
  holder: THREE.Group;
  innerPivot: THREE.Group;
  ring?: THREE.Mesh;
  exhaust?: THREE.Mesh;
  modelKey: ModelKey;
}

export default function Map3DOverlay({
  map,
  bases,
  baseIntegrityMap,
  activeMissions,
  missionsRef,
  diplomacyState,
  playerCountryCode,
}: Map3DOverlayProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);

  const propsRef = useRef({
    map,
    bases,
    baseIntegrityMap,
    activeMissions,
    diplomacyState,
    playerCountryCode,
  });
  propsRef.current = {
    map,
    bases,
    baseIntegrityMap,
    activeMissions,
    diplomacyState,
    playerCountryCode,
  };

  // Trigger a redraw when React props change
  useEffect(() => {
    requestRenderRef.current?.();
  }, [map, bases, baseIntegrityMap, activeMissions, diplomacyState, playerCountryCode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();

    // Screen-aligned orthographic camera: 1 world unit === 1 CSS pixel
    const camera = new THREE.OrthographicCamera(
      -width / 2,
      width / 2,
      height / 2,
      -height / 2,
      1,
      2000
    );
    camera.position.set(0, 0, 800);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      premultipliedAlpha: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.inset = '0';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.pointerEvents = 'none';
    renderer.domElement.style.zIndex = '450';
    container.appendChild(renderer.domElement);

    // Studio environment reflection so metallic surfaces on .glb models look sharp
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Warm/cool 3-point lighting rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f3f46, 1.35);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
    keyLight.position.set(220, 320, 480);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.1);
    rimLight.position.set(-280, -180, 260);
    scene.add(rimLight);

    // Shared reusable geometries for ground glow rings & rocket/jet exhaust cones
    const ringGeo = new THREE.RingGeometry(0.42, 0.56, 28);
    const exhaustGeo = new THREE.ConeGeometry(0.14, 0.85, 10);
    // Align cone tip pointing backward (-Y) with bright base near tail
    exhaustGeo.rotateX(Math.PI);

    // Cached normalized GLB templates (loaded once, cloned cheaply for every base/unit)
    const templates: Partial<Record<ModelKey, THREE.Group>> = {};
    const baseInstances = new Map<string, InstanceEntry>();
    const missionInstances = new Map<string, InstanceEntry>();

    // Reusable scratch vectors (zero GC in render loop)
    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let isMapMoving = false;
    let lastClockMs = performance.now();
    let elapsedSec = 0;

    const loader = new GLTFLoader();

    const buildNormalizedTemplate = (key: ModelKey, root: THREE.Object3D): THREE.Group => {
      const spec = MODEL_SPECS[key];
      const wrapper = new THREE.Group();
      const oriented = new THREE.Group();
      oriented.add(root);

      // Center raw mesh before orientation
      const rawBox = new THREE.Box3().setFromObject(root);
      const rawCenter = rawBox.getCenter(new THREE.Vector3());
      const rawSize = rawBox.getSize(new THREE.Vector3());
      root.position.sub(rawCenter);
      const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
      root.scale.setScalar(1 / maxDim);

      spec.orient(oriented);

      // Ensure materials render cleanly under ACES tone mapping with visible PBR response
      root.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.frustumCulled = false;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((mat) => {
            if (mat && 'envMapIntensity' in mat) {
              (mat as THREE.MeshStandardMaterial).envMapIntensity = 1.15;
            }
          });
        }
      });

      wrapper.add(oriented);
      return wrapper;
    };

    const loadModel = (key: ModelKey) => {
      const spec = MODEL_SPECS[key];
      const handleLoaded = (gltf: { scene: THREE.Group }) => {
        if (disposed) return;
        templates[key] = buildNormalizedTemplate(key, gltf.scene);
        scheduleRender();
      };
      loader.load(spec.localUrl, handleLoaded, undefined, () => {
        if (disposed) return;
        loader.load(spec.fallbackUrl, handleLoaded, undefined, () => {
          // If both local & remote fail, silently leave unloaded (fallback HUD pin remains clickable)
        });
      });
    };

    (Object.keys(MODEL_SPECS) as ModelKey[]).forEach(loadModel);

    const createInstance = (key: ModelKey, withRing: boolean, withExhaust: boolean): InstanceEntry | null => {
      const template = templates[key];
      if (!template) return null;

      const holder = new THREE.Group();
      const innerPivot = new THREE.Group();
      const clone = template.clone(true);
      innerPivot.add(clone);
      innerPivot.rotation.x = MODEL_SPECS[key].tiltX;
      holder.add(innerPivot);

      let ring: THREE.Mesh | undefined;
      if (withRing) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.z = -0.35;
        holder.add(ring);
      }

      let exhaust: THREE.Mesh | undefined;
      if (withExhaust) {
        const exhaustMat = new THREE.MeshBasicMaterial({
          color: key === 'missile' ? 0xf97316 : 0x38bdf8,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        });
        exhaust = new THREE.Mesh(exhaustGeo, exhaustMat);
        exhaust.position.set(0, -0.78, 0.05);
        innerPivot.add(exhaust);
      }

      scene.add(holder);
      return { holder, innerPivot, ring, exhaust, modelKey: key };
    };

    const removeEntry = (entry: InstanceEntry) => {
      scene.remove(entry.holder);
      if (entry.ring) (entry.ring.material as THREE.Material).dispose();
      if (entry.exhaust) (entry.exhaust.material as THREE.Material).dispose();
    };

    const mapCanvasRef = { current: renderer.domElement };
    const syncMountParent = (targetMap: L.Map | null) => {
      const desiredParent = targetMap ? targetMap.getContainer() : container;
      if (mapCanvasRef.current.parentNode !== desiredParent) {
        desiredParent.appendChild(mapCanvasRef.current);
      }
    };

    const syncAndDraw = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastClockMs) / 1000);
      lastClockMs = now;
      elapsedSec += dt;

      const {
        map: currentMap,
        bases: currentBases,
        baseIntegrityMap: currentIntegrity,
        diplomacyState: currentDip,
        playerCountryCode: playerCode,
      } = propsRef.current;

      syncMountParent(currentMap);

      const sizeSource = currentMap ? currentMap.getContainer() : container;
      const curW = sizeSource.clientWidth || window.innerWidth;
      const curH = sizeSource.clientHeight || window.innerHeight;
      if (
        camera.right !== curW / 2 ||
        camera.top !== curH / 2
      ) {
        camera.left = -curW / 2;
        camera.right = curW / 2;
        camera.top = curH / 2;
        camera.bottom = -curH / 2;
        camera.updateProjectionMatrix();
        renderer.setSize(curW, curH);
      }

      if (!currentMap) {
        renderer.render(scene, camera);
        return;
      }

      const zoom = currentMap.getZoom();
      const showUnits = zoom >= UNIT_VISIBLE_ZOOM;
      const showBases = zoom >= BASE_VISIBLE_ZOOM;
      // Compact realistic scaling when zoomed in closely
      const baseZoomScale = THREE.MathUtils.clamp(0.65 + (zoom - BASE_VISIBLE_ZOOM) * 0.14, 0.55, 1.35);
      const unitZoomScale = THREE.MathUtils.clamp(0.75 + (zoom - UNIT_VISIBLE_ZOOM) * 0.18, 0.7, 1.55);
      const missions = missionsRef.current || [];

      // 1) Sync Military Base 3D Models (militarybase.glb)
      const activeBaseIds = new Set<string>();
      for (const b of currentBases) {
        const integrity = getBaseIntegrity(b, currentIntegrity);
        if (integrity.destroyed) continue;
        activeBaseIds.add(b.id);

        const pt = currentMap.latLngToContainerPoint([b.lat, b.lng]);
        // Cull off-screen bases or when zoomed far out
        const inView =
          showBases && pt.x >= -90 && pt.x <= curW + 90 && pt.y >= -90 && pt.y <= curH + 90;

        let entry = baseInstances.get(b.id);
        if (!entry && templates.militarybase) {
          entry = createInstance('militarybase', false, false) || undefined;
          if (entry) baseInstances.set(b.id, entry);
        }
        if (!entry) continue;

        entry.holder.visible = inView;
        if (inView) {
          const sx = pt.x - curW / 2;
          const sy = curH / 2 - pt.y;
          const scale = MODEL_SPECS.militarybase.basePixelSize * baseZoomScale;
          entry.holder.position.set(sx, sy, 40);
          entry.holder.scale.setScalar(scale);
          // Subtle slow hover sheen so bases feel alive without spinning wildly
          entry.innerPivot.rotation.z = Math.sin(elapsedSec * 0.5 + b.lng * 0.1) * 0.04;
        }
      }
      for (const [id, entry] of baseInstances.entries()) {
        if (!activeBaseIds.has(id)) {
          removeEntry(entry);
          baseInstances.delete(id);
        }
      }

      // 2) Sync Active / Halted / Returning Unit 3D Models (Battletank, Jet, Missile, Troop)
      let hasAnimatingUnit = false;
      const validMissionIds = new Set<string>();
      for (const m of missions) {
        if (m.status !== 'active' && m.status !== 'halted' && m.status !== 'returning') continue;
        validMissionIds.add(m.id);
        if (m.status === 'active' || m.status === 'returning') {
          hasAnimatingUnit = true;
        }

        const key = getMissionModelKey(m.primaryCategory);
        let entry = missionInstances.get(m.id);
        if (entry && entry.modelKey !== key) {
          removeEntry(entry);
          missionInstances.delete(m.id);
          entry = undefined;
        }
        if (!entry && templates[key]) {
          const withExhaust = key === 'missile' || key === 'jet';
          entry = createInstance(key, true, withExhaust) || undefined;
          if (entry) missionInstances.set(m.id, entry);
        }
        if (!entry) continue;

        const pt = currentMap.latLngToContainerPoint([m.currentLat, m.currentLng]);
        // Only reveal small 3D military units when zoomed in closely (zoom >= UNIT_VISIBLE_ZOOM)
        const inView =
          showUnits && pt.x >= -90 && pt.x <= curW + 90 && pt.y >= -90 && pt.y <= curH + 90;
        entry.holder.visible = inView;
        if (!inView) continue;

        const sx = pt.x - curW / 2;
        const sy = curH / 2 - pt.y;
        const zLayer = key === 'missile' ? 220 : key === 'jet' ? 180 : 110;
        const scale =
          MODEL_SPECS[key].basePixelSize *
          unitZoomScale *
          (key === 'jet' || key === 'missile' ? 1.05 : 1.0);

        entry.holder.position.set(sx, sy, zLayer);
        entry.holder.scale.setScalar(scale);
        // Rotate so forward (+Y) faces exact compass bearing headingDeg
        entry.holder.rotation.z = -THREE.MathUtils.degToRad(m.headingDeg || 0);

        // Diplomatic base ring color (Red enemy, Blue my strike, White ally, Green neutral)
        if (entry.ring) {
          const style = getMissionLineColor(m, playerCode, currentDip);
          const ringMat = entry.ring.material as THREE.MeshBasicMaterial;
          ringMat.color.set(m.status === 'halted' ? '#fbbf24' : style.color);
          ringMat.opacity = m.status === 'returning' ? 0.55 : 0.78;
        }

        // Dynamic flight/exhaust motion
        if (key === 'troop' && m.status !== 'halted') {
          entry.innerPivot.position.y = Math.sin(elapsedSec * 7) * 0.04;
        } else if (key === 'jet' && m.status !== 'halted') {
          entry.innerPivot.rotation.y = Math.sin(elapsedSec * 2.2) * 0.14;
        } else if (key === 'missile' && m.status !== 'halted') {
          entry.innerPivot.position.y = Math.sin(elapsedSec * 14) * 0.015;
        }

        if (entry.exhaust) {
          entry.exhaust.visible = m.status !== 'halted';
          const flicker = 0.8 + Math.sin(elapsedSec * 28) * 0.25;
          entry.exhaust.scale.set(1, flicker, 1);
        }
      }

      for (const [id, entry] of missionInstances.entries()) {
        if (!validMissionIds.has(id)) {
          removeEntry(entry);
          missionInstances.delete(id);
        }
      }

      renderer.render(scene, camera);

      // Keep looping smoothly ONLY while map is moving/zooming or units are actively traversing
      // (scheduleRender handles afterDraw pacing on software WebGL so we never double-schedule)
      if (isMapMoving || hasAnimatingUnit) {
        renderDirty = true;
      }
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const scheduleRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        syncAndDraw();
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) {
            scheduleRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    requestRenderRef.current = scheduleRender;

    const setMovingRef = { setMoving: (v: boolean) => { isMapMoving = v; } };
    if (mountRef.current) {
      (mountRef.current as HTMLDivElement & { __setMapMoving?: (v: boolean) => void }).__setMapMoving =
        setMovingRef.setMoving;
    }

    const handleResize = () => {
      scheduleRender();
    };
    window.addEventListener('resize', handleResize);

    // Kick initial frame
    scheduleRender();

    return () => {
      disposed = true;
      requestRenderRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      baseInstances.forEach(removeEntry);
      baseInstances.clear();
      missionInstances.forEach(removeEntry);
      missionInstances.clear();
      ringGeo.dispose();
      exhaustGeo.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Wire Leaflet map pan/zoom events to immediately keep 3D models locked to lat/lng coordinates
  useEffect(() => {
    if (!map) return;
    const setMoving = (mountRef.current as (HTMLDivElement & { __setMapMoving?: (v: boolean) => void }) | null)
      ?.__setMapMoving;

    const onStart = () => {
      setMoving?.(true);
      requestRenderRef.current?.();
    };
    const onEnd = () => {
      setMoving?.(false);
      requestRenderRef.current?.();
    };
    const onMove = () => {
      requestRenderRef.current?.();
    };

    map.on('movestart', onStart);
    map.on('zoomstart', onStart);
    map.on('move', onMove);
    map.on('zoom', onMove);
    map.on('moveend', onEnd);
    map.on('zoomend', onEnd);
    map.on('resize', onMove);

    requestRenderRef.current?.();

    return () => {
      map.off('movestart', onStart);
      map.off('zoomstart', onStart);
      map.off('move', onMove);
      map.off('zoom', onMove);
      map.off('moveend', onEnd);
      map.off('zoomend', onEnd);
      map.off('resize', onMove);
    };
  }, [map]);

  return <div ref={mountRef} id="map-3d-overlay-anchor" className="hidden" />;
}
