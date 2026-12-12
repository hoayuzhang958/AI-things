import { useMemo } from 'react';
import * as THREE from 'three';
import { Outlines } from '@react-three/drei';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ThreeEvent } from '@react-three/fiber';
import type { Pt } from '../types';

export const OUTLINE_COLOR = '#424f4a';
export const HL_COLOR = '#ed4b18';
export const WARN_COLOR = '#ff9f43';
export const FAULT_COLOR = '#ff4d4f';

const matCache = new Map<string, THREE.MeshLambertMaterial>();
export function toonMat(color: string) {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    matCache.set(color, m);
  }
  return m;
}

let vcMat: THREE.MeshLambertMaterial | null = null;
export function toonVC() {
  if (!vcMat) vcMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  return vcMat;
}

export interface Part {
  s: [number, number, number];
  p: [number, number, number];
  c: string;
  r?: [number, number, number];
}

export function buildParts(parts: Part[]): THREE.BufferGeometry {
  const geos = parts.map((part) => {
    const g = new THREE.BoxGeometry(part.s[0], part.s[1], part.s[2]);
    if (part.r) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(part.r[0], part.r[1], part.r[2])));
    g.translate(part.p[0], part.p[1], part.p[2]);
    const col = new THREE.Color(part.c);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  });
  const merged = mergeGeometries(geos, false)!;
  geos.forEach((g) => g.dispose());
  return merged;
}

export function extrudePoly(pts: Pt[], y0: number, h: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

type EventMap = Record<string, (e: ThreeEvent<PointerEvent>) => void>;

export interface ToonMeshProps {
  geometry: THREE.BufferGeometry;
  color?: string;
  vertexColors?: boolean;
  outline?: number;
  outlineColor?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  events?: EventMap;
  visible?: boolean;
  renderOrder?: number;
}

export function ToonMesh({
  geometry,
  color,
  vertexColors,
  outline = 0.28,
  outlineColor = OUTLINE_COLOR,
  position,
  rotation,
  scale,
  events,
  visible = true,
  renderOrder,
}: ToonMeshProps) {
  const material = useMemo(() => (vertexColors ? toonVC() : toonMat(color ?? '#ffffff')), [color, vertexColors]);
  return (
    <mesh
      castShadow receiveShadow
      geometry={geometry}
      material={material}
      position={position}
      rotation={rotation}
      scale={scale}
      visible={visible}
      renderOrder={renderOrder}
      {...(events as object)}
    >
      {outline > 0 && <Outlines thickness={outlineColor === OUTLINE_COLOR ? outline * .56 : outline * 1.6} color={outlineColor} />}
    </mesh>
  );
}

export function useEvents(events: EventMap) {
  return useMemo(() => events, [events]);
}
