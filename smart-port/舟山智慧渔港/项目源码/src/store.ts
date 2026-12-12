import { create } from 'zustand';
import { engine } from './sim';
import { SYSTEM_DOCS } from './sim/knowledge';
import type { Device, EntityKind, FaultEvent, KBDoc, LogEntry, Metrics } from './types';

export interface Snapshot {
  metrics: Metrics;
  shipIds: string[];
  jobIds: string[];
  deviceIds: string[];
  devices: Device[];
  faults: FaultEvent[];
  logs: LogEntry[];
  version: number;
}

function takeSnapshot(): Snapshot {
  return {
    metrics: engine.metrics(),
    shipIds: engine.ships.map((s) => s.id),
    jobIds: engine.jobs.map((j) => j.id),
    deviceIds: engine.devices.map((d) => d.id),
    devices: engine.devices.map((d) => ({ ...d })),
    faults: engine.faults.filter(f=>f.status!=='已恢复'),
    logs: engine.logs.slice(0, 60),
    version: engine.version,
  };
}

export interface CamCommand {
  seq: number;
  kind: 'focus' | 'preset' | 'zoom';
  pos?: [number, number, number];
  target?: [number, number, number];
  dist?: number;
  follow?: { kind: EntityKind; id: string };
}

export type PanelKey = 'left' | 'right' | 'bottom' | 'chat' | 'ships' | 'alerts';

const DOC_KEY = 'sp_kb_user_docs_v1';

function loadUserDocs(): KBDoc[] {
  try {
    const raw = localStorage.getItem(DOC_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveUserDocs(docs: KBDoc[]) {
  try {
    localStorage.setItem(DOC_KEY, JSON.stringify(docs.filter((d) => d.origin === 'user')));
  } catch {
    // ignore
  }
}

export const hoverScreen = { x: 0, y: 0, visible: false };
export const entityEvent = { t: 0 };

interface UIState {
  snap: Snapshot;
  hover: { kind: EntityKind; id: string } | null;
  selected: { kind: EntityKind; id: string } | null;
  highlight: string | null;
  camCmd: CamCommand | null;
  speed: number;
  paused: boolean;
  panel: PanelKey | null;
  layers: { terminals: boolean; ships: boolean; channel: boolean; faults: boolean };
  toggleLayer: (key: keyof UIState['layers']) => void;
  zoom: (factor: number) => void;
  userDocs: KBDoc[];
  docs: KBDoc[];
  modal: 'none' | 'knowledge' | 'qa' | 'source' | 'settings';
  sourceRef: { kind: EntityKind; id: string } | { docId: string } | { metric: string } | null;
  toast: string | null;
  refresh: () => void;
  setHover: (h: { kind: EntityKind; id: string } | null) => void;
  select: (s: { kind: EntityKind; id: string } | null) => void;
  focusEntity: (kind: EntityKind, id: string, opts?: { highlight?: boolean; select?: boolean }) => void;
  preset: (name: string) => void;
  focusPoint: (x: number, z: number) => void;
  setSpeed: (s: number) => void;
  togglePause: () => void;
  togglePanel: (p: PanelKey) => void;
  addUserDoc: (d: KBDoc) => void;
  removeUserDoc: (id: string) => void;
  openModal: (m: UIState['modal'], src?: UIState['sourceRef']) => void;
  showToast: (t: string) => void;
}

let camSeq = 0;

export const PRESETS: Record<string, { pos: [number, number, number]; target: [number, number, number]; label: string }> = {
  reset: { pos: [102, 226, 237], target: [-53, 0, -78], label: '全景复位' },
  top: { pos: [-80, 409, -56], target: [-80, 0, -60], label: '俯视' },
  iso: { pos: [224, 170, 153], target: [-56, 0, -74], label: '斜视' },
  close: { pos: [59, 102, -4], target: [-60, 0, -80], label: '集装箱码头近景' },
  bulk: { pos: [134, 117, 54], target: [70, 0, -70], label: '散货码头近景' },
  cold: { pos: [-187, 107, 49], target: [-230, 0, -70], label: '冷链码头近景' },
  anchor: { pos: [300, 120, 210], target: [205, 0, 78], label: '锚地' },
};

export const useUI = create<UIState>((set, get) => ({
  snap: takeSnapshot(),
  hover: null,
  selected: null,
  highlight: null,
  camCmd: null,
  speed: 30,
  paused: false,
  panel: null,
  layers: { terminals: true, ships: false, channel: true, faults: true },
  toggleLayer: (key) => set(({layers}) => ({layers: {...layers, [key]: !layers[key]}})),
  zoom: (factor) => set({camCmd: {seq: ++camSeq, kind:'zoom', dist: factor}}),
  userDocs: loadUserDocs(),
  docs: [...SYSTEM_DOCS, ...loadUserDocs()],
  modal: 'none',
  sourceRef: null,
  toast: null,
  refresh: () => set({ snap: takeSnapshot() }),
  setHover: (h) => set({ hover: h }),
  select: (s) => set({ selected: s, highlight: s?.id ?? null, hover: null, camCmd: null }),
  focusEntity: (kind, id, opts) => {
    camSeq++;
    set({
      hover: null, camCmd: { seq: camSeq, kind: 'focus', follow: { kind, id } },
      highlight: opts?.highlight === false ? get().highlight : id,
      selected: opts?.select === false ? get().selected : { kind, id },
    });
  },
  preset: (name) => {
    const p = PRESETS[name];
    camSeq++;
    set({ camCmd: { seq: camSeq, kind: 'preset', pos: p.pos, target: p.target }, highlight: null, selected: null });
  },
  focusPoint: (x, z) => {
    camSeq++;
    set({ camCmd: { seq: camSeq, kind: 'preset', target: [x, 0, z], dist: 95 }, selected: null, highlight: null });
  },
  setSpeed: (s) => set({ speed: s }),
  togglePause: () => set({ paused: !get().paused }),
  togglePanel: (p) => set({ panel: get().panel === p ? null : p, camCmd: null, selected: null, highlight: null, hover: null }),
  addUserDoc: (d) => {
    const userDocs = [...get().userDocs, d];
    saveUserDocs(userDocs);
    set({ userDocs, docs: [...SYSTEM_DOCS, ...userDocs] });
  },
  removeUserDoc: (id) => {
    const userDocs = get().userDocs.filter((d) => d.id !== id);
    saveUserDocs(userDocs);
    set({ userDocs, docs: [...SYSTEM_DOCS, ...userDocs] });
  },
  openModal: (m, src) => set({ modal: m, sourceRef: src ?? null }),
  showToast: (t) => {
    set({ toast: t });
    setTimeout(() => {
      if (get().toast === t) set({ toast: null });
    }, 3200);
  },
}));
