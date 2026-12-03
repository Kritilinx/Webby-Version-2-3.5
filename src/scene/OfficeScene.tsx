import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LightingMood, OFFICE_ZONES, PALETTE, ZoneId } from './constants/officeData';
import { OfficeShell } from './components/OfficeShell';
import { OfficeZones } from './components/OfficeZones';
import { OfficeSimulationEngine } from '../simulation/engine/simulationEngine';
import { OfficeCharacters } from '../simulation/components/OfficeCharacters';
import { BubbleDisplayMode, CharacterSnapshot } from '../simulation/types';
import { LiveWeatherData } from '../services/weatherService';

const DEFAULT_TARGET: [number, number, number] = [4.5, 0.7, 0];
const DEFAULT_CAM_OFFSET = new THREE.Vector3(26, 22, 26);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

/**
 * Populates scene.environment with a zero-dependency RoomEnvironment PMREM texture
 * so subtle ceramic, brass, and glass highlights read cleanly.
 */
const StudioEnvironmentRig: React.FC = () => {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.42;

    return () => {
      scene.environment = null;
      envRT.dispose();
      roomEnv.dispose();
      pmremGenerator.dispose();
    };
  }, [gl, scene]);

  return null;
};

/**
 * Responsive Orthographic isometric camera controller with smooth damped zone focus
 * that yields cleanly when the user begins manual orbit/pan/zoom.
 */
const CameraRig: React.FC<{
  selectedZone: ZoneId | null;
  characterFocusTarget: { pos: [number, number, number]; trigger: number } | null;
  resetTrigger: number;
}> = ({ selectedZone, characterFocusTarget, resetTrigger }) => {
  const { camera, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);

  const isTransitioning = useRef(true);
  const desiredTarget = useRef(new THREE.Vector3(...DEFAULT_TARGET));
  const desiredCamPos = useRef(new THREE.Vector3(...DEFAULT_TARGET).add(DEFAULT_CAM_OFFSET));
  const desiredZoom = useRef(26);

  // Compute comfortable base orthographic zoom so full 37x22 diorama fits any viewport
  const baseZoom = useMemo(() => {
    const minDim = Math.min(size.width / 46, size.height / 30);
    return THREE.MathUtils.clamp(minDim, 12, 40);
  }, [size.width, size.height]);

  useEffect(() => {
    if (characterFocusTarget) {
      const [cx, cy, cz] = characterFocusTarget.pos;
      desiredTarget.current.set(cx, cy + 0.6, cz);
      desiredCamPos.current.set(cx, cy + 0.6, cz).add(DEFAULT_CAM_OFFSET);
      desiredZoom.current = baseZoom * 2.25;
      isTransitioning.current = true;
      return;
    }

    if (selectedZone) {
      const zone = OFFICE_ZONES.find((z) => z.id === selectedZone);
      if (zone) {
        desiredTarget.current.set(...zone.focusTarget);
        desiredCamPos.current.set(...zone.focusTarget).add(DEFAULT_CAM_OFFSET);
        desiredZoom.current = baseZoom * zone.focusZoomMultiplier;
        isTransitioning.current = true;
      }
    } else {
      desiredTarget.current.set(...DEFAULT_TARGET);
      desiredCamPos.current.set(...DEFAULT_TARGET).add(DEFAULT_CAM_OFFSET);
      desiredZoom.current = baseZoom;
      isTransitioning.current = true;
    }
  }, [selectedZone, characterFocusTarget, baseZoom, resetTrigger]);

  // Initial snap on mount so first frame is immediately well-framed
  useEffect(() => {
    camera.position.copy(desiredCamPos.current);
    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = desiredZoom.current;
      camera.updateProjectionMatrix();
    }
    if (controlsRef.current) {
      controlsRef.current.target.copy(desiredTarget.current);
      controlsRef.current.update();
    }
  }, [camera]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls || !isTransitioning.current) return;

    const dampLambda = 6.5;
    controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredTarget.current.x, dampLambda, delta);
    controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredTarget.current.y, dampLambda, delta);
    controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredTarget.current.z, dampLambda, delta);

    camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.current.x, dampLambda, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.current.y, dampLambda, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.current.z, dampLambda, delta);

    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = THREE.MathUtils.damp(camera.zoom, desiredZoom.current, dampLambda, delta);
      camera.updateProjectionMatrix();
    }

    controls.update();

    const posDiff = camera.position.distanceTo(desiredCamPos.current);
    const tgtDiff = controls.target.distanceTo(desiredTarget.current);
    const zoomDiff = camera instanceof THREE.OrthographicCamera ? Math.abs(camera.zoom - desiredZoom.current) : 0;

    if (posDiff < 0.03 && tgtDiff < 0.03 && zoomDiff < 0.08) {
      isTransitioning.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enableRotate
      enableZoom
      enablePan
      minZoom={11}
      maxZoom={95}
      minPolarAngle={0.28}
      maxPolarAngle={Math.PI / 2.28}
      minAzimuthAngle={-Math.PI / 3}
      maxAzimuthAngle={Math.PI / 1.75}
      onStart={() => {
        // Cancel scripted glide immediately when user interacts
        isTransitioning.current = false;
      }}
    />
  );
};

/**
 * Subtle warm floating sun motes near windows for cozy diorama atmosphere.
 */
const SunMotes: React.FC = () => {
  const pointsRef = useRef<THREE.Points>(null);

  const { positions, phases } = useMemo(() => {
    const count = 36;
    const pos = new Float32Array(count * 3);
    const ph = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = -11 + ((i * 7.3) % 22);
      pos[i * 3 + 1] = 0.8 + ((i * 1.9) % 3.2);
      pos[i * 3 + 2] = -9 + ((i * 5.7) % 18);
      ph[i] = i * 0.7;
    }
    return { positions: pos, phases: ph };
  }, []);

  useFrame(({ clock }) => {
    if (!pointsRef.current) return;
    const attr = pointsRef.current.geometry.attributes.position as THREE.BufferAttribute;
    const t = clock.getElapsedTime();
    for (let i = 0; i < phases.length; i++) {
      const baseY = 0.8 + ((i * 1.9) % 3.2);
      attr.setY(i, baseY + Math.sin(t * 0.6 + phases[i]) * 0.16);
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#fff3cf" size={0.09} transparent opacity={0.55} depthWrite={false} />
    </points>
  );
};

const LightingRig: React.FC<{
  mood: LightingMood;
  isSoftwareGl: boolean;
  weather: LiveWeatherData | null;
}> = ({ mood, isSoftwareGl, weather }) => {
  const isGolden = mood === 'golden';
  const isRainOrStorm = weather?.condition === 'rain' || weather?.condition === 'thunderstorm';
  const isSnow = weather?.condition === 'snow';
  const isNightOut = weather ? !weather.isDay : false;

  const sunIntensity = isRainOrStorm ? 1.32 : isNightOut ? 1.38 : isGolden ? 1.55 : 1.75;
  const sunColor = isRainOrStorm
    ? '#dde8f5'
    : isSnow
      ? '#eef5fc'
      : isNightOut
        ? '#d8e3f5'
        : isGolden
          ? '#ffd199'
          : '#fff5e2';
  const hemiSky = isRainOrStorm ? '#cad9eb' : isNightOut ? '#c7d5ec' : isGolden ? '#f7d8b5' : '#e4f0fb';
  const hemiGround = isGolden ? '#b58458' : '#c99f72';
  const lampIntensity = isGolden || isNightOut || isRainOrStorm ? 2.2 : 1.15;

  return (
    <>
      <hemisphereLight args={[hemiSky, hemiGround, isGolden ? 0.75 : 0.92]} />
      <directionalLight
        position={[-16, 24, -12]}
        intensity={sunIntensity}
        color={sunColor}
        castShadow={!isSoftwareGl}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={2}
        shadow-camera-far={75}
        shadow-camera-left={-28}
        shadow-camera-right={28}
        shadow-camera-top={24}
        shadow-camera-bottom={-24}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />
      {/* Soft opposite fill/rim light so no corner is ever harsh or dark */}
      <directionalLight position={[22, 14, 18]} intensity={0.55} color="#e8f1fa" />

      {/* Warm indoor zone accent lights */}
      <pointLight position={[-1.4, 2.7, 6.2]} intensity={lampIntensity} distance={9} decay={1.8} color="#ffe3a8" />
      <pointLight position={[-9.5, 2.8, -6.4]} intensity={lampIntensity} distance={9} decay={1.8} color="#ffe0a3" />
      <pointLight position={[7.4, 2.8, 7.0]} intensity={lampIntensity * 1.1} distance={10} decay={1.8} color="#ffdfa0" />
      <pointLight position={[-0.3, 3.2, -3.9]} intensity={lampIntensity * 0.9} distance={10} decay={1.8} color="#ffe6b2" />
      <pointLight position={[18.5, 3.0, 0.5]} intensity={lampIntensity * 1.15} distance={14} decay={1.7} color="#ffe3ab" />
    </>
  );
};

export interface OfficeSceneProps {
  engine: OfficeSimulationEngine;
  simSpeed: number;
  isPaused: boolean;
  bubbleMode: BubbleDisplayMode;
  selectedZone: ZoneId | null;
  hoveredZone: ZoneId | null;
  selectedCharacterId: string | null;
  hoveredCharacterId: string | null;
  characterFocusTarget: { pos: [number, number, number]; trigger: number } | null;
  lightingMood: LightingMood;
  weather: LiveWeatherData | null;
  resetTrigger: number;
  onSelectZone: (id: ZoneId | null) => void;
  onHoverZone: (id: ZoneId | null) => void;
  onSelectCharacter: (id: string | null) => void;
  onHoverCharacter: (id: string | null) => void;
  onSnapshotsUpdate: (snapshots: CharacterSnapshot[], clock: { time: string; period: string }) => void;
}

export const OfficeScene: React.FC<OfficeSceneProps> = ({
  engine,
  simSpeed,
  isPaused,
  bubbleMode,
  selectedZone,
  hoveredZone,
  selectedCharacterId,
  hoveredCharacterId,
  characterFocusTarget,
  lightingMood,
  weather,
  resetTrigger,
  onSelectZone,
  onHoverZone,
  onSelectCharacter,
  onHoverCharacter,
  onSnapshotsUpdate,
}) => {
  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);
  const [contextLost, setContextLost] = useState(false);

  if (contextLost) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#ebe4d3] p-6 text-center">
        <div className="max-w-md rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-[#3b332b]">3D Viewport Paused</h2>
          <p className="mt-2 text-sm text-[#6e6357]">
            The WebGL graphics context was interrupted. Reload or click below to restore the 3D office diorama.
          </p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-4 rounded-xl bg-[#5c8d6d] px-4 py-2 text-sm font-medium text-white hover:bg-[#4e7a5d] transition-colors"
          >
            Restore 3D View
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full select-none">
      <Canvas
        orthographic
        shadows={!isSoftwareGl}
        dpr={isSoftwareGl ? 1 : [1, 2]}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
        camera={{
          position: [26, 22, 26],
          near: 0.5,
          far: 140,
          zoom: 24,
        }}
        onPointerMissed={() => {
          onSelectZone(null);
          onSelectCharacter(null);
        }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          const canvasEl = gl.domElement;
          canvasEl.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          canvasEl.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
        }}
      >
        <color attach="background" args={[lightingMood === 'golden' ? '#e7dcc4' : PALETTE.backdropBg]} />
        <fog attach="fog" args={[lightingMood === 'golden' ? '#e7dcc4' : PALETTE.backdropBg, 58, 115]} />

        <StudioEnvironmentRig />
        <LightingRig mood={lightingMood} isSoftwareGl={isSoftwareGl} weather={weather} />
        <CameraRig
          selectedZone={selectedZone}
          characterFocusTarget={characterFocusTarget}
          resetTrigger={resetTrigger}
        />

        {/* Soft ambient ground shadow halo under the floating diorama */}
        <mesh position={[4.5, -1.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[52, 34]} />
          <meshStandardMaterial color={lightingMood === 'golden' ? '#d9cdb3' : '#dfd7c2'} roughness={1} metalness={0} />
        </mesh>

        <OfficeShell weather={weather} />
        <OfficeZones
          selectedZone={selectedZone}
          hoveredZone={hoveredZone}
          onSelectZone={(id) => {
            onSelectCharacter(null);
            onSelectZone(id);
          }}
          onHoverZone={onHoverZone}
        />
        <OfficeCharacters
          engine={engine}
          simSpeed={simSpeed}
          isPaused={isPaused}
          bubbleMode={bubbleMode}
          selectedCharacterId={selectedCharacterId}
          hoveredCharacterId={hoveredCharacterId}
          onSelectCharacter={(id) => {
            onSelectZone(null);
            onSelectCharacter(id);
          }}
          onHoverCharacter={onHoverCharacter}
          onSnapshotsUpdate={onSnapshotsUpdate}
        />
        <SunMotes />
      </Canvas>
    </div>
  );
};
