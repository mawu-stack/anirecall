// components/AgentLoop3D.jsx
// Small real-time 3D scene of the agent loop: Interpreter -> Searcher -> Reviewer,
// with light pulses on each handoff and a returning arc when the Reviewer sends
// feedback back for a revision. Driven only by props derived from the trace.
//
// Safety: loaded with next/dynamic (ssr:false), wrapped in an error boundary,
// checks WebGL support first, honors NEXT_PUBLIC_ENABLE_3D=false and
// prefers-reduced-motion, caps pixel ratio at 1.5, no postprocessing libraries.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const ORBS = [
  { id: 'Interpreter', color: '#8b5cf6', pos: [-3.2, 0, 0] },
  { id: 'Searcher', color: '#fb7185', pos: [0, 0, 0] },
  { id: 'Reviewer', color: '#34d399', pos: [3.2, 0, 0] }
];

class SceneErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {}
  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (e) {
    return false;
  }
}

function Orb({ orb, active, lit, reducedMotion }) {
  const group = useRef(null);
  const halo = useRef(null);
  const ring = useRef(null);
  const color = useMemo(() => new THREE.Color(orb.color), [orb.color]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const pulse = active && !reducedMotion ? 1 + 0.12 * Math.sin(t * 4) : 1;
    if (group.current) {
      const target = active ? 1.18 : 1;
      group.current.scale.lerp(new THREE.Vector3(target * pulse, target * pulse, target * pulse), 0.12);
      if (!reducedMotion) group.current.position.y = Math.sin(t * 1.2 + orb.pos[0]) * 0.08;
    }
    if (halo.current) {
      halo.current.material.opacity = (lit ? 0.22 : 0.08) + (active ? 0.14 : 0);
    }
    if (ring.current && !reducedMotion) {
      ring.current.rotation.z += active ? 0.03 : 0.008;
    }
  });

  return (
    <group position={orb.pos}>
      <group ref={group}>
        <mesh>
          <sphereGeometry args={[0.55, 48, 48]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={lit ? 0.9 : 0.25}
            roughness={0.25}
            metalness={0.2}
          />
        </mesh>
        <mesh ref={halo}>
          <sphereGeometry args={[0.95, 32, 32]} />
          <meshBasicMaterial color={color} transparent opacity={0.12} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh ref={ring} rotation={[1.2, 0.3, 0]}>
          <torusGeometry args={[0.85, 0.018, 12, 64]} />
          <meshBasicMaterial color={color} transparent opacity={lit ? 0.7 : 0.25} />
        </mesh>
      </group>
      <pointLight color={color} intensity={lit ? 2.2 : 0.5} distance={5} />
    </group>
  );
}

function Beam({ from, to, color }) {
  const len = Math.abs(to[0] - from[0]) - 1.2;
  const mid = (to[0] + from[0]) / 2;
  return (
    <mesh position={[mid, 0, 0]}>
      <boxGeometry args={[len, 0.03, 0.03]} />
      <meshBasicMaterial color={color} transparent opacity={0.45} blending={THREE.AdditiveBlending} depthWrite={false} />
    </mesh>
  );
}

function Pulse({ from, to, color, flowing, reducedMotion, offset = 0 }) {
  const ref = useRef(null);
  useFrame((state) => {
    if (!ref.current) return;
    if (!flowing || reducedMotion) {
      ref.current.visible = false;
      return;
    }
    ref.current.visible = true;
    const p = ((state.clock.elapsedTime * 0.7 + offset) % 1);
    ref.current.position.x = from[0] + 0.6 + (to[0] - from[0] - 1.2) * p;
    ref.current.scale.setScalar(0.8 + 0.4 * Math.sin(p * Math.PI));
  });
  return (
    <mesh ref={ref} position={[from[0], 0, 0]} visible={false}>
      <sphereGeometry args={[0.13, 16, 16]} />
      <meshBasicMaterial color={color} transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} />
    </mesh>
  );
}

function ReturnArc({ revising, reducedMotion }) {
  const curve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(3.2, 0.7, 0),
        new THREE.Vector3(1.6, 1.9, -0.4),
        new THREE.Vector3(-1.6, 1.9, -0.4),
        new THREE.Vector3(-3.2, 0.7, 0)
      ]),
    []
  );
  const geo = useMemo(() => new THREE.TubeGeometry(curve, 48, 0.025, 8, false), [curve]);
  const dot = useRef(null);
  useFrame((state) => {
    if (!dot.current) return;
    if (!revising || reducedMotion) {
      dot.current.visible = false;
      return;
    }
    dot.current.visible = true;
    const p = (state.clock.elapsedTime * 0.45) % 1;
    dot.current.position.copy(curve.getPoint(p));
  });
  return (
    <group>
      <mesh geometry={geo}>
        <meshBasicMaterial color="#ff5a1f" transparent opacity={revising ? 0.65 : 0.14} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={dot} visible={false}>
        <sphereGeometry args={[0.15, 16, 16]} />
        <meshBasicMaterial color="#ffb08a" transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Stars({ count = 220 }) {
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // Deterministic (no hydration mismatch)
      const a = Math.sin(i * 12.9898) * 43758.5453;
      const b = Math.sin(i * 78.233) * 24634.6345;
      const c = Math.sin(i * 39.425) * 19283.4123;
      arr[i * 3] = ((a - Math.floor(a)) - 0.5) * 16;
      arr[i * 3 + 1] = ((b - Math.floor(b)) - 0.5) * 7;
      arr[i * 3 + 2] = -1 - (c - Math.floor(c)) * 6;
    }
    return arr;
  }, [count]);
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial color="#cfd3ff" size={0.04} sizeAttenuation transparent opacity={0.7} depthWrite={false} />
    </points>
  );
}

function Rig({ children, reducedMotion }) {
  const g = useRef(null);
  useFrame((state) => {
    if (!g.current || reducedMotion) return;
    g.current.rotation.y = THREE.MathUtils.lerp(g.current.rotation.y, state.pointer.x * 0.28, 0.05);
    g.current.rotation.x = THREE.MathUtils.lerp(g.current.rotation.x, -state.pointer.y * 0.12, 0.05);
  });
  return <group ref={g}>{children}</group>;
}

export default function AgentLoop3D({
  activeAgent = 'Interpreter',
  ran = [],
  isLoading = false,
  hasHandoff = false,
  revising = false,
  reducedMotion = false
}) {
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    setSupported(process.env.NEXT_PUBLIC_ENABLE_3D !== 'false' && webglAvailable());
  }, []);

  if (!supported) return null;

  const flowing = isLoading || hasHandoff;

  return (
    <SceneErrorBoundary>
      <div
        data-testid="agent-loop-3d"
        aria-hidden="true"
        style={{
          height: 210,
          width: '100%',
          marginBottom: '0.5rem',
          borderRadius: 14,
          overflow: 'hidden',
          background: 'radial-gradient(ellipse at 50% 40%, rgba(139,92,246,0.10), rgba(9,10,18,0) 70%)',
          touchAction: 'pan-y'
        }}
      >
        <Canvas
          dpr={[1, 1.5]}
          frameloop={reducedMotion ? 'demand' : 'always'}
          camera={{ position: [0, 0.9, 7.4], fov: 42 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
        >
          <ambientLight intensity={0.55} />
          <Stars />
          <Rig reducedMotion={reducedMotion}>
            <Beam from={ORBS[0].pos} to={ORBS[1].pos} color="#8b5cf6" />
            <Beam from={ORBS[1].pos} to={ORBS[2].pos} color="#fb7185" />
            <Pulse from={ORBS[0].pos} to={ORBS[1].pos} color="#c4b5fd" flowing={flowing} reducedMotion={reducedMotion} />
            <Pulse from={ORBS[1].pos} to={ORBS[2].pos} color="#fda4af" flowing={flowing} reducedMotion={reducedMotion} offset={0.5} />
            <ReturnArc revising={revising} reducedMotion={reducedMotion} />
            {ORBS.map((orb) => (
              <Orb
                key={orb.id}
                orb={orb}
                active={activeAgent === orb.id || (isLoading && orb.id === 'Searcher')}
                lit={isLoading || ran.includes(orb.id)}
                reducedMotion={reducedMotion}
              />
            ))}
          </Rig>
        </Canvas>
      </div>
    </SceneErrorBoundary>
  );
}
