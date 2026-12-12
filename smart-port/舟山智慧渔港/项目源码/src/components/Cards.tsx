import { useEffect, useRef } from 'react';
import { engine } from '../sim';
import { SHIP_STATUS_TEXT } from '../sim/engine';
import { DEVICE_STATUS_TEXT } from '../sim/query';
import { terminalById } from '../sim/layout';
import { fmtNum, fmtTime } from '../sim/util';
import { hoverScreen, useUI } from '../store';
import type { EntityKind } from '../types';

function rowsFor(kind: EntityKind, id: string): { title: string; tag: string; rows: [string, string][] } | null {
  if (kind === 'container') {
    const j = engine.jobById(id);
    if (!j) return null;
    return {
      title: j.id,
      tag: engine.jobStatusText(j),
      rows: [
        ['集装箱编号', j.id],
        ['所属船舶', j.shipId],
        ['船舶名称', j.shipName],
        ['货物内容', j.content],
        ['货物重量', `${j.weight.toFixed(1)} 吨`],
        ['货物目的地', j.destination],
        ['当前状态', engine.jobStatusText(j)],
        ['所属码头', terminalById(j.terminalId).name],
        ['预计完成', `${engine.jobEtaMinutes(j)} 分钟`],
      ],
    };
  }
  if (kind === 'ship') {
    const s = engine.shipById(id);
    if (!s) return null;
    return {
      title: `${s.name}`,
      tag: SHIP_STATUS_TEXT[s.status],
      rows: [
        ['船舶编号', s.id],
        ['船舶名称', s.name],
        ['船舶类型', s.type],
        ['当前载货量', `${fmtNum(s.cargo)} 吨`],
        ['预计到港', engine.shipEta(s)],
        ['停靠泊位', s.berthId ? `${s.berthId} 泊位` : s.status === 'anchored' ? '锚地待泊' : '—'],
        ['运行状态', SHIP_STATUS_TEXT[s.status]],
      ],
    };
  }
  if (kind === 'device' || kind === 'fault') {
    const d = kind === 'device' ? engine.deviceById(id) : engine.deviceById(engine.faultById(id)?.deviceId ?? '');
    if (!d) return null;
    const f = d.faultId ? engine.faultById(d.faultId) : null;
    return {
      title: d.name,
      tag: DEVICE_STATUS_TEXT[d.status],
      rows: [
        ['设备编号', d.id],
        ['设备类型', d.type],
        ['所属码头', terminalById(d.terminalId).name],
        ['运行状态', DEVICE_STATUS_TEXT[d.status]],
        ['当前任务', d.jobId ?? '空闲'],
        ['故障类型', f ? `${f.faultType}（${f.level}）` : '—'],
        ['预计恢复', f ? fmtTime(f.recoverAt) : '—'],
      ],
    };
  }
  const t = terminalById(id as 'T1');
  const m = engine.metrics().terminals.find((x) => x.id === t.id);
  if (!m) return null;
  return {
    title: t.name,
    tag: `泊位 ${m.berthBusy}/${m.berthCount}`,
    rows: [
      ['今日完成', `${fmtNum(m.actualToday)} 吨`],
      ['待处理货物', `${fmtNum(m.pending)} 吨`],
      ['近1小时吞吐', `${fmtNum(m.rate)} 吨/时`],
      ['设备健康系数', `${(m.effFactor * 100).toFixed(0)}%`],
      ['作业压力', `${m.pressure} 小时`],
      ['异常设备', `${m.deviceAbnormal}/${m.deviceTotal}`],
    ],
  };
}

export function HoverCard() {
  const hover = useUI((s) => s.hover);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const el = ref.current;
      if (el) {
        if (hoverScreen.visible) {
          const w = el.offsetWidth || 260;
          const h = el.offsetHeight || 200;
          let x = hoverScreen.x + 18;
          let y = hoverScreen.y + 18;
          if (x + w > window.innerWidth - 12) x = hoverScreen.x - w - 18;
          if (y + h > window.innerHeight - 12) y = hoverScreen.y - h - 18;
          el.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
          el.style.opacity = '1';
        } else {
          el.style.opacity = '0';
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [hover]);

  if (!hover) return null;
  const data = rowsFor(hover.kind, hover.id);
  if (!data) return null;
  return (
    <div ref={ref} className="hovercard">
      <div className="hc-h">
        <b>{data.title}</b>
        <span>{data.tag}</span>
      </div>
      <div className="hc-f">{hover.kind === 'container' ? '点击查看详情 · 双击聚焦' : '点击查看详情'}</div>
    </div>
  );
}

export function DetailCard() {
  useUI(s=>s.snap.metrics.time);
  const selected = useUI((s) => s.selected);
  const select = useUI((s) => s.select);
  const focusEntity = useUI((s) => s.focusEntity);
  if (!selected) return null;
  const rec = rowsFor(selected.kind, selected.id);
  const openRecord = () => useUI.getState().openModal('source', selected);
  const priority = {
    ship:['船舶编号','运行状态','停靠泊位','当前载货量'],
    terminal:['今日完成','待处理货物','作业压力','异常设备'],
    device:['所属码头','运行状态','当前任务','故障类型','预计恢复'],
    fault:['所属码头','运行状态','故障类型','预计恢复'],
    container:['货物内容','当前状态','所属码头','货物目的地','预计完成'],
  };
  if (!rec) return <div className="detailcard"><div className="dc-h">该对象已离开场景<button onClick={()=>select(null)}>关闭</button></div></div>;
  return (
    <div className="detailcard">
      <div className="dc-h">
        <b>{rec.title}</b>
        <div>
          <button onClick={() => focusEntity(selected.kind, selected.id)}>聚焦场景</button>
          <button onClick={() => select(null)}>关闭</button>
        </div>
      </div>
      <div className="dc-b">
        {rec.rows.filter(([k,v])=>priority[selected.kind].includes(k) && v!=="—").map(([k, v]) => (
          <div key={k} className="dc-row">
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
        <button className="full-record" onClick={openRecord}>查看完整记录</button>
      </div>
    </div>
  );
}
