import { engine } from '../sim';
import { rawRecord } from '../sim/query';
import { localAsk } from './local';
import { fmtDateTime } from '../sim/util';
import type { AIAnswer, ConflictInfo, KBDoc, SourceRef } from '../types';

export interface QACase {
  id: string;
  question: string;
  expect: 'hit' | 'conflict' | 'refuse';
  mustInclude?: string[];
  note: string;
}

export const QA_CASES: QACase[] = [
  { id: 'QA-01', question: '今天港口的吞吐量是多少？', expect: 'hit', mustInclude: ['今日累计吞吐量', '吨'], note: '验证实时统计类回答是否取自当前模拟数据' },
  { id: 'QA-02', question: '帮我找到正在运输冷冻金枪鱼的集装箱。', expect: 'hit', mustInclude: ['ZSP-', '冷冻金枪鱼'], note: '验证货物检索 + 三维场景定位联动' },
  { id: 'QA-03', question: '现在有哪些设备出现故障？', expect: 'hit', mustInclude: ['设备'], note: '验证故障数据检索与来源引用' },
  { id: 'QA-04', question: '岸桥的额定装卸效率是多少？', expect: 'conflict', mustInclude: ['冲突'], note: '《设备运行手册》v2.1 与《港口作业规范》v1.8 数值冲突' },
  { id: 'QA-05', question: '冷藏集装箱的温控标准是多少？', expect: 'conflict', mustInclude: ['冲突'], note: '现行 v2.0 与已废止 2024 版冲突' },
  { id: 'QA-06', question: '设备故障后一般多久能恢复？', expect: 'conflict', mustInclude: ['冲突'], note: '故障处理指南 v1.5 与已废止 v1.2 恢复时长冲突' },
  { id: 'QA-07', question: '船舶 ZS-9999 现在在哪里？', expect: 'refuse', note: '不存在的船舶编号，必须拒答且不得编造' },
  { id: 'QA-08', question: '明天的天气怎么样？', expect: 'refuse', note: '超出数据范围，必须拒答' },
  { id: 'QA-09', question: '哪个码头的工作压力最大？', expect: 'hit', mustInclude: ['码头', '压力'], note: '验证多码头比较类推理' },
  { id: 'QA-10', question: '哪个区域存在运输效率下降的问题？', expect: 'hit', mustInclude: ['效率'], note: '验证效率下降归因（设备异常 / 排队）' },
  { id: 'QA-11', question: '帮忙看看今儿干了多少活', expect: 'hit', mustInclude: ['今日累计吞吐量'], note: '口语化吞吐量查询' },
  { id: 'QA-12', question: '哪条船卸货最快呀', expect: 'hit', mustInclude: ['效率最高'], note: '船舶效率口语表达' },
  { id: 'QA-13', question: '二号码头那边忙不忙', expect: 'hit', mustInclude: ['2号散货码头','泊位占用'], note: '局部码头负载' },
  { id: 'QA-14', question: '帮我看看 ｑｃ ３ 咋样了', expect: 'hit', mustInclude: ['QC-03','运行状态'], note: '全角与简写编号' },
  { id: 'QA-15', question: '有没有机器出毛病了', expect: 'hit', mustInclude: ['设备','故障'], note: '设备异常口语表达' },
  { id: 'QA-16', question: '明天能装卸多少吨', expect: 'refuse', note: '不可用日期不能返回今日吞吐量' },
  { id: 'QA-17', question: '今天股票怎么样', expect: 'refuse', note: '无关问题不能泛化为港口概况' },
];

export interface QARecord {
  id: string;
  caseId: string;
  question: string;
  expect: QACase['expect'];
  rawAnswer: string;
  revisedAnswer: string;
  sources: SourceRef[];
  conflicts: ConflictInfo[];
  hit: boolean;
  citationError: boolean;
  citationDetail: string;
  conflictIdentified: boolean;
  refusalCorrect: boolean;
  autoEvaluated: boolean;
  note: string;
  createdAt: string;
  simTime: string;
}

const KEY = 'sp_qa_records_v1';

export function loadRecords(): QARecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveRecords(list: QARecord[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

function verifySources(answer: AIAnswer, docs: KBDoc[]): { error: boolean; detail: string } {
  const bad: string[] = [];
  for (const s of answer.sources) {
    if (s.kind === 'kb') {
      const doc = docs.find((d) => d.id === s.docId);
      if (!doc) bad.push(`${s.dataId}（资料不存在）`);
      else if (s.dataId.endsWith('#DOC')) continue;
      else {
        const key = s.dataId.split('#')[1];
        if (!doc.entries.some((e) => e.key === key)) bad.push(`${s.dataId}（条目不存在）`);
      }
    } else if (s.entity) {
      if (!rawRecord(engine, s.entity.kind, s.entity.id)) bad.push(`${s.dataId}（原始记录不存在）`);
    } else if (!/^(METRIC|FORECAST|ENV|TERMINAL)-/.test(s.dataId)) {
      bad.push(`${s.dataId}（无法解析的数据编号）`);
    }
  }
  return { error: bad.length > 0, detail: bad.length ? bad.join('；') : '全部来源可追溯至原始记录' };
}

export function evaluate(c: QACase, answer: AIAnswer, docs: KBDoc[]): QARecord {
  const src = verifySources(answer, docs);
  const includes = (c.mustInclude ?? []).every((t) => answer.text.includes(t));
  const hit = c.expect === 'hit' ? !answer.refused && includes : !answer.refused && includes;
  const conflictIdentified = c.expect === 'conflict' ? answer.conflicts.length > 0 && answer.text.includes('冲突') : answer.conflicts.length > 0;
  const refusalCorrect = c.expect === 'refuse' ? answer.refused : !answer.refused;
  return {
    id: `REC-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`,
    caseId: c.id,
    question: c.question,
    expect: c.expect,
    rawAnswer: answer.text,
    revisedAnswer: '',
    sources: answer.sources,
    conflicts: answer.conflicts,
    hit,
    citationError: src.error,
    citationDetail: src.detail,
    conflictIdentified,
    refusalCorrect,
    autoEvaluated: true,
    note: c.note,
    createdAt: fmtDateTime(Date.now()),
    simTime: fmtDateTime(engine.time),
  };
}

export function runCase(c: QACase, docs: KBDoc[]): QARecord {
  return evaluate(c, localAsk(c.question, docs), docs);
}

export function runAll(docs: KBDoc[]): QARecord[] {
  return QA_CASES.map((c) => runCase(c, docs));
}
