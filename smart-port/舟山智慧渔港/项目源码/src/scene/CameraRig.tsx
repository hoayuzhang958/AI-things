import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { PRESETS, useUI } from '../store';
import { entityDistance, entityPos } from './entity';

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
  const st = useRef({
    active: false,
    t: 0,
    fromPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    follow: null as null | { kind: import('../types').EntityKind; id: string },
    dist: 0,
  });

  // 首次挂载时按「全景复位」预设构图，保证港口主体位于画面中央
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const previous = lastFit.current;
    lastFit.current = fit;
    if (previous) {
      const state=st.current;
      if (state.active) {
        // A resize during an animated preset must also move its endpoint.
        state.fromPos.sub(state.fromTarget).multiplyScalar(fit/previous).add(state.fromTarget);
        state.toPos.sub(state.toTarget).multiplyScalar(fit/previous).add(state.toTarget);
        if(state.follow) state.dist=entityDistance(state.follow.kind)*Math.min(fit,1.8);
      }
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
    if (!cmd || !c) { st.current.active = false; return; }
    const s = st.current;
    s.fromPos.copy(camera.position);
    s.fromTarget.copy(c.target);
    s.t = 0;
    s.active = true;
    if (cmd.kind === 'zoom') {
      s.follow = null;
      s.toTarget.copy(c.target);
      s.toPos.copy(camera.position).sub(c.target).multiplyScalar(cmd.dist!).add(c.target);
    } else if (cmd.kind === 'focus' && cmd.follow) {
      s.follow = cmd.follow;
      s.dist = entityDistance(cmd.follow.kind) * Math.min(fit, 1.8);
      s.dir.copy(camera.position).sub(c.target).normalize();
      if (s.dir.y < 0.4) {
        s.dir.y = 0.4;
        s.dir.normalize();
      }
    } else {
      s.follow = null;
      if (cmd.pos && cmd.target) {
        s.toPos.set(cmd.pos[0], cmd.pos[1], cmd.pos[2]);
        s.toTarget.set(...cmd.target);
        s.toPos.sub(s.toTarget).multiplyScalar(fit).add(s.toTarget);
      } else if (cmd.target) {
        s.toTarget.set(cmd.target[0], cmd.target[1], cmd.target[2]);
        s.dir.copy(camera.position).sub(c.target).normalize();
        if (s.dir.y < 0.4) {
          s.dir.y = 0.4;
          s.dir.normalize();
        }
        s.toPos.copy(s.toTarget).addScaledVector(s.dir, cmd.dist ?? 90);
      }
    }
  }, [cmd, camera]);

  useFrame((_, dt) => {
    const s = st.current;
    const c = controls.current;
    if (!c) return;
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
    if (!s.active) return;
    s.t = reduced.current.matches ? 1 : Math.min(1, s.t + dt / (cmd?.kind === 'zoom' ? .22 : .85));
    const k = s.t < 0.5 ? 2 * s.t * s.t : 1 - Math.pow(-2 * s.t + 2, 2) / 2;
    if (s.follow) {
      const p = entityPos(s.follow.kind, s.follow.id);
      if (!p) {
        s.active = false;
        return;
      }
      s.toTarget.copy(p);
      s.toPos.copy(p).addScaledVector(s.dir, s.dist);
    }
    camera.position.lerpVectors(s.fromPos, s.toPos, k);
    c.target.lerpVectors(s.fromTarget, s.toTarget, k);
    c.update();
    if (!s.follow && s.t === 1) s.active = false;
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      minDistance={18}
      maxDistance={Math.max(1500,fit*450)}
      maxPolarAngle={Math.PI / 2 - 0.05}
      mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
      onStart={() => {
        st.current.active = false;
      }}
    />
  );
}
