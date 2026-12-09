// components/DiscoverSpatialCanvas.jsx
// Shared Three.js / React Three Fiber Spatial Gallery supporting both:
// - 'explore': Atmospheric Depth Gallery (dominant centered selection, receding symmetric neighbors, scroll-depth & pointer parallax)
// - 'canvas': Spatial Pan-Anywhere Canvas (fitted overview framing, drag-to-pan, click-vs-drag, zoom, Reset View)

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
    ctx.strokeStyle = '#2E364D';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 240, 344);
    ctx.fillStyle = '#F5F1EA';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(String(title || 'Anime').slice(0, 18), 22, 180);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function resolveWebGLCoverUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  if (url.startsWith('https://s4.anilist.co/file/anilistcdn/')) {
    return `/api/anime/cover?url=${encodeURIComponent(url)}`;
  }
  return url;
}

export function getCanvasItemPosition(index, total) {
  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(total))));
  const rows = Math.ceil(total / cols);
  const col = index % cols;
  const row = Math.floor(index / cols);
  const x = (col - (cols - 1) / 2) * 2.55 + (row % 2 === 1 ? 0.3 : -0.15);
  const y = ((rows - 1) / 2 - row) * 3.1;
  return { x, y, cols, rows };
}

function SpatialPosterPlane({
  item,
  index,
  total,
  spatialMode,
  activeIndex,
  reducedMotion,
  dragInfoRef,
  onSelect,
  onTextureStatus
}) {
  const groupRef = useRef();
  const [hovered, setHovered] = useState(false);
  const fallbackTexture = useMemo(() => createFallbackTexture(item.title), [item.title]);
  const [loadedTexture, setLoadedTexture] = useState(null);

  useEffect(() => {
    let active = true;
    const resolvedSrc = resolveWebGLCoverUrl(item.posterUrl);
    if (!resolvedSrc) {
      onTextureStatus?.(item.uid || item.title, 'error');
      return () => { active = false; };
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      setLoadedTexture(prev => {
        if (prev) prev.dispose();
        return tex;
      });
      onTextureStatus?.(item.uid || item.title, 'loaded');
    };
    img.onerror = () => {
      if (!active) return;
      onTextureStatus?.(item.uid || item.title, 'error');
    };
    img.src = resolvedSrc;
    return () => {
      active = false;
    };
  }, [item.posterUrl, item.uid, item.title]);

  useEffect(() => () => fallbackTexture.dispose(), [fallbackTexture]);
  useEffect(() => () => { if (loadedTexture) loadedTexture.dispose(); }, [loadedTexture]);

  const isSelected = index === activeIndex;

  const target = useMemo(() => {
    if (spatialMode === 'explore') {
      const rel = index - activeIndex;
      if (rel === 0) {
        return { x: 0, y: 0, z: 1.2, rotY: 0, scale: 1.24 };
      }
      const absRel = Math.abs(rel);
      const dir = Math.sign(rel);
      const x = dir * (2.2 + (absRel - 1) * 1.9);
      const y = absRel % 2 === 1 ? 0.12 : -0.14;
      const z = -absRel * 1.15;
      const rotY = THREE.MathUtils.clamp(-dir * 0.16 * Math.min(absRel, 2), -0.34, 0.34);
      const scale = Math.max(0.64, 0.90 - (absRel - 1) * 0.09);
      return { x, y, z, rotY, scale };
    }
    const pos = getCanvasItemPosition(index, total);
    const z = isSelected ? 0.65 : ((index % 3) - 1) * 0.18;
    return { x: pos.x, y: pos.y, z, rotY: 0, scale: isSelected ? 1.12 : 0.96 };
  }, [index, total, spatialMode, activeIndex, isSelected]);

  useFrame((_, delta) => {
    const g = groupRef.current;
    if (!g) return;
    const speed = reducedMotion ? 1 : Math.min(1, delta * 7.5);
    const hoverZ = hovered && !isSelected && !reducedMotion ? 0.22 : 0;

    g.position.x = THREE.MathUtils.lerp(g.position.x, target.x, speed);
    g.position.y = THREE.MathUtils.lerp(g.position.y, target.y, speed);
    g.position.z = THREE.MathUtils.lerp(g.position.z, target.z + hoverZ, speed);
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, target.rotY, speed);
    const s = THREE.MathUtils.lerp(g.scale.x, target.scale, speed);
    g.scale.set(s, s, s);

    // Cull distant side covers in explore mode
    g.visible = spatialMode === 'explore' ? Math.abs(index - activeIndex) <= 5 : true;
  });

  const activeMap = loadedTexture || fallbackTexture;

  return (
    <group
      ref={groupRef}
      position={[target.x, target.y, target.z]}
      rotation={[0, target.rotY, 0]}
      scale={[target.scale, target.scale, target.scale]}
      onClick={(e) => {
        e.stopPropagation();
        if (dragInfoRef.current.moved) return;
        onSelect(item, index);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = spatialMode === 'canvas' ? 'grab' : 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      <mesh>
        <planeGeometry args={[1.65, 2.38]} />
        <meshStandardMaterial
          map={activeMap}
          color={isSelected ? '#FFFFFF' : '#C8C4BC'}
          roughness={0.42}
          metalness={0.05}
        />
      </mesh>
      {isSelected && (
        <>
          {/* Fine hairline selection edge */}
          <mesh position={[0, 0, -0.015]}>
            <planeGeometry args={[1.69, 2.42]} />
            <meshBasicMaterial color="#FF5A1F" />
          </mesh>
          {/* Restrained ambient glow */}
          <mesh position={[0, 0, -0.03]}>
            <planeGeometry args={[1.84, 2.58]} />
            <meshBasicMaterial color="#FF5A1F" transparent opacity={0.18} />
          </mesh>
        </>
      )}
    </group>
  );
}

function SpatialCameraRig({
  spatialMode,
  total,
  scrollProgress,
  scrollVelocity,
  panOffset,
  zoomLevel,
  reducedMotion,
  onPerfSample
}) {
  const { camera, pointer, size } = useThree();
  const perfRef = useRef({ frames: 0, lastReport: performance.now() });

  const fittedBaseZ = useMemo(() => {
    const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(Math.max(1, total)))));
    const rows = Math.ceil(Math.max(1, total) / cols);
    const gridW = (cols - 1) * 2.55 + 2.2;
    const gridH = (rows - 1) * 3.1 + 2.8;
    const halfFovRad = (46 * Math.PI) / 360;
    const aspect = Math.max(0.8, size.width / Math.max(1, size.height));
    const fitV = (gridH * 0.5 * 1.18) / Math.tan(halfFovRad);
    const fitH = (gridW * 0.5 * 1.18) / (Math.tan(halfFovRad) * aspect);
    return Math.max(fitV, fitH, 9.2);
  }, [total, size.width, size.height]);

  useFrame((_, delta) => {
    const speed = reducedMotion ? 1 : Math.min(1, delta * 6);
    if (spatialMode === 'explore') {
      const targetZ = 5.45 - (reducedMotion ? 0 : scrollProgress * 0.75);
      const px = reducedMotion ? 0 : pointer.x * 0.42;
      const py = reducedMotion ? 0 : pointer.y * 0.24;
      const velTilt = reducedMotion ? 0 : THREE.MathUtils.clamp(scrollVelocity * 0.04, -0.06, 0.06);

      camera.position.x = THREE.MathUtils.lerp(camera.position.x, px, speed);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, py, speed);
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetZ, speed);
      camera.rotation.z = THREE.MathUtils.lerp(camera.rotation.z, velTilt, speed);
      camera.lookAt(0, 0, 0);
    } else {
      const targetZ = fittedBaseZ / Math.max(0.55, Math.min(2.2, zoomLevel));
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, panOffset.x, speed);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, panOffset.y, speed);
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetZ, speed);
      camera.rotation.z = THREE.MathUtils.lerp(camera.rotation.z, 0, speed);
      camera.lookAt(camera.position.x, camera.position.y, 0);
    }

    if (onPerfSample) {
      perfRef.current.frames += 1;
      const now = performance.now();
      if (now - perfRef.current.lastReport >= 500) {
        onPerfSample({
          callbacksPerSec: Math.round((perfRef.current.frames * 1000) / Math.max(1, now - perfRef.current.lastReport)),
          cameraPos: {
            x: +camera.position.x.toFixed(3),
            y: +camera.position.y.toFixed(3),
            z: +camera.position.z.toFixed(3),
            rotZ: +camera.rotation.z.toFixed(4)
          }
        });
        perfRef.current.frames = 0;
        perfRef.current.lastReport = now;
      }
    }
  });

  return null;
}

export default function DiscoverSpatialCanvas({
  items = [],
  spatialMode = 'explore',
  activeIndex = 0,
  scrollProgress = 0,
  scrollVelocity = 0,
  panOffset = { x: 0, y: 0 },
  zoomLevel = 1,
  reducedMotion = false,
  paused = false,
  onPanChange,
  onSelect,
  onContextLost
}) {
  const dragInfoRef = useRef({ active: false, moved: false, startX: 0, startY: 0, basePanX: 0, basePanY: 0 });
  const visibleItems = useMemo(() => items.slice(0, 12), [items]);
  const textureStatusRef = useRef({ loaded: 0, error: 0 });

  const handleTextureStatus = (_id, status) => {
    if (status === 'loaded') textureStatusRef.current.loaded += 1;
    else textureStatusRef.current.error += 1;
    if (typeof window !== 'undefined' && window.localStorage?.getItem('anirecall_perf_probe') === '1') {
      window.__anirecallSpatialPerf = {
        ...(window.__anirecallSpatialPerf || {}),
        texturesLoaded: textureStatusRef.current.loaded,
        texturesErrored: textureStatusRef.current.error
      };
    }
  };

  const handlePerfSample = (sample) => {
    if (typeof window !== 'undefined' && window.localStorage?.getItem('anirecall_perf_probe') === '1') {
      window.__anirecallSpatialPerf = {
        ...(window.__anirecallSpatialPerf || {}),
        ...sample,
        mode: spatialMode,
        texturesLoaded: textureStatusRef.current.loaded,
        texturesErrored: textureStatusRef.current.error,
        updatedAt: Date.now()
      };
    }
  };

  const handlePointerDown = (e) => {
    if (spatialMode !== 'canvas') return;
    dragInfoRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      basePanX: panOffset.x,
      basePanY: panOffset.y
    };
  };

  const handlePointerMove = (e) => {
    if (!dragInfoRef.current.active || spatialMode !== 'canvas') return;
    const dx = e.clientX - dragInfoRef.current.startX;
    const dy = e.clientY - dragInfoRef.current.startY;
    if (Math.hypot(dx, dy) > 6) {
      dragInfoRef.current.moved = true;
    }
    const factor = 0.015 / Math.max(0.55, zoomLevel);
    onPanChange?.({
      x: THREE.MathUtils.clamp(dragInfoRef.current.basePanX - dx * factor, -7.5, 7.5),
      y: THREE.MathUtils.clamp(dragInfoRef.current.basePanY + dy * factor, -6.5, 6.5)
    });
  };

  const handlePointerUp = () => {
    dragInfoRef.current.active = false;
    setTimeout(() => { dragInfoRef.current.moved = false; }, 30);
  };

  return (
    <div
      style={{ width: '100%', height: '100%', touchAction: spatialMode === 'canvas' ? 'none' : 'pan-y' }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      <Canvas
        dpr={[1, 1.75]}
        frameloop={paused ? 'demand' : 'always'}
        camera={{ position: [0, 0, 5.45], fov: 46, near: 0.1, far: 50 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          const dom = gl.domElement;
          const onLost = (ev) => {
            ev.preventDefault();
            onContextLost?.('WebGL context lost');
          };
          dom.addEventListener('webglcontextlost', onLost, false);
        }}
      >
        <ambientLight intensity={1.15} />
        <directionalLight position={[4, 6, 6]} intensity={0.85} />
        <SpatialCameraRig
          spatialMode={spatialMode}
          total={visibleItems.length}
          scrollProgress={scrollProgress}
          scrollVelocity={scrollVelocity}
          panOffset={panOffset}
          zoomLevel={zoomLevel}
          reducedMotion={reducedMotion}
          onPerfSample={handlePerfSample}
        />
        {visibleItems.map((item, idx) => (
          <SpatialPosterPlane
            key={item.uid || idx}
            item={item}
            index={idx}
            total={visibleItems.length}
            spatialMode={spatialMode}
            activeIndex={activeIndex}
            reducedMotion={reducedMotion}
            dragInfoRef={dragInfoRef}
            onSelect={onSelect}
            onTextureStatus={handleTextureStatus}
          />
        ))}
      </Canvas>
    </div>
  );
}
