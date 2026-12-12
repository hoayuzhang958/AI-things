export type TerminalId = 'T1' | 'T2' | 'T3';
export type DeviceType =
  | '岸桥起重机'
  | '场桥起重机'
  | 'AGV自动运输车'
  | '港口输送设备'
  | '冷链仓储设备'
  | '船舶装卸设备';
export type DeviceStatus = 'normal' | 'warn' | 'fault' | 'maintenance';
export type ShipStatus = 'inbound' | 'anchored' | 'berthed' | 'departing_soon' | 'outbound';
export type JobDirection = 'unload' | 'load' | 'transfer';
export type JobStepKind = 'sts' | 'agv' | 'rtg';
export type FaultLevel = '警告' | '严重';
export type FaultStatus = '待处理' | '维修中' | '已恢复';

export interface Pt {
  x: number;
  z: number;
}

export interface Ship {
  id: string;
  name: string;
  type: string;
  terminalId: TerminalId;
  status: ShipStatus;
  berthId: string | null;
  slot: number;
  cargo: number;
  capacity: number;
  unloadRemaining: number;
  loadRemaining: number;
  x: number;
  z: number;
  heading: number;
  route: Pt[];
  routeIdx: number;
  segDist: number;
  speed: number;
  length: number;
  beam: number;
  createdAt: number;
  berthedAt: number;
  departAt: number | null;
  recent: { t: number; w: number }[];
  accT: number;
  accW: number;
  seed: number;
}

export interface Device {
  id: string;
  name: string;
  type: DeviceType;
  terminalId: TerminalId;
  status: DeviceStatus;
  x: number;
  y: number;
  z: number;
  jobId: string | null;
  faultId: string | null;
  cooldownUntil: number;
  // AGV
  agvState?: 'idle' | 'approach' | 'ready' | 'carry' | 'return';
  path?: Pt[];
  pathIdx?: number;
  pathDist?: number;
  homeX?: number;
  berthId?: string;
  blockId?: string;
  maintUntil: number | null;
  busyTime: number;
  idleTime: number;
}

export interface Job {
  id: string;
  shipId: string;
  shipName: string;
  terminalId: TerminalId;
  berthId: string;
  content: string;
  category: string;
  weight: number;
  destination: string;
  direction: JobDirection;
  steps: JobStepKind[];
  step: number;
  p: number;
  rate: number;
  waiting: string | null;
  resId: string | null;
  craneId: string | null;
  blockId: string;
  dstBlockId: string | null;
  agvId: string | null;
  slotKey: string;
  dstSlotKey: string | null;
  slotX: number;
  slotZ: number;
  slotY: number;
  dstSlotX: number;
  dstSlotZ: number;
  dstSlotY: number;
  craneX: number;
  shipZ: number;
  agvPts: Pt[];
  agvLen: number;
  x: number;
  y: number;
  z: number;
  createdAt: number;
  stepStartAt: number;
  done: boolean;
  doneAt: number;
  temp: number;
  seed: number;
}

export interface FaultEvent {
  id: string;
  deviceId: string;
  deviceName: string;
  deviceType: DeviceType;
  terminalId: TerminalId;
  faultType: string;
  level: FaultLevel;
  measure: string;
  recoverMinutes: number;
  occurredAt: number;
  status: FaultStatus;
  handledAt: number | null;
  recoverAt: number;
  recoveredAt: number | null;
}

export interface LogEntry {
  id: string;
  time: number;
  level: 'info' | 'success' | 'warn' | 'fault';
  text: string;
  refKind?: EntityKind;
  refId?: string;
}

export type EntityKind = 'container' | 'ship' | 'device' | 'fault' | 'terminal';

export interface TerminalStat {
  id: TerminalId;
  name: string;
  short: string;
  actualToday: number;
  forecastToday: number;
  rate: number;
  effFactor: number;
  pending: number;
  capacity: number;
  pressure: number;
  jobsDone: number;
  boxRate: number;
  queue: number;
  berthCount: number;
  berthBusy: number;
  deviceTotal: number;
  deviceAbnormal: number;
}

export interface Metrics {
  time: number;
  hour: number;
  todayCum: number;
  realtimeRate: number;
  forecastFinal: number;
  monthCum: number;
  yoy: number;
  mom: number;
  hourlyActual: number[];
  hourlyPredicted: number[];
  forecast6h: { hour: number; value: number }[];
  boxRate: number;
  avgBoxMinutes: number;
  utilization: number;
  backlog: number;
  totalJobs: number;
  shipEff: { shipId: string; name: string; value: number; berth: string }[];
  terminals: TerminalStat[];
  deviceCounts: Record<DeviceStatus, number>;
  activeFaults: number;
  portStatus: 'normal' | 'warn' | 'fault';
  env: EnvState;
}

export interface EnvState {
  weather: string;
  windDir: string;
  windLevel: number;
  seaState: number;
  wave: number;
  visibility: number;
  temp: number;
}

// ---------- 知识库 ----------
export interface KBEntry {
  key: string;
  label: string;
  value: string;
}

export interface KBDoc {
  id: string;
  title: string;
  category: '港口基础信息' | '船舶档案' | '货物信息' | '设备运行手册' | '港口作业规范' | '安全管理规定' | '设备故障处理指南' | '用户上传资料';
  version: string;
  updatedAt: string;
  status: '有效' | '已废止';
  origin: 'system' | 'user';
  fileName?: string;
  summary: string;
  entries: KBEntry[];
}

export interface ConflictRecord {
  title: string;
  docId: string;
  version: string;
  updatedAt: string;
  status: string;
  value: string;
}

export interface ConflictInfo {
  field: string;
  label: string;
  records: ConflictRecord[];
  chosenIndex: number;
  basis: string;
}

export interface SourceRef {
  sid: string;
  kind: 'live' | 'kb';
  title: string;
  dataId: string;
  field: string;
  value: string;
  updatedAt: string;
  docId?: string;
  entity?: { kind: EntityKind; id: string };
}

export interface AIAction {
  label: string;
  kind: EntityKind;
  id: string;
}

export interface AIAnswer {
  text: string;
  intent: string;
  sources: SourceRef[];
  actions: AIAction[];
  conflicts: ConflictInfo[];
  refused: boolean;
  locate?: { kind: EntityKind; id: string };
  mode: 'local' | 'remote';
  note?: string;
}
