// components/MemoryGallery3DCanvas.jsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

function createFallbackTexture(title = 'Anime') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 256, 360);
    grad.addColorStop(0, '#171A24');
    grad.addColorStop(1, '#090B11');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 360);
    ctx.strokeStyle = '#2B3245';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 240, 344);
    ctx.fillStyle = '#F5F1EA';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(title.slice(0, 18), 24, 180);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function PosterCard3D({ item, unselectedRank, isSelected, reducedMotion, onSelect, onTextureStatus }) {
  const groupRef = useRef();
  const [hovered, setHovered] = useState(false);
  const fallbackTexture = useMemo(() => createFallbackTexture(item.title), [item.title]);
  const [loadedTexture, setLoadedTexture] = useState(null);

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      setLoadedTexture((prev) => {
        if (prev) prev.dispose();
        return tex;
      });
      onTextureStatus?.(item.id, 'loaded');
    };
    img.onerror = () => {
      if (!active) return;
      onTextureStatus?.(item.id, 'error');
    };
    img.src = item.posterUrl;
    return () => {
      active = false;
    };
  }, [item.id, item.posterUrl]);

  useEffect(() => {
    return () => {
      fallbackTexture.dispose();
    };
  }, [fallbackTexture]);

  useEffect(() => {
    return () => {
      if (loadedTexture) loadedTexture.dispose();
    };
  }, [loadedTexture]);

  // Balanced spatial depth & lateral fan so every poster is recognizable and clickable
  const target = useMemo(() => {
    if (isSelected) {
      return { x: -0.15, y: 0, z: 0.85, rotY: 0, scale: 1.04 };
    }
    const slots = [
      { x: -1.78, y: 0.04, z: -0.35, rotY: 0.24, scale: 0.82 },
      { x: 1.48, y: 0.05, z: -0.3, rotY: -0.2, scale: 0.84 },
      { x: 2.66, y: -0.04, z: -0.78, rotY: -0.3, scale: 0.75 }
    ];
    return slots[unselectedRank % slots.length];
  }, [unselectedRank, isSelected]);

  useFrame((_, delta) => {
    const g = groupRef.current;
    if (!g) return;
    const speed = reducedMotion ? 1 : Math.min(1, delta * 7.5);
    const hoverLift = hovered && !isSelected && !reducedMotion ? 0.16 : 0;

    g.position.x = THREE.MathUtils.lerp(g.position.x, target.x, speed);
    g.position.y = THREE.MathUtils.lerp(g.position.y, target.y + (hovered && !reducedMotion ? 0.05 : 0), speed);
    g.position.z = THREE.MathUtils.lerp(g.position.z, target.z + hoverLift, speed);
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, target.rotY, speed);
    const s = THREE.MathUtils.lerp(g.scale.x, target.scale, speed);
    g.scale.set(s, s, s);
  });

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  const activeMap = loadedTexture || fallbackTexture;

  return (
    <group
      ref={groupRef}
      position={[target.x, target.y, target.z]}
      rotation={[0, target.rotY, 0]}
      scale={[target.scale, target.scale, target.scale]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(item);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Single restrained edge accent ONLY on the selected poster */}
      {isSelected && (
        <mesh position={[0, 0, -0.02]}>
          <planeGeometry args={[1.33, 1.85]} />
          <meshBasicMaterial color="#FF5A1F" />
        </mesh>
      )}

      {/* Poster Artwork Surface */}
      <mesh position={[0, 0, 0]}>
        <planeGeometry args={[1.28, 1.8]} />
        <meshBasicMaterial map={activeMap} toneMapped={false} />
      </mesh>
    </group>
  );
}

function LoopController({ isActive }) {
  const { invalidate } = useThree();
  useEffect(() => {
    if (isActive) {
      invalidate();
    }
  }, [isActive, invalidate]);
  return null;
}

function SpatialCameraRig({ pointerRef, reducedMotion }) {
  const { camera } = useThree();

  useFrame((_, delta) => {
    if (reducedMotion) {
      camera.position.set(0.15, 0.02, 5.4);
      camera.lookAt(0.15, 0, 0);
    } else {
      const { x, y } = pointerRef.current;
      const speed = Math.min(1, delta * 4.5);
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, 0.15 + x * 0.34, speed);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, 0.02 + y * 0.16, speed);
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, 5.4, speed);
      camera.lookAt(0.15, 0, 0.1);
    }
    if (typeof window !== 'undefined' && window.__anirecall3DMetrics && (process.env.NODE_ENV !== 'production' || window.__ANIRECALL_ENABLE_METRICS)) {
      window.__anirecall3DMetrics.renderedFrames += 1;
      window.__anirecall3DMetrics.cameraPos = {
        x: Number(camera.position.x.toFixed(4)),
        y: Number(camera.position.y.toFixed(4)),
        z: Number(camera.position.z.toFixed(4))
      };
    }
  });

  return null;
}

function AmbientParticles({ reducedMotion }) {
  const pointsRef = useRef();
  const positions = useMemo(() => {
    const arr = new Float32Array(32 * 3);
    for (let i = 0; i < 32; i++) {
      arr[i * 3] = ((i * 37) % 100) / 14 - 3.5;
      arr[i * 3 + 1] = ((i * 53) % 100) / 28 - 1.8;
      arr[i * 3 + 2] = -((i * 19) % 25) / 10 - 0.5;
    }
    return arr;
  }, []);

  useFrame((state) => {
    if (!pointsRef.current) return;
    if (!reducedMotion) {
      pointsRef.current.rotation.y = state.clock.elapsedTime * 0.025;
    }
    if (typeof window !== 'undefined' && window.__anirecall3DMetrics && (process.env.NODE_ENV !== 'production' || window.__ANIRECALL_ENABLE_METRICS)) {
      window.__anirecall3DMetrics.particleRotationY = Number(pointsRef.current.rotation.y.toFixed(5));
    }
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={32}
          array={positions}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial size={0.035} color="#FF7D4D" transparent opacity={0.4} sizeAttenuation />
    </points>
  );
}

export default function MemoryGallery3DCanvas({
  items,
  selectedId,
  reducedMotion = false,
  onSelectExample,
  onWebGLUnavailable,
  onTextureStatus,
  onReady
}) {
  const containerRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const [isTabVisible, setIsTabVisible] = useState(() => (typeof document !== 'undefined' ? !document.hidden : true));
  const [isInViewport, setIsInViewport] = useState(true);
  const isActive = isTabVisible && isInViewport;

  useEffect(() => {
    const handleVisibility = () => {
      setIsTabVisible(!document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let observer = null;
    if (typeof IntersectionObserver !== 'undefined' && containerRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) setIsInViewport(entry.isIntersecting);
        },
        { threshold: 0.05 }
      );
      observer.observe(containerRef.current);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      observer?.disconnect();
    };
  }, []);

  const handlePointerMove = (e) => {
    if (reducedMotion || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointerRef.current = {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y: -(((e.clientY - rect.top) / rect.height) * 2 - 1)
    };
  };

  return (
    <div
      ref={containerRef}
      data-testid="memory-gallery-3d"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => { pointerRef.current = { x: 0, y: 0 }; }}
      style={{
        width: '100%',
        height: '380px',
        background: 'transparent',
        border: 'none',
        overflow: 'visible',
        touchAction: 'pan-y'
      }}
    >
      <Canvas
        dpr={[1, 1.75]}
        frameloop={isActive ? 'always' : 'never'}
        camera={{ position: [0.15, 0.02, 5.4], fov: 40, near: 0.1, far: 30 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          if (typeof window !== 'undefined' && (process.env.NODE_ENV !== 'production' || window.__ANIRECALL_ENABLE_METRICS)) {
            const context = gl.getContext();
            let rendererName = 'WebGL';
            try {
              const dbg = context.getExtension('WEBGL_debug_renderer_info');
              if (dbg) rendererName = context.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || rendererName;
            } catch {}
            window.__anirecall3DMetrics = {
              renderedFrames: 0,
              cameraPos: { x: 0.15, y: 0.02, z: 5.4 },
              particleRotationY: 0,
              renderer: rendererName
            };
          }
          const handleContextLost = (ev) => {
            ev.preventDefault();
            onWebGLUnavailable?.('context_lost');
          };
          canvas.addEventListener('webglcontextlost', handleContextLost, false);
          requestAnimationFrame(() => onReady?.());
        }}
        onError={() => onWebGLUnavailable?.('canvas_error')}
      >
        <ambientLight intensity={1.1} />
        <LoopController isActive={isActive} />
        <SpatialCameraRig pointerRef={pointerRef} reducedMotion={reducedMotion} />
        <AmbientParticles reducedMotion={reducedMotion} />
        {(() => {
          let rank = 0;
          return items.map((item) => {
            const isSelected = item.id === selectedId;
            const currentRank = isSelected ? 0 : rank++;
            return (
              <PosterCard3D
                key={item.id}
                item={item}
                unselectedRank={currentRank}
                isSelected={isSelected}
                reducedMotion={reducedMotion}
                onSelect={onSelectExample}
                onTextureStatus={onTextureStatus}
              />
            );
          });
        })()}
      </Canvas>
    </div>
  );
}
