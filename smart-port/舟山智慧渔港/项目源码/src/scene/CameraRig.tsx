import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { PRESETS, useUI } from '../store';
import { CameraMotion } from './cameraMotion';

export function CameraRig() {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();
  const aspect = size.width / size.height;
  const fit = Math.max(.74, (aspect < 1 ? 1.56 : 1.49) / aspect);
  const reduced = useRef(window.matchMedia('(prefers-reduced-motion: reduce)'));
  const map = useRef<{compass: HTMLElement|null;scale: HTMLElement|null}>();
  useEffect(() => {
    map.current = {compass:document.querySelector('.compass'),scale:document.querySelector('.scale')};
  }, []);
  const lastFit = useRef(0);
  const cmd = useUI((s) => s.camCmd);
  const motion = useRef(new CameraMotion());

  // 首次挂载时按「全景复位」预设构图，保证港口主体位于画面中央
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const previous = lastFit.current;
    lastFit.current = fit;
    if (previous) {
      motion.current.resize(fit / previous, fit);
      camera.position.sub(c.target).multiplyScalar(fit/previous).add(c.target);
      c.update();
      return;
    }
    const p = PRESETS.reset;
    camera.position.set(p.pos[0], p.pos[1], p.pos[2]);
    c.target.set(p.target[0], p.target[1], p.target[2]);
    camera.position.sub(c.target).multiplyScalar(fit).add(c.target);
    c.update();
  }, [camera, fit]);

  useEffect(() => {
    const c = controls.current;
    if (!cmd || !c) return motion.current.stop();
    motion.current.start(c, cmd, lastFit.current);
  }, [cmd, camera]);

  useFrame((_, dt) => {
    const c = controls.current;
    if (!c) return;
    motion.current.step(c, dt, reduced.current.matches);
    // 先同步相机矩阵，再让码头标注和悬浮卡片计算本帧的屏幕位置。
    camera.updateMatrixWorld();
    if(map.current?.compass) {
      const azimuth = c.getAzimuthalAngle();
      const bearing = azimuth.toFixed(4)+'rad';
      if (map.current.compass.style.getPropertyValue('--bearing') !== bearing)
        map.current.compass.style.setProperty('--bearing', bearing);
      const pixelsPerMeter = size.height / (20 * c.getDistance() * Math.tan(THREE.MathUtils.degToRad(19)));
      const meters = [10,20,50,100,200,500,1000,2000].filter(d=>d*pixelsPerMeter<=106).pop() ?? 10;
      const scale = map.current.scale;
      if (scale?.firstElementChild) {
        const label = meters>=1000 ? meters/1000+' km' : meters+' m';
        if(scale.firstElementChild.textContent!==label) scale.firstElementChild.textContent=label;
        const width=Math.round(meters*pixelsPerMeter)+'px';
        if(scale.style.width!==width) scale.style.width=width;
      }
    }
  }, -.5);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      screenSpacePanning={false}
      enableDamping
      dampingFactor={0.12}
      minDistance={18}
      maxDistance={Math.max(1500,fit*450)}
      maxPolarAngle={Math.PI / 2 - 0.05}
      mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
      onStart={() => {
        motion.current.stop();
      }}
    />
  );
}
