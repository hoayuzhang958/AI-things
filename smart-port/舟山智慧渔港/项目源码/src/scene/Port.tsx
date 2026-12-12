import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import {
  AGV_HOMES,
  APRON_Z,
  BLOCKS,
  BULK_UNLOADERS,
  COLD_STORES,
  CONVEYORS,
  CRANES,
  GROUND_Y,
  HANDOFF_Z,
  QUAY_Z,
  ROAD_Z,
  RTGS,
  STATIC_ROWS,
  TERMINALS,
  blockById,
} from '../sim/layout';
import { engine } from '../sim';
import { mulberry32 } from '../sim/util';
import { entityEvent, useUI } from '../store';
import type { DeviceStatus, EntityKind, TerminalId } from '../types';
import { FAULT_COLOR, HL_COLOR, OUTLINE_COLOR, ToonMesh, WARN_COLOR, buildParts, toonMat, toonVC } from './toon';
import { useEntityEvents } from './events';

const C = '#d84922';
const C2 = '#f78237';
const ACC = '#384f48';

const STS_GEO = buildParts([
  { s: [0.9, 15, 0.9], p: [-4, 7.5, -2.6], c: C },
  { s: [0.9, 15, 0.9], p: [4, 7.5, -2.6], c: C },
  { s: [0.9, 15, 0.9], p: [-4, 7.5, 2.6], c: C },
  { s: [0.9, 15, 0.9], p: [4, 7.5, 2.6], c: C },
  { s: [9, 0.8, 0.9], p: [0, 0.6, -2.6], c: C2 },
  { s: [9, 0.8, 0.9], p: [0, 0.6, 2.6], c: C2 },
  { s: [0.8, 0.8, 6], p: [-4, 9, 0], c: C },
  { s: [0.8, 0.8, 6], p: [4, 9, 0], c: C },
  { s: [9.4, 1, 6.6], p: [0, 15.2, 0], c: C2 },
  { s: [1.8, 1.1, 31], p: [0, 15.9, 6], c: C },
  { s: [0.8, 8, 0.8], p: [0, 20, -1], c: C2 },
  { s: [0.5, 0.5, 13], p: [0, 19.2, 5.2], c: ACC, r: [0.52, 0, 0] },
  { s: [0.5, 0.5, 9], p: [0, 19.2, -5.5], c: ACC, r: [-0.6, 0, 0] },
  { s: [5, 3, 6], p: [0, 17.4, -5], c: C2 },
  { s: [9.6, 0.35, 0.35], p: [0, 16.1, 3.3], c: ACC },
]);

const RTG_GEO = buildParts([
  { s: [0.8, 13, 0.8], p: [-7.5, 6.5, -16], c: '#dea32d' },
  { s: [0.8, 13, 0.8], p: [7.5, 6.5, -16], c: '#dea32d' },
  { s: [0.8, 13, 0.8], p: [-7.5, 6.5, 16], c: '#dea32d' },
  { s: [0.8, 13, 0.8], p: [7.5, 6.5, 16], c: '#dea32d' },
  { s: [0.8, 0.9, 33], p: [-7.5, 13.2, 0], c: '#ebaa31' },
  { s: [0.8, 0.9, 33], p: [7.5, 13.2, 0], c: '#ebaa31' },
  { s: [15.8, 0.8, 1.2], p: [0, 13.4, -16], c: '#dea32d' },
  { s: [15.8, 0.8, 1.2], p: [0, 13.4, 16], c: '#dea32d' },
  { s: [16.4, 0.4, 0.4], p: [0, 13.9, 16], c: ACC },
]);

const SL_GEO = buildParts([
  { s: [1, 18, 1], p: [-3.6, 9, -2.8], c: '#e59628' },
  { s: [1, 18, 1], p: [3.6, 9, -2.8], c: '#e59628' },
  { s: [1, 18, 1], p: [-3.6, 9, 2.8], c: '#e59628' },
  { s: [1, 18, 1], p: [3.6, 9, 2.8], c: '#e59628' },
  { s: [8.4, 1, 6.8], p: [0, 18.2, 0], c: '#ffe182' },
  { s: [2, 1.3, 24], p: [0, 19, 8], c: '#e59628' },
  { s: [0.8, 7, 0.8], p: [0, 22, 0], c: '#ffe182' },
  { s: [0.5, 0.5, 14], p: [0, 21.5, 6], c: ACC, r: [0.42, 0, 0] },
  { s: [4, 3, 4], p: [0, 16.5, 4], c: '#ffe182' },
  { s: [8.6, 0.4, 0.4], p: [0, 18.9, 3.4], c: ACC },
]);

const AGV_GEO = buildParts([
  { s: [5.4, 0.9, 2.7], p: [0, 0.75, 0], c: '#3c6c90' },
  { s: [5.4, 0.18, 2.7], p: [0, 1.25, 0], c: '#9fc4dc' },
  { s: [0.9, 0.5, 2.2], p: [2.1, 1.55, 0], c: ACC },
  { s: [0.7, 0.7, 0.5], p: [-1.8, 0.35, 1.4], c: '#0d1c28' },
  { s: [0.7, 0.7, 0.5], p: [1.8, 0.35, 1.4], c: '#0d1c28' },
  { s: [0.7, 0.7, 0.5], p: [-1.8, 0.35, -1.4], c: '#0d1c28' },
  { s: [0.7, 0.7, 0.5], p: [1.8, 0.35, -1.4], c: '#0d1c28' },
]);

const TROLLEY_GEO = new THREE.BoxGeometry(2.6, 0.8, 2.6);
const SPREADER_GEO = new THREE.BoxGeometry(6.4, 0.35, 2.6);
const CABLE_GEO = new THREE.BoxGeometry(0.16, 1, 0.16);

function statusColor(status: DeviceStatus, active: boolean) {
  if (active) return HL_COLOR;
  if (status === 'fault') return FAULT_COLOR;
  if (status === 'warn') return WARN_COLOR;
  if (status === 'maintenance') return '#9aa7b4';
  return OUTLINE_COLOR;
}

function useDeviceEvents(kind: EntityKind, id: string) {
  return useEntityEvents(kind, id);
}

function useDeviceState(id: string) {
  const status = useUI((s) => s.snap.devices.find((d) => d.id === id)?.status ?? 'normal');
  const active = useUI((s) => s.hover?.id === id || s.selected?.id === id || s.highlight === id);
  return { status, active };
}

function FaultMark({ id, status, y }: { id: string; status: DeviceStatus; y: number }) {
  const visible = useUI(s=>s.layers.faults);
  if (!visible || status === 'normal' || status === 'maintenance') return null;
  return (
    <Html position={[0, y, 0]} center zIndexRange={[30, 0]} style={{ pointerEvents: 'none' }}>
      <div className={`fault-mark ${status}`}>
        <i />
        {id}
      </div>
    </Html>
  );
}

// ------------------------------------------------------------------ 岸桥
function StsCrane({ id, x }: { id: string; x: number }) {
  const trolley = useRef<THREE.Mesh>(null);
  const spreader = useRef<THREE.Mesh>(null);
  const cable = useRef<THREE.Mesh>(null);
  const { status, active } = useDeviceState(id);
  const events = useDeviceEvents('device', id);

  useFrame(() => {
    const d = engine.deviceById(id);
    if (!d || !trolley.current || !spreader.current || !cable.current) return;
    let tz: number = APRON_Z + 2;
    let sy = 13.2;
    if (d.jobId) {
      const j = engine.jobById(d.jobId);
      if (j && j.resId === id && j.steps[j.step] === 'sts') {
        tz = j.z;
        sy = j.y + 1.5 - GROUND_Y;
      }
    }
    const lz = tz + 63.5;
    trolley.current.position.set(0, 14.9, lz);
    spreader.current.position.set(0, sy, lz);
    const h = Math.max(0.2, 14.5 - sy);
    cable.current.position.set(0, sy + h / 2, lz);
    cable.current.scale.set(1, h, 1);
  });

  return (
    <group position={[x, GROUND_Y, -63.5]}>
      <ToonMesh geometry={STS_GEO} vertexColors outlineColor={statusColor(status, active)} outline={active ? 0.5 : 0.3} events={events} />
      <mesh ref={trolley} geometry={TROLLEY_GEO} material={toonMat('#9fc4dc')} />
      <mesh ref={spreader} geometry={SPREADER_GEO} material={toonMat(status === 'normal' ? ACC : statusColor(status, false))} />
      <mesh ref={cable} geometry={CABLE_GEO} material={toonMat('#0c1c28')} />
      <FaultMark id={id} status={status} y={26} />
    </group>
  );
}

// ------------------------------------------------------------------ 场桥
function RtgCrane({ id, blockId }: { id: string; blockId: string }) {
  const trolley = useRef<THREE.Mesh>(null);
  const spreader = useRef<THREE.Mesh>(null);
  const cable = useRef<THREE.Mesh>(null);
  const { status, active } = useDeviceState(id);
  const events = useDeviceEvents('device', id);
  const b = blockById(blockId);

  useFrame(() => {
    const d = engine.deviceById(id);
    if (!d || !trolley.current || !spreader.current || !cable.current) return;
    let tz: number = HANDOFF_Z - 2;
    let sy = 11.5;
    if (d.jobId) {
      const j = engine.jobById(d.jobId);
      if (j && j.resId === id && j.steps[j.step] === 'rtg') {
        tz = j.z;
        sy = j.y + 1.5 - GROUND_Y;
      }
    }
    const lz = tz + 94;
    trolley.current.position.set(0, 14.1, lz);
    spreader.current.position.set(0, sy, lz);
    const h = Math.max(0.2, 13.7 - sy);
    cable.current.position.set(0, sy + h / 2, lz);
    cable.current.scale.set(1, h, 1);
  });

  return (
    <group position={[b.cx, GROUND_Y, -94]}>
      <ToonMesh geometry={RTG_GEO} vertexColors outlineColor={statusColor(status, active)} outline={active ? 0.5 : 0.3} events={events} />
      <mesh ref={trolley} geometry={TROLLEY_GEO} material={toonMat('#9fc4dc')} scale={[2.9, 0.8, 1]} />
      <mesh ref={spreader} geometry={SPREADER_GEO} material={toonMat(status === 'normal' ? ACC : statusColor(status, false))} />
      <mesh ref={cable} geometry={CABLE_GEO} material={toonMat('#0c1c28')} />
      <FaultMark id={id} status={status} y={20} />
    </group>
  );
}

// ------------------------------------------------------------------ 卸船机
function Unloader({ id, x }: { id: string; x: number }) {
  const bucket = useRef<THREE.Mesh>(null);
  const { status, active } = useDeviceState(id);
  const events = useDeviceEvents('device', id);
  const t = useRef(0);
  useFrame((_, dt) => {
    const d = engine.deviceById(id);
    if (!d || !bucket.current) return;
    if (d.jobId && d.status !== 'fault') t.current += dt;
    const k = (Math.sin(t.current * 0.9) + 1) / 2;
    bucket.current.position.set(0, 17.4, 2 + k * 14);
  });
  return (
    <group position={[x, GROUND_Y, -64]}>
      <ToonMesh geometry={SL_GEO} vertexColors outlineColor={statusColor(status, active)} outline={active ? 0.5 : 0.3} events={events} />
      <mesh ref={bucket} material={toonMat(status === 'normal' ? ACC : statusColor(status, false))}>
        <boxGeometry args={[2.4, 1.6, 2.4]} />
      </mesh>
      <FaultMark id={id} status={status} y={27} />
    </group>
  );
}

// ------------------------------------------------------------------ AGV
function Agv({ id, homeX }: { id: string; homeX: number }) {
  const g = useRef<THREE.Group>(null);
  const { status, active } = useDeviceState(id);
  const events = useDeviceEvents('device', id);
  const prev = useRef({ x: homeX, z: -74, a: 0 });
  useFrame(() => {
    const d = engine.deviceById(id);
    if (!d || !g.current) return;
    const dx = d.x - prev.current.x;
    const dz = d.z - prev.current.z;
    if (Math.hypot(dx, dz) > 0.002) {
      const target = Math.atan2(-dz, dx);
      let diff = target - prev.current.a;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      prev.current.a += diff * 0.18;
    }
    prev.current.x = d.x;
    prev.current.z = d.z;
    g.current.position.set(d.x, GROUND_Y, d.z);
    g.current.rotation.y = prev.current.a;
  });
  return (
    <group ref={g} position={[homeX, GROUND_Y, -74]}>
      <ToonMesh geometry={AGV_GEO} vertexColors outlineColor={statusColor(status, active)} outline={active ? 0.45 : 0.25} events={events} />
      <FaultMark id={id} status={status} y={6} />
    </group>
  );
}

// ------------------------------------------------------------------ 输送线物流
function ConveyorFlow({ id, x, z, axis, len }: { id: string; x: number; z: number; axis: 'z' | 'x'; len: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const t = useRef(0);
  const count = 7;
  useFrame((_, dt) => {
    const mesh = ref.current;
    const d = engine.deviceById(id);
    if (!mesh || !d) return;
    const running = d.jobId !== null && d.status !== 'fault' && d.status !== 'maintenance';
    if (running) t.current += dt * (d.status === 'warn' ? 0.5 : 1);
    for (let i = 0; i < count; i++) {
      const s = ((i / count) * len + t.current * 6) % len;
      if (axis === 'z') dummy.position.set(x, GROUND_Y + 7.4, -66 - s);
      else dummy.position.set(x - len / 2 + s, GROUND_Y + 9.4, z);
      dummy.scale.setScalar(running ? 1 : 0.001);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  const status = useUI((s) => s.snap.devices.find((d) => d.id === id)?.status ?? 'normal');
  return (
    <group>
      <instancedMesh ref={ref} args={[undefined, undefined, count]}>
        <boxGeometry args={[1.2, 0.7, 1.2]} />
        <meshToonMaterial color={status === 'normal' ? '#b7c6d2' : statusColor(status, false)} />
      </instancedMesh>
    </group>
  );
}

// ------------------------------------------------------------------ 静态结构
// 静态建筑共用合并网格，单独保留设备的拾取区域与状态。
function Facility({id, size, position}: {id: string; size: [number,number,number]; position: [number,number,number]}) {
  const events = useEntityEvents('device', id);
  const {status,active} = useDeviceState(id);
  return <group position={position}>
    <mesh {...events}>
      <boxGeometry args={size}/>
      <meshBasicMaterial transparent depthWrite={false} opacity={active ? .4 : 0} color={HL_COLOR}/>
    </mesh>
    <FaultMark id={id} status={status} y={size[1]/2+3}/>
  </group>
}

function Structures() {
  const platform = useMemo(() => new THREE.BoxGeometry(394, 0.6, 72), []);
  const yardGeo = useMemo(
    () =>
      buildParts(
        BLOCKS.map((b) => ({ s: [b.x1 - b.x0 + 1.2, 0.14, 27] as [number, number, number], p: [b.cx, GROUND_Y + 0.07, -96] as [number, number, number], c: '#a5aca6' })),
      ),
    [],
  );
  const marks = useMemo(() => {
    const parts: Parameters<typeof buildParts>[0] = [];
    for (const t of TERMINALS) {
      const w = t.x1 - t.x0;
      const cx = (t.x0 + t.x1) / 2;
      const z0 = -131;
      const z1 = QUAY_Z;
      parts.push({ s: [w, 0.12, 0.35], p: [cx, GROUND_Y + 0.1, z0], c: t.color });
      parts.push({ s: [0.35, 0.12, z1 - z0], p: [t.x0, GROUND_Y + 0.1, (z0 + z1) / 2], c: t.color });
      parts.push({ s: [0.35, 0.12, z1 - z0], p: [t.x1, GROUND_Y + 0.1, (z0 + z1) / 2], c: t.color });
    }
    // AGV 干道
    parts.push({ s: [394, 0.08, 5.4], p: [-85, GROUND_Y + 0.05, ROAD_Z], c: '#7c8985' });
    parts.push({ s: [394, 0.1, 0.25], p: [-85, GROUND_Y + 0.09, ROAD_Z], c: '#3f6f92' });
    for (let x=-279;x<110;x+=7) {
      parts.push({s:[3,.07,.34],p:[x,GROUND_Y+.2,ROAD_Z],c:'#fff8de'});
      parts.push({s:[1.5,1.8,.6],p:[x,GROUND_Y-.8,-59.9],c:'#1c3144'});
      parts.push({s:[1.5,.2,.75],p:[x,GROUND_Y+.18,-59.9],c:'#ffbe48'});
    }
    for (const x of [-171,-11]) {
      parts.push({s:[6,.13,66],p:[x,GROUND_Y+.1,-99],c:'#87928a'});
      for(let z=-129;z< -70;z+=6) parts.push({s:[.3,.1,3],p:[x,GROUND_Y+.17,z],c:'#fff8de'});
    }
    // The white dashes mark empty chassis spaces along the two cross streets.
    for(const start of [-187,-163,-26,0,14]) {
      for(let i=0;i<=7;i++) parts.push({s:[8,.12,.32],p:[start+4,GROUND_Y+.15,-114+4*i],c:'#fbf5df'});
      parts.push({s:[.38,.12,28],p:[start,GROUND_Y+.15,-100],c:'#fbf5df'});
    }
    // 岸桥轨道
    parts.push({ s: [394, 0.16, 0.45], p: [-85, GROUND_Y + 0.1, -60.9], c: '#615f53' });
    parts.push({ s: [394, 0.16, 0.45], p: [-85, GROUND_Y + 0.1, -66.1], c: '#615f53' });
    return buildParts(parts);
  }, []);

  const coldGeo = useMemo(() => {
    const parts: Parameters<typeof buildParts>[0] = [];
    for (const c of COLD_STORES) {
      parts.push({ s: [14, 7, 10], p: [c.x, GROUND_Y + 3.5, c.z], c: '#fffae8' });
      parts.push({ s: [14.4, 0.6, 10.4], p: [c.x, GROUND_Y + 7.3, c.z], c: '#89b6af' });
      parts.push({ s: [4, 1.3, 3], p: [c.x, GROUND_Y + 8.2, c.z], c: ACC });
      parts.push({ s: [14.2, 0.5, 0.3], p: [c.x, GROUND_Y + 5.4, c.z + 5.1], c: ACC });
    }
    return buildParts(parts);
  }, []);

  const bulkGeo = useMemo(() => {
    const parts: Parameters<typeof buildParts>[0] = [];
    for (const c of CONVEYORS) {
      const alongZ = c.id !== 'CV-03';
      if (alongZ) {
        parts.push({ s: [2.4, 1.2, 54], p: [c.x, GROUND_Y + 6.6, -93], c: '#617976' });
        for (let z = -70; z >= -116; z -= 15) parts.push({ s: [0.6, 6, 0.6], p: [c.x, GROUND_Y + 3, z], c: '#56748f' });
      } else {
        parts.push({ s: [50, 1.2, 2.4], p: [c.x, GROUND_Y + 8.6, c.z], c: '#617976' });
        for (let x = c.x - 22; x <= c.x + 22; x += 11) parts.push({ s: [0.6, 8, 0.6], p: [x, GROUND_Y + 4, c.z], c: '#56748f' });
      }
    }
    // 码头前沿皮带
    parts.push({ s: [100, 1.0, 2.2], p: [60, GROUND_Y + 6.2, -67], c: '#617976' });
    return buildParts(parts);
  }, []);

  const siloGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(5.4, 5.4, 15, 12);
    g.translate(0, 7.5, 0);
    return g;
  }, []);
  const pileGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(8, 6.5, 7);
    g.translate(0, 3.25, 0);
    return g;
  }, []);
  const onDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    useUI.getState().focusPoint(e.point.x, e.point.z);
  };

  return (
    <group>
      <ToonMesh geometry={platform} color="#cecbb7" position={[-85, GROUND_Y - 0.3, -96]} outline={0.4} events={{ onDoubleClick }} />
      <ToonMesh geometry={yardGeo} vertexColors outline={0} />
      <mesh receiveShadow geometry={marks} material={toonVC()} />
      {COLD_STORES.map(c=><Facility key={c.id} id={c.id} position={[c.x,GROUND_Y+4,c.z]} size={[14.6,8.8,11]}/>)}
      {CONVEYORS.map(c=><Facility key={c.id} id={c.id} position={[c.x,GROUND_Y+(c.id==='CV-03'?8.6:6.6),c.z]} size={c.id==='CV-03'?[51,2,3]:[3,2,54]}/>)}
      <ToonMesh geometry={coldGeo} vertexColors outline={0.3} />
      <ToonMesh geometry={bulkGeo} vertexColors outline={0.28} />
      {[44, 58, 72, 86].map((x) => (
        <ToonMesh key={x} geometry={siloGeo} color="#e6e4d6" position={[x, GROUND_Y, -124]} outline={0.35} />
      ))}
      {[48, 72].map((x) => (
        <ToonMesh key={x} geometry={pileGeo} color="#a78157" position={[x, GROUND_Y, -100]} outline={0.35} />
      ))}
    </group>
  );
}

const STACK_COLORS = ['#13b6ae', '#cd5141', '#407abc', '#e67836', '#2b6787', '#b6cfdd'];

function YardStacks() {
  const data = useMemo(() => {
    const rng = mulberry32(4242);
    const list: { m: THREE.Matrix4; c: string }[] = [];
    const dummy = new THREE.Object3D();
    for (const b of BLOCKS) {
      for (const z of STATIC_ROWS) {
        for (const x of [b.cx - 3.6, b.cx + 3.6]) {
          const levels = 1 + Math.floor(rng() * 3);
          for (let l = 0; l < levels; l++) {
            dummy.position.set(x, GROUND_Y + 1.3 + l * 2.62, z);
            dummy.updateMatrix();
            list.push({ m: dummy.matrix.clone(), c: STACK_COLORS[Math.floor(rng() * STACK_COLORS.length)] });
          }
        }
      }
    }
    return list;
  }, []);
  const ref = useRef<THREE.InstancedMesh>(null);
  const ref2 = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.BoxGeometry(6.2, 2.6, 2.5), []);
  const geo2 = useMemo(() => new THREE.BoxGeometry(6.55, 2.95, 2.85), []);
  useLayoutEffect(() => {
    const col = new THREE.Color();
    data.forEach((d, i) => {
      ref.current?.setMatrixAt(i, d.m);
      ref2.current?.setMatrixAt(i, d.m);
      ref.current?.setColorAt(i, col.set(d.c));
    });
    if (ref.current) {
      ref.current.instanceMatrix.needsUpdate = true;
      if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    }
    if (ref2.current) ref2.current.instanceMatrix.needsUpdate = true;
  }, [data]);
  return (
    <group>
      <instancedMesh castShadow receiveShadow ref={ref} args={[geo, undefined, data.length]} material={toonMat('#ffffff')} />
      <instancedMesh ref={ref2} args={[geo2, undefined, data.length]}>
        <meshBasicMaterial color={OUTLINE_COLOR} side={THREE.BackSide} />
      </instancedMesh>
    </group>
  );
}

function TerminalZone({ id, x0, x1, color }: { id: TerminalId; x0: number; x1: number; color: string }) {
  const active = useUI((s) => s.hover?.id === id || s.selected?.id === id || s.highlight === id);
  const setHover = useUI((s) => s.setHover);
  const select = useUI((s) => s.select);
  const focusEntity = useUI((s) => s.focusEntity);
  const w = x1 - x0;
  const recent = () => performance.now() - entityEvent.t < 90;
  return (
    <mesh
      position={[(x0 + x1) / 2, GROUND_Y + 0.16, -95.5]}
      rotation-x={-Math.PI / 2}
      onPointerOver={() => {
        if (recent()) return;
        setHover({ kind: 'terminal', id });
      }}
      onPointerOut={() => {
        if (recent()) return;
        if (useUI.getState().hover?.id === id) setHover(null);
      }}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        if (recent() || e.delta >= 5) return;
        e.stopPropagation();
        select({ kind: 'terminal', id });
      }}
      onDoubleClick={(e: ThreeEvent<MouseEvent>) => {
        if (recent()) return;
        e.stopPropagation();
        focusEntity('terminal', id);
      }}
    >
      <planeGeometry args={[w, 71]} />
      <meshBasicMaterial color={color} transparent opacity={active ? 0.16 : 0.03} depthWrite={false} />
    </mesh>
  );
}

export function Port() {
  return (
    <group>
      <Structures />
      <YardStacks />
      {TERMINALS.map((t) => (
        <TerminalZone key={t.id} id={t.id} x0={t.x0} x1={t.x1} color={t.color} />
      ))}
      {CRANES.map((c) => (
        <StsCrane key={c.id} id={c.id} x={c.x} />
      ))}
      {RTGS.map((r) => (
        <RtgCrane key={r.id} id={r.id} blockId={r.blockId} />
      ))}
      {BULK_UNLOADERS.map((u) => (
        <Unloader key={u.id} id={u.id} x={u.x} />
      ))}
      {AGV_HOMES.map((a) => (
        <Agv key={a.id} id={a.id} homeX={a.x} />
      ))}
      <ConveyorFlow id="CV-01" x={30} z={-92} axis="z" len={52} />
      <ConveyorFlow id="CV-02" x={86} z={-92} axis="z" len={52} />
      <ConveyorFlow id="CV-03" x={60} z={-114} axis="x" len={48} />
    </group>
  );
}
