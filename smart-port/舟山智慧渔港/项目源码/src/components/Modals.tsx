import { useEffect, useMemo, useRef, useState } from 'react';
import { engine } from '../sim';
import { rawRecord } from '../sim/query';
import { fmtDateTime, fmtNum } from '../sim/util';
import { buildDoc, extractText } from '../ai/files';
import { QA_CASES, loadRecords, runAll, runCase, saveRecords, type QACase, type QARecord } from '../ai/qa';
import { loadAIConfig, saveAIConfig, type AIConfig } from '../ai/provider';
import { resetSimState } from '../sim';
import { useUI } from '../store';
import type { KBDoc } from '../types';

function Modal({ title, sub, onClose, children, wide }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="modal-mask" onClick={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-h">
          <div>
            <b>{title}</b>
            {sub && <span>{sub}</span>}
          </div>
          <button onClick={onClose}>关闭</button>
        </div>
        <div className="modal-b">{children}</div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 来源查看
export function SourceModal() {
  const modal = useUI((s) => s.modal);
  const ref = useUI((s) => s.sourceRef);
  const openModal = useUI((s) => s.openModal);
  const docs = useUI((s) => s.docs);
  if (modal !== 'source' || !ref) return null;

  let body: React.ReactNode = null;
  if ('docId' in ref) {
    const doc = docs.find((d) => d.id === ref.docId);
    if (!doc) body = <div className="empty">该资料已不存在。</div>;
    else
      body = (
        <>
          <div className="src-meta">
            <span>资料编号：{doc.id}</span>
            <span>版本：{doc.version}</span>
            <span>状态：{doc.status}</span>
            <span>更新时间：{doc.updatedAt}</span>
            <span>分类：{doc.category}</span>
          </div>
          <p className="src-summary">{doc.summary}</p>
          <table className="tbl">
            <thead>
              <tr>
                <th>条目</th>
                <th>内容</th>
              </tr>
            </thead>
            <tbody>
              {doc.entries.map((e) => (
                <tr key={e.key}>
                  <td>{e.label}</td>
                  <td>{e.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
  } else if ('metric' in ref) {
    const m = engine.metrics();
    body = (
      <>
        <div className="src-meta">
          <span>数据编号：{ref.metric}</span>
          <span>数据更新时间：{fmtDateTime(engine.time)}</span>
          <span>类型：统计快照</span>
        </div>
        <table className="tbl">
          <tbody>
            <tr><td>今日累计吞吐量</td><td>{fmtNum(m.todayCum)} 吨</td></tr>
            <tr><td>当前实时吞吐率</td><td>{fmtNum(m.realtimeRate)} 吨/小时</td></tr>
            <tr><td>今日预计最终吞吐量</td><td>{fmtNum(m.forecastFinal)} 吨</td></tr>
            <tr><td>本月累计吞吐量</td><td>{fmtNum(m.monthCum)} 吨</td></tr>
            <tr><td>同比 / 环比</td><td>{m.yoy}% / {m.mom}%</td></tr>
            <tr><td>未来 6 小时预测</td><td>{m.forecast6h.map((f) => `${String(f.hour).padStart(2, '0')}:00 ${fmtNum(f.value)} 吨`).join('；')}</td></tr>
            <tr><td>作业效率</td><td>设备利用率 {Math.round(m.utilization*100)}%，{m.boxRate} 箱/小时，平均每箱 {m.avgBoxMinutes} 分钟</td></tr>
            <tr><td>港区船舶</td><td>{engine.ships.length} 艘</td></tr>
            <tr><td>作业进度</td><td>已完成 {m.totalJobs} 箱，待处理 {fmtNum(m.backlog)} 吨</td></tr>
            <tr><td>设备状态统计</td><td>正常 {m.deviceCounts.normal} / 异常 {m.deviceCounts.warn} / 故障 {m.deviceCounts.fault} / 维护 {m.deviceCounts.maintenance}</td></tr>
            <tr><td>环境监测</td><td>{m.env.weather}，{m.env.windDir}风 {m.env.windLevel} 级，海况 {m.env.seaState} 级，浪高 {m.env.wave} 米，能见度 {m.env.visibility} 公里</td></tr>
          </tbody>
        </table>
      </>
    );
  } else {
    const rec = rawRecord(engine, ref.kind, ref.id);
    body = rec ? (
      <>
        <div className="src-meta">
          <span>数据更新时间：{fmtDateTime(engine.time)}</span>
          <span>类型：实时模拟数据</span>
        </div>
        <table className="tbl">
          <tbody>
            {Object.entries(rec.rows).map(([k, v]) => (
              <tr key={k}>
                <td>{k}</td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    ) : (
      <div className="empty">该原始记录已不存在（货物可能已完成转运并离场）。</div>
    );
  }

  return (
    <Modal title="信息来源 · 原始数据" sub="信息溯源" onClose={() => openModal('none')}>
      {body}
    </Modal>
  );
}

// ------------------------------------------------------------------ 知识库
export function KnowledgeModal() {
  const modal = useUI((s) => s.modal);
  const openModal = useUI((s) => s.openModal);
  const docs = useUI((s) => s.docs);
  const addUserDoc = useUI((s) => s.addUserDoc);
  const removeUserDoc = useUI((s) => s.removeUserDoc);
  const showToast = useUI((s) => s.showToast);
  const [sel, setSel] = useState<string>(docs[0]?.id ?? '');
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cur = docs.find((d) => d.id === sel) ?? docs[0];

  if (modal !== 'knowledge') return null;

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setLoading(true);
    try {
      const text = await extractText(f);
      const doc = buildDoc(f.name, text);
      addUserDoc(doc);
      setSel(doc.id);
      showToast(`已上传并解析：${doc.title}（${doc.entries.length} 个条目）`);
    } catch (e) {
      showToast(`解析失败：${(e as Error).message}`);
    } finally {
      setLoading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const groups = Array.from(new Set(docs.map((d) => d.category)));

  return (
    <Modal title="港口知识空间" sub={`${docs.length} 份资料 · 支持上传 PDF / TXT / DOCX`} onClose={() => openModal('none')} wide>
      <div className="kb">
        <div className="kb-side">
          <div className="kb-upload">
            <input ref={fileRef} type="file" accept=".pdf,.txt,.docx,.md,.csv,.json" onChange={(e) => onFile(e.target.files?.[0])} hidden />
            <button onClick={() => fileRef.current?.click()} disabled={loading}>
              {loading ? '解析中…' : '上传资料'}
            </button>
          </div>
          {groups.map((g) => (
            <div key={g} className="kb-group">
              <div className="kb-g-t">{g}</div>
              {docs
                .filter((d) => d.category === g)
                .map((d) => (
                  <div key={d.id} className={`kb-item ${d.id === cur?.id ? 'on' : ''} ${d.status === '已废止' ? 'old' : ''}`} onClick={() => setSel(d.id)}>
                    <span>{d.title}</span>
                    <small>
                      {d.version} · {d.status}
                    </small>
                  </div>
                ))}
            </div>
          ))}
        </div>
        <div className="kb-main">
          {cur && (
            <>
              <div className="kb-head">
                <div>
                  <b>{cur.title}</b>
                  <span>
                    {cur.version} · {cur.status} · 更新于 {cur.updatedAt} · 编号 {cur.id}
                  </span>
                </div>
                {cur.origin === 'user' && (
                  <button className="btn-danger" onClick={() => removeUserDoc(cur.id)}>
                    删除资料
                  </button>
                )}
              </div>
              <p className="src-summary">{cur.summary}</p>
              <table className="tbl">
                <thead>
                  <tr>
                    <th style={{ width: '32%' }}>条目</th>
                    <th>内容</th>
                  </tr>
                </thead>
                <tbody>
                  {cur.entries.map((e) => (
                    <tr key={e.key}>
                      <td>{e.label}</td>
                      <td>{e.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ 问答测试
export function QAModal() {
  const modal = useUI((s) => s.modal);
  const openModal = useUI((s) => s.openModal);
  const docs = useUI((s) => s.docs);
  const showToast = useUI((s) => s.showToast);
  const [records, setRecords] = useState<QARecord[]>(() => loadRecords());
  const [newQ, setNewQ] = useState('');
  const [newExpect, setNewExpect] = useState<QACase['expect']>('hit');
  const autoRan = useRef(false);

  useEffect(() => {
    if (modal === 'qa' && !autoRan.current && records.length === 0) {
      autoRan.current = true;
      const rs = runAll(docs);
      setRecords(rs);
      saveRecords(rs);
    }
  }, [modal, records.length, docs]);

  if (modal !== 'qa') return null;

  const persist = (list: QARecord[]) => {
    setRecords(list);
    saveRecords(list);
  };

  const runAllNow = () => {
    const rs = runAll(docs);
    persist(rs);
    showToast(`已运行 ${rs.length} 组问答测试`);
  };

  const addCase = () => {
    const q = newQ.trim();
    if (!q) return;
    const c: QACase = { id: `QA-C${records.length + 1}`, question: q, expect: newExpect, note: '自定义测试问题' };
    const r = runCase(c, docs);
    persist([r, ...records]);
    setNewQ('');
  };

  const toggle = (id: string, key: 'hit' | 'citationError' | 'conflictIdentified' | 'refusalCorrect') => {
    persist(records.map((r) => (r.id === id ? { ...r, [key]: !r[key], autoEvaluated: false } : r)));
  };

  const setRevised = (id: string, v: string) => persist(records.map((r) => (r.id === id ? { ...r, revisedAnswer: v } : r)));

  const stat = {
    total: records.length,
    hit: records.filter((r) => r.hit).length,
    cite: records.filter((r) => r.citationError).length,
    conflict: records.filter((r) => r.conflictIdentified).length,
    refuse: records.filter((r) => r.refusalCorrect).length,
  };

  return (
    <Modal title="AI 问答测试与记录" sub="记录原始回答、引用来源与质量判定" onClose={() => openModal('none')} wide>
      <div className="qa-top">
        <div className="qa-stats">
          <span>
            记录 <b>{stat.total}</b>
          </span>
          <span>
            命中 <b>{stat.hit}</b>
          </span>
          <span>
            引用错误 <b className={stat.cite ? 'bad' : ''}>{stat.cite}</b>
          </span>
          <span>
            识别冲突 <b>{stat.conflict}</b>
          </span>
          <span>
            拒答正确 <b>{stat.refuse}</b>
          </span>
        </div>
        <div className="qa-btns">
          <button onClick={runAllNow}>运行全部测试（{QA_CASES.length} 组）</button>
          <button onClick={() => persist([])}>清空记录</button>
        </div>
      </div>
      <div className="qa-add">
        <input value={newQ} placeholder="新增测试问题，例如：3号码头有多少待处理货物？" onChange={(e) => setNewQ(e.target.value)} />
        <select value={newExpect} onChange={(e) => setNewExpect(e.target.value as QACase['expect'])}>
          <option value="hit">期望：命中数据</option>
          <option value="conflict">期望：识别冲突</option>
          <option value="refuse">期望：拒答</option>
        </select>
        <button onClick={addCase}>添加并运行</button>
      </div>
      <div className="qa-list">
        {records.map((r) => (
          <div key={r.id} className="qa-card">
            <div className="qa-h">
              <span className="qa-id">{r.caseId}</span>
              <b>{r.question}</b>
              <span className={`qa-exp ${r.expect}`}>
                {r.expect === 'hit' ? '期望命中' : r.expect === 'conflict' ? '期望冲突识别' : '期望拒答'}
              </span>
              <span className="qa-time">{r.simTime}</span>
              <button onClick={() => persist(records.filter((x) => x.id !== r.id))}>删除</button>
            </div>
            <div className="qa-flags">
              <button className={r.hit ? 'on' : ''} onClick={() => toggle(r.id, 'hit')}>
                是否准确命中：{r.hit ? '是' : '否'}
              </button>
              <button className={r.citationError ? 'bad' : ''} onClick={() => toggle(r.id, 'citationError')}>
                是否存在引用错误：{r.citationError ? '是' : '否'}
              </button>
              <button className={r.conflictIdentified ? 'on' : ''} onClick={() => toggle(r.id, 'conflictIdentified')}>
                是否识别信息冲突：{r.conflictIdentified ? '是' : '否'}
              </button>
              <button className={r.refusalCorrect ? 'on' : ''} onClick={() => toggle(r.id, 'refusalCorrect')}>
                是否正确拒答：{r.refusalCorrect ? '是' : '否'}
              </button>
              <span className="qa-auto">{r.autoEvaluated ? '自动判定' : '人工修订'}</span>
            </div>
            <div className="qa-block">
              <label>AI 原始回答</label>
              <pre>{r.rawAnswer}</pre>
            </div>
            <div className="qa-block">
              <label>引用来源（{r.sources.length}）· {r.citationDetail}</label>
              <div className="qa-srcs">
                {r.sources.map((s) => (
                  <span key={s.sid}>
                    {s.title} {s.dataId}｜{s.field}：{s.value}
                  </span>
                ))}
                {!r.sources.length && <span>无引用来源</span>}
              </div>
            </div>
            {r.conflicts.length > 0 && (
              <div className="qa-block">
                <label>识别到的冲突</label>
                <div className="qa-srcs">
                  {r.conflicts.map((c) => (
                    <span key={c.field}>
                      {c.label}：{c.records.map((x) => `${x.title}${x.version}(${x.status})=${x.value}`).join(' / ')}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="qa-block">
              <label>修订后的回答（人工填写，留空表示无需修订）</label>
              <textarea value={r.revisedAnswer} placeholder="在此填写修订后的回答，用于对比检查 AI 回答质量" onChange={(e) => setRevised(r.id, e.target.value)} />
            </div>
            <div className="qa-note">测试说明：{r.note}</div>
          </div>
        ))}
        {!records.length && <div className="empty">暂无测试记录，点击"运行全部测试"生成。</div>}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ AI 设置
export function SettingsModal() {
  const modal = useUI((s) => s.modal);
  const openModal = useUI((s) => s.openModal);
  const showToast = useUI((s) => s.showToast);
  const [cfg, setCfg] = useState<AIConfig>(() => loadAIConfig());
  if (modal !== 'settings') return null;
  const save = () => {
    saveAIConfig(cfg);
    showToast(cfg.enabled && cfg.apiKey ? '已保存，AI 问答将使用外部大模型生成回答' : '已保存，当前使用本地规则引擎');
    openModal('none');
  };
  return (
    <Modal title="AI 接口设置" sub="默认使用本地规则引擎，可选接入兼容 OpenAI 的大模型" onClose={() => openModal('none')}>
      <div className="set">
        <p className="set-note">
          当前系统未内置任何大模型 API Key。默认由本地智能问答模拟层完成：自然语言关键词识别 → 港口数据查询 → 多条件筛选 → 结构化结果 → 三维场景定位。
          如需接入真实大模型，请在下方填写你自己的接口信息（仅保存在本机浏览器）。
        </p>
        <label className="set-row">
          <span>启用外部大模型</span>
          <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
        </label>
        <label className="set-row">
          <span>接口地址（Base URL）</span>
          <input value={cfg.baseUrl} onChange={(e) => setCfg({ ...cfg, baseUrl: e.target.value })} placeholder="https://api.openai.com/v1" />
        </label>
        <label className="set-row">
          <span>API Key</span>
          <input type="password" value={cfg.apiKey} onChange={(e) => setCfg({ ...cfg, apiKey: e.target.value })} placeholder="sk-..." />
        </label>
        <label className="set-row">
          <span>模型名称</span>
          <input value={cfg.model} onChange={(e) => setCfg({ ...cfg, model: e.target.value })} placeholder="gpt-4o-mini" />
        </label>
        <div className="set-btns">
          <button onClick={save}>保存设置</button>
          <button
            className="btn-danger"
            onClick={() => {
              if (confirm('将清除本地保存的模拟系统状态并重新开始仿真，确定继续？')) resetSimState();
            }}
          >
            重置模拟系统状态
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function useDocCount() {
  const docs = useUI((s) => s.docs);
  return useMemo(() => docs.length, [docs]);
}

export type { KBDoc };
