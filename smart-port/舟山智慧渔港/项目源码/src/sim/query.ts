import { SHIP_STATUS_TEXT, type PortEngine } from './engine';
import { berthById, terminalById } from './layout';
import { fmtDateTime, fmtTime } from './util';
import type { Device, DeviceStatus, DeviceType, EntityKind, FaultEvent, Job, Ship, ShipStatus, TerminalId } from '../types';

export interface ContainerFilter {
  contents?: string[];
  categories?: string[];
  destination?: string;
  terminalId?: TerminalId;
  shipId?: string;
  stage?: 'sts' | 'agv' | 'rtg';
  direction?: 'load' | 'unload' | 'transfer';
  inTransitOnly?: boolean;
  completedOnly?: boolean;
  limit?: number;
}

export function queryContainers(e: PortEngine, f: ContainerFilter = {}): Job[] {
  let list = e.jobs.filter((j) => (f.inTransitOnly === false ? true : !j.done));
  if (f.completedOnly) list = list.filter(j=>j.done);
  if (f.contents?.length) list = list.filter((j) => f.contents!.some((c) => j.content.includes(c)));
  if (f.categories?.length) list = list.filter((j) => f.categories!.includes(j.category));
  if (f.destination) list = list.filter((j) => j.destination === f.destination);
  if (f.terminalId) list = list.filter((j) => j.terminalId === f.terminalId);
  if (f.shipId) list = list.filter((j) => j.shipId === f.shipId);
  if (f.stage) list = list.filter((j) => j.steps[Math.min(j.step, j.steps.length - 1)] === f.stage);
  if (f.direction) list = list.filter((j) => j.direction === f.direction);
  return list.slice(0, f.limit ?? list.length);
}

export function queryShips(e: PortEngine, f: { status?: ShipStatus[]; terminalId?: TerminalId } = {}): Ship[] {
  let list = e.ships.slice();
  if (f.status?.length) list = list.filter((s) => f.status!.includes(s.status));
  if (f.terminalId) list = list.filter((s) => s.terminalId === f.terminalId);
  return list;
}

export function queryDevices(e: PortEngine, f: { status?: DeviceStatus[]; type?: DeviceType; terminalId?: TerminalId } = {}): Device[] {
  let list = e.devices.slice();
  if (f.status?.length) list = list.filter((d) => f.status!.includes(d.status));
  if (f.type) list = list.filter((d) => d.type === f.type);
  if (f.terminalId) list = list.filter((d) => d.terminalId === f.terminalId);
  return list;
}

export function queryFaults(e: PortEngine, activeOnly = true): FaultEvent[] {
  return e.faults.filter((f) => (activeOnly ? f.status !== '已恢复' : true));
}

export function terminalPressure(e: PortEngine) {
  const m = e.metrics();
  return m.terminals.slice().sort((a, b) => b.pressure - a.pressure);
}

export function efficiencyDropAreas(e: PortEngine) {
  const m = e.metrics();
  return m.terminals
    .filter((t) => t.effFactor < 0.95 || t.queue > 0)
    .map((t) => {
      const bad = e.devices.filter((d) => d.terminalId === t.id && (d.status === 'warn' || d.status === 'fault'));
      const waiting = e.jobs.filter((j) => !j.done && j.terminalId === t.id && j.waiting && j.rate === 0);
      return { terminal: t, devices: bad, waiting };
    });
}

// ---------- 原始记录（用于信息溯源查看） ----------
export function containerRecord(e: PortEngine, job: Job): Record<string, string> {
  return {
    集装箱编号: job.id,
    数据编号: `CARGO-${job.id.slice(4)}`,
    所属船舶编号: job.shipId,
    船舶名称: job.shipName,
    货物内容: job.content,
    货物类别: job.category,
    '货物重量（吨）': job.weight.toFixed(1),
    货物目的地: job.destination,
    当前转运状态: e.jobStatusText(job),
    所属码头: terminalById(job.terminalId).name,
    当前位置: e.jobLocation(job),
    '预计完成（分钟）': String(e.jobEtaMinutes(job)),
    '箱内温度（℃）': String(job.temp),
    作业类型: job.direction === 'unload' ? '卸船入库' : job.direction === 'load' ? '出库装船' : '堆场转运',
    承载设备: job.resId ?? job.agvId ?? '—',
    等待原因: job.waiting ?? '—',
    记录更新时间: fmtDateTime(e.time),
  };
}

export function shipRecord(e: PortEngine, s: Ship): Record<string, string> {
  const berth = s.berthId ? berthById(s.berthId) : null;
  return {
    船舶编号: s.id,
    数据编号: `SHIP-${s.id}`,
    船舶名称: s.name,
    船舶类型: s.type,
    运行状态: SHIP_STATUS_TEXT[s.status],
    '当前载货量（吨）': Math.round(s.cargo).toLocaleString(),
    '总载重（吨）': s.capacity.toLocaleString(),
    '待卸货量（吨）': Math.round(s.unloadRemaining).toLocaleString(),
    '待装货量（吨）': Math.round(s.loadRemaining).toLocaleString(),
    预计到港时间: e.shipEta(s),
    停靠泊位: berth ? `${berth.name}（${terminalById(s.terminalId).name}）` : s.status === 'anchored' ? '锚地待泊' : '—',
    '当前装卸效率（吨/小时）': String(e.shipLoadRate(s)),
    记录更新时间: fmtDateTime(e.time),
  };
}

export const DEVICE_STATUS_TEXT: Record<DeviceStatus, string> = {
  normal: '正常运行',
  warn: '运行异常',
  fault: '严重故障',
  maintenance: '维护中',
};

export function deviceRecord(e: PortEngine, d: Device): Record<string, string> {
  const f = d.faultId ? e.faultById(d.faultId) : null;
  return {
    设备编号: d.id,
    数据编号: `DEV-${d.id}`,
    设备名称: d.name,
    设备类型: d.type,
    所属码头: terminalById(d.terminalId).name,
    运行状态: DEVICE_STATUS_TEXT[d.status],
    当前任务: d.jobId ?? (d.agvState ? `AGV:${d.agvState}` : '空闲'),
    故障类型: f ? f.faultType : '—',
    故障等级: f ? f.level : '—',
    预计恢复: f ? fmtTime(f.recoverAt) : '—',
    记录更新时间: fmtDateTime(e.time),
  };
}

export function faultRecord(e: PortEngine, f: FaultEvent): Record<string, string> {
  return {
    故障单号: f.id,
    数据编号: `FAULT-${f.id}`,
    故障设备编号: f.deviceId,
    故障设备名称: f.deviceName,
    设备类型: f.deviceType,
    所属码头: terminalById(f.terminalId).name,
    故障类型: f.faultType,
    故障等级: f.level,
    发生时间: fmtDateTime(f.occurredAt),
    处理状态: f.status,
    处置措施: f.measure,
    '预计恢复时长（分钟）': String(f.recoverMinutes),
    预计恢复时间: fmtTime(f.recoverAt),
    实际恢复时间: f.recoveredAt ? fmtDateTime(f.recoveredAt) : '—',
  };
}

export function rawRecord(e: PortEngine, kind: EntityKind, id: string): { title: string; rows: Record<string, string> } | null {
  if (kind === 'container') {
    const j = e.jobById(id);
    return j ? { title: `《港口货物运输实时记录》 CARGO-${id.slice(4)}`, rows: containerRecord(e, j) } : null;
  }
  if (kind === 'ship') {
    const s = e.shipById(id);
    return s ? { title: `《船舶作业实时记录》 SHIP-${id}`, rows: shipRecord(e, s) } : null;
  }
  if (kind === 'device') {
    const d = e.deviceById(id);
    return d ? { title: `《设备运行实时记录》 DEV-${id}`, rows: deviceRecord(e, d) } : null;
  }
  if (kind === 'fault') {
    const f = e.faultById(id);
    return f ? { title: `《设备故障事件记录》 FAULT-${id}`, rows: faultRecord(e, f) } : null;
  }
  const m = e.metrics();
  const t = m.terminals.find((x) => x.id === id);
  if (!t) return null;
  return {
    title: `《码头运行统计》 TERMINAL-${id}`,
    rows: {
      码头: t.name,
      '今日完成量（吨）': t.actualToday.toLocaleString(),
      '今日预测量（吨）': t.forecastToday.toLocaleString(),
      '近1小时吞吐率（吨/小时）': String(t.rate),
      设备健康系数: String(t.effFactor),
      '待处理货物（吨）': t.pending.toLocaleString(),
      '有效作业能力（吨/小时）': String(t.capacity),
      '作业压力（小时）': String(t.pressure),
      '已完成箱量（箱）': String(t.jobsDone),
      '近1小时箱量（箱/小时）': String(t.boxRate),
      排队作业数: String(t.queue),
      泊位占用: `${t.berthBusy}/${t.berthCount}`,
      异常设备数: `${t.deviceAbnormal}/${t.deviceTotal}`,
      记录更新时间: fmtDateTime(e.time),
    },
  };
}
