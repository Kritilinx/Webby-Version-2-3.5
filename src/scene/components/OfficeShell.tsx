import React, { useMemo } from 'react';
import * as THREE from 'three';
import { PALETTE } from '../constants/officeData';
import { getRoundedBoxGeometry } from '../utils/geometry';
import {
  getMatteMaterial,
  getWoodFloorMaterial,
  getWallPanelMaterial,
  getWindowGlassMaterial,
} from '../utils/materials';
import { WovenPendantLamp, WallSconce, WallClock, FramedWallArt } from './furniture/PlantsAndDecor';
import { LiveWeatherData } from '../../services/weatherService';
import { WindowWeather } from './WindowWeather';

const WindowUnit: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  height?: number;
  weather: LiveWeatherData | null;
  seed?: number;
}> = ({ position, rotationY = 0, width = 3.2, height = 2.1, weather, seed = 1 }) => {
  const frameOuterGeo = useMemo(() => getRoundedBoxGeometry(width, height, 0.72, 0.14, 0.03, true), [width, height]);
  const sillGeo = useMemo(() => getRoundedBoxGeometry(width + 0.24, 0.12, 0.88, 0.05, 0.02), [width]);
  const mullionVGeo = useMemo(() => getRoundedBoxGeometry(0.08, height - 0.18, 0.12, 0.02, 0.008, true), [height]);
  const mullionHGeo = useMemo(() => getRoundedBoxGeometry(width - 0.18, 0.08, 0.12, 0.02, 0.008, true), [width]);

  const frameMat = useMemo(() => getMatteMaterial(PALETTE.warmWhite, 0.65, 0.04), []);
  const sillMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.7, 0.04), []);
  const glassMat = useMemo(() => getWindowGlassMaterial(), []);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Real-time local weather backdrop, particles, and glass droplets/frost */}
      <WindowWeather width={width} height={height} weather={weather} seed={seed} />
      {/* Thin tinted window glass */}
      <mesh material={glassMat}>
        <boxGeometry args={[width - 0.16, height - 0.16, 0.04]} />
      </mesh>
      {/* Window frame bars */}
      <mesh geometry={sillGeo} material={sillMat} position={[0, -height / 2 - 0.04, 0]} castShadow />
      <mesh geometry={sillGeo} material={sillMat} position={[0, height / 2 - 0.06, 0]} castShadow />
      <mesh geometry={mullionVGeo} material={frameMat} />
      <mesh geometry={mullionHGeo} material={frameMat} position={[0, 0.18, 0]} />
      {/* Side frame posts */}
      <mesh position={[-width / 2 + 0.07, 0, 0]} material={frameMat}>
        <boxGeometry args={[0.14, height, 0.74]} />
      </mesh>
      <mesh position={[width / 2 - 0.07, 0, 0]} material={frameMat}>
        <boxGeometry args={[0.14, height, 0.74]} />
      </mesh>
      {/* Subtle outer frame shadow backing */}
      <mesh geometry={frameOuterGeo} material={glassMat} visible={false} />
    </group>
  );
};

const VineGarland: React.FC<{
  position: [number, number, number];
  length?: number;
  rotationY?: number;
}> = ({ position, length = 4, rotationY = 0 }) => {
  const leafMat = useMemo(() => getMatteMaterial(PALETTE.leafBright, 0.75, 0.02), []);
  const leafDarkMat = useMemo(() => getMatteMaterial(PALETTE.leafMid, 0.78, 0.02), []);
  const flowerMat = useMemo(() => getMatteMaterial(PALETTE.flowerYellow, 0.72, 0.02), []);

  const count = Math.max(4, Math.floor(length * 2));

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {Array.from({ length: count }).map((_, i) => {
        const x = -length / 2 + (i + 0.5) * (length / count);
        const drop = (i % 3 === 1 ? -0.22 : i % 2 === 0 ? -0.1 : -0.32);
        return (
          <group key={i} position={[x, drop, (i % 2 === 0 ? 1 : -1) * 0.12]}>
            <mesh material={i % 2 === 0 ? leafMat : leafDarkMat} castShadow>
              <sphereGeometry args={[0.12, 10, 8]} />
            </mesh>
            {i % 4 === 2 && (
              <mesh position={[0.06, -0.05, 0.08]} material={flowerMat}>
                <sphereGeometry args={[0.055, 8, 8]} />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
};

export const OfficeShell: React.FC<{ weather: LiveWeatherData | null }> = ({ weather }) => {
  // Base diorama slab (expanded east wing to X = +23 -> width 37, center X = +4.5)
  const slabGeo = useMemo(() => getRoundedBoxGeometry(38.4, 0.95, 23.4, 0.45, 0.08), []);
  const slabTrimGeo = useMemo(() => getRoundedBoxGeometry(38.6, 0.24, 23.6, 0.45, 0.06), []);
  const floorMat = useMemo(() => getWoodFloorMaterial(), []);
  const slabMat = useMemo(() => getMatteMaterial(PALETTE.dioramaRim, 0.78, 0.04), []);
  const slabDarkMat = useMemo(() => getMatteMaterial(PALETTE.dioramaRimDark, 0.82, 0.04), []);
  const wallMat = useMemo(() => getWallPanelMaterial(), []);
  const apricotWallMat = useMemo(() => getMatteMaterial(PALETTE.wallApricot, 0.84, 0.02), []);
  const wallTrimMat = useMemo(() => getMatteMaterial(PALETTE.dioramaRim, 0.75, 0.04), []);
  const pergolaWoodMat = useMemo(() => getMatteMaterial(PALETTE.pergolaLimeWood, 0.76, 0.02), []);
  const pergolaBeamMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.74, 0.03), []);

  // Raised Director platform
  const directorPlatformGeo = useMemo(() => getRoundedBoxGeometry(7.9, 0.24, 7.9, 0.12, 0.025), []);
  const directorPlatformMat = useMemo(() => getMatteMaterial(PALETTE.floorOakPlatform, 0.72, 0.03), []);

  // Outer Wall Geometries (North Z=-11, West X=-14, Low cutaway South Z=+11, East X=+23)
  const northCapGeo = useMemo(() => getRoundedBoxGeometry(37.8, 0.22, 0.82, 0.08, 0.03), []);
  const westCapGeo = useMemo(() => getRoundedBoxGeometry(0.82, 0.22, 22.8, 0.08, 0.03), []);
  const southLowLeftGeo = useMemo(() => getRoundedBoxGeometry(9.6, 0.82, 0.62, 0.08, 0.03), []);
  const southLowRightGeo = useMemo(() => getRoundedBoxGeometry(24.2, 0.82, 0.62, 0.08, 0.03), []);
  const eastLowGeo = useMemo(() => getRoundedBoxGeometry(0.62, 0.82, 22.6, 0.08, 0.03), []);

  return (
    <group>
      {/* Diorama Foundation Slab (top at Y = 0) */}
      <mesh geometry={slabGeo} material={slabDarkMat} position={[4.5, -0.96, 0]} receiveShadow />
      <mesh geometry={slabTrimGeo} material={slabMat} position={[4.5, -0.25, 0]} receiveShadow />

      {/* Main Honey-Wood Floor (X: -14 .. +23, Z: -11 .. +11) */}
      <mesh position={[4.5, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={floorMat} receiveShadow>
        <planeGeometry args={[37, 22]} />
      </mesh>

      {/* Sunny Entrance Porch Step (South Reception Threshold) */}
      <group position={[-2.7, -0.18, 11.7]}>
        <mesh
          geometry={getRoundedBoxGeometry(3.2, 0.22, 1.5, 0.14, 0.04)}
          material={getMatteMaterial(PALETTE.porchSunnyYellow, 0.68, 0.04)}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={getRoundedBoxGeometry(3.5, 0.14, 1.8, 0.16, 0.04)}
          material={slabMat}
          position={[0, -0.12, 0.06]}
          receiveShadow
        />
      </group>

      {/* Director Area Raised Oak Platform + Striped Steps */}
      <group position={[-9.65, 0, -6.65]}>
        <mesh geometry={directorPlatformGeo} material={directorPlatformMat} receiveShadow castShadow />
        {/* Two cozy green-and-wood entrance steps on the east edge */}
        <mesh
          geometry={getRoundedBoxGeometry(0.45, 0.16, 2.1, 0.05, 0.02)}
          material={pergolaWoodMat}
          position={[4.12, 0, 2.2]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={getRoundedBoxGeometry(0.42, 0.09, 2.1, 0.04, 0.015)}
          material={getMatteMaterial(PALETTE.warmOak, 0.72, 0.04)}
          position={[4.5, 0, 2.2]}
          castShadow
          receiveShadow
        />
      </group>

      {/* NORTH OUTER WALL (Z = -11.0, segments around sunlit windows from X=-14 to X=+23) */}
      <group position={[0, 0, -11.0]}>
        {/* Lower wainscot wall below windows */}
        <mesh
          geometry={getRoundedBoxGeometry(37.6, 1.45, 0.64, 0.06, 0.02)}
          material={wallMat}
          position={[4.5, 0, 0]}
          castShadow
          receiveShadow
        />
        {/* Upper header beam above windows */}
        <mesh
          geometry={getRoundedBoxGeometry(37.6, 1.05, 0.64, 0.06, 0.02)}
          material={wallMat}
          position={[4.5, 3.55, 0]}
          castShadow
          receiveShadow
        />
        {/* Vertical wall piers separating windows */}
        {[
          [-13.5, 1.6],
          [-6.0, 2.2],
          [3.6, 2.4],
          [14.2, 3.2],
          [22.4, 1.8],
        ].map(([px, pw], i) => (
          <mesh
            key={i}
            geometry={getRoundedBoxGeometry(pw, 2.2, 0.64, 0.04, 0.02)}
            material={wallMat}
            position={[px, 1.4, 0]}
            castShadow
            receiveShadow
          />
        ))}
        {/* Solid wall section behind Meeting Room display */}
        <mesh
          geometry={getRoundedBoxGeometry(4.8, 2.2, 0.64, 0.04, 0.02)}
          material={wallMat}
          position={[9.6, 1.4, 0]}
          castShadow
          receiveShadow
        />
        {/* Solid wall section behind Content Room Taskboard */}
        <mesh
          geometry={getRoundedBoxGeometry(3.2, 2.2, 0.64, 0.04, 0.02)}
          material={wallMat}
          position={[19.9, 1.4, 0]}
          castShadow
          receiveShadow
        />
        {/* 4 Large Daylight Windows (Director, Open Workspace, Meeting Room, Content Production Room) */}
        <WindowUnit position={[-9.8, 2.5, 0]} width={3.6} height={2.1} weather={weather} seed={1.1} />
        <WindowUnit position={[-0.8, 2.5, 0]} width={4.2} height={2.1} weather={weather} seed={2.3} />
        <WindowUnit position={[6.1, 2.5, 0]} width={2.2} height={2.1} weather={weather} seed={3.7} />
        <WindowUnit position={[17.1, 2.5, 0]} width={2.6} height={2.1} weather={weather} seed={5.2} />

        {/* Chunky Diorama Wall Cap */}
        <mesh geometry={northCapGeo} material={wallTrimMat} position={[4.5, 4.55, 0]} castShadow />
      </group>

      {/* WEST OUTER WALL (X = -14.0, segments around 2 sunlit windows) */}
      <group position={[-14.0, 0, 0]}>
        <mesh
          geometry={getRoundedBoxGeometry(0.64, 1.45, 22.6, 0.06, 0.02)}
          material={wallMat}
          position={[0, 0, 0]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={getRoundedBoxGeometry(0.64, 1.05, 22.6, 0.06, 0.02)}
          material={wallMat}
          position={[0, 3.55, 0]}
          castShadow
          receiveShadow
        />
        {[
          [-10.2, 2.2],
          [-1.5, 5.2],
          [6.8, 3.2],
          [10.5, 1.6],
        ].map(([pz, pd], i) => (
          <mesh
            key={i}
            geometry={getRoundedBoxGeometry(0.64, 2.2, pd, 0.04, 0.02)}
            material={wallMat}
            position={[0, 1.4, pz]}
            castShadow
            receiveShadow
          />
        ))}
        <WindowUnit position={[0, 2.5, -6.5]} rotationY={Math.PI / 2} width={3.6} height={2.1} weather={weather} seed={4.9} />
        <WindowUnit position={[0, 2.5, 3.0]} rotationY={Math.PI / 2} width={3.2} height={2.1} weather={weather} seed={6.1} />
        <mesh geometry={westCapGeo} material={wallTrimMat} position={[0, 4.55, 0]} castShadow />
      </group>

      {/* CUTAWAY SOUTH & EAST LOW CURB WALLS */}
      <mesh geometry={southLowLeftGeo} material={wallTrimMat} position={[-9.3, 0, 11.0]} castShadow receiveShadow />
      <mesh geometry={southLowRightGeo} material={wallTrimMat} position={[11.0, 0, 11.0]} castShadow receiveShadow />
      <mesh geometry={eastLowGeo} material={wallTrimMat} position={[23.0, 0, 0]} castShadow receiveShadow />

      {/* Segmented Partition between Original Wing & Content Production Room (X = 14.0, 2 wide doorways) */}
      <mesh
        geometry={getRoundedBoxGeometry(0.32, 1.85, 9.4, 0.08, 0.02)}
        material={apricotWallMat}
        position={[14.0, 0, -6.2]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={getRoundedBoxGeometry(0.32, 1.35, 4.8, 0.08, 0.02)}
        material={apricotWallMat}
        position={[14.0, 0, 3.9]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={getRoundedBoxGeometry(0.32, 0.95, 2.1, 0.08, 0.02)}
        material={apricotWallMat}
        position={[14.0, 0, 9.9]}
        castShadow
        receiveShadow
      />

      {/* INTERIOR COZY PARTITION WALLS (carefully proportioned for full isometric sightlines) */}
      {/* 1. Director East Partial Partition */}
      <mesh
        geometry={getRoundedBoxGeometry(0.36, 3.3, 3.4, 0.08, 0.02)}
        material={apricotWallMat}
        position={[-5.6, 0, -9.0]}
        castShadow
        receiveShadow
      />
      {/* Director South Partial Divider with Plant Ledge */}
      <mesh
        geometry={getRoundedBoxGeometry(5.6, 1.35, 0.36, 0.08, 0.02)}
        material={apricotWallMat}
        position={[-10.8, 0, -2.55]}
        castShadow
        receiveShadow
      />

      {/* 2. Meeting Room West Partition (supports Whiteboard facing +X? No, inside meeting room facing +X) */}
      <group position={[5.0, 0, -6.5]}>
        <mesh
          geometry={getRoundedBoxGeometry(0.36, 3.2, 4.2, 0.08, 0.02)}
          material={apricotWallMat}
          position={[0, 0, -1.9]}
          castShadow
          receiveShadow
        />
        {/* Low glass-topped South divider for Meeting Room */}
        <mesh
          geometry={getRoundedBoxGeometry(5.2, 0.95, 0.32, 0.08, 0.02)}
          material={apricotWallMat}
          position={[2.7, 0, 3.9]}
          castShadow
          receiveShadow
        />
      </group>

      {/* 3. Reception Feature Divider Wall (North side of Reception, Z = +3.8) */}
      <group position={[-2.0, 0, 3.8]}>
        <mesh
          geometry={getRoundedBoxGeometry(6.2, 2.35, 0.38, 0.1, 0.025)}
          material={apricotWallMat}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={getRoundedBoxGeometry(6.36, 0.14, 0.46, 0.08, 0.02)}
          material={wallTrimMat}
          position={[0, 2.32, 0]}
          castShadow
        />
        {/* Wall Clock & Sconces facing Reception (+Z) */}
        <WallClock position={[0, 1.72, 0.22]} />
        <WallSconce position={[-2.1, 1.65, 0.22]} />
        <WallSconce position={[2.1, 1.65, 0.22]} />
      </group>

      {/* 4. Research / Creative Corner Low Planter Divider (X = -6.0) */}
      <mesh
        geometry={getRoundedBoxGeometry(0.32, 0.85, 6.4, 0.08, 0.02)}
        material={apricotWallMat}
        position={[-6.0, 0, 1.2]}
        castShadow
        receiveShadow
      />

      {/* 5. Storage / Break Room Divider (Z = +3.6, X = +6.5 to +13.4) */}
      <mesh
        geometry={getRoundedBoxGeometry(7.2, 1.85, 0.34, 0.08, 0.02)}
        material={apricotWallMat}
        position={[9.8, 0, 3.65]}
        castShadow
        receiveShadow
      />

      {/* WALL ART & SCONCES ON OUTER WALLS */}
      <FramedWallArt position={[-13.62, 2.1, -1.6]} rotationY={Math.PI / 2} variant="botanical" />
      <FramedWallArt position={[-2.9, 2.3, -10.62]} variant="hills" />
      <FramedWallArt position={[1.5, 2.3, -10.62]} variant="abstract" />
      <WallSconce position={[-13.62, 2.3, -9.4]} rotationY={Math.PI / 2} />
      <WallSconce position={[-13.62, 2.3, 6.0]} rotationY={Math.PI / 2} />

      {/* COZY OVERHEAD SLATTED PERGOLA BEAMS + HANGING LAMPS + VINES (Pokopia Signature!) */}
      <group position={[0, 4.18, -3.9]}>
        {/* Main longitudinal rails */}
        <mesh
          geometry={getRoundedBoxGeometry(9.0, 0.16, 0.2, 0.04, 0.015)}
          material={pergolaBeamMat}
          position={[-0.3, 0, -2.6]}
          castShadow
        />
        <mesh
          geometry={getRoundedBoxGeometry(9.0, 0.16, 0.2, 0.04, 0.015)}
          material={pergolaBeamMat}
          position={[-0.3, 0, 2.6]}
          castShadow
        />
        {/* Playful lime-green slatted crossbeams */}
        {[-4.2, -3.1, -2.0, -0.9, 0.2, 1.3, 2.4, 3.5].map((bx, i) => (
          <mesh
            key={i}
            geometry={getRoundedBoxGeometry(0.42, 0.12, 5.8, 0.04, 0.015)}
            material={pergolaWoodMat}
            position={[bx, 0.14, 0]}
            castShadow
          />
        ))}
        {/* Trailing ivy garlands along pergola */}
        <VineGarland position={[-0.3, -0.05, 2.65]} length={7.4} />
        <VineGarland position={[-0.3, -0.05, -2.65]} length={6.4} />
        {/* Warm woven pendant lamps */}
        <WovenPendantLamp position={[-2.2, 0.05, 0.2]} cordLength={0.9} cageColor={PALETTE.gentleOrange} />
        <WovenPendantLamp position={[1.7, 0.05, -0.2]} cordLength={0.9} cageColor={PALETTE.porchSunnyYellow} />
      </group>

      {/* Secondary Break Room Pergola Canopy & Hanging Lamp */}
      <group position={[8.6, 4.05, 6.2]}>
        {[-2.4, -1.3, -0.2, 0.9, 2.0].map((bx, i) => (
          <mesh
            key={i}
            geometry={getRoundedBoxGeometry(0.4, 0.11, 3.8, 0.04, 0.015)}
            material={pergolaWoodMat}
            position={[bx, 0.12, 0]}
            castShadow
          />
        ))}
        <VineGarland position={[0, -0.04, 1.85]} length={4.8} />
        <WovenPendantLamp position={[-1.4, 0.04, 0.8]} cordLength={0.95} cageColor={PALETTE.sageGreen} />
      </group>
    </group>
  );
};
