import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { hoverScreen, useUI } from '../store';
import { World } from './World';
import { Port } from './Port';
import { Containers, Ships } from './Dynamic';
import { CameraRig } from './CameraRig';
import { entityPos } from './entity';

function HoverTracker() {
  const { camera, size } = useThree();
  const v = new THREE.Vector3();
  useFrame(() => {
    const h = useUI.getState().hover;
    if (!h) {
      hoverScreen.visible = false;
      return;
    }
    const p = entityPos(h.kind, h.id);
    if (!p) {
      hoverScreen.visible = false;
      return;
    }
    v.copy(p).project(camera);
    hoverScreen.visible = v.z < 1;
    hoverScreen.x = size.left + (v.x * 0.5 + 0.5) * size.width;
    hoverScreen.y = size.top + (-v.y * 0.5 + 0.5) * size.height;
  });
  return null;
}

export function PortScene() {
  return (
    <div className="scene-wrap">
      <Canvas
        shadows="soft"
        dpr={[1, 1.75]}
        camera={{ position: [120, 150, 175], fov: 38, near: 1, far: 4200 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <hemisphereLight color="#fffcee" groundColor="#b7cec9" intensity={1.85} />
        <directionalLight castShadow position={[-230, 320, 125]} intensity={2.35} color="#fff6e6"
          shadow-mapSize={[2048,2048]} shadow-bias={-0.00012} shadow-normalBias={0.1}
          shadow-camera-left={-410} shadow-camera-right={300} shadow-camera-top={320} shadow-camera-bottom={-230} shadow-camera-far={900}/>
        <World />
        <Port />
        <Ships />
        <Containers />
        <CameraRig />
        <HoverTracker />
      </Canvas>
    </div>
  );
}
