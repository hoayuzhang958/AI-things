import { deviceScope, followUp, normalize, terminalScope, type PreviousAnswer } from './language';
import { engine, DESTINATIONS } from '../sim';
import { SHIP_STATUS_TEXT } from '../sim/engine';
import {
  DEVICE_STATUS_TEXT,
  efficiencyDropAreas,
  queryContainers,
  queryDevices,
  queryFaults,
  queryShips,
  terminalPressure,
  type ContainerFilter,
} from '../sim/query';
import { matchKBKeys, resolveField } from '../sim/knowledge';
import { terminalById } from '../sim/layout';
import { fmtDateTime, fmtNum, fmtTime } from '../sim/util';
import type { AIAnswer, AIAction, ConflictInfo, EntityKind, Job, KBDoc, Ship, SourceRef, TerminalId } from '../types';

let sidSeq = 0;
const uid = () => `SRC-${Date.now().toString(36)}-${++sidSeq}`;

const now = () => fmtDateTime(engine.time);

function ans(p: Partial<AIAnswer> & { text: string; intent: string }): AIAnswer {
  return { sources: [], actions: [], conflicts: [], refused: false, mode: 'local', ...p };
}

function refuse(reason: string, hint?: string): AIAnswer {
  return ans({
    intent: 'refuse',
    refused: true,
    text: `暂时无法找到可靠依据：${reason}\n${
      hint ?? '系统不会编造船舶编号、货物信息或设备状态。您可以补充资料、缩小查询范围，或提供具体编号（如 ZSP-20481、ZS-0186、QC-03）后重试。'
    }`,
  });
}

// ---------- 来源构造 ----------
const srcContainer = (job: Job, field: string, value: string): SourceRef => ({
  sid: uid(),
  kind: 'live',
  title: '《港口货物运输实时记录》',
  dataId: `CARGO-${job.id.slice(4)}`,
  field,
  value,
  updatedAt: now(),
  entity: { kind: 'container', id: job.id },
});

const srcShip = (s: Ship, field: string, value: string): SourceRef => ({
  sid: uid(),
  kind: 'live',
  title: '《船舶作业实时记录》',
  dataId: `SHIP-${s.id}`,
  field,
  value,
  updatedAt: now(),
  entity: { kind: 'ship', id: s.id },
});

const srcDevice = (id: string, field: string, value: string): SourceRef => ({
  sid: uid(),
  kind: 'live',
  title: '《设备运行实时记录》',
  dataId: `DEV-${id}`,
  field,
  value,
  updatedAt: now(),
  entity: { kind: 'device', id },
});

const srcFault = (id: string, field: string, value: string): SourceRef => ({
  sid: uid(),
  kind: 'live',
  title: '《设备故障事件记录》',
  dataId: `FAULT-${id}`,
  field,
  value,
  updatedAt: now(),
  entity: { kind: 'fault', id },
});

const srcMetric = (dataId: string, field: string, value: string, title = '《港口吞吐量实时统计》'): SourceRef => ({
  sid: uid(),
  kind: 'live',
  title,
  dataId,
  field,
  value,
  updatedAt: now(),
});

const srcTerminal = (id: TerminalId, field: string, value: string): SourceRef => ({
  sid: uid(),
  kind: 'live',
  title: '《码头运行统计》',
  dataId: `TERMINAL-${id}`,
  field,
  value,
  updatedAt: now(),
  entity: { kind: 'terminal', id },
});

// ---------- 货物筛选 ----------
const CONTENT_WORDS = ['金枪鱼', '带鱼', '虾仁', '黄鱼', '鱿鱼', '三文鱼', '石斑鱼', '螃蟹', '渔获', '饲料', '罐头', '礼盒', '配件', '淡化设备', '塑料颗粒'];

function cargoFilter(text: string): { f: ContainerFilter; desc: string[] } {
  const f: ContainerFilter = { inTransitOnly: true };
  const desc: string[] = [];
  const contents = CONTENT_WORDS.filter((w) => text.includes(w));
  if (!contents.length && /虾|蟹|鱼/.test(text)) contents.push(...['虾','蟹','鱼'].filter(c=>text.includes(c)));
  if (contents.length) {
    f.contents = contents;
    desc.push(`货物内容含"${contents.join('/')}"`);
  }
  const cats: string[] = [];
  if (/冷冻|冻鱼|冻虾/.test(text)) cats.push('冷冻水产品');
  else if (/活鲜|鲜活|活鱼/.test(text)) cats.push('活鲜水产品');
  else if (!contents.length && /水产品|海鲜/.test(text)) cats.push('冷冻水产品', '活鲜水产品');
  if (!contents.length && /加工|渔获/.test(text)) cats.push('加工渔获');
  if (/工业|物资|配件|塑料/.test(text)) cats.push('工业物资');
  if (/冷链食品|罐头|礼盒/.test(text)) cats.push('冷链食品');
  if (cats.length) {
    f.categories = cats;
    desc.push(`货物类别为${cats.join('/')}`);
  }
  const dest = DESTINATIONS.find((d) => text.includes(d) || text.includes(d.slice(0,2)));
  if (dest) {
    f.destination = dest;
    desc.push(`目的地为${dest}`);
  }
  f.terminalId = terminalScope(text);
  if (f.terminalId) desc.push(terminalById(f.terminalId).name);
  if (/装船/.test(text)) {
    f.direction = 'load';
    f.stage = 'sts';
    desc.push('正在装船');
  } else if (/卸船/.test(text)) {
    f.direction = 'unload';
    f.stage = 'sts';
    desc.push('正在卸船');
  } else if (/运输中|AGV|转运中/i.test(text)) {
    f.stage = 'agv';
    desc.push('AGV 运输中');
  } else if (/吊运|岸桥/.test(text)) {
    f.stage = 'sts';
    desc.push('岸桥吊运中');
  } else if (/堆场/.test(text)) {
    f.stage = 'rtg';
    desc.push('堆场作业中');
  }
  if (/已入库|已完成/.test(text)) { f.inTransitOnly = false; f.completedOnly = true; }
  return { f, desc };
}

function jobLine(j: Job, idx: number): string {
  return `${idx}. ${j.id}｜${j.content} ${j.weight.toFixed(1)} 吨｜${engine.jobLocation(j)}｜${engine.jobStatusText(j)}｜所属船舶 ${j.shipId} ${j.shipName}｜目的地 ${j.destination}｜预计 ${engine.jobEtaMinutes(j)} 分钟完成`;
}

// ---------- 各类意图 ----------
function containerById(id: string): AIAnswer {
  const j = engine.jobById(id);
  if (!j) return refuse(`当前模拟数据中不存在编号为 ${id} 的集装箱。`, '请核对集装箱编号（格式 ZSP-五位数字），或在"货物识别"中直接悬停查看箱号。');
  const rows = [
    `集装箱编号：${j.id}`,
    `所属船舶：${j.shipId}`,
    `船舶名称：${j.shipName}`,
    `货物内容：${j.content}（${j.category}）`,
    `货物重量：${j.weight.toFixed(1)} 吨`,
    `货物目的地：${j.destination}`,
    `当前状态：${engine.jobStatusText(j)}`,
    `所属码头：${terminalById(j.terminalId).name}`,
    `当前位置：${engine.jobLocation(j)}`,
    `预计完成：${engine.jobEtaMinutes(j)} 分钟`,
  ];
  const sources: SourceRef[] = [
    srcContainer(j, '货物内容 / 当前位置', `${j.content}，${engine.jobLocation(j)}`),
    srcContainer(j, '当前转运状态', engine.jobStatusText(j)),
  ];
  const ship = engine.shipById(j.shipId);
  if (ship) sources.push(srcShip(ship, '所属船舶', `${j.shipId} ${j.shipName}`));
  return ans({
    intent: 'container-detail',
    text: `${j.id} · ${j.content}，当前在${engine.jobLocation(j)}。\n${engine.jobStatusText(j)}，目的地 ${j.destination}，重量 ${j.weight.toFixed(1)} 吨。\n${rows.join('\n')}`,
    sources,
    actions: [{ label: `定位 ${j.id}`, kind: 'container', id: j.id }],
    locate: { kind: 'container', id: j.id },
  });
}

function shipById(id: string): AIAnswer {
  const s = engine.shipById(id);
  if (!s) return refuse(`当前模拟数据中不存在编号为 ${id} 的船舶。`, '船舶编号格式为 ZS-四位数字，例如 ZS-0186。可询问"当前有哪些船舶在港"获取完整清单。');
  const berth = s.berthId ? `${s.berthId} 泊位` : s.status === 'anchored' ? '锚地待泊' : '—';
  return ans({
    intent: 'ship-detail',
    text: [
      `${s.name}（${s.id}） · ${SHIP_STATUS_TEXT[s.status]}`,
      `${berth}，载货 ${fmtNum(s.cargo)} 吨，作业效率 ${engine.shipLoadRate(s)} 吨/小时。`,
      `船舶类型：${s.type}`,
      `当前载货量：${fmtNum(s.cargo)} 吨（总载重 ${fmtNum(s.capacity)} 吨）`,
      `预计到港时间：${engine.shipEta(s)}`,
      `当前停靠泊位：${berth}`,
      `船舶运行状态：${SHIP_STATUS_TEXT[s.status]}`,
      `待卸 ${fmtNum(s.unloadRemaining)} 吨 / 待装 ${fmtNum(s.loadRemaining)} 吨`,
      `当前装卸效率：${engine.shipLoadRate(s)} 吨/小时`,
    ].join('\n'),
    sources: [srcShip(s, '船舶编号 / 名称', `${s.id} ${s.name}`), srcShip(s, '运行状态 / 泊位', `${SHIP_STATUS_TEXT[s.status]}，${berth}`)],
    actions: [{ label: `定位 ${s.name}`, kind: 'ship', id: s.id }],
    locate: { kind: 'ship', id: s.id },
  });
}

function deviceById(id: string): AIAnswer {
  const d = engine.deviceById(id);
  if (!d) return refuse(`当前模拟数据中不存在编号为 ${id} 的设备。`, '设备编号形如 QC-01（岸桥）、RTG-01（场桥）、AGV-01、CV-01（输送线）、CS-01（冷库）、SL-01（卸船机）。');
  const f = d.faultId ? engine.faultById(d.faultId) : null;
  const lines = [
    `设备编号：${d.id}`,
    `设备名称：${d.name}`,
    `设备类型：${d.type}`,
    `所属码头：${terminalById(d.terminalId).name}`,
    `运行状态：${DEVICE_STATUS_TEXT[d.status]}`,
    `当前任务：${d.jobId ?? '空闲'}`,
  ];
  if (f) {
    lines.push(`故障类型：${f.faultType}（${f.level}）`, `处理状态：${f.status}`, `预计恢复：${fmtTime(f.recoverAt)}`);
  }
  return ans({
    intent: 'device-detail',
    text: `${d.name} · ${DEVICE_STATUS_TEXT[d.status]}\n${terminalById(d.terminalId).name}${f ? "，"+f.faultType+"，预计 "+fmtTime(f.recoverAt)+" 恢复" : ""}\n${lines.join('\n')}`,
    sources: [srcDevice(d.id, '运行状态', DEVICE_STATUS_TEXT[d.status]), ...(f ? [srcFault(f.id, '故障类型 / 等级', `${f.faultType}（${f.level}）`)] : [])],
    actions: [{ label: `定位 ${d.id}`, kind: 'device', id: d.id }],
    locate: { kind: 'device', id: d.id },
  });
}

function faultById(id: string): AIAnswer {
  const f = engine.faultById(id);
  if (!f) return refuse(`未找到故障单号 ${id}。`, '故障单号形如 FLT-1001，可在右侧故障预警面板查看当前故障单。');
  return ans({
    intent: 'fault-detail',
    text: [
      `故障单号：${f.id}`,
      `故障设备：${f.deviceName}（${f.deviceId}）`,
      `故障类型：${f.faultType}`,
      `故障等级：${f.level}`,
      `发生时间：${fmtDateTime(f.occurredAt)}`,
      `处理状态：${f.status}`,
      `处置措施：${f.measure}`,
      `预计恢复时间：${fmtTime(f.recoverAt)}`,
    ].join('\n'),
    sources: [srcFault(f.id, '故障类型 / 等级', `${f.faultType}（${f.level}）`), srcDevice(f.deviceId, '设备状态', DEVICE_STATUS_TEXT[engine.deviceById(f.deviceId)?.status ?? 'normal'])],
    actions: [{ label: `定位 ${f.deviceName}`, kind: 'device', id: f.deviceId }],
    locate: { kind: 'device', id: f.deviceId },
  });
}

function throughput(text: string): AIAnswer {
  const m = engine.metrics();
  const isForecast = /预计|预测|估计|预估|大概能|能到|能做|能有|能处理|全天|收工|到晚上|最终|未来|6\s*小时|六小时/.test(text);
  const isMonth = /本月|月度|这个月/.test(text);
  if (isForecast) {
    const lines = m.forecast6h.map((f) => `  ${String(f.hour).padStart(2, '0')}:00 — ${fmtNum(f.value)} 吨`);
    const termLines = m.terminals.map((t) => `  ${t.name}：今日已完成 ${fmtNum(t.actualToday)} 吨，预测 ${fmtNum(t.forecastToday)} 吨`);
    return ans({
      intent: 'forecast',
      text: [
        `今日预计最终吞吐量：${fmtNum(m.forecastFinal)} 吨（截至 ${fmtTime(m.time)} 已完成 ${fmtNum(m.todayCum)} 吨）`,
        `未来 6 小时吞吐量预测：`,
        ...lines,
        `分码头预测：`,
        ...termLines,
        `预测依据：当前实时吞吐率 ${fmtNum(m.realtimeRate)} 吨/小时、上一小时吞吐量与分时曲线。预测值为模型估计，非实际发生值。`,
      ].join('\n'),
      sources: [
        srcMetric('FORECAST-6H', '未来6小时预测 / 今日预计最终', `${fmtNum(m.forecastFinal)} 吨`, '《吞吐量预测模型输出》'),
        srcMetric('METRIC-THROUGHPUT', '今日累计吞吐量', `${fmtNum(m.todayCum)} 吨`),
        ...m.terminals.map((t) => srcTerminal(t.id, '今日预测量', `${fmtNum(t.forecastToday)} 吨`)),
      ],
      actions: m.terminals.map((t) => ({ label: `查看${t.short}`, kind: 'terminal' as EntityKind, id: t.id })),
    });
  }
  if (isMonth) {
    return ans({
      intent: 'throughput-month',
      text: `本月累计吞吐量：${fmtNum(m.monthCum)} 吨（其中今日 ${fmtNum(m.todayCum)} 吨）。\n同比 ${m.yoy >= 0 ? '+' : ''}${m.yoy}%，环比 ${m.mom >= 0 ? '+' : ''}${m.mom}%（与去年同期/上月同期进度对比）。`,
      sources: [srcMetric('METRIC-THROUGHPUT', '本月累计吞吐量', `${fmtNum(m.monthCum)} 吨`), srcMetric('METRIC-THROUGHPUT', '同比 / 环比', `${m.yoy}% / ${m.mom}%`)],
    });
  }
  return ans({
    intent: 'throughput-today',
    text: [
      `截至 ${fmtTime(m.time)}，今日累计吞吐量 ${fmtNum(m.todayCum)} 吨。`,
      `当前实时吞吐率 ${fmtNum(m.realtimeRate)} 吨/小时，今日预计最终 ${fmtNum(m.forecastFinal)} 吨。`,
      `本月累计 ${fmtNum(m.monthCum)} 吨，同比 ${m.yoy >= 0 ? '+' : ''}${m.yoy}%，环比 ${m.mom >= 0 ? '+' : ''}${m.mom}%。`,
      `在港待处理货物 ${fmtNum(m.backlog)} 吨，今日已完成集装箱作业 ${fmtNum(m.totalJobs)} 箱。`,
    ].join('\n'),
    sources: [
      srcMetric('METRIC-THROUGHPUT', '今日累计吞吐量', `${fmtNum(m.todayCum)} 吨`),
      srcMetric('METRIC-THROUGHPUT', '当前实时吞吐率', `${fmtNum(m.realtimeRate)} 吨/小时`),
      srcMetric('FORECAST-6H', '今日预计最终吞吐量', `${fmtNum(m.forecastFinal)} 吨`, '《吞吐量预测模型输出》'),
    ],
  });
}

function findCargo(text: string): AIAnswer {
  const { f, desc } = cargoFilter(text);
  const matches = queryContainers(engine, f);
  const list = matches.slice(0, 5);
  const total = matches.length;
  const scope = f.completedOnly ? '已完成' : '在途';
  const weight = fmtNum(matches.reduce((sum,j)=>sum+j.weight,0),1);
  const cond = desc.length ? `（筛选条件：${desc.join('、')}）` : '';
  if (!list.length) {
    return refuse(
      `当前${scope}货物中没有符合条件的集装箱${cond}。`,
      '建议：放宽筛选条件（如去掉目的地、码头或状态限制），或提供具体箱号（如 ZSP-20481）后重试。',
    );
  }
  const sources: SourceRef[] = [];
  const actions: AIAction[] = [];
  for (const j of list) {
    sources.push(srcContainer(j, '货物内容 / 当前位置', `${j.content}，${engine.jobLocation(j)}`));
    sources.push(srcContainer(j, '当前转运状态 / 所属船舶', `${engine.jobStatusText(j)}，${j.shipId} ${j.shipName}`));
    actions.push({ label: `定位 ${j.id}`, kind: 'container', id: j.id });
  }
  return ans({
    intent: 'find-cargo',
    text: [
      `已找到 ${total} 个符合条件的${scope}集装箱${cond}，共 ${weight} 吨，显示前 ${list.length} 个：`,
      ...list.map((j, i) => jobLine(j, i + 1)),

    ].join('\n'),
    sources,
    actions,
    locate: { kind: 'container', id: list[0].id },
  });
}

function faults(text: string): AIAnswer {
  const terminalId = terminalScope(text);
  const type = deviceScope(text);
  const scope = (terminalId ? terminalById(terminalId).name : '') + (type ?? '');
  const active = queryFaults(engine, true).filter(f=>(!terminalId || f.terminalId===terminalId) && (!type || f.deviceType===type));
  const m = engine.metrics();
  if (!active.length) {
    return ans({
      intent: 'faults',
      text: `当前${scope || "全港"}没有设备处于故障或异常状态。全港 ${engine.devices.length} 台设备中，正常运行 ${m.deviceCounts.normal} 台，维护中 ${m.deviceCounts.maintenance} 台。`,
      sources: [srcMetric('METRIC-THROUGHPUT', '设备状态统计', `正常 ${m.deviceCounts.normal} / 异常 ${m.deviceCounts.warn} / 故障 ${m.deviceCounts.fault} / 维护 ${m.deviceCounts.maintenance}`, '《设备运行实时记录》')],
    });
  }
  const lines = active.map(
    (f, i) =>
      `${i + 1}. ${f.deviceName}（${f.deviceId}）｜${f.faultType}｜${f.level}｜发生于 ${fmtTime(f.occurredAt)}｜${f.status}｜预计恢复 ${fmtTime(f.recoverAt)}`,
  );
  const sources: SourceRef[] = [];
  const actions: AIAction[] = [];
  for (const f of active) {
    sources.push(srcFault(f.id, '故障类型 / 等级 / 状态', `${f.faultType}（${f.level}），${f.status}`));
    sources.push(srcDevice(f.deviceId, '设备运行状态', DEVICE_STATUS_TEXT[engine.deviceById(f.deviceId)?.status ?? 'normal']));
    actions.push({ label: `定位 ${f.deviceId}`, kind: 'device', id: f.deviceId });
  }
  const severe = active.filter((f) => f.level === '严重').length;
  return ans({
    intent: 'faults',
    text: [
      `当前${scope}共有 ${active.length} 台设备处于故障或异常状态（严重 ${severe} 台，警告 ${active.length - severe} 台）：`,
      ...lines,
      `点击下方按钮可将镜头定位到对应设备。`,
    ].join('\n'),
    sources,
    actions,
    locate: { kind: 'device', id: active[0].deviceId },
  });
}

function departing(terminalId?: TerminalId): AIAnswer {
  const list = queryShips(engine, { terminalId, status: ['departing_soon', 'outbound'] });
  if (!list.length) {
    const berthed = queryShips(engine, { terminalId, status: ['berthed'] });
    const next = berthed
      .map((s) => ({ s, left: s.unloadRemaining + s.loadRemaining }))
      .sort((a, b) => a.left - b.left)
      .slice(0, 3);
    return ans({
      intent: 'departing',
      text: [
        `当前没有即将离港或正在离港的船舶。`,
        `预计最先完成作业的船舶：`,
        ...next.map((x, i) => `${i + 1}. ${x.s.name}（${x.s.id}）｜剩余待处理 ${fmtNum(x.left)} 吨｜${x.s.berthId} 泊位`),
      ].join('\n'),
      sources: next.map((x) => srcShip(x.s, '剩余待处理货量', `${fmtNum(x.left)} 吨`)),
      actions: next.map((x) => ({ label: `定位 ${x.s.name}`, kind: 'ship' as EntityKind, id: x.s.id })),
    });
  }
  return ans({
    intent: 'departing',
    text: [
      `当前即将离港 / 正在离港的船舶共 ${list.length} 艘：`,
      ...list.map(
        (s, i) =>
          `${i + 1}. ${s.name}（${s.id}）｜${SHIP_STATUS_TEXT[s.status]}${s.departAt && s.status === 'departing_soon' ? `｜计划 ${fmtTime(s.departAt)} 解缆` : ''}｜载货 ${fmtNum(s.cargo)} 吨`,
      ),
    ].join('\n'),
    sources: list.map((s) => srcShip(s, '运行状态 / 离港计划', `${SHIP_STATUS_TEXT[s.status]}${s.departAt ? `，${fmtTime(s.departAt)}` : ''}`)),
    actions: list.map((s) => ({ label: `定位 ${s.name}`, kind: 'ship', id: s.id })),
    locate: { kind: 'ship', id: list[0].id },
  });
}

function efficiencyDrop(): AIAnswer {
  const areas = efficiencyDropAreas(engine);
  if (!areas.length) {
    const m = engine.metrics();
    return ans({
      intent: 'efficiency-drop',
      text: `当前各码头设备健康系数均不低于 95%，没有发现运输效率明显下降的区域。\n${m.terminals.map((t) => `  ${t.name}：健康系数 ${(t.effFactor * 100).toFixed(0)}%，排队作业 ${t.queue} 项`).join('\n')}`,
      sources: m.terminals.map((t) => srcTerminal(t.id, '设备健康系数 / 排队作业', `${(t.effFactor * 100).toFixed(0)}% / ${t.queue} 项`)),
    });
  }
  const sources: SourceRef[] = [];
  const actions: AIAction[] = [];
  const lines: string[] = [];
  areas.forEach((a, i) => {
    const causes = a.devices.map((d) => `${d.id}（${DEVICE_STATUS_TEXT[d.status]}）`).join('、') || '无异常设备';
    lines.push(
      `${i + 1}. ${a.terminal.name}：设备健康系数 ${(a.terminal.effFactor * 100).toFixed(0)}%，排队作业 ${a.terminal.queue} 项，异常设备：${causes}`,
    );
    sources.push(srcTerminal(a.terminal.id, '设备健康系数 / 排队作业', `${(a.terminal.effFactor * 100).toFixed(0)}% / ${a.terminal.queue} 项`));
    for (const d of a.devices) {
      sources.push(srcDevice(d.id, '运行状态', DEVICE_STATUS_TEXT[d.status]));
      actions.push({ label: `定位 ${d.id}`, kind: 'device', id: d.id });
    }
    actions.push({ label: `查看${a.terminal.short}`, kind: 'terminal', id: a.terminal.id });
  });
  return ans({
    intent: 'efficiency-drop',
    text: [`检测到 ${areas.length} 个区域存在运输效率下降：`, ...lines, `效率下降主要由设备异常/故障导致的作业降速或中断引起。`].join('\n'),
    sources,
    actions,
    locate: areas[0].devices[0] ? { kind: 'device', id: areas[0].devices[0].id } : undefined,
  });
}

function pressure(light=false): AIAnswer {
  const list = terminalPressure(engine);
  if (light) list.reverse();
  const top = list[0];
  const sources = list.map((t) => srcTerminal(t.id, '作业压力 / 待处理货量', `${t.pressure} 小时 / ${fmtNum(t.pending)} 吨`));
  return ans({
    intent: 'pressure',
    text: [
      `工作压力${light ? "最小" : "最大"}的码头是 ${top.name}：待处理货物 ${fmtNum(top.pending)} 吨，按当前有效作业能力 ${fmtNum(top.capacity)} 吨/小时估算约需 ${top.pressure} 小时。`,
      `各码头作业压力排序：`,
      ...list.map((t, i) => `${i + 1}. ${t.name}｜压力 ${t.pressure} 小时｜待处理 ${fmtNum(t.pending)} 吨｜泊位占用 ${t.berthBusy}/${t.berthCount}｜健康系数 ${(t.effFactor * 100).toFixed(0)}%`),
    ].join('\n'),
    sources,
    actions: list.map((t) => ({ label: `查看${t.short}`, kind: 'terminal' as EntityKind, id: t.id })),
    locate: { kind: 'terminal', id: top.id },
  });
}

function shipEfficiency(slow=false, terminalId?: TerminalId): AIAnswer {
  const m = engine.metrics();
  if (terminalId) m.shipEff = m.shipEff.filter(item=>engine.shipById(item.shipId)?.terminalId===terminalId);
  if (!m.shipEff.length) {
    return ans({ intent: 'ship-efficiency', text: '当前没有靠泊装卸中的船舶，暂无装卸效率数据。', sources: [] });
  }
  const list = (slow ? [...m.shipEff].reverse() : m.shipEff).slice(0, 5);
  const top = list[0];
  return ans({
    intent: 'ship-efficiency',
    text: [
      `当前装卸效率${slow ? "最低" : "最高"}的船舶是 ${top.name}（${top.shipId}），${top.berth} 泊位，效率 ${fmtNum(top.value)} 吨/小时。`,
      `在泊船舶效率排名：`,
      ...list.map((s, i) => `${i + 1}. ${s.name}（${s.shipId}）｜${s.berth} 泊位｜${fmtNum(s.value)} 吨/小时`),
    ].join('\n'),
    sources: list.map((s) => {
      const ship = engine.shipById(s.shipId)!;
      return srcShip(ship, '当前装卸效率', `${fmtNum(s.value)} 吨/小时`);
    }),
    actions: list.map((s) => ({ label: `定位 ${s.name}`, kind: 'ship' as EntityKind, id: s.shipId })),
    locate: { kind: 'ship', id: top.shipId },
  });
}

function weather(text: string): AIAnswer {
  if (/明天|未来|下周|后天|预报/.test(text)) {
    return refuse('环境监测数据仅覆盖当前时刻，系统没有未来天气预报数据。', '可询问"当前天气和海况如何"获取实时环境数据。');
  }
  const e = engine.env;
  return ans({
    intent: 'env',
    text: [`当前环境（${fmtTime(engine.time)}）：`, `天气：${e.weather}，气温 ${e.temp}℃`, `风：${e.windDir}风 ${e.windLevel} 级`, `海况：${e.seaState} 级，浪高 ${e.wave} 米`, `能见度：${e.visibility} 公里`].join('\n'),
    sources: [srcMetric('ENV-WEATHER', '天气 / 风 / 海况', `${e.weather}，${e.windDir}风 ${e.windLevel} 级，海况 ${e.seaState} 级`, '《环境监测实时数据》')],
  });
}

function shipsOverview(text: string): AIAnswer {
  let list = queryShips(engine, {terminalId: terminalScope(text)});
  const type = ['集装箱船','散货船','冷藏运输船'].find(t=>text.includes(t));
  if(type) list = list.filter(s=>s.type===type);
  if (/锚地|待泊|等泊|等着|在等|排队|等位|等靠/.test(text)) list = list.filter((s) => s.status === 'anchored');
  else if (/进港|入港|快到/.test(text)) list = list.filter(s=>s.status==='inbound');
  else if (/在港|靠泊|在泊/.test(text)) list = list.filter((s) => s.status === 'berthed' || s.status === 'departing_soon');
  if (!list.length) return ans({intent:'ships', text:'当前符合该条件的船舶为 0 艘。', sources:[srcMetric('METRIC-SHIPS','筛选结果',text+' · 0 艘','《船舶作业实时记录》')]});
  return ans({
    intent: 'ships',
    text: [
      `当前共有 ${list.length} 艘船舶符合条件${list.length>6?"，列出前 6 艘":""}：`,
      ...list.slice(0, 6).map((s, i) => `${i + 1}. ${s.name}（${s.id}）｜${s.type}｜${SHIP_STATUS_TEXT[s.status]}｜${s.berthId ? `${s.berthId} 泊位` : s.status === 'anchored' ? '锚地' : '航道'}｜载货 ${fmtNum(s.cargo)} 吨｜预计到港 ${engine.shipEta(s)}`),
    ].join('\n'),
    sources: list.map((s) => srcShip(s, '运行状态 / 泊位 / 载货量', `${SHIP_STATUS_TEXT[s.status]}，${s.berthId ?? '—'}，${fmtNum(s.cargo)} 吨`)),
    actions: list.map((s) => ({ label: `定位 ${s.name}`, kind: 'ship' as EntityKind, id: s.id })),
  });
}

function devicesOverview(text: string): AIAnswer {
  const type = deviceScope(text);
  let list = queryDevices(engine, {type, terminalId: terminalScope(text)});
  if (/正常|可用/.test(text)) list = list.filter(d=>d.status==='normal');
  if (/空闲|闲着/.test(text)) list = list.filter(d=>!d.jobId && d.status==='normal');
  if (/异常|故障|问题/.test(text)) list = list.filter((d) => d.status === 'warn' || d.status === 'fault');
  if (/维护|检修/.test(text)) list = list.filter((d) => d.status === 'maintenance');

  const m = engine.metrics();
  return ans({
    intent: 'devices',
    text: [
      `全港设备共 ${engine.devices.length} 台：正常运行 ${m.deviceCounts.normal}，运行异常 ${m.deviceCounts.warn}，严重故障 ${m.deviceCounts.fault}，维护中 ${m.deviceCounts.maintenance}。`,
      `符合条件设备 ${list.length} 台：`,
      ...list.slice(0, 12).map((d, i) => `${i + 1}. ${d.name}（${d.id}）｜${terminalById(d.terminalId).short}｜${DEVICE_STATUS_TEXT[d.status]}`),
      ...(list.length > 12 ? [`……其余 ${list.length - 12} 台略`] : []),
    ].join('\n'),
    sources: [srcMetric('METRIC-DEVICES','设备统计', '全港 '+engine.devices.length+' 台，符合条件 '+list.length+' 台','《设备运行实时记录》'),
      ...list.slice(0, 12).map((d) => srcDevice(d.id, '运行状态', DEVICE_STATUS_TEXT[d.status]))],
    actions: list.slice(0, 12).map((d) => ({ label: `定位 ${d.id}`, kind: 'device' as EntityKind, id: d.id })),
  });
}

function kbAnswer(text: string, docs: KBDoc[]): AIAnswer {
  const keys = matchKBKeys(text);
  if (!keys.length && /故障/.test(text)) keys.push('fault_岸桥起重机_起升电机过载');
  if (!keys.length) {
    return refuse(
      '知识库中没有与该问题直接对应的条目。',
      '知识库目前包含：港口基础信息、船舶档案、货物信息、设备运行手册、港口作业规范、安全管理规定、设备故障处理指南。您可以在"知识库"面板上传 PDF/TXT/DOCX 资料后再次查询。',
    );
  }
  const lines: string[] = [];
  const sources: SourceRef[] = [];
  const conflicts: ConflictInfo[] = [];
  keys.slice(0, 4).forEach((key) => {
    const { hits, conflict } = resolveField(docs, key);
    if (!hits.length) return;
    if (conflict) {
      conflicts.push(conflict);
      const chosen = conflict.records[conflict.chosenIndex];
      lines.push(`【${conflict.label}】存在信息冲突：`);
      conflict.records.forEach((r) => {
        lines.push(`  · ${r.title} ${r.version}（${r.status}，更新于 ${r.updatedAt}）：${r.value}`);
      });
      lines.push(`  判定依据：${conflict.basis}`);
      lines.push(`  当前采用：${chosen.value}（来源 ${chosen.title} ${chosen.version}）`);
    } else {
      const h = hits[0];
      lines.push(`【${h.entry.label}】${h.entry.value}（来源 ${h.doc.title} ${h.doc.version}，更新于 ${h.doc.updatedAt}）`);
    }
    for (const h of hits) {
      sources.push({
        sid: uid(),
        kind: 'kb',
        title: h.doc.title,
        dataId: `${h.doc.id}#${h.entry.key}`,
        field: h.entry.label,
        value: h.entry.value,
        updatedAt: h.doc.updatedAt,
        docId: h.doc.id,
      });
    }
  });
  if (!lines.length) return refuse('知识库中未找到对应条目。');
  const example = /故障/.test(text) && !matchKBKeys(text).length;
  return ans({
    intent: 'knowledge',
    text: [
      ...(example ? ['知识库中按故障类型逐条列出了处置措施与预计恢复时长，以下以"岸桥起升电机过载"为例：'] : []),
      ...lines,
    ].join('\n'),
    sources,
    conflicts,
  });
}

function kbList(docs: KBDoc[]): AIAnswer {
  return ans({
    intent: 'kb-list',
    text: [
      `港口知识空间当前收录 ${docs.length} 份资料：`,
      ...docs.map((d, i) => `${i + 1}. ${d.title} ${d.version}｜${d.category}｜${d.status}｜更新于 ${d.updatedAt}｜${d.entries.length} 个条目`),
      `可在"知识库"面板查看条目详情或上传 PDF / TXT / DOCX 资料。`,
    ].join('\n'),
    sources: docs.map((d) => ({
      sid: uid(),
      kind: 'kb' as const,
      title: d.title,
      dataId: `${d.id}#DOC`,
      field: '资料版本 / 状态',
      value: `${d.version}，${d.status}，更新于 ${d.updatedAt}`,
      updatedAt: d.updatedAt,
      docId: d.id,
    })),
  });
}

function overview(): AIAnswer {
  const m = engine.metrics();
  const statusText = m.portStatus === 'normal' ? '运行正常' : m.portStatus === 'warn' ? '存在异常预警' : '存在严重故障';
  return ans({
    intent: 'overview',
    text: [
      `港口整体运行概况（${fmtTime(m.time)}）：`,
      `运行状态：${statusText}；天气 ${m.env.weather}，${m.env.windDir}风 ${m.env.windLevel} 级，海况 ${m.env.seaState} 级。`,
      `今日累计吞吐量 ${fmtNum(m.todayCum)} 吨，实时吞吐率 ${fmtNum(m.realtimeRate)} 吨/小时，今日预计 ${fmtNum(m.forecastFinal)} 吨。`,
      `港区船舶 ${engine.ships.length} 艘，待处理货物 ${fmtNum(m.backlog)} 吨。`,
      `设备：正常 ${m.deviceCounts.normal} / 异常 ${m.deviceCounts.warn} / 故障 ${m.deviceCounts.fault} / 维护 ${m.deviceCounts.maintenance}，利用率 ${(m.utilization * 100).toFixed(0)}%。`,
      `在途集装箱 ${engine.jobs.filter((j) => !j.done).length} 箱，平均单箱处理时间 ${m.avgBoxMinutes} 分钟。`,
    ].join('\n'),
    sources: [
      srcMetric('METRIC-THROUGHPUT', '今日累计 / 实时吞吐率', `${fmtNum(m.todayCum)} 吨 / ${fmtNum(m.realtimeRate)} 吨/小时`),
      srcMetric('METRIC-THROUGHPUT', '设备状态统计', `正常 ${m.deviceCounts.normal} / 异常 ${m.deviceCounts.warn} / 故障 ${m.deviceCounts.fault} / 维护 ${m.deviceCounts.maintenance}`, '《设备运行实时记录》'),
      srcMetric('ENV-WEATHER', '天气 / 风 / 海况', `${m.env.weather}，${m.env.windDir}风 ${m.env.windLevel} 级，海况 ${m.env.seaState} 级`, '《环境监测实时数据》'),
    ],
  });
}

function terminalAnswer(id: TerminalId): AIAnswer {
  const t = engine.metrics().terminals.find(item=>item.id===id)!;
  const stats = `今日已完成 ${fmtNum(t.actualToday)} 吨，预计全天 ${fmtNum(t.forecastToday)} 吨。近一小时处理 ${fmtNum(t.rate)} 吨。\n待处理 ${fmtNum(t.pending)} 吨，按当前能力约需 ${t.pressure} 小时。泊位占用 ${t.berthBusy}/${t.berthCount}，排队作业 ${t.queue} 项，异常设备 ${t.deviceAbnormal} 台。`;
  return ans({intent:'terminal', text:t.name+'\n'+stats, sources:[srcTerminal(id,'作业概况',stats)],
    actions:[{kind:'terminal',id,label:'定位'+t.short}], locate:{kind:'terminal',id}});
}

function activity() {
  const m = engine.metrics();
  const value = `设备利用率 ${Math.round(m.utilization * 100)}%，每小时处理 ${fmtNum(m.boxRate)} 箱，平均每箱用时 ${m.avgBoxMinutes} 分钟。\n今日已完成 ${fmtNum(m.totalJobs)} 箱，待处理货物 ${fmtNum(m.backlog)} 吨。`;
  return ans({intent:'efficiency', text:value, sources:[srcMetric('METRIC-EFFICIENCY','作业效率',value, '《作业效率统计》')]});
}

function uploadedAnswer(text:string,docs:KBDoc[]) {
  const matches = docs.filter(d=>d.origin==='user').flatMap(doc=>doc.entries
    .filter(e=>e.label.length>=2 && normalize(e.label).length>=2 && text.includes(normalize(e.label)))
    .map(entry=>({entry,doc}))).sort((a,b)=>b.entry.label.length-a.entry.label.length);
  if (!matches.length) return;
  const hits = matches.filter(m=>m.entry.label===matches[0].entry.label);
  return ans({intent:'knowledge',text:hits.map(({entry,doc})=>doc.title+' · '+entry.label+'：'+entry.value).join('\n'),
    sources:hits.map(({entry,doc})=>({sid:uid(),kind:'kb',title:doc.title,docId:doc.id,dataId:doc.id+'#'+entry.key,field:entry.label,value:entry.value,updatedAt:doc.updatedAt}))});
}

// 编号与明确范围优先，通用问法最后兜底。追问只使用当前会话上一条回答。
export function localAsk(q: string, docs: KBDoc[], previous?: PreviousAnswer): AIAnswer {
  const input = normalize(q);
  if (!input) return refuse('请输入想查询的内容。','例如“今天干了多少活”或“哪儿最忙”。');
  const text = followUp(input, previous);
  if (text==='超出上次结果范围') return refuse('上一条回答没有这个序号。','可点选上一条回答中的对象，或输入准确编号。');
  if (/昨天|昨日|前天|上周|明天|明日|后天|下周|下月|下个月|去年全年/.test(text)) {
    return refuse('该日期超出了可查询的模拟数据范围。','可以查今天的进度、本月累计、未来 6 小时吞吐量预测或当前天气。');
  }
  if (/^(你好|你好呀|怎么样|咋样|咋样了|情况怎么样|运行得咋样|还好吧|正常吗|有什么要注意的|说说现状|现在什么情况|现在咋样了|现在如何|运行正常吗)$/.test(text)) return overview();
  if (/天气预报|未来.*(风|天气|气温|海况|浪)/.test(text)) return weather(text);
  if (/收入|利润|多少钱|价格|费用|报价|股票|工资|油价|运费|事故率/.test(text)) return uploadedAnswer(text,docs) ?? refuse('当前数据没有这项指标。','可以查询吞吐量、在港船舶、货物位置或设备状态。');
  if (/^(那)?(今天|现在|目前)?(港口|港区|码头)?(有多忙|忙不忙|忙吗|忙么|忙嘛|忙不|运转咋样|运行得怎么样)$/.test(text)) return overview();
  const id = text.match(/(?:ZSP|ZS|QC|RTG|AGV|CV|CS|SL|FLT)-\d+/)?.[0];
  if (id) {
    if (id.startsWith('ZSP-')) return containerById(id);
    if (id.startsWith('ZS-')) return shipById(id);
    if (id.startsWith('FLT-')) return faultById(id);
    return deviceById(id);
  }
  const named = engine.ships.find(s=>text.includes(s.name));
  if (named) return shipById(named.id);
  if (/(?:[四五六七八九十]|[04-9]|\d{2,})号码头|T\d+/.test(text)) return refuse('当前模拟港区仅包含 1、2、3 号码头。');
  const terminal = terminalScope(text);
  const keys = matchKBKeys(text).filter(key=>key!=='port_location' || /港口|渔港|地理位置|所属水域/.test(text));
  const standard = /标准|额定|规范|规定|规则|限制|停工|设计|手册|指南|应急|安全|限值|应该|要求|温控|水温|温度|几度/.test(text);
  if (/故障/.test(text) && /处理|恢复|多久|怎么办|指南|措施|处置/.test(text) && !/哪些|多少台|现在|当前|目前|几台/.test(text)) return kbAnswer(text,docs);
  if (keys.length && (standard || !/wind_limit|visibility_limit/.test(keys.join()))) return kbAnswer(text,docs);
  if (/冷藏|冷冻/.test(text) && /几度|多少度/.test(text)) return kbAnswer(text+'温控',docs);
  const userHit = uploadedAnswer(text,docs);
  if (userHit) return userHit;
  if (/知识库|资料|文档|文件|手册|规范|规定|指南/.test(text)) return kbList(docs);
  if (/哪.*码头|码头.*哪/.test(text) && /吞吐|货量|处理|装卸|完成/.test(text) && /最多|最少|最高|最低|排名/.test(text)) {
    const order = /最少|最低/.test(text) ? 1 : -1;
    const list = engine.metrics().terminals.slice().sort((a,b)=>order*(a.actualToday-b.actualToday));
    return ans({
      intent:'terminal-ranking',
      text:'今日各码头已完成吞吐量（'+(order===1?'从少到多':'从多到少')+'）\n'+list.map((t,i)=>(i+1)+'. '+t.name+' · '+fmtNum(t.actualToday)+' 吨').join('\n'),
      actions:list.map(t=>({label:'定位'+t.short,kind:'terminal',id:t.id})),
      sources:list.map(t=>srcTerminal(t.id,'今日完成量',fmtNum(t.actualToday)+' 吨')),
      locate:{kind:'terminal',id:list[0].id},
    });
  }

  const cargo = CONTENT_WORDS.some(w=>text.includes(w)) || /冻鱼|海鲜|水产品|活鲜|虾|蟹|鱼货|^鱼|找鱼|那些鱼|那批鱼|有鱼/.test(text);
  const fault = /故障|异常|报了?警|告警|预警|停机|坏|出错|出事|出啥岔子|不太行|出乱子|[出有](?:什么|啥)?(?:状况|问题|毛病|事)|需要关注|不太?对|不太?正常|不工作|罢工|趴窝|宕机|报错|哪里有事|需要处理|维修中断|不行了|要修|掉链子/.test(text);
  if (terminal && /效率下降|变慢|瓶颈/.test(text)) return terminalAnswer(terminal);
  if (/效率下降|掉速|变慢|卡住|瓶颈|效率低下|拖后腿|卡在哪|慢下来|速度下降/.test(text)) return efficiencyDrop();
  if (fault || /设备.*问题|机器.*问题|有.*问题|哪.*问题/.test(text)) return faults(text);
  if (/天气|风力|风向|风速|风大|风有多大|风怎么样|浪怎么样|几度了|海上怎么样|大风|刮风|几级风|海况|浪高|浪大|海浪|能见度|气温|下雨|冷不冷|热不热|雾大|看得清/.test(text)) return weather(text);
  if (/去哪|到哪|运到|去往|去.*的货|发往|送到|运往/.test(text) &&
    /(?:去往|运到|去|发往|送到|运往)[一-龥]{2,6}(?:港|的货|的集装箱|的鱼)/.test(text) &&
    !DESTINATIONS.some(d=>text.includes(d.slice(0,2)))) return refuse('目的地不在当前模拟航线内。', '可查目的地：'+DESTINATIONS.join('、'));
  if (cargo) return findCargo(text);
  if (/未完成|没处理|没做完|没干完|还剩|积压|待处理/.test(text) && !terminal && !/船|码头|设备/.test(text)) {
    const backlog = fmtNum(engine.metrics().backlog)+' 吨';
    return ans({intent:'backlog', text:'当前全港待处理货物 '+backlog+'。', sources:[srcMetric('METRIC-BACKLOG','待处理货物',backlog)]});
  }
  if (terminal && /泊位|吞吐/.test(text) && !/船/.test(text)) return terminalAnswer(terminal);
  if (/谁|哪个|哪条|哪艘/.test(text) && /装卸|卸货|装货/.test(text) && /快|慢|效率/.test(text)) return shipEfficiency(/慢|最低/.test(text),terminal);
  if (/离港|出港|离开港口|离泊|要走|快走|快开船|要开船|快离开|要离开|要开走|要出发|要开了|出海/.test(text)) return departing(terminal);
  if (/船|艘/.test(text) && /效率|最快|最慢|最牛|最给力|最厉害|干得快|干得慢|速度快/.test(text)) return shipEfficiency(/最慢|最低|得慢/.test(text),terminal);
  if (/利用率|使用率|开工率|单箱|几箱|多少箱|一箱.*多久/.test(text) && !terminal && !/在途|运输中/.test(text)) return activity();
  if (/集装箱(?!码头)|货物|在途/.test(text) && /AGV|岸桥|卸船|装船|运输中/.test(text)) return findCargo(text);
  if (deviceScope(text) || /设备|机器|机械|检修|维修/.test(text)) return devicesOverview(text.replace(/维修/g,'检修'));
  if (/船|艘|锚地|待泊|等泊|在港(?!口|区)|等位|泊位/.test(text) && !/装船|卸船/.test(text)) return shipsOverview(text);
  const cargoQuery = /集装箱(?!码头)|货物|货品|在途|箱号|哪个箱|哪些箱|在运|货到哪|货在哪儿|货在哪|找.*货|送往|运往|发往|去.*的货|发到|运到/.test(text);
  const throughputQuery = /吞吐|货量|处理量|业务量|进度|多少吨|几吨|产量|同比|环比|预测|预估|预计|累计|吞了多少|完成了?多少|做了几吨|能做多少|能搞多少|能处理多少|多少活|干了多少|干多少|装卸了多少|做了多少|运了多少|运多少|处理了?多少|走了多少|过了多少|装了多少|卸了多少|多少货|搞了多少|搞定多少|干了几|处理多少|出了多少|装卸量|能做到|能到多少|能有多少|能干多少|还剩|剩多少|积压|待处理/.test(text);
  if (cargoQuery && (!throughputQuery || /在途|已入库|已完成的集装箱/.test(text))) return findCargo(text);
  if (terminal) return terminalAnswer(terminal);
  if (/压力|忙|工作量|拥堵|堵|爆满|吃紧|最闲|空闲|清闲|最空|最轻松|最紧张|负载|排队|货最多/.test(text)) return pressure(/最小|最低|最闲|空闲|清闲|最空|最轻松|最不忙/.test(text));
  if (throughputQuery) return throughput(text);
  if (/效率|装卸速度/.test(text)) return activity();
  if (/概况|总览|整体运行|运行情况|运营情况|啥情况|^((今天|现在|目前|这会儿|最近|港里|港口|港区|渔港|全港|舟山|整个|的|还|码头|整体|运行|运营|情况|这里|咋样了|咱们)+)(怎么样|咋样|还好吗|情况|啥情况|如何|正常吗|顺利吗|干得咋样|忙不忙|怎么样了|还好吧|有什么情况|状态|有什么事|正常不)?$|^你好$/.test(text)) return overview();
  return refuse('还无法确定你想查的港区信息。','可以说“哪里最忙”“哪些机器坏了”或“今天干了多少活”。查具体对象时也可以输入船名、箱号或设备号。');
}

