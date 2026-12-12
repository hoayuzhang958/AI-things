import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html, Outlines } from '@react-three/drei';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { engine } from '../sim';
import { SHIP_STATUS_TEXT } from '../sim/engine';
import { mulberry32 } from '../sim/util';
import { useUI } from '../store';
import type { Ship } from '../types';
import { HL_COLOR, OUTLINE_COLOR, ToonMesh, extrudePoly, toonMat } from './toon';
import { useEntityEvents } from './events';

function colorBox(s: [number, number, number], p: [number, number, number], c: string): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(s[0], s[1], s[2]).toNonIndexed();
  g.translate(p[0], p[1], p[2]);
  const col = new THREE.Color(c);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function colorGeo(g: THREE.BufferGeometry, c: string): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const col = new THREE.Color(c);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

const BOX_COLORS = ['#f36e42','#3687be','#ffc05d','#ed563e','#30d5cc','#4b7ea3'];

function buildShipGeo(ship: Ship): THREE.BufferGeometry {
  const hl = ship.length / 2;
  const hb = ship.beam / 2;
  const hullColor = ship.terminalId === 'T1' ? '#274749' : ship.terminalId === 'T2' ? '#96462a' : '#1d7366';
  const hull = colorGeo(
    extrudePoly(
      [
        { x: -hl, z: -hb },
        { x: hl * 0.55, z: -hb },
        { x: hl, z: 0 },
        { x: hl * 0.55, z: hb },
        { x: -hl, z: hb },
      ],
      -1.4,
      4.0,
    ),
    hullColor,
  );
  const geos: THREE.BufferGeometry[] = [hull];
  const deckY = 2.6;
  geos.push(colorBox([ship.length * 0.86, 0.3, ship.beam * 0.84], [0, deckY + 0.15, 0], '#41607a'));
  // 上层建筑
  geos.push(colorBox([5, 6.4, ship.beam * 0.8], [-hl + 4.4, deckY + 3.5, 0], '#d3e2ec'));
  geos.push(colorBox([5.2, 0.8, ship.beam * 0.82], [-hl + 4.4, deckY + 5.4, 0], '#35656c'));
  geos.push(colorBox([1.6, 2.6, 1.6], [-hl + 2.4, deckY + 7.6, 0], '#56748f'));
  const rng = mulberry32(ship.seed || 7);
  const ratio = Math.min(1, ship.cargo / ship.capacity);
  if (ship.terminalId === 'T1') {
    const bays = 4;
    for (let i = 0; i < bays; i++) {
      const x = -hl + 11 + i * ((hl * 1.45) / bays);
      const levels = Math.max(1, Math.round(ratio * 3));
      for (let l = 0; l < levels; l++) {
        for (const dz of [-hb * 0.42, hb * 0.42]) {
          geos.push(colorBox([5.6, 2.2, hb * 0.72], [x, deckY + 1.4 + l * 2.25, dz], BOX_COLORS[Math.floor(rng() * BOX_COLORS.length)]));
        }
      }
    }
  } else if (ship.terminalId === 'T2') {
    for (let i = 0; i < 4; i++) {
      const x = -hl + 11 + i * ((hl * 1.4) / 4);
      geos.push(colorBox([ship.length * 0.14, 1.1, ship.beam * 0.7], [x, deckY + 0.85, 0], '#56687a'));
      if (i < 3) geos.push(colorBox([0.8, 5, 0.8], [x + ship.length * 0.09, deckY + 2.8, 0], '#9db8cd'));
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const x = -hl + 10 + i * ((hl * 1.3) / 3);
      geos.push(colorBox([ship.length * 0.16, 2.2, ship.beam * 0.66], [x, deckY + 1.4, 0], '#cfe1ec'));
      geos.push(colorBox([ship.length * 0.16, 0.3, ship.beam * 0.68], [x, deckY + 2.6, 0], '#359b8e'));
    }
    geos.push(colorBox([0.4, 6, 0.4], [hl * 0.45, deckY + 3.2, 0], '#9db8cd'));
  }
  const merged = mergeGeometries(geos, false)!;
  geos.forEach((g) => g.dispose());
  return merged;
}

function ShipMesh({ id }: { id: string }) {
  const showName = useUI(s=>s.layers.ships || s.selected?.id === id);
  const ship = engine.shipById(id);
  const geo = useMemo(() => (ship ? buildShipGeo(ship) : null), [id, ship && Math.round(ship.cargo / ship.capacity * 3)]);
  const g = useRef<THREE.Group>(null);
  const active = useUI((s) => s.hover?.id === id || s.selected?.id === id || s.highlight === id);
  const events = useEntityEvents('ship', id);
  const t = useRef(Math.random() * 10);

  useFrame((_, dt) => {
    const s = engine.shipById(id);
    if (!g.current) return;
    if (!s) {
      g.current.visible = false;
      return;
    }
    g.current.visible = true;
    t.current += dt;
    g.current.position.set(s.x, Math.sin(t.current * 0.8) * 0.12, s.z);
    g.current.rotation.y = s.heading;
  });

  if (!ship || !geo) return null;
  const moving = ship.status === 'inbound' || ship.status === 'outbound';
  return (
    <group ref={g} position={[ship.x, 0, ship.z]} rotation={[0, ship.heading, 0]}>
      <ToonMesh geometry={geo} vertexColors outlineColor={active ? HL_COLOR : OUTLINE_COLOR} outline={active ? 0.6 : 0.4} events={events} />
      {moving && (
        <mesh position={[-ship.length * 0.95, 0.12, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[ship.length * 0.9, ship.beam * 0.7]} />
          <meshBasicMaterial color="#9fd8ef" transparent opacity={0.1} depthWrite={false} />
        </mesh>
      )}
      {active && (
        <mesh position={[0, 0.2, 0]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[ship.length * 0.62, ship.length * 0.66, 48]} />
          <meshBasicMaterial color={HL_COLOR} transparent opacity={0.75} depthWrite={false} />
        </mesh>
      )}
      {showName && <Html position={[0, 16, 0]} center zIndexRange={[25, 0]} style={{ pointerEvents: 'none' }}>
        <div className={`ship-lbl ${active ? 'on' : ''}`}>
          <b>{ship.name}</b>
          <span>
            {SHIP_STATUS_TEXT[ship.status]}
            {ship.berthId ? ` · ${ship.berthId}` : ''}
          </span>
        </div>
      </Html>}
    </group>
  );
}

export function Ships() {
  const ids = useUI((s) => s.snap.shipIds);
  return (
    <group>
      {ids.map((id) => (
        <ShipMesh key={id} id={id} />
      ))}
    </group>
  );
}

const CAT_COLORS: Record<string, string> = {
  冷冻水产品: '#cfe6f2',
  活鲜水产品: '#4fb8a8',
  加工渔获: '#5d8fb8',
  冷链食品: '#8fb8de',
  工业物资: '#6d7f96',
};

const BOX = new THREE.BoxGeometry(6.2, 2.6, 2.5);

function ContainerMesh({ id }: { id: string }) {
  const job = engine.jobById(id);
  const g = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const active = useUI((s) => s.hover?.id === id || s.selected?.id === id);
  const highlighted = useUI((s) => s.highlight === id);
  const events = useEntityEvents('container', id);
  const t = useRef(0);

  useFrame((_, dt) => {
    const j = engine.jobById(id);
    if (!g.current) return;
    if (!j) {
      g.current.visible = false;
      return;
    }
    g.current.visible = true;
    g.current.position.set(j.x, j.y, j.z);
    if (ring.current) {
      t.current += dt;
      const k = 1 + Math.sin(t.current * 4) * 0.12;
      ring.current.scale.set(k, k, 1);
    }
  });

  if (!job) return null;
  const color = CAT_COLORS[job.category] ?? '#6d7f96';
  return (
    <group ref={g} position={[job.x, job.y, job.z]}>
      <mesh castShadow receiveShadow geometry={BOX} material={toonMat(color)} {...events}>
        <Outlines thickness={active ? 0.5 : 0.26} color={active ? HL_COLOR : OUTLINE_COLOR} />
      </mesh>
      {highlighted && (
        <>
          <mesh ref={ring} position={[0, -1.25, 0]} rotation-x={-Math.PI / 2} renderOrder={20}>
            <ringGeometry args={[4.8, 5.6, 40]} />
            <meshBasicMaterial color={HL_COLOR} transparent opacity={0.95} depthTest={false} depthWrite={false} />
          </mesh>
          <mesh position={[0, 14, 0]} renderOrder={20}>
            <cylinderGeometry args={[0.22, 0.22, 30, 8]} />
            <meshBasicMaterial color={HL_COLOR} transparent opacity={0.7} depthTest={false} depthWrite={false} />
          </mesh>
        </>
      )}
    </group>
  );
}

export function Containers() {
  const ids = useUI((s) => s.snap.jobIds);
  return (
    <group>
      {ids.map((id) => (
        <ContainerMesh key={id} id={id} />
      ))}
    </group>
  );
}
