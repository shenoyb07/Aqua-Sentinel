import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Droplets,
  Eye,
  Layers,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import type { Pipeline, Zone } from '../types/domain';
import {
  createBrushedMetalBumpTexture,
  createSubterraneanGridTexture,
  detectWebGLCapabilities,
  scheduleAfterDraw,
} from './webglUtils';

interface PipelineNetwork3DProps {
  pipelines: Pipeline[];
  zones: Zone[];
  selectedPipelineId: string | null;
  onSelectPipeline: (id: string) => void;
  onSelectZone?: (zoneId: string) => void;
  onToggleLeak?: (pipelineId: string, active: boolean) => void;
  canSimulateLeak?: boolean;
  compactMode?: boolean;
}

type CameraPreset = 'overview' | 'city' | 'underground' | 'plan';

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [18, 17, 25], target: [0, -1.5, 0] },
  city: { pos: [-22, 19, 22], target: [0, 0.5, 0] },
  underground: { pos: [10, 4.5, 16], target: [0, -2.3, 1] },
  plan: { pos: [0, 34, 4], target: [0, -2, 0] },
};

function riskHexColor(pipe: Pipeline): number {
  if (pipe.simulatedLeakActive || pipe.riskCategory === 'Critical') return 0xef4444;
  if (pipe.riskCategory === 'High') return 0xf97316;
  if (pipe.riskCategory === 'Medium') return 0xeab308;
  return 0x0ea5e9;
}

export function PipelineNetwork3D({
  pipelines,
  zones,
  selectedPipelineId,
  onSelectPipeline,
  onSelectZone,
  onToggleLeak,
  canSimulateLeak = false,
  compactMode = false,
}: PipelineNetwork3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pipelinesRef = useRef(pipelines);
  pipelinesRef.current = pipelines;
  const zonesRef = useRef(zones);
  zonesRef.current = zones;
  const selectedIdRef = useRef(selectedPipelineId);
  selectedIdRef.current = selectedPipelineId;
  const onSelectRef = useRef(onSelectPipeline);
  onSelectRef.current = onSelectPipeline;
  const onSelectZoneRef = useRef(onSelectZone);
  onSelectZoneRef.current = onSelectZone;

  const [showCityLayer, setShowCityLayer] = useState(true);
  const showCityRef = useRef(true);
  showCityRef.current = showCityLayer;

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const desiredCamRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  const [dockExpanded, setDockExpanded] = useState(true);
  const [use2DSchematic, setUse2DSchematic] = useState(false);

  const triggerPreset = (preset: CameraPreset) => {
    setCameraPreset(preset);
    const p = CAMERA_PRESETS[preset];
    desiredCamRef.current = {
      pos: new THREE.Vector3(...p.pos),
      target: new THREE.Vector3(...p.target),
    };
  };

  // Focus camera gently when user selects a pipeline from UI list
  useEffect(() => {
    if (!selectedPipelineId) return;
    const pipe = pipelines.find((p) => p.id === selectedPipelineId);
    if (!pipe) return;
    const [mx, my, mz] = pipe.geometry3D.mid;
    desiredCamRef.current = {
      pos: new THREE.Vector3(mx + 8.5, my + 7.5, mz + 10.5),
      target: new THREE.Vector3(mx, my, mz),
    };
  }, [selectedPipelineId, pipelines.length]);

  useEffect(() => {
    if (use2DSchematic) return;
    const caps = detectWebGLCapabilities();
    if (!caps.supported || !mountRef.current) {
      setUse2DSchematic(true);
      return;
    }

    const container = mountRef.current;
    const width = container.clientWidth || 960;
    const height = container.clientHeight || 560;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07162b');
    scene.fog = new THREE.Fog('#07162b', 38, 86);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 180);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !caps.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(caps.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !caps.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setUse2DSchematic(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.enableDamping = !caps.isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 7;
    controls.maxDistance = 54;
    controls.maxPolarAngle = Math.PI / 2.04;
    controls.addEventListener('start', () => {
      // Cancel scripted transition immediately when user takes manual control
      desiredCamRef.current = null;
    });

    // Balanced warm/cool hydraulic lighting
    const hemiLight = new THREE.HemisphereLight('#bae6fd', '#082f49', 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff7ed', 1.85);
    keyLight.position.set(22, 32, 18);
    if (!caps.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -26;
      keyLight.shadow.camera.right = 26;
      keyLight.shadow.camera.top = 26;
      keyLight.shadow.camera.bottom = -26;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.95);
    rimLight.position.set(-24, 14, -20);
    scene.add(rimLight);

    const gridTex = createSubterraneanGridTexture(renderer.capabilities.getMaxAnisotropy());
    const metalBump = createBrushedMetalBumpTexture();

    // 1. Subterranean datum floor (y = -3.4)
    const bedrockGeo = new THREE.PlaneGeometry(80, 80);
    const bedrockMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      roughness: 0.88,
      metalness: 0.08,
    });
    const bedrock = new THREE.Mesh(bedrockGeo, bedrockMat);
    bedrock.rotation.x = -Math.PI / 2;
    bedrock.position.y = -3.4;
    bedrock.receiveShadow = !caps.isSoftwareGl;
    scene.add(bedrock);

    // 2. Translucent street-level ground plane (y = 0.02)
    const cityGroup = new THREE.Group();
    scene.add(cityGroup);

    const surfaceGeo = new THREE.PlaneGeometry(46, 36);
    const surfaceMat = new THREE.MeshStandardMaterial({
      color: '#0f294a',
      roughness: 0.72,
      metalness: 0.15,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const surfacePlane = new THREE.Mesh(surfaceGeo, surfaceMat);
    surfacePlane.rotation.x = -Math.PI / 2;
    surfacePlane.position.y = 0.02;
    cityGroup.add(surfacePlane);

    // 3. Composite Municipal Reservoir Complex (Westgate headworks at [-17, 0, 4])
    const reservoirGroup = new THREE.Group();
    reservoirGroup.position.set(-17.5, -1.6, 4);

    const basinWall = new THREE.Mesh(
      new THREE.CylinderGeometry(3.3, 3.5, 2.2, 24),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.78, metalness: 0.15 }),
    );
    basinWall.position.y = 1.1;
    reservoirGroup.add(basinWall);

    const basinWater = new THREE.Mesh(
      new THREE.CylinderGeometry(3.05, 3.05, 0.18, 24),
      new THREE.MeshStandardMaterial({
        color: '#0284c7',
        emissive: '#0369a1',
        emissiveIntensity: 0.35,
        roughness: 0.12,
        metalness: 0.25,
      }),
    );
    basinWater.position.y = 2.05;
    reservoirGroup.add(basinWater);

    const intakeTower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.75, 3.1, 14),
      new THREE.MeshStandardMaterial({
        color: '#64748b',
        roughness: 0.38,
        metalness: 0.7,
        bumpMap: metalBump,
        bumpScale: 0.02,
      }),
    );
    intakeTower.position.set(1.6, 1.55, 0);
    reservoirGroup.add(intakeTower);

    const towerCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.85, 0.2, 14),
      new THREE.MeshStandardMaterial({ color: '#0d9488', roughness: 0.35, metalness: 0.55 }),
    );
    towerCap.position.set(1.6, 3.15, 0);
    reservoirGroup.add(towerCap);

    const handrail = new THREE.Mesh(
      new THREE.TorusGeometry(3.22, 0.06, 8, 28),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.28, metalness: 0.88 }),
    );
    handrail.rotation.x = Math.PI / 2;
    handrail.position.y = 2.45;
    reservoirGroup.add(handrail);

    scene.add(reservoirGroup);

    // 4. Smart-City Zone Buildings & Monitoring Beacons (composite 3-part towers)
    const clickableZones: THREE.Object3D[] = [];
    const bldgBodyMat = new THREE.MeshStandardMaterial({
      color: '#1e3a5f',
      roughness: 0.48,
      metalness: 0.25,
      transparent: true,
      opacity: 0.72,
    });
    const bldgRoofMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      roughness: 0.3,
      metalness: 0.5,
      transparent: true,
      opacity: 0.55,
    });
    const tankMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.35,
      metalness: 0.75,
    });

    for (const z of zonesRef.current) {
      const zGroup = new THREE.Group();
      zGroup.position.set(z.coordinates.x, 0.04, z.coordinates.z);

      // Base zone district pad
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(6.8, 0.14, 5.4),
        new THREE.MeshStandardMaterial({
          color: '#0c2340',
          roughness: 0.82,
          metalness: 0.12,
          transparent: true,
          opacity: 0.65,
        }),
      );
      pad.position.y = 0.07;
      pad.userData = { zoneId: z.id };
      clickableZones.push(pad);
      zGroup.add(pad);

      // 3 architectural composite buildings per zone
      const offsets: Array<[number, number, number, number, number]> = [
        [-1.8, -1.1, 1.5, 2.8 + (z.populationServed % 3), 1.4],
        [0.4, 0.8, 1.8, 2.1 + ((z.elevationM % 4) * 0.55), 1.6],
        [1.9, -1.0, 1.3, 1.7 + ((z.supplyCapacityM3Day % 3) * 0.5), 1.3],
      ];

      for (const [bx, bz, bw, bh, bd] of offsets) {
        const bGroup = new THREE.Group();
        bGroup.position.set(bx, 0.14, bz);

        const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bldgBodyMat);
        body.position.y = bh / 2;
        body.userData = { zoneId: z.id };
        clickableZones.push(body);
        bGroup.add(body);

        const roof = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.86, 0.18, bd * 0.86), bldgRoofMat);
        roof.position.y = bh + 0.09;
        bGroup.add(roof);

        const roofTank = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.34, 10), tankMat);
        roofTank.position.set(bw * 0.18, bh + 0.34, 0);
        bGroup.add(roofTank);

        zGroup.add(bGroup);
      }

      // Vertical telemetry mast linking city zone down to underground main
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8),
        new THREE.MeshStandardMaterial({ color: '#14b8a6', emissive: '#0d9488', emissiveIntensity: 0.5 }),
      );
      mast.position.set(0, -1.0, 0);
      zGroup.add(mast);

      cityGroup.add(zGroup);
    }

    // 5. Underground Pipelines, Composite Valves, Junctions, Flow Particles & Leak Sprays
    const clickablePipes: THREE.Object3D[] = [];
    interface PipeVisual {
      id: string;
      curve: THREE.CatmullRomCurve3;
      coreMat: THREE.MeshStandardMaterial;
      outerMat: THREE.MeshPhysicalMaterial;
      valveWheel: THREE.Object3D;
      leakOrigin: THREE.Vector3;
      highlightRing: THREE.Mesh;
    }

    const pipeVisuals = new Map<string, PipeVisual>();
    const valveBodyMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.42,
      metalness: 0.78,
      bumpMap: metalBump,
      bumpScale: 0.015,
    });
    const valveWheelMat = new THREE.MeshStandardMaterial({
      color: '#14b8a6',
      roughness: 0.32,
      metalness: 0.5,
    });
    const junctionMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.5,
      metalness: 0.65,
    });

    const pipeList = pipelinesRef.current;
    for (const pipe of pipeList) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(...pipe.geometry3D.start),
        new THREE.Vector3(...pipe.geometry3D.mid),
        new THREE.Vector3(...pipe.geometry3D.end),
      ]);

      const radius = Math.max(0.18, Math.min(0.36, pipe.diameterMm / 1900));

      // Outer transparent pipe casing
      const outerMat = new THREE.MeshPhysicalMaterial({
        color: '#bae6fd',
        roughness: 0.16,
        metalness: 0.06,
        transmission: caps.isSoftwareGl ? 0 : 0.68,
        transparent: true,
        opacity: caps.isSoftwareGl ? 0.32 : 0.4,
        depthWrite: false,
      });
      const outerMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, radius * 1.38, 14, false), outerMat);
      outerMesh.userData = { pipelineId: pipe.id };
      outerMesh.renderOrder = 3;
      clickablePipes.push(outerMesh);
      scene.add(outerMesh);

      // Inner pressurized fluid stream core
      const initialColor = riskHexColor(pipe);
      const coreMat = new THREE.MeshStandardMaterial({
        color: initialColor,
        emissive: initialColor,
        emissiveIntensity: 0.42,
        roughness: 0.24,
        metalness: 0.12,
        transparent: true,
        opacity: 0.82,
      });
      const coreMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, radius * 0.85, 12, false), coreMat);
      coreMesh.userData = { pipelineId: pipe.id };
      clickablePipes.push(coreMesh);
      scene.add(coreMesh);

      // Junction hubs at start & end
      for (const pt of [pipe.geometry3D.start, pipe.geometry3D.end]) {
        const junc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.6, radius * 1.6, 0.46, 12), junctionMat);
        junc.position.set(pt[0], pt[1], pt[2]);
        scene.add(junc);
      }

      // Composite valve assembly at midpoint
      const valveGroup = new THREE.Group();
      valveGroup.position.set(...pipe.geometry3D.valvePosition);
      const vBody = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.55, radius * 1.55, 0.5, 12), valveBodyMat);
      vBody.rotation.z = Math.PI / 2;
      valveGroup.add(vBody);

      const vStem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.58, 8), valveBodyMat);
      vStem.position.y = 0.44;
      valveGroup.add(vStem);

      const vWheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 8, 16), valveWheelMat);
      vWheel.rotation.x = Math.PI / 2;
      vWheel.position.y = 0.72;
      valveGroup.add(vWheel);

      scene.add(valveGroup);

      // Selection highlight ring around valve midpoint
      const highlightRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.92, 0.05, 8, 28),
        new THREE.MeshBasicMaterial({ color: '#38bdf8' }),
      );
      highlightRing.rotation.x = Math.PI / 2;
      highlightRing.position.set(pipe.geometry3D.mid[0], pipe.geometry3D.mid[1] - 0.5, pipe.geometry3D.mid[2]);
      highlightRing.visible = pipe.id === selectedIdRef.current;
      scene.add(highlightRing);

      pipeVisuals.set(pipe.id, {
        id: pipe.id,
        curve,
        coreMat,
        outerMat,
        valveWheel: vWheel,
        leakOrigin: curve.getPointAt(0.55).clone(),
        highlightRing,
      });
    }

    // 6. Animated blue water flow particles across all pipelines (single InstancedMesh)
    const particlesPerPipe = 12;
    const totalParticles = Math.max(1, pipeList.length * particlesPerPipe);
    const flowGeo = new THREE.SphereGeometry(0.095, 8, 8);
    const flowMat = new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      emissive: '#38bdf8',
      emissiveIntensity: 0.85,
      roughness: 0.15,
    });
    const flowInstanced = new THREE.InstancedMesh(flowGeo, flowMat, totalParticles);
    flowInstanced.frustumCulled = false;
    scene.add(flowInstanced);

    const particleStates = Array.from({ length: totalParticles }, (_, idx) => ({
      pipeIdx: Math.floor(idx / particlesPerPipe),
      t: (idx % particlesPerPipe) / particlesPerPipe,
    }));

    // 7. Escaping leak spray particles (shared InstancedMesh for active leak pipes)
    const sprayTotal = 90;
    const sprayGeo = new THREE.SphereGeometry(0.07, 6, 6);
    const sprayMat = new THREE.MeshStandardMaterial({
      color: '#7dd3fc',
      emissive: '#ef4444',
      emissiveIntensity: 0.55,
      roughness: 0.2,
    });
    const sprayInstanced = new THREE.InstancedMesh(sprayGeo, sprayMat, sprayTotal);
    sprayInstanced.frustumCulled = false;
    scene.add(sprayInstanced);

    const spraySeeds = Array.from({ length: sprayTotal }, (_, i) => ({
      phase: (i / sprayTotal),
      angle: ((i * 67) % 360) * (Math.PI / 180),
      spread: 0.45 + ((i * 29) % 100) / 100 * 1.1,
      vy: 1.8 + ((i * 41) % 100) / 100 * 1.6,
    }));

    // Raycasting for pipeline & zone selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moved > 6) return; // Ignore orbit drags
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const pipeHits = raycaster.intersectObjects(clickablePipes, false);
      if (pipeHits.length > 0) {
        const pid = pipeHits[0].object.userData.pipelineId as string | undefined;
        if (pid) {
          onSelectRef.current(pid);
          return;
        }
      }

      if (showCityRef.current && onSelectZoneRef.current) {
        const zoneHits = raycaster.intersectObjects(clickableZones, false);
        if (zoneHits.length > 0) {
          const zid = zoneHits[0].object.userData.zoneId as string | undefined;
          if (zid) {
            onSelectZoneRef.current(zid);
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Pre-allocated scratch helpers (zero GC inside animation loop)
    const _mat4 = new THREE.Matrix4();
    const _pos = new THREE.Vector3();
    const _quat = new THREE.Quaternion();
    const _scale = new THREE.Vector3(1, 1, 1);
    const _color = new THREE.Color();

    const startTimeMs = performance.now();
    let lastTimeMs = startTimeMs;
    let frameId = 0;
    let disposed = false;

    const tick = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min(0.1, (nowMs - lastTimeMs) / 1000);
      lastTimeMs = nowMs;
      const elapsed = (nowMs - startTimeMs) / 1000;

      cityGroup.visible = showCityRef.current;

      // Smooth exponential camera transition
      if (desiredCamRef.current) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamRef.current.pos.x, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamRef.current.pos.y, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamRef.current.pos.z, 4.5, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredCamRef.current.target.x, 4.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredCamRef.current.target.y, 4.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredCamRef.current.target.z, 4.5, dt);

        if (camera.position.distanceTo(desiredCamRef.current.pos) < 0.08) {
          desiredCamRef.current = null;
        }
      }

      controls.update();

      const livePipes = pipelinesRef.current;
      const activeLeakingPipes: PipeVisual[] = [];

      // Sync pipeline condition colors & selection rings
      for (const pipe of livePipes) {
        const vis = pipeVisuals.get(pipe.id);
        if (!vis) continue;
        const hex = riskHexColor(pipe);
        _color.setHex(hex);
        vis.coreMat.color.lerp(_color, Math.min(1, dt * 6));
        vis.coreMat.emissive.lerp(_color, Math.min(1, dt * 6));
        const isSelected = pipe.id === selectedIdRef.current;
        vis.coreMat.emissiveIntensity = isSelected ? 0.95 : pipe.simulatedLeakActive ? 0.78 : 0.36;
        vis.highlightRing.visible = isSelected;
        if (isSelected) {
          vis.highlightRing.rotation.z = elapsed * 0.8;
        }
        vis.valveWheel.rotation.z += dt * (pipe.simulatedLeakActive ? 1.5 : 0.25);

        if (pipe.simulatedLeakActive || pipe.riskCategory === 'Critical') {
          activeLeakingPipes.push(vis);
        }
      }

      // Advance blue water flow particles along every pipe curve
      for (let i = 0; i < totalParticles; i++) {
        const st = particleStates[i];
        const pipe = livePipes[st.pipeIdx];
        const vis = pipe ? pipeVisuals.get(pipe.id) : undefined;
        if (!pipe || !vis) continue;
        const speed = Math.max(0.08, Math.min(0.45, pipe.currentFlowM3h / 720));
        st.t = (st.t + dt * speed) % 1;
        vis.curve.getPointAt(st.t, _pos);
        _scale.setScalar(pipe.id === selectedIdRef.current ? 1.35 : 1.0);
        _mat4.compose(_pos, _quat, _scale);
        flowInstanced.setMatrixAt(i, _mat4);
      }
      flowInstanced.instanceMatrix.needsUpdate = true;

      // Animate escaping leak spray from damaged/leaking pipelines
      if (activeLeakingPipes.length > 0) {
        sprayInstanced.visible = true;
        for (let i = 0; i < sprayTotal; i++) {
          const targetVis = activeLeakingPipes[i % activeLeakingPipes.length];
          const s = spraySeeds[i];
          const life = (elapsed * 1.45 + s.phase) % 1;
          _pos.set(
            targetVis.leakOrigin.x + Math.cos(s.angle) * s.spread * life,
            targetVis.leakOrigin.y + 0.25 + s.vy * life - 3.6 * life * life,
            targetVis.leakOrigin.z + Math.sin(s.angle) * s.spread * life,
          );
          _scale.setScalar(Math.max(0.25, 1.15 - life * 0.8));
          _mat4.compose(_pos, _quat, _scale);
          sprayInstanced.setMatrixAt(i, _mat4);
        }
        sprayInstanced.instanceMatrix.needsUpdate = true;
      } else {
        sprayInstanced.visible = false;
      }

      renderer.render(scene, camera);

      if (caps.isSoftwareGl) {
        scheduleAfterDraw(renderer, tick, (id) => {
          frameId = id;
        });
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();
      gridTex.dispose();
      metalBump.dispose();
      flowGeo.dispose();
      flowMat.dispose();
      sprayGeo.dispose();
      sprayMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [use2DSchematic, pipelines.length]);

  const selectedPipe = pipelines.find((p) => p.id === selectedPipelineId) ?? pipelines[0] ?? null;

  return (
    <div
      className={`relative w-full overflow-hidden rounded-xl border border-slate-800 bg-[#07162b] ${
        compactMode ? 'h-[420px]' : 'h-[620px]'
      }`}
      data-testid="pipeline-network-3d"
    >
      {/* Top-Left Minimal Spec Strip (Solid dark fill — zero backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-4 left-4 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-slate-700/80 bg-[#07162b]/95 px-3.5 py-2 text-xs text-slate-200">
        <span className="font-display font-semibold text-white">
          Subterranean Hydraulic Twin
        </span>
        <span className="text-slate-500" aria-hidden="true">·</span>
        <span className="font-mono tabular-nums text-sky-300">
          {pipelines.length} Segments
        </span>
        <span className="text-slate-500" aria-hidden="true">·</span>
        <span className="font-mono tabular-nums text-teal-300">
          {zones.length} Zones
        </span>
        {selectedPipe && (
          <>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="font-mono text-white">
              Selected: {selectedPipe.code} ({selectedPipe.currentPressureBar.toFixed(2)} bar · {selectedPipe.currentFlowM3h.toFixed(0)} m³/h · Risk {(selectedPipe.leakProbability * 100).toFixed(0)}%)
            </span>
          </>
        )}
      </div>

      {/* 3D Canvas OR Graceful 2D Interactive SVG Schematic */}
      {use2DSchematic ? (
        <div className="w-full h-full flex items-center justify-center p-6 pt-16 pb-24" data-testid="schematic-2d-fallback">
          <svg viewBox="-22 -16 44 34" className="w-full h-full max-w-4xl" role="img" aria-label="2D Pipeline Distribution Schematic">
            <rect x="-22" y="-16" width="44" height="34" fill="#07162b" />
            {zones.map((z) => (
              <g key={z.id} onClick={() => onSelectZone?.(z.id)} className="cursor-pointer">
                <rect
                  x={z.coordinates.x - 3.6}
                  y={z.coordinates.z - 2.6}
                  width={7.2}
                  height={5.2}
                  rx={0.5}
                  fill="#0c2340"
                  stroke="#1e3a5f"
                  strokeWidth={0.18}
                />
                <text
                  x={z.coordinates.x}
                  y={z.coordinates.z - 1.5}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="0.95"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {z.code}
                </text>
              </g>
            ))}
            {pipelines.map((p) => {
              const color =
                p.simulatedLeakActive || p.riskCategory === 'Critical'
                  ? '#ef4444'
                  : p.riskCategory === 'High'
                    ? '#f97316'
                    : p.riskCategory === 'Medium'
                      ? '#eab308'
                      : '#0ea5e9';
              const selected = p.id === selectedPipe?.id;
              return (
                <g key={p.id} onClick={() => onSelectPipeline(p.id)} className="cursor-pointer">
                  <path
                    d={`M ${p.geometry3D.start[0]} ${p.geometry3D.start[2]} Q ${p.geometry3D.mid[0]} ${p.geometry3D.mid[2]} ${p.geometry3D.end[0]} ${p.geometry3D.end[2]}`}
                    fill="none"
                    stroke={color}
                    strokeWidth={selected ? 0.85 : 0.48}
                    strokeLinecap="round"
                  />
                  <circle
                    cx={p.geometry3D.mid[0]}
                    cy={p.geometry3D.mid[2]}
                    r={selected ? 0.72 : 0.42}
                    fill={selected ? '#ffffff' : color}
                    stroke="#07162b"
                    strokeWidth={0.14}
                  />
                  <text
                    x={p.geometry3D.mid[0]}
                    y={p.geometry3D.mid[2] + 1.4}
                    textAnchor="middle"
                    fill="#e2e8f0"
                    fontSize="0.82"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {p.code}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <div ref={mountRef} className="w-full h-full" />
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Mid-Screen Occlusion) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center w-[min(900px,94%)]">
        <button
          type="button"
          onClick={() => setDockExpanded((v) => !v)}
          className="mb-1.5 inline-flex items-center gap-1.5 rounded-t-lg rounded-b-sm border border-slate-700 bg-[#0c2340] px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
          aria-expanded={dockExpanded}
        >
          {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          {dockExpanded ? 'Hide 3D Controls' : 'Show 3D Controls'}
        </button>

        {dockExpanded && (
          <div className="w-full rounded-xl border border-slate-700 bg-[#07162b]/95 px-4 py-3 text-slate-100 shadow-lg flex flex-wrap items-center justify-between gap-3">
            {/* Camera Presets */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'overview', label: 'Network' },
                  { id: 'city', label: 'Smart City' },
                  { id: 'underground', label: 'Underground' },
                  { id: 'plan', label: 'Top Plan' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    if (use2DSchematic) setUse2DSchematic(false);
                    triggerPreset(preset.id);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    !use2DSchematic && cameraPreset === preset.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Layer & View Mode Toggles */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowCityLayer((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  showCityLayer
                    ? 'bg-teal-700/80 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                City Surface
              </button>

              <button
                type="button"
                onClick={() => setUse2DSchematic((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                {use2DSchematic ? 'Switch to 3D' : '2D Schematic'}
              </button>

              <button
                type="button"
                onClick={() => triggerPreset('overview')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
                aria-label="Reset camera view"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>

              {canSimulateLeak && selectedPipe && onToggleLeak && (
                <button
                  type="button"
                  onClick={() => onToggleLeak(selectedPipe.id, !selectedPipe.simulatedLeakActive)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    selectedPipe.simulatedLeakActive
                      ? 'bg-red-600 text-white hover:bg-red-500'
                      : 'bg-amber-600 text-white hover:bg-amber-500'
                  }`}
                >
                  {selectedPipe.simulatedLeakActive ? (
                    <>
                      <Droplets className="w-3.5 h-3.5" />
                      Stop Leak Demo ({selectedPipe.code})
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Simulate Leak ({selectedPipe.code})
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
