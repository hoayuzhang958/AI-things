import type { ConflictInfo, DeviceType, KBDoc, KBEntry } from '../types';

export interface FaultSpec {
  deviceType: DeviceType;
  faultType: string;
  level: '警告' | '严重';
  measure: string;
  recoverMinutes: number; // 依据《设备故障处理指南》v1.5
}

export const FAULT_CATALOG: FaultSpec[] = [
  { deviceType: '岸桥起重机', faultType: '起升电机过载', level: '严重', measure: '停机冷却并检测起升电机电流，更换过热继电器', recoverMinutes: 45 },
  { deviceType: '岸桥起重机', faultType: '吊具锁销异常', level: '警告', measure: '复位锁销并校准吊具对位传感器', recoverMinutes: 20 },
  { deviceType: '岸桥起重机', faultType: '变频器通信中断', level: '严重', measure: '更换通信模块并重新下发变频参数', recoverMinutes: 60 },
  { deviceType: '岸桥起重机', faultType: '小车轨道异响', level: '警告', measure: '停机检查小车轨道与行走轮磨损', recoverMinutes: 25 },
  { deviceType: '场桥起重机', faultType: '行走机构偏移', level: '警告', measure: '重新标定行走编码器并校正轨道偏差', recoverMinutes: 25 },
  { deviceType: '场桥起重机', faultType: '起升钢丝绳磨损', level: '严重', measure: '更换起升钢丝绳并做载荷试验', recoverMinutes: 50 },
  { deviceType: '场桥起重机', faultType: '供电滑触线故障', level: '严重', measure: '隔离故障段滑触线并切换备用供电回路', recoverMinutes: 40 },
  { deviceType: 'AGV自动运输车', faultType: '激光雷达故障', level: '严重', measure: '更换激光雷达模块并重新建图', recoverMinutes: 30 },
  { deviceType: 'AGV自动运输车', faultType: '电池电量不足', level: '警告', measure: '切换备用电池并安排充电工位', recoverMinutes: 15 },
  { deviceType: 'AGV自动运输车', faultType: '导航定位丢失', level: '严重', measure: '重新标定定位基站并复位导航', recoverMinutes: 35 },
  { deviceType: '港口输送设备', faultType: '皮带跑偏', level: '警告', measure: '调整托辊与张紧装置纠正跑偏', recoverMinutes: 20 },
  { deviceType: '港口输送设备', faultType: '滚筒轴承过热', level: '严重', measure: '停机更换轴承并补充润滑', recoverMinutes: 45 },
  { deviceType: '港口输送设备', faultType: '皮带撕裂', level: '严重', measure: '更换撕裂段皮带并清理落料', recoverMinutes: 90 },
  { deviceType: '冷链仓储设备', faultType: '制冷机组温度超限', level: '严重', measure: '启动备用机组并转移超温货物', recoverMinutes: 40 },
  { deviceType: '冷链仓储设备', faultType: '压缩机异常振动', level: '警告', measure: '紧固压缩机地脚并检测制冷剂压力', recoverMinutes: 25 },
  { deviceType: '冷链仓储设备', faultType: '冷库门密封失效', level: '警告', measure: '更换冷库门密封条', recoverMinutes: 20 },
  { deviceType: '船舶装卸设备', faultType: '抓斗闭合异常', level: '警告', measure: '调整抓斗开闭机构并复位限位', recoverMinutes: 20 },
  { deviceType: '船舶装卸设备', faultType: '卸船机俯仰故障', level: '严重', measure: '检修俯仰液压系统并更换密封件', recoverMinutes: 55 },
  { deviceType: '船舶装卸设备', faultType: '称重传感器失准', level: '警告', measure: '重新标定称重传感器', recoverMinutes: 30 },
];

export const RATED = {
  qcBoxPerHour: 35,
  rtgBoxPerHour: 28,
  agvSpeed: 1.4, // 场景单位/模拟秒
  unloaderTph: 420,
  reeferTemp: -25,
};

const faultEntries = (minutesScale: number, measureScale: (m: string) => string): KBEntry[] =>
  FAULT_CATALOG.map((f) => ({
    key: `fault_${f.deviceType}_${f.faultType}`,
    label: `${f.deviceType} · ${f.faultType}`,
    value: `${f.level}；处置：${measureScale(f.measure)}；预计恢复 ${Math.round(f.recoverMinutes * minutesScale)} 分钟`,
  }));

export const SYSTEM_DOCS: KBDoc[] = [
  {
    id: 'KB-BASE',
    title: '《港口基础信息手册》',
    category: '港口基础信息',
    version: 'v3.2',
    updatedAt: '2026-11-20',
    status: '有效',
    origin: 'system',
    summary: '港口地理位置、码头构成、泊位、航道与锚地等基础参数。',
    entries: [
      { key: 'port_name', label: '港口名称', value: '舟山智慧数字渔港（SMART PORT）' },
      { key: 'port_location', label: '所属水域', value: '杭州湾以东、长江口南侧舟山群岛海域' },
      { key: 'terminals', label: '码头构成', value: '3 个：1号集装箱码头、2号散货码头、3号冷链渔港码头' },
      { key: 'berths', label: '泊位总数', value: '7 个（C1–C3、B1–B2、F1–F2）' },
      { key: 'design_throughput', label: '设计年吞吐量', value: '5200 万吨' },
      { key: 'channel_grade', label: '航道等级', value: '10 万吨级深水航道' },
      { key: 'anchorage_capacity', label: '锚地容量', value: '4 个锚位' },
      { key: 'basin_depth', label: '港池水深', value: '18.5 米' },
    ],
  },
  {
    id: 'KB-SHIP',
    title: '《船舶档案库》',
    category: '船舶档案',
    version: 'v2.4',
    updatedAt: '2026-12-01',
    status: '有效',
    origin: 'system',
    summary: '船舶编号规则、船型分类与配载口径说明。实时船舶数据以《船舶作业实时记录》为准。',
    entries: [
      { key: 'ship_id_rule', label: '船舶编号规则', value: 'ZS-四位序号，ZS 表示舟山籍船舶' },
      { key: 'ship_types', label: '船型分类', value: '集装箱船（1号码头）、散货船（2号码头）、冷藏运输船（3号码头）' },
      { key: 'ship_berth_rule', label: '靠泊规则', value: '按船型分配对应码头泊位，锚地待泊船舶按到达顺序接替空闲泊位' },
      { key: 'ship_depart_rule', label: '离港规则', value: '卸货与装货任务全部完成后进入"即将离港"，12 分钟后解缆离泊' },
    ],
  },
  {
    id: 'KB-CARGO',
    title: '《货物信息与温控标准》',
    category: '货物信息',
    version: 'v2.0',
    updatedAt: '2026-10-12',
    status: '有效',
    origin: 'system',
    summary: '货物分类、冷藏温控与运输要求。',
    entries: [
      { key: 'cargo_categories', label: '货物类别', value: '冷冻水产品、活鲜水产品、加工渔获、冷链食品、工业物资' },
      { key: 'reefer_temp', label: '冷藏集装箱温控标准', value: '-25℃' },
      { key: 'live_temp', label: '活鲜运输水温', value: '8–12℃' },
      { key: 'cargo_id_rule', label: '集装箱编号规则', value: 'ZSP-五位序号；数据编号 CARGO-五位序号' },
      { key: 'cargo_dest', label: '主要目的港', value: '上海港、宁波舟山港、青岛港、广州港、天津港、厦门港、深圳港、连云港' },
    ],
  },
  {
    id: 'KB-CARGO-OLD',
    title: '《货物信息与温控标准（2024版）》',
    category: '货物信息',
    version: 'v1.0',
    updatedAt: '2024-03-01',
    status: '已废止',
    origin: 'system',
    summary: '旧版温控标准，已被 v2.0 取代，仅作历史留档。',
    entries: [
      { key: 'reefer_temp', label: '冷藏集装箱温控标准', value: '-18℃' },
      { key: 'live_temp', label: '活鲜运输水温', value: '10–14℃' },
    ],
  },
  {
    id: 'KB-EQUIP',
    title: '《设备运行手册》',
    category: '设备运行手册',
    version: 'v2.1',
    updatedAt: '2026-09-15',
    status: '有效',
    origin: 'system',
    summary: '岸桥、场桥、AGV、输送与冷链设备的额定参数。',
    entries: [
      { key: 'qc_rate', label: '岸桥额定装卸效率', value: '35 自然箱/小时' },
      { key: 'rtg_rate', label: '场桥额定装卸效率', value: '28 自然箱/小时' },
      { key: 'agv_speed', label: 'AGV 额定行驶速度', value: '5.0 米/秒' },
      { key: 'conveyor_rate', label: '输送设备额定输送能力', value: '1200 吨/小时' },
      { key: 'cold_store_temp', label: '冷库设计温度', value: '-28℃' },
    ],
  },
  {
    id: 'KB-OPS',
    title: '《港口作业规范》',
    category: '港口作业规范',
    version: 'v1.8',
    updatedAt: '2025-12-01',
    status: '有效',
    origin: 'system',
    summary: '装卸作业流程、效率考核口径与交接班规定。',
    entries: [
      { key: 'qc_rate', label: '岸桥额定装卸效率', value: '32 自然箱/小时' },
      { key: 'rtg_rate', label: '场桥额定装卸效率', value: '26 自然箱/小时' },
      { key: 'agv_speed', label: 'AGV 额定行驶速度', value: '4.5 米/秒' },
      { key: 'shift_rule', label: '交接班规定', value: '每日 06:00、14:00、22:00 三班交接，交接期间作业不中断' },
      { key: 'yard_transfer_rule', label: '堆场转运规则', value: '堆场之间转运不计入吞吐量，仅记录转运作业量' },
    ],
  },
  {
    id: 'KB-SAFE',
    title: '《安全管理规定》',
    category: '安全管理规定',
    version: 'v2.0',
    updatedAt: '2026-06-30',
    status: '有效',
    origin: 'system',
    summary: '大风、能见度、危险品与应急响应等安全红线。',
    entries: [
      { key: 'wind_limit', label: '大风停工标准', value: '阵风 8 级及以上停止岸桥作业' },
      { key: 'visibility_limit', label: '能见度限制', value: '能见度低于 500 米停止船舶进出港' },
      { key: 'dangerous_goods', label: '危险品隔离距离', value: '30 米' },
      { key: 'emergency_time', label: '应急响应时限', value: '15 分钟内到位' },
    ],
  },
  {
    id: 'KB-FAULT',
    title: '《设备故障处理指南》',
    category: '设备故障处理指南',
    version: 'v1.5',
    updatedAt: '2026-08-18',
    status: '有效',
    origin: 'system',
    summary: '各类设备故障的等级、处置措施与预计恢复时长。',
    entries: faultEntries(1, (m) => m),
  },
  {
    id: 'KB-FAULT-OLD',
    title: '《设备故障处理指南（2023版）》',
    category: '设备故障处理指南',
    version: 'v1.2',
    updatedAt: '2023-11-02',
    status: '已废止',
    origin: 'system',
    summary: '旧版故障处理指南，恢复时长口径偏保守，已被 v1.5 取代。',
    entries: faultEntries(1.8, (m) => `${m}（旧版流程）`),
  },
  {
    id: 'KB-COLD-EMERG',
    title: '《冷链设备应急处置规程》',
    category: '设备运行手册',
    version: 'v2.2',
    updatedAt: '2026-07-05',
    status: '有效',
    origin: 'system',
    summary: '冷库与冷藏箱温度异常的应急处置要求。',
    entries: [
      { key: 'cold_transfer_time', label: '超温货物转移时限', value: '30 分钟内转移至备用冷库' },
      { key: 'cold_backup_switch', label: '备用机组切换时间', value: '12 分钟' },
    ],
  },
];

// ---------- 知识检索与冲突识别 ----------
export function findEntries(docs: KBDoc[], key: string) {
  const hits: { doc: KBDoc; entry: KBEntry }[] = [];
  for (const d of docs) {
    for (const e of d.entries) {
      if (e.key === key) hits.push({ doc: d, entry: e });
    }
  }
  return hits;
}

export function resolveField(docs: KBDoc[], key: string): { hits: ReturnType<typeof findEntries>; conflict: ConflictInfo | null } {
  const hits = findEntries(docs, key);
  if (hits.length === 0) return { hits, conflict: null };
  const values = new Set(hits.map((h) => h.entry.value));
  if (values.size <= 1) return { hits, conflict: null };
  const sorted = hits.map((h, i) => ({ h, i }));
  // 判定依据：有效状态优先，其次更新时间较新
  const valid = sorted.filter((s) => s.h.doc.status === '有效');
  const pool = valid.length > 0 ? valid : sorted;
  const chosen = pool.reduce((a, b) => (a.h.doc.updatedAt >= b.h.doc.updatedAt ? a : b));
  const records = hits.map((h) => ({
    title: h.doc.title,
    docId: h.doc.id,
    version: h.doc.version,
    updatedAt: h.doc.updatedAt,
    status: h.doc.status,
    value: h.entry.value,
  }));
  const basis =
    valid.length === 0
      ? '所有来源均非有效版本，暂无可采信记录，需人工核实。'
      : valid.length === 1
        ? `仅 ${valid[0].h.doc.title} 为有效版本，其余为已废止版本，故采用 ${valid[0].h.doc.title}（${valid[0].h.doc.version}，更新于 ${valid[0].h.doc.updatedAt}）。`
        : `${valid.map((v) => v.h.doc.title).join(' 与 ')} 均为有效版本但数值不一致，按"更新时间较新者优先"采用 ${chosen.h.doc.title}（${chosen.h.doc.version}，更新于 ${chosen.h.doc.updatedAt}）；建议向设备管理部核实后再作为考核依据。`;
  return {
    hits,
    conflict: {
      field: key,
      label: hits[0].entry.label,
      records,
      chosenIndex: chosen.i,
      basis,
    },
  };
}

// 关键词 → 知识字段
export const KB_KEYWORDS: { pattern: RegExp; key: string }[] = [
  { pattern: /岸桥.*(额定|效率|能力)|额定.*岸桥/, key: 'qc_rate' },
  { pattern: /场桥.*(额定|效率)|额定.*场桥/, key: 'rtg_rate' },
  { pattern: /AGV.*(速度|额定)|额定.*AGV/i, key: 'agv_speed' },
  { pattern: /输送.*(能力|额定)|额定.*输送/, key: 'conveyor_rate' },
  { pattern: /温控|冷藏.*温度|冷冻.*温度|冷藏箱.*温度/, key: 'reefer_temp' },
  { pattern: /活鲜.*水温|水温/, key: 'live_temp' },
  { pattern: /冷库.*(温度|设计)/, key: 'cold_store_temp' },
  { pattern: /大风|风力.*停工|风速.*限制|几级风/, key: 'wind_limit' },
  { pattern: /能见度/, key: 'visibility_limit' },
  { pattern: /危险品/, key: 'dangerous_goods' },
  { pattern: /应急响应|响应时限/, key: 'emergency_time' },
  { pattern: /超温.*转移|转移时限/, key: 'cold_transfer_time' },
  { pattern: /备用机组/, key: 'cold_backup_switch' },
  { pattern: /设计年吞吐量|年吞吐量|设计吞吐/, key: 'design_throughput' },
  { pattern: /航道等级|深水航道/, key: 'channel_grade' },
  { pattern: /锚地容量|锚地.*几个|锚位/, key: 'anchorage_capacity' },
  { pattern: /港池水深|水深/, key: 'basin_depth' },
  { pattern: /泊位总数|多少个泊位|几个泊位/, key: 'berths' },
  { pattern: /码头构成|几个码头|多少个码头/, key: 'terminals' },
  { pattern: /港口名称|这是什么港|哪个港口/, key: 'port_name' },
  { pattern: /所属水域|地理位置|在哪里/, key: 'port_location' },
  { pattern: /集装箱编号规则|编号规则/, key: 'cargo_id_rule' },
  { pattern: /船舶编号规则/, key: 'ship_id_rule' },
  { pattern: /船型分类|有哪些船型/, key: 'ship_types' },
  { pattern: /交接班/, key: 'shift_rule' },
  { pattern: /堆场转运.*(规则|计入)|转运.*吞吐量/, key: 'yard_transfer_rule' },
  { pattern: /离港规则|离泊规则/, key: 'ship_depart_rule' },
  { pattern: /靠泊规则/, key: 'ship_berth_rule' },
  { pattern: /货物类别|货物分类|有哪些货物/, key: 'cargo_categories' },
  { pattern: /目的港/, key: 'cargo_dest' },
];

export function matchKBKeys(q: string): string[] {
  const keys: string[] = [];
  for (const k of KB_KEYWORDS) {
    if (k.pattern.test(q) && !keys.includes(k.key)) keys.push(k.key);
  }
  if (/故障.*(处理|恢复|多久|多长时间|怎么办|指南)/.test(q)) {
    for (const f of FAULT_CATALOG) {
      if (q.includes(f.faultType) || (q.includes(f.deviceType) && /故障/.test(q))) {
        keys.push(`fault_${f.deviceType}_${f.faultType}`);
      }
    }
  }
  return keys;
}
