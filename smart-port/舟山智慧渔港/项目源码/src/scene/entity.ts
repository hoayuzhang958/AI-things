import * as THREE from 'three';
import { engine } from '../sim';
import { terminalById } from '../sim/layout';
import type { EntityKind } from '../types';

const tmp = new THREE.Vector3();

export function entityPos(kind: EntityKind, id: string): THREE.Vector3 | null {
  if (kind === 'container') {
    const j = engine.jobById(id);
    return j ? tmp.set(j.x, j.y, j.z).clone() : null;
  }
  if (kind === 'ship') {
    const s = engine.shipById(id);
    return s ? new THREE.Vector3(s.x, 4, s.z) : null;
  }
  if (kind === 'device') {
    const d = engine.deviceById(id);
    return d ? new THREE.Vector3(d.x, d.y + 6, d.z) : null;
  }
  if (kind === 'fault') {
    const f = engine.faultById(id);
    if (!f) return null;
    const d = engine.deviceById(f.deviceId);
    return d ? new THREE.Vector3(d.x, d.y + 6, d.z) : null;
  }
  const t = terminalById(id as 'T1');
  return t ? new THREE.Vector3(t.center.x, 3, t.center.z) : null;
}

export function entityDistance(kind: EntityKind): number {
  switch (kind) {
    case 'container':
      return 92;
    case 'ship':
      return 120;
    case 'device':
      return 88;
    case 'fault':
      return 88;
    default:
      return 210;
  }
}
