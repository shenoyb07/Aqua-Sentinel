import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createBrushedMetalBumpTexture,
  detectWebGLCapabilities,
  scheduleAfterDraw,
} from './webglUtils';

interface HeroPipeline3DProps {
  leakDemoActive: boolean;
}

export function HeroPipeline3D({ leakDemoActive }: HeroPipeline3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const leakRef = useRef(leakDemoActive);
  leakRef.current = leakDemoActive;

  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const caps = detectWebGLCapabilities();
    if (!caps.supported || !mountRef.current) {
      setWebglFailed(true);
      return;
    }

    const container = mountRef.current;
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 460;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07162b');
    scene.fog = new THREE.FogExp2('#07162b', 0.045);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0.4, 2.2, 7.8);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !caps.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(caps.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !caps.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Warm/Cool 3-point hydraulic lighting rig
    const hemi = new THREE.HemisphereLight('#bae6fd', '#082f49', 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff7ed', 2.0);
    keyLight.position.set(6, 9, 7);
    if (!caps.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 1.25);
    rimLight.position.set(-7, 4, -5);
    scene.add(rimLight);

    const bumpTex = createBrushedMetalBumpTexture();

    // Composite hero pipeline assembly group
    const rig = new THREE.Group();
    scene.add(rig);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.8, -0.35, -0.4),
      new THREE.Vector3(-2.1, -0.1, 0.25),
      new THREE.Vector3(0, 0.08, 0),
      new THREE.Vector3(2.2, -0.12, -0.22),
      new THREE.Vector3(4.8, -0.35, 0.3),
    ]);

    // 1. Outer transparent inspection conduit
    const outerGeo = new THREE.TubeGeometry(curve, 48, 0.62, 24, false);
    const outerMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      roughness: 0.14,
      metalness: 0.05,
      transmission: caps.isSoftwareGl ? 0 : 0.75,
      transparent: true,
      opacity: caps.isSoftwareGl ? 0.34 : 0.42,
      ior: 1.48,
      thickness: 0.6,
      clearcoat: 1.0,
      depthWrite: false,
    });
    const outerTube = new THREE.Mesh(outerGeo, outerMat);
    outerTube.renderOrder = 3;
    rig.add(outerTube);

    // 2. Inner pressurized water stream core
    const innerGeo = new THREE.TubeGeometry(curve, 48, 0.44, 18, false);
    const innerMat = new THREE.MeshStandardMaterial({
      color: '#0284c7',
      emissive: '#0369a1',
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.1,
      transparent: true,
      opacity: 0.68,
    });
    const innerTube = new THREE.Mesh(innerGeo, innerMat);
    rig.add(innerTube);

    // 3. Bolted industrial flange rings along pipe (multi-part collars)
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.36,
      metalness: 0.85,
      bumpMap: bumpTex,
      bumpScale: 0.02,
    });
    const accentSteelMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.24,
      metalness: 0.92,
    });

    const flangeTs = [0.16, 0.42, 0.58, 0.84];
    const _pos = new THREE.Vector3();
    const _tan = new THREE.Vector3();
    const _up = new THREE.Vector3(0, 1, 0);
    const _quat = new THREE.Quaternion();

    for (const t of flangeTs) {
      curve.getPointAt(t, _pos);
      curve.getTangentAt(t, _tan).normalize();
      _quat.setFromUnitVectors(_up, _tan);

      const collarGroup = new THREE.Group();
      collarGroup.position.copy(_pos);
      collarGroup.quaternion.copy(_quat);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.16, 20), steelMat);
      collarGroup.add(collar);

      const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.26, 20), accentSteelMat);
      collarGroup.add(lip);

      // 8 flange bolts
      const boltGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8);
      for (let b = 0; b < 8; b++) {
        const angle = (b / 8) * Math.PI * 2;
        const bolt = new THREE.Mesh(boltGeo, accentSteelMat);
        bolt.position.set(Math.cos(angle) * 0.72, 0, Math.sin(angle) * 0.72);
        collarGroup.add(bolt);
      }

      rig.add(collarGroup);
    }

    // 4. Central multi-part hydraulic gate valve & pressure gauge assembly
    const valveGroup = new THREE.Group();
    valveGroup.position.set(0, 0.08, 0);
    const valveHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.84, 0.84, 0.72, 20),
      new THREE.MeshStandardMaterial({ color: '#0f294a', roughness: 0.45, metalness: 0.68 }),
    );
    valveHousing.rotation.z = Math.PI / 2;
    valveGroup.add(valveHousing);

    const bonnet = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.78, 16), steelMat);
    bonnet.position.set(0, 0.82, 0);
    valveGroup.add(bonnet);

    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.56, 12), accentSteelMat);
    spindle.position.set(0, 1.38, 0);
    valveGroup.add(spindle);

    const wheelMat = new THREE.MeshStandardMaterial({
      color: '#0d9488',
      roughness: 0.32,
      metalness: 0.45,
    });
    const handwheel = new THREE.Group();
    handwheel.position.set(0, 1.65, 0);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.055, 12, 24), wheelMat);
    rim.rotation.x = Math.PI / 2;
    handwheel.add(rim);
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8), wheelMat);
      spoke.rotation.z = Math.PI / 2;
      spoke.rotation.y = (s * Math.PI) / 3;
      handwheel.add(spoke);
    }
    valveGroup.add(handwheel);

    // Side pressure gauge dial housing with procedural calibrated dial face
    const gaugeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.35, 10), accentSteelMat);
    gaugeStem.position.set(0.42, 0.82, 0.38);
    gaugeStem.rotation.x = Math.PI / 3;
    valveGroup.add(gaugeStem);

    const dialCanvas = document.createElement('canvas');
    dialCanvas.width = 128;
    dialCanvas.height = 128;
    const dctx = dialCanvas.getContext('2d');
    if (dctx) {
      dctx.fillStyle = '#0f172a';
      dctx.beginPath();
      dctx.arc(64, 64, 62, 0, Math.PI * 2);
      dctx.fill();
      dctx.fillStyle = '#f8fafc';
      dctx.beginPath();
      dctx.arc(64, 64, 52, 0, Math.PI * 2);
      dctx.fill();
      // Red danger arc
      dctx.strokeStyle = '#dc2626';
      dctx.lineWidth = 6;
      dctx.beginPath();
      dctx.arc(64, 64, 42, -0.35, 0.55);
      dctx.stroke();
      // Tick marks
      dctx.strokeStyle = '#334155';
      dctx.lineWidth = 2;
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * 0.78 + (i / 8) * Math.PI * 1.44;
        dctx.beginPath();
        dctx.moveTo(64 + Math.cos(a) * 34, 64 + Math.sin(a) * 34);
        dctx.lineTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46);
        dctx.stroke();
      }
      // Pressure needle
      dctx.strokeStyle = '#0369a1';
      dctx.lineWidth = 3.5;
      dctx.beginPath();
      dctx.moveTo(64, 64);
      dctx.lineTo(94, 46);
      dctx.stroke();
      dctx.fillStyle = '#0f172a';
      dctx.beginPath();
      dctx.arc(64, 64, 6, 0, Math.PI * 2);
      dctx.fill();
    }
    const dialTex = new THREE.CanvasTexture(dialCanvas);
    dialTex.colorSpace = THREE.SRGBColorSpace;

    const gaugeBezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.25, 0.08, 20),
      steelMat,
    );
    gaugeBezel.position.set(0.42, 0.96, 0.55);
    gaugeBezel.rotation.x = Math.PI / 2;
    valveGroup.add(gaugeBezel);

    const gaugeDial = new THREE.Mesh(
      new THREE.CircleGeometry(0.21, 24),
      new THREE.MeshBasicMaterial({ map: dialTex }),
    );
    gaugeDial.position.set(0.42, 0.96, 0.595);
    valveGroup.add(gaugeDial);

    rig.add(valveGroup);

    // 5. Support concrete plinths + contact shadow plane
    const plinthMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85, metalness: 0.08 });
    for (const x of [-3.0, 3.0]) {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.4, 0.9), plinthMat);
      plinth.position.set(x, -1.12, 0);
      rig.add(plinth);
    }

    const floorShadow = new THREE.Mesh(
      new THREE.CircleGeometry(5.5, 32),
      new THREE.MeshBasicMaterial({
        color: '#020617',
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      }),
    );
    floorShadow.rotation.x = -Math.PI / 2;
    floorShadow.position.y = -1.82;
    rig.add(floorShadow);

    // 6. Animated blue water flow particles (InstancedMesh)
    const flowCount = 96;
    const dropGeo = new THREE.SphereGeometry(0.065, 10, 10);
    const dropMat = new THREE.MeshStandardMaterial({
      color: '#7dd3fc',
      emissive: '#38bdf8',
      emissiveIntensity: 0.65,
      roughness: 0.15,
      metalness: 0.1,
    });
    const flowMesh = new THREE.InstancedMesh(dropGeo, dropMat, flowCount);
    flowMesh.frustumCulled = false;
    rig.add(flowMesh);

    const flowOffsets = Array.from({ length: flowCount }, (_, i) => ({
      t: i / flowCount,
      radial: ((i * 37) % 100) / 100 * 0.28,
      angle: ((i * 73) % 360) * (Math.PI / 180),
      speed: 0.16 + ((i * 19) % 10) * 0.009,
    }));

    // 7. Leak spray escaping water particles (InstancedMesh)
    const sprayCount = 60;
    const sprayGeo = new THREE.SphereGeometry(0.045, 8, 8);
    const sprayMat = new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      emissive: '#fb923c',
      emissiveIntensity: 0.5,
      roughness: 0.2,
    });
    const sprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, sprayCount);
    sprayMesh.frustumCulled = false;
    rig.add(sprayMesh);

    const spraySeeds = Array.from({ length: sprayCount }, (_, i) => ({
      phase: (i / sprayCount),
      vx: 0.35 + ((i * 29) % 100) / 100 * 1.15,
      vy: 1.0 + ((i * 41) % 100) / 100 * 1.4,
      vz: (((i * 53) % 100) / 100 - 0.5) * 1.4,
    }));

    const _mat4 = new THREE.Matrix4();
    const _scaleVec = new THREE.Vector3(1, 1, 1);
    const _p = new THREE.Vector3();
    const _right = new THREE.Vector3();
    const _norm = new THREE.Vector3();
    const leakOrigin = curve.getPointAt(0.68).clone();

    // Pointer parallax subtly tilts rig
    let targetYaw = 0;
    let targetPitch = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      targetYaw = nx * 0.22;
      targetPitch = ny * 0.1;
    };
    container.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 460;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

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
      const isLeak = leakRef.current;

      rig.rotation.y = THREE.MathUtils.damp(rig.rotation.y, targetYaw + Math.sin(elapsed * 0.35) * 0.06, 3.2, dt);
      rig.rotation.x = THREE.MathUtils.damp(rig.rotation.x, targetPitch, 3.2, dt);
      handwheel.rotation.y += dt * (isLeak ? 1.8 : 0.35);

      // Update inner core color smoothly based on leak demo state
      innerMat.color.lerp(new THREE.Color(isLeak ? '#ea580c' : '#0284c7'), Math.min(1, dt * 4));
      innerMat.emissive.lerp(new THREE.Color(isLeak ? '#dc2626' : '#0369a1'), Math.min(1, dt * 4));

      // Update flowing water particles along curve
      for (let i = 0; i < flowCount; i++) {
        const f = flowOffsets[i];
        f.t = (f.t + dt * f.speed * (isLeak ? 1.35 : 1.0)) % 1;
        curve.getPointAt(f.t, _p);
        curve.getTangentAt(f.t, _tan).normalize();
        _right.crossVectors(_tan, _up).normalize();
        _norm.crossVectors(_right, _tan).normalize();
        _p.addScaledVector(_right, Math.cos(f.angle + elapsed * 1.4) * f.radial);
        _p.addScaledVector(_norm, Math.sin(f.angle + elapsed * 1.4) * f.radial);
        _scaleVec.setScalar(1);
        _mat4.compose(_p, _quat.identity(), _scaleVec);
        flowMesh.setMatrixAt(i, _mat4);
      }
      flowMesh.instanceMatrix.needsUpdate = true;

      // Update escaping leak spray particles
      sprayMesh.visible = isLeak;
      if (isLeak) {
        for (let i = 0; i < sprayCount; i++) {
          const s = spraySeeds[i];
          const life = (elapsed * 1.35 + s.phase) % 1;
          _p.set(
            leakOrigin.x + s.vx * life * 0.9,
            leakOrigin.y + 0.5 + s.vy * life - 2.6 * life * life,
            leakOrigin.z + s.vz * life * 0.9,
          );
          const sc = Math.max(0.25, 1.1 - life * 0.85);
          _scaleVec.setScalar(sc);
          _mat4.compose(_p, _quat.identity(), _scaleVec);
          sprayMesh.setMatrixAt(i, _mat4);
        }
        sprayMesh.instanceMatrix.needsUpdate = true;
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
      container.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      outerGeo.dispose();
      outerMat.dispose();
      innerGeo.dispose();
      innerMat.dispose();
      dropGeo.dispose();
      dropMat.dispose();
      sprayGeo.dispose();
      sprayMat.dispose();
      bumpTex.dispose();
      dialTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglFailed) {
    return (
      <div
        className="w-full h-full bg-[#07162b] flex flex-col items-center justify-center p-8 text-slate-200"
        data-testid="hero-3d-fallback"
      >
        <svg viewBox="0 0 600 220" className="w-full max-w-lg" role="img" aria-label="Hydraulic pipeline cutaway diagram">
          <defs>
            <linearGradient id="pipeWater" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={leakDemoActive ? '#ea580c' : '#0284c7'} />
              <stop offset="100%" stopColor={leakDemoActive ? '#ef4444' : '#0d9488'} />
            </linearGradient>
          </defs>
          <path d="M 30 130 Q 170 95, 300 110 T 570 125" fill="none" stroke="#94a3b8" strokeWidth="42" strokeLinecap="round" opacity="0.28" />
          <path d="M 30 130 Q 170 95, 300 110 T 570 125" fill="none" stroke="url(#pipeWater)" strokeWidth="24" strokeLinecap="round" />
          <rect x="276" y="74" width="48" height="72" rx="6" fill="#0f294a" stroke="#38bdf8" strokeWidth="2" />
          <line x1="300" y1="36" x2="300" y2="74" stroke="#cbd5e1" strokeWidth="6" />
          <line x1="274" y1="36" x2="326" y2="36" stroke="#14b8a6" strokeWidth="6" strokeLinecap="round" />
          {leakDemoActive && (
            <g>
              <circle cx="420" cy="112" r="10" fill="#ef4444" opacity="0.7" />
              <path d="M 420 102 Q 435 55, 465 95" fill="none" stroke="#7dd3fc" strokeWidth="3" strokeDasharray="4 4" />
            </g>
          )}
        </svg>
        <p className="text-xs text-slate-400 mt-3 font-mono">
          2D Hydraulic Schematic Mode · {leakDemoActive ? 'Simulated Leak Active' : 'Nominal Pressurized Flow'}
        </p>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid="hero-3d-canvas"
      className="w-full h-full relative select-none"
      aria-label="Interactive 3D pressurized water pipeline animation"
    />
  );
}
