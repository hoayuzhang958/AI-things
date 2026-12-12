import type { Pt, TerminalId } from '../types';

// 场景坐标：x 向东，z 向南（海在 z > -60 一侧），y 向上。1 单位 ≈ 10 米。
export const QUAY_Z = -60; // 码头前沿岸线
export const GROUND_Y = 2.3; // 码头面标高
export const APRON_Z = -66; // 岸桥下 AGV 交接点
export const ROAD_Z = -76; // AGV 干道
export const HANDOFF_Z = -80; // 堆场交接点
export const SHIP_SPEED = 0.36;

export interface BerthDef {
  id: string;
  name: string;
  terminalId: TerminalId;
  x0: number;
  x1: number;
  cx: number;
}

export interface BlockDef {
  id: string;
  terminalId: TerminalId;
  x0: number;
  x1: number;
  cx: number;
  slots: { x: number; z: number }[];
}

export interface CraneDef {
  id: string;
  berthId: string;
  terminalId: TerminalId;
  x: number;
}

export interface TerminalDef {
  id: TerminalId;
  name: string;
  short: string;
  kind: 'container' | 'bulk' | 'cold';
  x0: number;
  x1: number;
  color: string;
  center: Pt;
}

const berth = (id: string, terminalId: TerminalId, x0: number, x1: number): BerthDef => ({
  id,
  name: `${id} 泊位`,
  terminalId,
  x0,
  x1,
  cx: (x0 + x1) / 2,
});

export const TERMINALS: TerminalDef[] = [
  { id: 'T1', name: '1号集装箱码头', short: '1号码头', kind: 'container', x0: -150, x1: -30, color: '#4fc3e8', center: { x: -90, z: -88 } },
  { id: 'T2', name: '2号散货码头', short: '2号码头', kind: 'bulk', x0: 10, x1: 110, color: '#8fb4d9', center: { x: 60, z: -92 } },
  { id: 'T3', name: '3号冷链渔港码头', short: '3号码头', kind: 'cold', x0: -280, x1: -190, color: '#6fe0d0', center: { x: -235, z: -92 } },
];

export const terminalById = (id: TerminalId) => TERMINALS.find((t) => t.id === id)!;

export const BERTHS: BerthDef[] = [
  berth('C1', 'T1', -150, -110),
  berth('C2', 'T1', -110, -70),
  berth('C3', 'T1', -70, -30),
  berth('B1', 'T2', 10, 60),
  berth('B2', 'T2', 60, 110),
  berth('F1', 'T3', -280, -235),
  berth('F2', 'T3', -235, -190),
];

export const berthById = (id: string) => BERTHS.find((b) => b.id === id);

export const DYNAMIC_ROWS = [-86, -90.5];
export const STATIC_ROWS = [-95, -99.5, -104];

function makeBlock(id: string, terminalId: TerminalId, x0: number, x1: number): BlockDef {
  const cx = (x0 + x1) / 2;
  const slots: { x: number; z: number }[] = [];
  for (const z of DYNAMIC_ROWS) {
    slots.push({ x: cx - 3.6, z }, { x: cx + 3.6, z });
  }
  return { id, terminalId, x0, x1, cx, slots };
}

export const BLOCKS: BlockDef[] = [
  makeBlock('A1', 'T1', -148, -130),
  makeBlock('A2', 'T1', -124, -106),
  makeBlock('A3', 'T1', -100, -82),
  makeBlock('A4', 'T1', -76, -58),
  makeBlock('A5', 'T1', -52, -34),
  makeBlock('R1', 'T3', -269, -247),
  makeBlock('R2', 'T3', -223, -201),
];

export const blockById = (id: string) => BLOCKS.find((b) => b.id === id)!;

export const CRANES: CraneDef[] = [
  { id: 'QC-01', berthId: 'C1', terminalId: 'T1', x: -138 },
  { id: 'QC-02', berthId: 'C1', terminalId: 'T1', x: -122 },
  { id: 'QC-03', berthId: 'C2', terminalId: 'T1', x: -98 },
  { id: 'QC-04', berthId: 'C2', terminalId: 'T1', x: -82 },
  { id: 'QC-05', berthId: 'C3', terminalId: 'T1', x: -58 },
  { id: 'QC-06', berthId: 'C3', terminalId: 'T1', x: -42 },
  { id: 'QC-07', berthId: 'F1', terminalId: 'T3', x: -258 },
  { id: 'QC-08', berthId: 'F2', terminalId: 'T3', x: -212 },
];

export const RTGS = [
  { id: 'RTG-01', blockId: 'A1', terminalId: 'T1' as TerminalId },
  { id: 'RTG-02', blockId: 'A2', terminalId: 'T1' as TerminalId },
  { id: 'RTG-03', blockId: 'A3', terminalId: 'T1' as TerminalId },
  { id: 'RTG-04', blockId: 'A4', terminalId: 'T1' as TerminalId },
  { id: 'RTG-05', blockId: 'A5', terminalId: 'T1' as TerminalId },
  { id: 'RTG-06', blockId: 'R1', terminalId: 'T3' as TerminalId },
  { id: 'RTG-07', blockId: 'R2', terminalId: 'T3' as TerminalId },
];

export const AGV_HOMES: { id: string; terminalId: TerminalId; x: number }[] = [
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ id: `AGV-${pad2(i + 1)}`, terminalId: 'T1' as TerminalId, x: -146 + i * 15 })),
  ...[0, 1, 2].map((i) => ({ id: `AGV-${pad2(i + 9)}`, terminalId: 'T3' as TerminalId, x: -272 + i * 30 })),
];

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

export const BULK_UNLOADERS = [
  { id: 'SL-01', berthId: 'B1', x: 30 },
  { id: 'SL-02', berthId: 'B2', x: 78 },
  { id: 'SL-03', berthId: 'B2', x: 96 },
];

export const CONVEYORS = [
  { id: 'CV-01', x: 30, z: -92 },
  { id: 'CV-02', x: 86, z: -92 },
  { id: 'CV-03', x: 60, z: -114 },
];

export const COLD_STORES = [
  { id: 'CS-01', x: -264, z: -122 },
  { id: 'CS-02', x: -246, z: -122 },
  { id: 'CS-03', x: -228, z: -122 },
  { id: 'CS-04', x: -210, z: -122 },
];

export const ANCHORAGE = { x0: 150, x1: 270, z0: 30, z1: 130 };
export const ANCHORAGE_SLOTS: Pt[] = [
  { x: 185, z: 58 },
  { x: 185, z: 102 },
  { x: 236, z: 58 },
  { x: 236, z: 102 },
];

export const shipZAtBerth = (beam: number) => QUAY_Z + beam / 2 + 1.2;

export const inboundRoute = (cx: number, shipZ: number): Pt[] => [
  { x: 0, z: 285 },
  { x: 0, z: 95 },
  { x: cx * 0.45 - 12, z: 2 },
  { x: cx - 26, z: shipZ + 27 },
  { x: cx - 8, z: shipZ + 12 },
  { x: cx, z: shipZ },
];

export const outboundRoute = (cx: number, shipZ: number): Pt[] => [
  { x: cx, z: shipZ },
  { x: cx + 8, z: shipZ + 12 },
  { x: cx + 26, z: shipZ + 27 },
  { x: cx * 0.45 + 34, z: 12 },
  { x: 24, z: 105 },
  { x: 24, z: 295 },
];

export const anchorageRoute = (slot: Pt): Pt[] => [
  { x: 0, z: 285 },
  { x: 0, z: 125 },
  { x: 62, z: 84 },
  { x: slot.x - 34, z: slot.z },
  { x: slot.x, z: slot.z },
];

export const anchorageToBerth = (slot: Pt, cx: number, shipZ: number): Pt[] => [
  { x: slot.x, z: slot.z },
  { x: slot.x - 44, z: slot.z - 22 },
  { x: cx * 0.45 + 24, z: -6 },
  { x: cx - 26, z: shipZ + 27 },
  { x: cx - 8, z: shipZ + 12 },
  { x: cx, z: shipZ },
];

// 主航道可视化路径（与船舶航线一致的参考线）
export const CHANNEL_PATHS: Pt[][] = [
  [
    { x: 0, z: 290 },
    { x: 0, z: 95 },
    { x: -52, z: 2 },
    { x: -136, z: -40 },
  ],
  [
    { x: 0, z: 95 },
    { x: 62, z: 84 },
    { x: 150, z: 62 },
  ],
  [
    { x: 0, z: 95 },
    { x: 52, z: 6 },
    { x: 110, z: -36 },
  ],
];

// 岛屿（cx, cz, 半径, 高度, 种子）
export const ISLANDS: [number, number, number, number, number][] = [
  [-338, 150, 40, 10, 11],
  [-232, 222, 32, 8, 23],
  [-112, 252, 36, 9, 37],
  [132, 238, 30, 7, 41],
  [262, 204, 44, 11, 53],
  [336, 92, 36, 9, 67],
  [312, -32, 26, 6, 71],
  [-366, 18, 30, 7, 83],
  [-190, 300, 28, 6, 97],
  [80, 320, 26, 5, 101],
];

// 本岛山体（x, z, 半径, 高度）
export const HILLS: [number, number, number, number][] = [
  [-250, -190, 46, 26],
  [-170, -215, 60, 34],
  [-70, -185, 44, 22],
  [20, -220, 66, 38],
  [130, -190, 52, 28],
  [230, -200, 58, 32],
  [300, -160, 40, 20],
  [-310, -150, 34, 16],
  [-120, -150, 30, 13],
  [170, -140, 30, 12],
];

// 本岛海岸线（西→东），码头岸线段为 z = -60 的直线
export const COAST: Pt[] = [
  { x: -330, z: -80 },
  { x: -300, z: -68 },
  { x: -282, z: -60 },
  { x: 112, z: -60 },
  { x: 140, z: -63 },
  { x: 172, z: -71 },
  { x: 204, z: -67 },
  { x: 242, z: -79 },
  { x: 282, z: -73 },
  { x: 330, z: -92 },
];
