import { mulberry32, clamp, round1, fmtTime } from './util';
import {
  AGV_HOMES,
  ANCHORAGE_SLOTS,
  APRON_Z,
  BERTHS,
  BLOCKS,
  BULK_UNLOADERS,
  COLD_STORES,
  CONVEYORS,
  CRANES,
  GROUND_Y,
  HANDOFF_Z,
  ROAD_Z,
  RTGS,
  TERMINALS,
  anchorageRoute,
  anchorageToBerth,
  berthById,
  blockById,
  inboundRoute,
  outboundRoute,
  shipZAtBerth,
  terminalById,
} from './layout';
import { FAULT_CATALOG, RATED, type FaultSpec } from './knowledge';
import type {
  Device,
  DeviceStatus,
  DeviceType,
  EnvState,
  FaultEvent,
  Job,
  JobDirection,
  LogEntry,
  Metrics,
  Pt,
  Ship,
  ShipStatus,
  TerminalId,
  TerminalStat,
} from '../types';

const MIN = 60_000;
const HOUR = 3600_000;
export const SIM_START = new Date(2026, 11, 12, 6, 0, 0).getTime();

const HOUR_SHAPE = [
  0.56, 0.5, 0.52, 0.6, 0.76, 0.9, 1.0, 1.05, 1.08, 1.1, 1.08, 1.05, 1.0, 1.02, 1.05, 1.08, 1.05, 1.0, 0.95, 0.9,
  0.85, 0.8, 0.72, 0.62,
];
const SHAPE_SUM = HOUR_SHAPE.reduce((a, b) => a + b, 0);
const LAST_YEAR_TOTAL = 33_000;
const LAST_MONTH_TOTAL = 32_000;
// 本月此前各日累计（12 月 1 日至 11 日），与日均 ~3.3 万吨保持一致
const MONTH_BASE = 11 * 33_000;

const STS_SECONDS = 95;
const RTG_SECONDS = 80;
const DWELL_MS = 25 * MIN;
const SHIP_HOLD_MS = 12 * MIN;
const SHIP_SPEED_REF = 0.36;

const SHIP_NAMES = [
  '海洋先锋号', '东海之星', '舟山远洋号', '渔港明珠', '东海渔火号', '宁远号', '海鸥号', '蓝鲸号', '定海号', '普陀号',
  '岱山号', '嵊泗号', '海洋女神号', '东海晨曦号', '渔舟唱晚号', '沧海号', '海天一号', '远洋渔歌号', '东海长风号', '群岛之光',
  '海纳百川号', '东方渔都号', '舟山渔悦号', '东海鲲鹏号', '海韵号', '领航者号', '深蓝号', '东海云帆号', '渔港之星', '海平面号',
  '潮汐号', '信风号', '东海望潮号', '海陵号', '定锚号', '远帆号', '海角号', '渔火人家号', '东海听涛号', '启航号',
];

interface CargoSpec {
  content: string;
  category: string;
  temp: number;
  wMin: number;
  wMax: number;
}

const CARGO_T1: CargoSpec[] = [
  { content: '冷冻金枪鱼', category: '冷冻水产品', temp: -25, wMin: 18, wMax: 30 },
  { content: '冷冻带鱼', category: '冷冻水产品', temp: -25, wMin: 16, wMax: 28 },
  { content: '冷冻虾仁', category: '冷冻水产品', temp: -25, wMin: 14, wMax: 24 },
  { content: '冷冻黄鱼', category: '冷冻水产品', temp: -25, wMin: 15, wMax: 26 },
  { content: '冷藏鱿鱼', category: '冷冻水产品', temp: -22, wMin: 14, wMax: 24 },
  { content: '活鲜螃蟹', category: '活鲜水产品', temp: 10, wMin: 10, wMax: 18 },
  { content: '活鲜石斑鱼', category: '活鲜水产品', temp: 10, wMin: 10, wMax: 18 },
  { content: '渔获加工品', category: '加工渔获', temp: 4, wMin: 14, wMax: 26 },
  { content: '水产品饲料', category: '加工渔获', temp: 15, wMin: 16, wMax: 28 },
  { content: '冻品罐头', category: '冷链食品', temp: -18, wMin: 12, wMax: 24 },
  { content: '船舶配件', category: '工业物资', temp: 15, wMin: 12, wMax: 28 },
  { content: '海水淡化设备', category: '工业物资', temp: 15, wMin: 14, wMax: 28 },
  { content: '塑料颗粒', category: '工业物资', temp: 15, wMin: 16, wMax: 28 },
];

const CARGO_T3: CargoSpec[] = [
  { content: '冷冻金枪鱼', category: '冷冻水产品', temp: -25, wMin: 18, wMax: 30 },
  { content: '冷冻三文鱼', category: '冷冻水产品', temp: -25, wMin: 16, wMax: 28 },
  { content: '冷冻带鱼', category: '冷冻水产品', temp: -25, wMin: 16, wMax: 28 },
  { content: '冷冻虾仁', category: '冷冻水产品', temp: -25, wMin: 14, wMax: 24 },
  { content: '冷藏鱿鱼', category: '冷冻水产品', temp: -22, wMin: 14, wMax: 24 },
  { content: '活鲜石斑鱼', category: '活鲜水产品', temp: 10, wMin: 10, wMax: 18 },
  { content: '活鲜螃蟹', category: '活鲜水产品', temp: 10, wMin: 10, wMax: 18 },
  { content: '冻品礼盒', category: '冷链食品', temp: -18, wMin: 12, wMax: 22 },
];

const DESTINATIONS = ['上海港', '宁波舟山港', '青岛港', '广州港', '天津港', '厦门港', '深圳港', '连云港'];
export { DESTINATIONS };

const NOMINAL_CAPACITY: Record<TerminalId, number> = { T1: 4600, T2: 1260, T3: 1500 };

export const statusFactor = (s: DeviceStatus) => (s === 'normal' ? 1 : s === 'warn' ? 0.55 : 0);

function lerpAngle(a: number, b: number, t: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export const SHIP_STATUS_TEXT: Record<ShipStatus, string> = {
  inbound: '进港中',
  anchored: '锚泊待泊',
  berthed: '装卸作业中',
  departing_soon: '即将离港',
  outbound: '离港航行',
};

export class PortEngine {
  time = SIM_START;
  rng = mulberry32(20261212);
  ships: Ship[] = [];
  jobs: Job[] = [];
  devices: Device[] = [];
  faults: FaultEvent[] = [];
  logs: LogEntry[] = [];
  hourly: number[] = new Array(24).fill(0);
  predicted: number[] = new Array(24).fill(0);
  terminalHourly: Record<TerminalId, number[]> = { T1: new Array(24).fill(0), T2: new Array(24).fill(0), T3: new Array(24).fill(0) };
  terminalJobs: Record<TerminalId, number> = { T1: 0, T2: 0, T3: 0 };
  completions: { t: number; w: number; terminal: TerminalId }[] = [];
  jobDone: { t: number; terminal: TerminalId }[] = [];
  jobDurations: number[] = [];
  monthBase = MONTH_BASE;
  totalJobs = 0;
  berthShip: Record<string, string | null> = {};
  slots = new Set<string>();
  shipSeq = 0;
  jobSeq = 0;
  faultSeq = 0;
  logSeq = 0;
  nextSpawnAt = SIM_START + 10 * MIN;
  nextFaultAt = SIM_START + 18 * MIN;
  nextTransferAt = SIM_START + 6 * MIN;
  nextEnvAt = SIM_START;
  lastHour = 6;
  lastMilestone = 0;

  env: EnvState = { weather: '晴', windDir: '东北', windLevel: 4, seaState: 2, wave: 0.8, visibility: 12, temp: 16.5 };
  lastShipByTerminal: Record<TerminalId, { id: string; name: string } | null> = { T1: null, T2: null, T3: null };
  version = 0;

  constructor() {
    this.initDevices();
    this.initShips();
    for (let h = 0; h <= 6; h++) this.predicted[h] = 3400 * HOUR_SHAPE[h];
    this.log('info', '数字孪生系统启动，港口仿真开始运行');
  }

  // ------------------------------------------------------------------ 初始化
  private initDevices() {
    const mk = (id: string, name: string, type: DeviceType, terminalId: TerminalId, x: number, z: number): Device => ({
      id,
      name,
      type,
      terminalId,
      status: 'normal',
      x,
      y: GROUND_Y,
      z,
      jobId: null,
      faultId: null,
      cooldownUntil: 0,
      maintUntil: null,
      busyTime: 0,
      idleTime: 0,
    });
    for (const c of CRANES) {
      const d = mk(c.id, `${c.id} 岸桥`, '岸桥起重机', c.terminalId, c.x, -63.5);
      d.berthId = c.berthId;
      this.devices.push(d);
    }
    for (const r of RTGS) {
      const b = blockById(r.blockId);
      const d = mk(r.id, `${r.id} 场桥`, '场桥起重机', r.terminalId, b.cx, -94);
      d.blockId = r.blockId;
      this.devices.push(d);
    }
    for (const a of AGV_HOMES) {
      const d = mk(a.id, `${a.id} 自动运输车`, 'AGV自动运输车', a.terminalId, a.x, -74);
      d.agvState = 'idle';
      d.homeX = a.x;
      this.devices.push(d);
    }
    for (const u of BULK_UNLOADERS) {
      const d = mk(u.id, `${u.id} 卸船机`, '船舶装卸设备', 'T2', u.x, -64);
      d.berthId = u.berthId;
      this.devices.push(d);
    }
    for (const c of CONVEYORS) this.devices.push(mk(c.id, `${c.id} 输送线`, '港口输送设备', 'T2', c.x, c.z));
    for (const c of COLD_STORES) this.devices.push(mk(c.id, `${c.id} 冷库机组`, '冷链仓储设备', 'T3', c.x, c.z));
    // 计划维护中的设备
    this.setMaintenance('RTG-05', true, 5 * HOUR);
    this.setMaintenance('AGV-08', true, 3 * HOUR);
  }

  private initShips() {
    const berthed: [TerminalId, string][] = [
      ['T1', 'C1'], ['T1', 'C2'], ['T1', 'C3'],
      ['T2', 'B1'], ['T2', 'B2'],
      ['T3', 'F1'], ['T3', 'F2'],
    ];
    for (const [t, b] of berthed) {
      const s = this.makeShip(t, 'berthed');
      const berth = berthById(b)!;
      s.berthId = b;
      s.x = berth.cx;
      s.z = shipZAtBerth(s.beam);
      s.heading = 0;
      s.berthedAt = this.time - 40 * MIN;
      s.unloadRemaining *= 0.75;
      this.berthShip[b] = s.id;
    }
    const anchored: [TerminalId, number][] = [['T1', 0], ['T3', 1]];
    for (const [t, slot] of anchored) {
      const s = this.makeShip(t, 'anchored');
      s.slot = slot;
      s.x = ANCHORAGE_SLOTS[slot].x;
      s.z = ANCHORAGE_SLOTS[slot].z;
      s.heading = 0;
    }
    const s = this.makeShip('T2', 'inbound');
    s.slot = 2;
    s.route = anchorageRoute(ANCHORAGE_SLOTS[2]);
    s.x = s.route[0].x;
    s.z = s.route[0].z;
  }

  private makeShip(terminalId: TerminalId, status: ShipStatus): Ship {
    this.shipSeq++;
    const id = `ZS-${String(180 + this.shipSeq).padStart(4, '0')}`;
    const used = new Set(this.ships.map((s) => s.name));
    let name = SHIP_NAMES[(this.shipSeq * 7 + 3) % SHIP_NAMES.length];
    let guard = 0;
    while (used.has(name) && guard++ < SHIP_NAMES.length) {
      name = SHIP_NAMES[(this.shipSeq * 7 + 3 + guard) % SHIP_NAMES.length];
    }
    const r = this.rng;
    const type = terminalId === 'T1' ? '集装箱船' : terminalId === 'T2' ? '散货船' : '冷藏运输船';
    const capacity =
      terminalId === 'T1' ? 12000 + r() * 6000 : terminalId === 'T2' ? 16000 + r() * 8000 : 4500 + r() * 2500;
    const cargo = capacity * (0.55 + r() * 0.3);
    const ship: Ship = {
      id,
      name,
      type,
      terminalId,
      status,
      berthId: null,
      slot: -1,
      cargo: round1(cargo),
      capacity: Math.round(capacity),
      unloadRemaining: round1(cargo * (0.6 + r() * 0.3)),
      loadRemaining: terminalId === 'T2' ? 0 : round1(capacity * (0.15 + r() * 0.18)),
      x: 0,
      z: 0,
      heading: 0,
      route: [],
      routeIdx: 0,
      segDist: 0,
      speed: SHIP_SPEED_REF,
      length: terminalId === 'T1' ? 36 : terminalId === 'T2' ? 34 : 27,
      beam: terminalId === 'T3' ? 7 : 8,
      createdAt: this.time,
      berthedAt: 0,
      departAt: null,
      recent: [],
      accT: 0,
      accW: 0,
      seed: Math.floor(r() * 1e6),
    };
    this.ships.push(ship);
    this.lastShipByTerminal[terminalId] = { id: ship.id, name: ship.name };
    this.version++;
    return ship;
  }

  // ------------------------------------------------------------------ 主循环
  step(dt: number) {
    if (dt <= 0) return;
    this.time += dt * 1000;
    this.updateEnv();
    this.updateHourBoundary();
    this.updateShips(dt);
    this.updateJobs(dt);
    this.updateAGVs(dt);
    this.updateFaults();
    this.maybeSpawnFault();
    this.maybeSpawnTransfer();
  }

  warmUp(hours: number) {
    const dt = 5;
    const n = Math.round((hours * 3600) / dt);
    for (let i = 0; i < n; i++) this.step(dt);
  }

  private updateEnv() {
    if (this.time < this.nextEnvAt) return;
    this.nextEnvAt = this.time + 20 * MIN;
    const r = this.rng;
    const weathers = ['晴', '晴', '多云', '多云', '阴', '小雨'];
    this.env.weather = weathers[Math.floor(r() * weathers.length)];
    const dirs = ['东北', '东北偏东', '东', '东南', '北', '西北'];
    this.env.windDir = dirs[Math.floor(r() * dirs.length)];
    this.env.windLevel = clamp(this.env.windLevel + Math.round(r() * 2 - 1), 3, 6);
    this.env.seaState = clamp(Math.round(this.env.windLevel / 2), 1, 3);
    this.env.wave = round1(0.4 + this.env.windLevel * 0.18 + r() * 0.2);
    this.env.visibility = round1(9 + r() * 6);
    this.env.temp = round1(14 + r() * 5);
  }

  private updateHourBoundary() {
    const h = new Date(this.time).getHours();
    if (h === this.lastHour) return;
    const prev = this.lastHour;
    const base = this.hourly[prev] || 3000;
    if (h < prev) {
      // 跨日结算：昨日吞吐量并入本月累计，今日数据清零
      const total = this.hourly.reduce((a, b) => a + b, 0);
      this.monthBase += total;
      this.hourly = new Array(24).fill(0);
      this.terminalHourly = { T1: new Array(24).fill(0), T2: new Array(24).fill(0), T3: new Array(24).fill(0) };
      this.lastMilestone = 0;
      this.totalJobs = 0;
      this.terminalJobs = {T1:0,T2:0,T3:0};
      this.predicted = new Array(24).fill(0);
      this.log('success', `跨日结算完成：昨日累计吞吐量 ${Math.round(total).toLocaleString()} 吨`);
      this.lastHour = h;
      return;
    }
    for (let hh = prev + 1; hh <= h; hh++) {
      this.predicted[hh % 24] = round1((base * HOUR_SHAPE[hh % 24]) / HOUR_SHAPE[prev] * (0.97 + this.rng() * 0.06));
    }
    this.lastHour = h;
  }

  // ------------------------------------------------------------------ 船舶
  private updateShips(dt: number) {
    const remove: string[] = [];
    for (const s of this.ships) {
      if (s.status === 'inbound') {
        if (this.advance(s, dt)) {
          if (s.berthId) this.onBerth(s);
          else {
            s.status = 'anchored';
            this.log('info', `${s.name} 抵达锚地，等待泊位`, 'ship', s.id);
          }
        }
      } else if (s.status === 'berthed') {
        this.updateBerthed(s, dt);
      } else if (s.status === 'departing_soon') {
        if (this.time >= (s.departAt ?? 0)) {
          const berth = berthById(s.berthId!)!;
          s.status = 'outbound';
          s.route = outboundRoute(berth.cx, s.z);
          s.routeIdx = 0;
          s.segDist = 0;
          this.berthShip[berth.id] = null;
          this.log('info', `${s.name} 离开 ${berth.name}，驶离港口`, 'ship', s.id);
        }
      } else if (s.status === 'outbound') {
        if (this.advance(s, dt)) remove.push(s.id);
      }
    }
    if (remove.length) {
      for (const id of remove) {
        const s = this.ships.find((x) => x.id === id);
        if (s) this.log('success', `${s.name} 已离港，本航次作业完成`, 'ship', s.id);
      }
      this.ships = this.ships.filter((s) => !remove.includes(s.id));
      this.version++;
    }
    this.assignBerths();
    this.spawnShips();
  }

  private advance(s: Ship, dt: number): boolean {
    let remain = s.speed * dt;
    while (remain > 0) {
      if (s.routeIdx >= s.route.length - 1) return true;
      const a = s.route[s.routeIdx];
      const b = s.route[s.routeIdx + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const left = len - s.segDist;
      if (remain < left) {
        s.segDist += remain;
        remain = 0;
      } else {
        remain -= left;
        s.routeIdx++;
        s.segDist = 0;
      }
    }
    if (s.routeIdx >= s.route.length - 1) {
      const last = s.route[s.route.length - 1];
      s.x = last.x;
      s.z = last.z;
      return true;
    }
    const a = s.route[s.routeIdx];
    const b = s.route[s.routeIdx + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const t = s.segDist / len;
    s.x = a.x + (b.x - a.x) * t;
    s.z = a.z + (b.z - a.z) * t;
    const target = Math.atan2(-(b.z - a.z), b.x - a.x);
    s.heading = lerpAngle(s.heading, target, Math.min(1, dt * 0.9));
    return false;
  }

  private onBerth(s: Ship) {
    s.status = 'berthed';
    s.berthedAt = this.time;
    s.heading = 0;
    const berth = berthById(s.berthId!)!;
    this.berthShip[berth.id] = s.id;
    const pending = Math.round(s.unloadRemaining + s.loadRemaining);
    this.log('success', `${s.name} 靠泊 ${berth.name}，待处理货物 ${pending.toLocaleString()} 吨`, 'ship', s.id);
  }

  private updateBerthed(s: Ship, dt: number) {
    if (s.terminalId === 'T2') {
      let rate = 0;
      for (const u of BULK_UNLOADERS) {
        if (u.berthId !== s.berthId) continue;
        const d = this.deviceById(u.id)!;
        if (s.unloadRemaining > 0.5) {
          d.jobId = s.id;
          rate += RATED.unloaderTph * statusFactor(d.status);
        } else d.jobId = null;
      }
      const cv1 = this.deviceById('CV-01')!;
      const cv2 = this.deviceById('CV-02')!;
      const cv3 = this.deviceById('CV-03')!;
      cv1.jobId = s.berthId === 'B1' && s.unloadRemaining > 0.5 ? s.id : null;
      cv2.jobId = s.berthId === 'B2' && s.unloadRemaining > 0.5 ? s.id : null;
      cv3.jobId = rate > 0 ? s.id : null;
      const tons = Math.min((rate * dt) / 3600, s.unloadRemaining);
      if (tons > 0) {
        s.unloadRemaining -= tons;
        s.cargo = Math.max(0, s.cargo - tons);
        this.addThroughput(tons, 'T2');
        s.accW += tons;
      }
      s.accT += dt;
      if (s.accT >= 60) {
        if (s.accW > 0) s.recent.push({ t: this.time, w: s.accW });
        s.accT = 0;
        s.accW = 0;
      }
    } else {
      this.createJobsForShip(s);
    }
    // 冷链设备占用：3号码头有冷藏箱作业时视为运行
    if (s.terminalId === 'T3') {
      const active = this.jobs.some((j) => !j.done && j.terminalId === 'T3');
      for (const c of COLD_STORES) this.deviceById(c.id)!.jobId = active ? s.id : null;
    }
    if (s.unloadRemaining <= 0.5 && s.loadRemaining <= 0.5 && !this.jobs.some((j) => !j.done && j.shipId === s.id)) {
      s.unloadRemaining = 0;
      s.loadRemaining = 0;
      s.status = 'departing_soon';
      s.departAt = this.time + SHIP_HOLD_MS;
      this.log('success', `${s.name} 装卸作业完成，预计 ${fmtTime(s.departAt)} 离港`, 'ship', s.id);
    }
  }

  private assignBerths() {
    for (const b of BERTHS) {
      if (this.berthShip[b.id]) continue;
      const cand = this.ships
        .filter((s) => s.status === 'anchored' && s.terminalId === b.terminalId)
        .sort((x, y) => x.createdAt - y.createdAt)[0];
      if (!cand) continue;
      cand.berthId = b.id;
      this.berthShip[b.id] = cand.id;
      const slot = ANCHORAGE_SLOTS[cand.slot];
      cand.route = anchorageToBerth(slot, b.cx, shipZAtBerth(cand.beam));
      cand.routeIdx = 0;
      cand.segDist = 0;
      cand.status = 'inbound';
      this.log('info', `${cand.name} 离锚，驶向 ${b.name}`, 'ship', cand.id);
    }
  }

  private spawnShips() {
    if (this.time < this.nextSpawnAt) return;
    this.nextSpawnAt = this.time + 22 * MIN;
    const pending = this.ships.filter((s) => s.status === 'inbound' || s.status === 'anchored').length;
    if (pending >= 3) return;
    const used = new Set(this.ships.map((s) => s.slot));
    const free = ANCHORAGE_SLOTS.map((_, i) => i).filter((i) => !used.has(i));
    if (!free.length) return;
    const counts: Record<TerminalId, number> = { T1: 0, T2: 0, T3: 0 };
    for (const s of this.ships) counts[s.terminalId]++;
    const t = (Object.keys(counts) as TerminalId[]).sort((a, b) => counts[a] - counts[b])[0];
    const s = this.makeShip(t, 'inbound');
    s.slot = free[0];
    s.route = anchorageRoute(ANCHORAGE_SLOTS[s.slot]);
    s.x = s.route[0].x;
    s.z = s.route[0].z;
    this.log('info', `${s.name} 进港，驶向锚地待泊`, 'ship', s.id);
  }

  shipEta(s: Ship): string {
    if (s.status === 'berthed' || s.status === 'departing_soon') return '已靠泊';
    if (s.status === 'anchored') return '待泊';
    if (s.status === 'outbound') return '已离港';
    let remain = 0;
    for (let i = s.routeIdx; i < s.route.length - 1; i++) {
      const a = s.route[i];
      const b = s.route[i + 1];
      remain += Math.hypot(b.x - a.x, b.z - a.z);
    }
    remain -= s.segDist;
    const eta = this.time + (remain / s.speed) * 1000;
    return fmtTime(eta);
  }

  // ------------------------------------------------------------------ 集装箱作业
  private allocSlot(terminalId: TerminalId, exclude?: string): { block: string; idx: number; x: number; z: number } | null {
    const blocks = BLOCKS.filter((b) => b.terminalId === terminalId);
    const order = blocks.map((b) => ({ b, k: this.rng() })).sort((x, y) => x.k - y.k);
    for (const { b } of order) {
      for (let i = 0; i < b.slots.length; i++) {
        const key = `${b.id}:${i}`;
        if (this.slots.has(key) || key === exclude) continue;
        this.slots.add(key);
        return { block: b.id, idx: i, x: b.slots[i].x, z: b.slots[i].z };
      }
    }
    return null;
  }

  private pickCargo(terminalId: TerminalId): CargoSpec {
    const list = terminalId === 'T3' ? CARGO_T3 : CARGO_T1;
    // 保证场景中始终存在冷冻金枪鱼在途箱，便于演示与问答验证
    if (terminalId !== 'T2') {
      const cnt = this.jobs.filter((j) => !j.done && j.content === '冷冻金枪鱼').length;
      if (cnt < 2) return list[0];
    }
    return list[Math.floor(this.rng() * list.length)];
  }

  private createJobsForShip(s: Ship) {
    const cranes = CRANES.filter((c) => c.berthId === s.berthId);
    const maxConc = cranes.length * 2;
    let active = 0;
    for (const j of this.jobs) if (!j.done && j.shipId === s.id) active++;
    let guard = 0;
    while (active < maxConc && guard++ < 3) {
      const canUnload = s.unloadRemaining > 1;
      const canLoad = s.loadRemaining > 1;
      if (!canUnload && !canLoad) break;
      const dir: JobDirection = canUnload && (!canLoad || this.rng() < 0.6) ? 'unload' : 'load';
      if (dir === 'unload') {
        const crane = cranes.find((c) => this.deviceUsable(c.id));
        if (!crane) break;
        const slot = this.allocSlot(s.terminalId);
        if (!slot) break;
        this.makeJob(s, 'unload', crane.id, slot);
      } else {
        const blocks = BLOCKS.filter((b) => b.terminalId === s.terminalId && this.deviceUsable(`RTG-${blockRtgIndex(b.id)}`));
        if (!blocks.length) break;
        const b = blocks[Math.floor(this.rng() * blocks.length)];
        const idx = b.slots.findIndex((_, i) => !this.slots.has(`${b.id}:${i}`));
        if (idx < 0) break;
        this.slots.add(`${b.id}:${idx}`);
        this.makeJob(s, 'load', null, { block: b.id, idx, x: b.slots[idx].x, z: b.slots[idx].z });
      }
      active++;
    }
  }

  private deviceUsable(id: string): boolean {
    const d = this.deviceById(id);
    if (!d) return false;
    return d.jobId === null && (d.status === 'normal' || d.status === 'warn') && this.time >= d.cooldownUntil;
  }

  private makeJob(s: Ship, dir: JobDirection, craneId: string | null, slot: { block: string; idx: number; x: number; z: number }) {
    this.jobSeq++;
    const cargo = this.pickCargo(s.terminalId);
    const weight = round1(cargo.wMin + this.rng() * (cargo.wMax - cargo.wMin));
    const steps = dir === 'unload' ? (['sts', 'agv', 'rtg'] as const) : (['rtg', 'agv', 'sts'] as const);
    const craneX = craneId ? CRANES.find((c) => c.id === craneId)!.x : 0;
    const job: Job = {
      id: `ZSP-${String(20000 + this.jobSeq).padStart(5, '0')}`,
      shipId: s.id,
      shipName: s.name,
      terminalId: s.terminalId,
      berthId: s.berthId!,
      content: cargo.content,
      category: cargo.category,
      weight,
      destination: DESTINATIONS[Math.floor(this.rng() * DESTINATIONS.length)],
      direction: dir,
      steps: [...steps],
      step: 0,
      p: 0,
      rate: 0,
      waiting: null,
      resId: null,
      craneId,
      blockId: slot.block,
      dstBlockId: null,
      agvId: null,
      slotKey: `${slot.block}:${slot.idx}`,
      dstSlotKey: null,
      slotX: slot.x,
      slotZ: slot.z,
      slotY: GROUND_Y + 1.3,
      dstSlotX: 0,
      dstSlotZ: 0,
      dstSlotY: 0,
      craneX,
      shipZ: s.z,
      agvPts: [],
      agvLen: 1,
      x: 0,
      y: 0,
      z: 0,
      createdAt: this.time,
      stepStartAt: this.time,
      done: false,
      doneAt: 0,
      temp: cargo.temp,
      seed: Math.floor(this.rng() * 1e6),
    };
    if (dir === 'unload') {
      s.unloadRemaining = Math.max(0, s.unloadRemaining - weight);
      const d = this.deviceById(craneId!)!;
      d.jobId = job.id;
      job.resId = craneId;
    } else {
      s.loadRemaining = Math.max(0, s.loadRemaining - weight);
    }
    this.jobs.push(job);
    this.placeJob(job);
    this.version++;
  }

  private maybeSpawnTransfer() {
    if (this.time < this.nextTransferAt) return;
    this.nextTransferAt = this.time + 9 * MIN;
    const t: TerminalId = this.rng() < 0.7 ? 'T1' : 'T3';
    const blocks = BLOCKS.filter((b) => b.terminalId === t && this.deviceUsable(`RTG-${blockRtgIndex(b.id)}`));
    if (blocks.length < 1) return;
    const src = this.allocSlot(t);
    if (!src) return;
    const dst = this.allocSlot(t, src.block + ':' + src.idx);
    if (!dst || dst.block === src.block) {
      this.slots.delete(`${src.block}:${src.idx}`);
      if (dst) this.slots.delete(`${dst.block}:${dst.idx}`);
      return;
    }
    const last = this.lastShipByTerminal[t];
    const cargo = this.pickCargo(t);
    this.jobSeq++;
    const weight = round1(cargo.wMin + this.rng() * (cargo.wMax - cargo.wMin));
    const job: Job = {
      id: `ZSP-${String(20000 + this.jobSeq).padStart(5, '0')}`,
      shipId: last?.id ?? '—',
      shipName: last?.name ?? '库存箱',
      terminalId: t,
      berthId: '—',
      content: cargo.content,
      category: cargo.category,
      weight,
      destination: DESTINATIONS[Math.floor(this.rng() * DESTINATIONS.length)],
      direction: 'transfer',
      steps: ['rtg', 'agv', 'rtg'],
      step: 0,
      p: 0,
      rate: 0,
      waiting: null,
      resId: null,
      craneId: null,
      blockId: src.block,
      dstBlockId: dst.block,
      agvId: null,
      slotKey: `${src.block}:${src.idx}`,
      dstSlotKey: `${dst.block}:${dst.idx}`,
      slotX: src.x,
      slotZ: src.z,
      slotY: GROUND_Y + 1.3,
      dstSlotX: dst.x,
      dstSlotZ: dst.z,
      dstSlotY: GROUND_Y + 1.3,
      craneX: 0,
      shipZ: 0,
      agvPts: [],
      agvLen: 1,
      x: 0,
      y: 0,
      z: 0,
      createdAt: this.time,
      stepStartAt: this.time,
      done: false,
      doneAt: 0,
      temp: cargo.temp,
      seed: Math.floor(this.rng() * 1e6),
    };
    this.jobs.push(job);
    this.placeJob(job);
    this.version++;
  }

  private geom(job: Job, idx: number) {
    const kind = job.steps[idx];
    const stackY = GROUND_Y + 1.3;
    const agvY = GROUND_Y + 2.3;
    const shipY = 4.3;
    if (kind === 'sts') {
      return job.direction === 'unload'
        ? { sx: job.craneX, sy: shipY, sz: job.shipZ, ex: job.craneX, ey: agvY, ez: APRON_Z, lift: 4.5 }
        : { sx: job.craneX, sy: agvY, sz: APRON_Z, ex: job.craneX, ey: shipY, ez: job.shipZ, lift: 4.5 };
    }
    if (kind === 'rtg') {
      const isDst = job.direction === 'transfer' && idx === 2;
      const X = isDst ? job.dstSlotX : job.slotX;
      const Z = isDst ? job.dstSlotZ : job.slotZ;
      const toStack = job.direction === 'unload' || isDst;
      return toStack
        ? { sx: X, sy: agvY, sz: HANDOFF_Z, ex: X, ey: stackY, ez: Z, lift: 5 }
        : { sx: X, sy: stackY, sz: Z, ex: X, ey: agvY, ez: HANDOFF_Z, lift: 5 };
    }
    return null;
  }

  private placeJob(job: Job) {
    const kind = job.steps[job.step];
    if (kind === 'agv') {
      const pts = job.agvPts;
      if (pts.length < 2) return;
      let d = job.p * job.agvLen;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        if (d <= len || i === pts.length - 2) {
          const t = clamp(d / len, 0, 1);
          job.x = a.x + (b.x - a.x) * t;
          job.z = a.z + (b.z - a.z) * t;
          job.y = GROUND_Y + 2.3;
          return;
        }
        d -= len;
      }
      return;
    }
    const g = this.geom(job, job.step)!;
    job.x = g.sx + (g.ex - g.sx) * job.p;
    job.z = g.sz + (g.ez - g.sz) * job.p;
    job.y = g.sy + (g.ey - g.sy) * job.p + g.lift * Math.sin(Math.PI * job.p);
  }

  private buildAgvPts(job: Job) {
    let pts: Pt[];
    if (job.direction === 'unload') {
      pts = [
        { x: job.craneX, z: APRON_Z },
        { x: job.craneX, z: ROAD_Z },
        { x: job.slotX, z: ROAD_Z },
        { x: job.slotX, z: HANDOFF_Z },
      ];
    } else if (job.direction === 'load') {
      pts = [
        { x: job.slotX, z: HANDOFF_Z },
        { x: job.slotX, z: ROAD_Z },
        { x: job.craneX, z: ROAD_Z },
        { x: job.craneX, z: APRON_Z },
      ];
    } else {
      pts = [
        { x: job.slotX, z: HANDOFF_Z },
        { x: job.slotX, z: ROAD_Z },
        { x: job.dstSlotX, z: ROAD_Z },
        { x: job.dstSlotX, z: HANDOFF_Z },
      ];
    }
    let len = 0;
    for (let i = 0; i < pts.length - 1; i++) len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
    job.agvPts = pts;
    job.agvLen = len;
  }

  private claimAGV(job: Job): Device | null {
    const cands = this.devices.filter(
      (d) => d.type === 'AGV自动运输车' && d.terminalId === job.terminalId && d.agvState === 'idle' && (d.status === 'normal' || d.status === 'warn'),
    );
    if (!cands.length) return null;
    const agv = cands[Math.floor(this.rng() * cands.length)];
    const target: Pt =
      job.direction === 'unload' ? { x: job.craneX, z: APRON_Z } : { x: job.slotX, z: HANDOFF_Z };
    agv.agvState = 'approach';
    agv.jobId = job.id;
    agv.path = [
      { x: agv.x, z: agv.z },
      { x: agv.x, z: ROAD_Z },
      { x: target.x, z: ROAD_Z },
      target,
    ];
    agv.pathIdx = 0;
    agv.pathDist = 0;
    return agv;
  }

  private updateAGVs(dt: number) {
    for (const d of this.devices) {
      if (d.type !== 'AGV自动运输车') continue;
      const f = statusFactor(d.status);
      if (d.agvState === 'approach' || d.agvState === 'return') {
        if (f === 0 || !d.path) continue;
        let remain = RATED.agvSpeed * dt * f;
        while (remain > 0) {
          if ((d.pathIdx ?? 0) >= d.path.length - 1) break;
          const a = d.path[d.pathIdx!];
          const b = d.path[d.pathIdx! + 1];
          const len = Math.hypot(b.x - a.x, b.z - a.z) || 0.001;
          const left = len - (d.pathDist ?? 0);
          if (remain < left) {
            d.pathDist = (d.pathDist ?? 0) + remain;
            remain = 0;
          } else {
            remain -= left;
            d.pathIdx = d.pathIdx! + 1;
            d.pathDist = 0;
          }
        }
        if ((d.pathIdx ?? 0) >= d.path.length - 1) {
          const last = d.path[d.path.length - 1];
          d.x = last.x;
          d.z = last.z;
          if (d.agvState === 'approach') d.agvState = 'ready';
          else {
            d.agvState = 'idle';
            d.jobId = null;
          }
        } else {
          const a = d.path[d.pathIdx!];
          const b = d.path[d.pathIdx! + 1];
          const len = Math.hypot(b.x - a.x, b.z - a.z) || 0.001;
          const t = (d.pathDist ?? 0) / len;
          d.x = a.x + (b.x - a.x) * t;
          d.z = a.z + (b.z - a.z) * t;
        }
      }
    }
  }

  private releaseDevice(d: Device) {
    d.jobId = null;
    d.cooldownUntil = this.time + 6000;
  }

  private updateJobs(dt: number) {
    let removed = false;
    for (const job of this.jobs) {
      if (job.done) {
        if (job.direction !== 'load' && this.time - job.doneAt > DWELL_MS) {
          this.slots.delete(job.direction === 'transfer' ? job.dstSlotKey! : job.slotKey);
          (job as Job & { _remove?: boolean })._remove = true;
          removed = true;
        }
        continue;
      }
      const kind = job.steps[job.step];
      // 获取当前步骤资源
      if (!job.resId) {
        if (kind === 'agv') {
          let agv = job.agvId ? this.deviceById(job.agvId) ?? null : null;
          if (agv && agv.agvState === 'idle') {
            agv = null;
            job.agvId = null;
          }
          if (!agv || agv.agvState !== 'ready') {
            if (!job.agvId) {
              const a = this.claimAGV(job);
              if (a) job.agvId = a.id;
            }
            job.rate = 0;
            job.waiting = job.agvId ? '等待 AGV 到位' : '等待 AGV 调度';
            continue;
          }
          job.resId = agv.id;
          agv.agvState = 'carry';
          this.buildAgvPts(job);
        } else {
          const dev = this.claimStepDevice(job, kind);
          if (!dev) {
            job.rate = 0;
            job.waiting = kind === 'sts' ? '等待岸桥' : '等待场桥';
            continue;
          }
          job.resId = dev.id;
          dev.jobId = job.id;
          job.stepStartAt = this.time;
        }
        job.waiting = null;
      }
      const dev = this.deviceById(job.resId)!;
      const f = statusFactor(dev.status);
      job.rate = f;
      if (f === 0) {
        job.waiting = `${dev.id} 故障，作业中断`;
      } else {
        if (f < 1) job.waiting = `${dev.id} 异常，作业降速`;
        else job.waiting = null;
        if (kind === 'agv') job.p = Math.min(1, job.p + (dt * RATED.agvSpeed * f) / job.agvLen);
        else job.p = Math.min(1, job.p + (dt / (kind === 'sts' ? STS_SECONDS : RTG_SECONDS)) * f);
        this.placeJob(job);
        // 预调度 AGV
        if (job.steps[job.step + 1] === 'agv' && job.p > 0.25) {
          const cur = job.agvId ? this.deviceById(job.agvId) : null;
          if (cur && cur.agvState === 'idle') job.agvId = null;
          if (!job.agvId) {
            const a = this.claimAGV(job);
            if (a) job.agvId = a.id;
          }
        }
      }
      if (job.p >= 1) {
        if (kind === 'agv') {
          dev.agvState = 'return';
          dev.jobId = null;
          dev.path = [
            { x: dev.x, z: dev.z },
            { x: dev.x, z: ROAD_Z },
            { x: dev.homeX!, z: ROAD_Z },
            { x: dev.homeX!, z: -74 },
          ];
          dev.pathIdx = 0;
          dev.pathDist = 0;
        } else {
          this.releaseDevice(dev);
        }
        job.resId = null;
        job.step++;
        job.p = 0;
        job.stepStartAt = this.time;
        if (job.step >= job.steps.length) this.finishJob(job);
      }
    }
    if (removed) {
      this.jobs = this.jobs.filter((j) => !(j as Job & { _remove?: boolean })._remove);
      this.version++;
    }
  }

  private claimStepDevice(job: Job, kind: 'sts' | 'rtg' | 'agv'): Device | null {
    if (kind === 'sts') {
      const cands = CRANES.filter((c) => c.berthId === job.berthId && this.deviceUsable(c.id));
      if (!cands.length) return null;
      const c = cands[0];
      job.craneX = c.x;
      job.craneId = c.id;
      job.shipZ = shipZAtBerth(8) - (job.terminalId === 'T3' ? 0.5 : 0);
      return this.deviceById(c.id)!;
    }
    const blockId = job.direction === 'transfer' && job.step === 2 ? job.dstBlockId! : job.blockId;
    const rtg = RTGS.find((r) => r.blockId === blockId);
    if (!rtg || !this.deviceUsable(rtg.id)) return null;
    return this.deviceById(rtg.id)!;
  }

  private finishJob(job: Job) {
    job.done = true;
    job.doneAt = this.time;
    job.rate = 0;
    job.waiting = null;
    const ship = this.ships.find((s) => s.id === job.shipId);
    if (job.direction === 'transfer') {
      this.slots.delete(job.slotKey);
    } else {
      this.addThroughput(job.weight, job.terminalId);
      this.terminalJobs[job.terminalId]++;
      if (ship) {
        ship.cargo = Math.max(0, ship.cargo + (job.direction === 'load' ? job.weight : -job.weight));
        ship.recent.push({ t: this.time, w: job.weight });
      }
      if (job.direction === 'load') this.slots.delete(job.slotKey);
    }
    this.jobDurations.push((this.time - job.createdAt) / MIN);
    if (this.jobDurations.length > 60) this.jobDurations.shift();
    this.jobDone.push({ t: this.time, terminal: job.terminalId });
    this.totalJobs++;
    const g = this.geom(job, job.steps.length - 1)!;
    job.x = g.ex;
    job.y = g.ey;
    job.z = g.ez;
    this.version++;
  }

  private addThroughput(w: number, terminal: TerminalId) {
    const h = new Date(this.time).getHours();
    this.hourly[h] += w;
    this.terminalHourly[terminal][h] += w;
    this.completions.push({ t: this.time, w, terminal });
    const cum = this.hourly.reduce((a, b) => a + b, 0);
    const ms = Math.floor(cum / 5000);
    if (ms > this.lastMilestone) {
      this.lastMilestone = ms;
      this.log('success', `今日累计吞吐量突破 ${(ms * 5000).toLocaleString()} 吨`);
    }
  }

  // ------------------------------------------------------------------ 故障
  private maybeSpawnFault() {
    if (this.time < this.nextFaultAt) return;
    const active = this.faults.filter((f) => f.status !== '已恢复').length;
    if (active >= 3) {
      this.nextFaultAt = this.time + 6 * MIN;
      return;
    }
    this.nextFaultAt = this.time + (16 + this.rng() * 18) * MIN;
    this.triggerFault();
  }

  triggerFault(deviceId?: string): FaultEvent | null {
    const cands = deviceId
      ? this.devices.filter((d) => d.id === deviceId)
      : this.devices.filter((d) => d.status === 'normal' && d.maintUntil === null);
    if (!cands.length) return null;
    const dev = cands[Math.floor(this.rng() * cands.length)];
    const specs = FAULT_CATALOG.filter((f) => f.deviceType === dev.type);
    const spec: FaultSpec = specs[Math.floor(this.rng() * specs.length)];
    return this.raiseFault(dev, spec);
  }

  private raiseFault(dev: Device, spec: FaultSpec): FaultEvent {
    this.faultSeq++;
    const f: FaultEvent = {
      id: `FLT-${String(1000 + this.faultSeq)}`,
      deviceId: dev.id,
      deviceName: dev.name,
      deviceType: dev.type,
      terminalId: dev.terminalId,
      faultType: spec.faultType,
      level: spec.level,
      measure: spec.measure,
      recoverMinutes: spec.recoverMinutes,
      occurredAt: this.time,
      status: '待处理',
      handledAt: null,
      recoverAt: this.time + spec.recoverMinutes * MIN,
      recoveredAt: null,
    };
    dev.status = spec.level === '严重' ? 'fault' : 'warn';
    dev.faultId = f.id;
    this.faults.unshift(f);
    if (this.faults.length > 40) this.faults.pop();
    this.log(spec.level === '严重' ? 'fault' : 'warn', `${dev.name} ${spec.faultType}（${spec.level}），预计恢复 ${fmtTime(f.recoverAt)}`, 'device', dev.id);
    return f;
  }

  dispatchFault(id: string): boolean {
    const f = this.faults.find((x) => x.id === id);
    if (!f || f.status !== '待处理') return false;
    f.status = '维修中';
    f.handledAt = this.time;
    f.recoverAt = this.time + Math.max(4 * MIN, (f.recoverAt - this.time) * 0.55);
    this.log('info', `已派单处理 ${f.deviceName} ${f.faultType}，预计恢复时间提前至 ${fmtTime(f.recoverAt)}`, 'fault', f.id);
    return true;
  }

  resolveFault(id: string): boolean {
    const f = this.faults.find((x) => x.id === id);
    if (!f || f.status === '已恢复') return false;
    this.recover(f);
    return true;
  }

  private recover(f: FaultEvent) {
    f.status = '已恢复';
    f.recoveredAt = this.time;
    const dev = this.deviceById(f.deviceId);
    if (dev && dev.faultId === f.id) {
      dev.status = 'normal';
      dev.faultId = null;
    }
    this.log('success', `${f.deviceName} ${f.faultType} 已修复，恢复运行`, 'device', f.deviceId);
  }

  setMaintenance(id: string, on: boolean, hours = 4): boolean {
    const d = this.deviceById(id);
    if (!d) return false;
    if (on) {
      if (d.faultId) return false;
      d.status = 'maintenance';
      d.maintUntil = this.time + hours * HOUR;
      d.jobId = null;
      if (d.type === 'AGV自动运输车') d.agvState = 'idle';
      this.log('info', `${d.name} 转入计划维护`, 'device', d.id);
    } else {
      if (d.status !== 'maintenance') return false;
      d.status = 'normal';
      d.maintUntil = null;
      this.log('success', `${d.name} 维护完成，恢复运行`, 'device', d.id);
    }
    return true;
  }

  private updateFaults() {
    for (const f of this.faults) {
      if (f.status === '已恢复') continue;
      if (f.status === '待处理' && this.time - f.occurredAt > 2 * MIN) {
        f.status = '维修中';
        f.handledAt = this.time;
      }
      if (this.time >= f.recoverAt) this.recover(f);
    }
    for (const d of this.devices) {
      if (d.status === 'maintenance' && d.maintUntil !== null && this.time >= d.maintUntil) {
        d.status = 'normal';
        d.maintUntil = null;
        this.log('success', `${d.name} 计划维护完成，恢复运行`, 'device', d.id);
      }
    }
  }

  // ------------------------------------------------------------------ 工具
  deviceById(id: string) {
    return this.devices.find((d) => d.id === id);
  }

  shipById(id: string) {
    return this.ships.find((s) => s.id === id);
  }

  jobById(id: string) {
    return this.jobs.find((j) => j.id === id);
  }

  faultById(id: string) {
    return this.faults.find((f) => f.id === id);
  }

  log(level: LogEntry['level'], text: string, refKind?: LogEntry['refKind'], refId?: string) {
    this.logSeq++;
    this.logs.unshift({ id: `LOG-${this.logSeq}`, time: this.time, level, text, refKind, refId });
    if (this.logs.length > 80) this.logs.pop();
  }

  jobStatusText(job: Job): string {
    if (job.done) return job.direction === 'load' ? '已装船' : '已入库';
    const kind = job.steps[job.step];
    if (job.waiting && job.rate === 0) return job.waiting;
    if (kind === 'sts') return job.direction === 'unload' ? '正在卸船' : '正在装船';
    if (kind === 'agv') return 'AGV 运输中';
    return job.direction === 'unload' ? '正在入库' : job.direction === 'load' ? '正在出库' : '堆场转运中';
  }

  jobLocation(job: Job): string {
    const t = terminalById(job.terminalId).short;
    const kind = job.steps[Math.min(job.step, job.steps.length - 1)];
    if (job.done) return `${t}堆场区`;
    if (kind === 'sts') return `${t}岸桥作业区`;
    if (kind === 'agv') return `${t}转运通道`;
    return `${t}堆场区`;
  }

  jobEtaMinutes(job: Job): number {
    if (job.done) return 0;
    const kind = job.steps[job.step];
    const remain = (1 - job.p) * (kind === 'agv' ? job.agvLen / RATED.agvSpeed : kind === 'sts' ? STS_SECONDS : RTG_SECONDS);
    let total = remain / 60;
    for (let i = job.step + 1; i < job.steps.length; i++) {
      const k = job.steps[i];
      total += (k === 'agv' ? 45 : k === 'sts' ? STS_SECONDS : RTG_SECONDS) / 60;
    }
    return Math.max(1, Math.round(total));
  }

  shipLoadRate(s: Ship): number {
    const win = this.time - 30 * MIN;
    let w = 0;
    for (const r of s.recent) if (r.t >= win) w += r.w;
    return Math.round(w * 2);
  }

  // ------------------------------------------------------------------ 指标
  metrics(): Metrics {
    const d = new Date(this.time);
    const hour = d.getHours();
    const minute = d.getMinutes();
    const todayCum = this.hourly.reduce((a, b) => a + b, 0);
    const win30 = this.time - 30 * MIN;
    const win60 = this.time - 60 * MIN;
    let recent = 0;
    const termRecent: Record<TerminalId, number> = { T1: 0, T2: 0, T3: 0 };
    for (const c of this.completions) {
      if (c.t >= win30) recent += c.w;
      if (c.t >= win60) termRecent[c.terminal] += c.w;
    }
    if (this.completions.length && this.completions[0].t < this.time - 3 * HOUR) {
      this.completions = this.completions.filter((c) => c.t >= this.time - 3 * HOUR);
    }
    if (this.jobDone.length && this.jobDone[0].t < this.time - 3 * HOUR) {
      this.jobDone = this.jobDone.filter((c) => c.t >= this.time - 3 * HOUR);
    }
    const realtimeRate = Math.round(recent * 2);
    const prevHourRate = hour > 0 && this.hourly[hour - 1] > 0 ? this.hourly[hour - 1] : realtimeRate;
    const base = Math.max(200, 0.6 * realtimeRate + 0.4 * prevHourRate);
    const noise = (h: number) => 0.95 + 0.1 * (((h * 7919 + 13) % 17) / 17);

    const forecast6h: { hour: number; value: number }[] = [];
    const predicted = this.predicted.slice();
    for (let i = 1; i <= 6; i++) {
      const h = (hour + i) % 24;
      const v = Math.round((base * HOUR_SHAPE[h] * noise(h + 3)) / HOUR_SHAPE[hour]);
      forecast6h.push({ hour: h, value: v });
      predicted[h] = v;
    }
    const frac = (60 - minute) / 60;
    let forecastFinal = todayCum + realtimeRate * frac;
    for (let h = hour + 1; h < 24; h++) {
      const v = h <= hour + 6 ? forecast6h[h - hour - 1].value : Math.round((base * HOUR_SHAPE[h]) / HOUR_SHAPE[hour]);
      predicted[h] = v;
      forecastFinal += v;
    }
    forecastFinal = Math.round(forecastFinal);

    let lastYearSoFar = 0;
    let lastMonthSoFar = 0;
    for (let h = 0; h < hour; h++) {
      lastYearSoFar += (LAST_YEAR_TOTAL * HOUR_SHAPE[h]) / SHAPE_SUM;
      lastMonthSoFar += (LAST_MONTH_TOTAL * HOUR_SHAPE[h]) / SHAPE_SUM;
    }
    lastYearSoFar += ((LAST_YEAR_TOTAL * HOUR_SHAPE[hour]) / SHAPE_SUM) * ((minute + 1) / 60);
    lastMonthSoFar += ((LAST_MONTH_TOTAL * HOUR_SHAPE[hour]) / SHAPE_SUM) * ((minute + 1) / 60);
    const yoy = round1((todayCum / lastYearSoFar - 1) * 100);
    const mom = round1((todayCum / lastMonthSoFar - 1) * 100);

    const boxRate = this.jobDone.filter((j) => j.t >= win60).length;
    // 平均单箱处理时间与装卸效率保持互为倒数关系，避免面板数据自相矛盾
    const avgBoxMinutes = boxRate > 0 ? round1(60 / boxRate) : 0;

    const deviceCounts: Record<DeviceStatus, number> = { normal: 0, warn: 0, fault: 0, maintenance: 0 };
    let busy = 0;
    let avail = 0;
    for (const dev of this.devices) {
      deviceCounts[dev.status]++;
      if (dev.status === 'maintenance') continue;
      avail++;
      const isBusy = dev.jobId !== null || dev.agvState === 'carry' || dev.agvState === 'approach';
      if (isBusy) busy++;
    }
    const util = avail ? busy / avail : 0;


    const terminals: TerminalStat[] = TERMINALS.map((t) => {
      const devs = this.devices.filter((x) => x.terminalId === t.id);
      const effFactor = devs.reduce((a, x) => a + statusFactor(x.status), 0) / devs.length;
      const pending = this.ships
        .filter((s) => s.terminalId === t.id && s.status !== 'outbound' && s.status !== 'departing_soon')
        .reduce((a, s) => a + s.unloadRemaining + s.loadRemaining, 0);
      const capacity = NOMINAL_CAPACITY[t.id] * effFactor;
      const rate = Math.round(termRecent[t.id]);
      const berths = BERTHS.filter((b) => b.terminalId === t.id);
      const actualToday = this.terminalHourly[t.id].reduce((a, b) => a + b, 0);
      const hoursLeft = 23 - hour + frac;
      return {
        id: t.id,
        name: t.name,
        short: t.short,
        actualToday: Math.round(actualToday),
        forecastToday: Math.round(actualToday + rate * hoursLeft),
        rate,
        effFactor: round1(effFactor * 100) / 100,
        pending: Math.round(pending),
        capacity: Math.round(capacity),
        pressure: capacity > 1 ? round1(pending / capacity) : 99,
        jobsDone: this.terminalJobs[t.id],
        boxRate: this.jobDone.filter((j) => j.t >= win60 && j.terminal === t.id).length,
        queue: this.jobs.filter((j) => !j.done && j.terminalId === t.id && j.waiting && j.rate === 0).length,
        berthCount: berths.length,
        berthBusy: berths.filter((b) => this.berthShip[b.id]).length,
        deviceTotal: devs.length,
        deviceAbnormal: devs.filter((x) => x.status === 'warn' || x.status === 'fault').length,
      };
    });

    const shipEff = this.ships
      .filter((s) => s.status === 'berthed')
      .map((s) => ({ shipId: s.id, name: s.name, value: this.shipLoadRate(s), berth: s.berthId ?? '—' }))
      .sort((a, b) => b.value - a.value);

    const activeFaults = this.faults.filter((f) => f.status !== '已恢复');
    const portStatus = activeFaults.some((f) => f.level === '严重') ? 'fault' : activeFaults.length ? 'warn' : 'normal';
    const backlog = this.ships
      .filter((s) => s.status !== 'outbound')
      .reduce((a, s) => a + s.unloadRemaining + s.loadRemaining, 0);

    return {
      time: this.time,
      hour,
      todayCum: Math.round(todayCum),
      realtimeRate,
      forecastFinal,
      monthCum: Math.round(this.monthBase + todayCum),
      yoy,
      mom,
      hourlyActual: this.hourly.map((v) => Math.round(v)),
      hourlyPredicted: predicted.map((v) => Math.round(v)),
      forecast6h,
      boxRate,
      avgBoxMinutes,
      utilization: round1(util * 100) / 100,
      backlog: Math.round(backlog),
      totalJobs: this.totalJobs,
      shipEff,
      terminals,
      deviceCounts,
      activeFaults: activeFaults.length,
      portStatus,
      env: { ...this.env },
    };
  }

  // ------------------------------------------------------------------ 持久化（模拟系统状态）
  serialize() {
    return {
      time: this.time,
      hourly: this.hourly,
      terminalHourly: this.terminalHourly,
      terminalJobs: this.terminalJobs,
      monthBase: this.monthBase,
      totalJobs: this.totalJobs,
      shipSeq: this.shipSeq,
      jobSeq: this.jobSeq,
    };
  }

  restore(data: ReturnType<PortEngine['serialize']>) {
    const savedHour = new Date(data.time).getHours();
    const savedMin = new Date(data.time).getMinutes();
    const startHour = Math.max(0, savedHour - 2);
    const startDate = new Date(data.time);
    this.time = startDate.setHours(startHour,0,0,0);
    this.lastHour = startHour;
    this.hourly = new Array(24).fill(0);
    this.terminalHourly = { T1: new Array(24).fill(0), T2: new Array(24).fill(0), T3: new Array(24).fill(0) };
    for (let h = 0; h < startHour; h++) {
      this.hourly[h] = data.hourly[h];
      for (const t of ['T1', 'T2', 'T3'] as TerminalId[]) this.terminalHourly[t][h] = data.terminalHourly[t][h];
      this.predicted[h] = data.hourly[h] * (0.96 + ((h * 31) % 9) / 100);
    }
    this.monthBase = data.monthBase;

    this.shipSeq = data.shipSeq;
    this.jobSeq = data.jobSeq;
    this.warmUp(savedHour - startHour + savedMin / 60);
    // 回放只用于重建现场，累计值使用存档，避免刷新时重复计数。
    this.time = data.time;
    this.hourly = [...data.hourly];
    this.terminalHourly = {T1:[...data.terminalHourly.T1],T2:[...data.terminalHourly.T2],T3:[...data.terminalHourly.T3]};
    this.terminalJobs = { ...data.terminalJobs };
    this.totalJobs = data.totalJobs;
  }
}

function blockRtgIndex(blockId: string) {
  return String(BLOCKS.findIndex((b) => b.id === blockId) + 1).padStart(2, '0');
}
