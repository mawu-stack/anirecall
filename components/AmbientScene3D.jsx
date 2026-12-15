// components/AmbientScene3D.jsx
// Lightweight ambient 3D starfield + floating poster planes behind the UI.
// Respects NEXT_PUBLIC_ENABLE_3D, prefers-reduced-motion, hidden-tab pause, DPR cap (1.5), and ErrorBoundary fallback.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

const PARTICLE_COUNT = 850; // < 1500 cap
const PLANE_LAYOUT = [
  { pos: [-5.8, 2.2, -5.2], rot: [0.06, 0.22, -0.04], scale: [1.35, 1.9, 1] },
  { pos: [5.9, 1.8, -6.0], rot: [-0.05, -0.26, 0.05], scale: [1.3, 1.85, 1] },
  { pos: [-6.4, -2.0, -7.2], rot: [-0.04, 0.18, 0.03], scale: [1.2, 1.7, 1] },
  { pos: [6.2, -2.2, -5.5], rot: [0.05, -0.2, -0.03], scale: [1.3, 1.85, 1] },
  { pos: [-2.6, 3.3, -8.5], rot: [0.08, 0.1, 0.02], scale: [1.15, 1.65, 1] },
  { pos: [2.9, -3.1, -8.0], rot: [-0.07, -0.12, -0.02], scale: [1.15, 1.65, 1] }
];

class Ambient3DErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {}

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function toSafeTextureUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  if (rawUrl.startsWith('/')) return rawUrl;
  if (rawUrl.startsWith('https://')) {
    return `/api/anime/cover?url=${encodeURIComponent(rawUrl)}`;
  }
  return '';
}

function Starfield({ reducedMotion }) {
  const pointsRef = useRef(null);

  const { positions, colors } = useMemo(() => {
    const pos = new Float32Array(PARTICLE_COUNT * 3);
    const col = new Float32Array(PARTICLE_COUNT * 3);
    const cOrange = new THREE.Color('#f97316');
    const cViolet = new THREE.Color('#8b5cf6');
    const cSlate = new THREE.Color('#94a3b8');

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      // Deterministic pseudo-random distribution (no SSR/hydration mismatch)
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 24634.6345;
      const s3 = Math.sin(i * 39.425) * 19283.4123;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const r3 = s3 - Math.floor(s3);

      pos[i * 3] = (r1 - 0.5) * 22;
      pos[i * 3 + 1] = (r2 - 0.5) * 14;
      pos[i * 3 + 2] = -2 - r3 * 12;

      const pick = i % 7 === 0 ? cOrange : (i % 5 === 0 ? cViolet : cSlate);
      col[i * 3] = pick.r;
      col[i * 3 + 1] = pick.g;
      col[i * 3 + 2] = pick.b;
    }
    return { positions: pos, colors: col };
  }, []);

  useFrame((_, delta) => {
    if (reducedMotion || !pointsRef.current) return;
    pointsRef.current.rotation.y += delta * 0.014;
    pointsRef.current.rotation.x += delta * 0.005;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={PARTICLE_COUNT} array={positions} itemSize={3} />
        <bufferAttribute attach="attributes-color" count={PARTICLE_COUNT} array={colors} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial
        size={0.055}
        vertexColors
        transparent
        opacity={0.55}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        sizeAttenuation
      />
    </points>
  );
}

function FloatingPosterPlane({ slot, index, coverUrl, reducedMotion }) {
  const groupRef = useRef(null);
  const [texture, setTexture] = useState(null);

  useEffect(() => {
    const safeUrl = toSafeTextureUrl(coverUrl);
    if (!safeUrl) {
      setTexture(null);
      return;
    }
    let disposed = false;
    let loadedTex = null;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      safeUrl,
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        loadedTex = tex;
        setTexture(tex);
      },
      undefined,
      () => {
        if (!disposed) setTexture(null);
      }
    );

    return () => {
      disposed = true;
      if (loadedTex) loadedTex.dispose();
    };
  }, [coverUrl]);

  useFrame((state) => {
    if (reducedMotion || !groupRef.current) return;
    const t = state.clock.getElapsedTime();
    groupRef.current.position.y = slot.pos[1] + Math.sin(t * 0.35 + index * 1.1) * 0.16;
    groupRef.current.rotation.y = slot.rot[1] + Math.sin(t * 0.22 + index) * 0.04;
  });

  return (
    <group ref={groupRef} position={slot.pos} rotation={slot.rot} scale={slot.scale}>
      {/* Faint additive edge glow */}
      <mesh position={[0, 0, -0.02]} scale={[1.05, 1.04, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          color={index % 2 === 0 ? '#f97316' : '#8b5cf6'}
          transparent
          opacity={texture ? 0.16 : 0.11}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      {/* Main poster or dark card */}
      <mesh>
        <planeGeometry args={[1, 1]} />
        {texture ? (
          <meshBasicMaterial map={texture} transparent opacity={0.34} />
        ) : (
          <meshBasicMaterial color="#111625" transparent opacity={0.55} />
        )}
      </mesh>
    </group>
  );
}

function ParallaxRig({ pointerRef, reducedMotion }) {
  const { camera } = useThree();
  useFrame((_, delta) => {
    if (reducedMotion) return;
    const targetX = pointerRef.current.x * 0.45;
    const targetY = pointerRef.current.y * 0.28;
    const step = Math.min(1, delta * 2.5);
    camera.position.x += (targetX - camera.position.x) * step;
    camera.position.y += (targetY - camera.position.y) * step;
    camera.lookAt(0, 0, -6);
  });
  return null;
}

function AmbientCanvasInner({ candidates = [], reducedMotion = false }) {
  const [hidden, setHidden] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const pointerRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === 'hidden');
    onVis();
    document.addEventListener('visibilitychange', onVis);

    const onPointer = (e) => {
      if (reducedMotion) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
      pointerRef.current = { x: nx, y: ny };
    };
    window.addEventListener('pointermove', onPointer, { passive: true });

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer);
    };
  }, [reducedMotion]);

  if (contextLost) return null;

  const covers = Array.isArray(candidates)
    ? candidates.map(c => c?.posterUrl || c?.coverUrl || '').filter(Boolean)
    : [];

  return (
    <div
      data-testid="ambient-scene-3d"
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none',
        overflow: 'hidden'
      }}
    >
      <Canvas
        dpr={[1, 1.5]}
        frameloop={hidden ? 'never' : (reducedMotion ? 'demand' : 'always')}
        camera={{ position: [0, 0, 2.5], fov: 48, near: 0.1, far: 40 }}
        gl={{ alpha: true, antialias: false, powerPreference: 'low-power' }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener('webglcontextlost', (ev) => {
            ev.preventDefault();
            setContextLost(true);
          }, { once: true });
        }}
      >
        <ParallaxRig pointerRef={pointerRef} reducedMotion={reducedMotion} />
        <Starfield reducedMotion={reducedMotion} />
        {PLANE_LAYOUT.map((slot, idx) => (
          <FloatingPosterPlane
            key={`ambient-plane-${idx}`}
            slot={slot}
            index={idx}
            coverUrl={covers[idx] || ''}
            reducedMotion={reducedMotion}
          />
        ))}
      </Canvas>
    </div>
  );
}

export default function AmbientScene3D(props) {
  if (process.env.NEXT_PUBLIC_ENABLE_3D === 'false') {
    return null;
  }
  return (
    <Ambient3DErrorBoundary>
      <AmbientCanvasInner {...props} />
    </Ambient3DErrorBoundary>
  );
}
