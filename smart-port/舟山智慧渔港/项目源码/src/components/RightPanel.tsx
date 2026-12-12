import { engine } from '../sim';
import { useUI } from '../store';
import { fmtTime } from '../sim/util';
import { STATUS_COLOR, STATUS_LABEL, Section } from './common';
import type { DeviceType } from '../types';

const TYPE_ORDER: DeviceType[] = ['岸桥起重机', '场桥起重机', 'AGV自动运输车', '船舶装卸设备', '港口输送设备', '冷链仓储设备'];

export function RightPanel() {
  const panel = useUI(s => s.panel);
  const toggle = useUI((s) => s.togglePanel);
  const devices = useUI((s) => s.snap.devices);
  const faults = useUI((s) => s.snap.faults);
  const m = useUI((s) => s.snap.metrics);
  const focusEntity = useUI((s) => s.focusEntity);
  const refresh = useUI((s) => s.refresh);
  const showToast = useUI((s) => s.showToast);
  const active = faults.filter((f) => f.status !== '已恢复');

  const trigger = () => {
    const f = engine.triggerFault();
    refresh();
    showToast(f ? `已模拟故障：${f.deviceName} · ${f.faultType}` : '当前没有可用于模拟故障的正常设备');
  };
  const dispatch = (id: string) => {
    engine.dispatchFault(id);
    refresh();
  };
  const resolve = (id: string) => {
    engine.resolveFault(id);
    refresh();
  };

  if (panel !== 'right' && panel !== 'alerts') return null;

  return (
    <aside className="panel right">
      <div className="panel-h">
        <span>设备监控</span>
        <button onClick={() => toggle(panel)}>收起</button>
      </div>
      <div className="tabs">
        <button className={panel==='right'?'on':''} onClick={()=>panel!=='right' && toggle('right')}>设备清单</button>
        <button className={panel==='alerts'?'on':''} onClick={()=>panel!=='alerts' && toggle('alerts')}>故障预警 · {active.length}</button>
      </div>
      <div className="panel-b" key={panel}>{panel==='right' ?
        <Section title="设备运行状态" tag={`${devices.length} 台`}>
          <div className="status-sum">
            {(['normal', 'warn', 'fault', 'maintenance'] as const).map((k) => (
              <div key={k} className="st-item">
                <i style={{ background: STATUS_COLOR[k] }} />
                <span>{STATUS_LABEL[k]}</span>
                <b>{m.deviceCounts[k]}</b>
              </div>
            ))}
          </div>
          <div className="dev-groups">
            {TYPE_ORDER.map((t) => {
              const list = devices.filter((d) => d.type === t);
              if (!list.length) return null;
              return (
                <div key={t} className="dev-group">
                  <div className="dev-type">
                    {t}
                    <span>{list.length}</span>
                  </div>
                  <div className="dev-chips">
                    {list.map((d) => (
                      <button
                        key={d.id}
                        className={`chip ${d.status}`}
                        aria-label={d.name+" · "+STATUS_LABEL[d.status]}
                        onClick={() => focusEntity('device', d.id)}
                        title={`${d.name} · ${STATUS_LABEL[d.status]}（点击定位）`}
                      >
                        <i style={{ background: STATUS_COLOR[d.status] }} />
                        {d.id.replace(/^[A-Z]+-/, '')}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Section> :
        <Section title="故障预警" tag={active.length ? `${active.length} 项` : '无'}>
          <div className="fault-actions">
            <button className="btn-warn" onClick={trigger}>
              模拟故障
            </button>
            <span className="hint">故障会自动产生、派单并恢复</span>
          </div>
          {active.length === 0 && <div className="empty">当前无故障或异常设备</div>}
          <div className="fault-list">
            {active.map((f) => (
              <div key={f.id} className={`fault-card ${f.level === '严重' ? 'sev' : 'warn'}`} onClick={() => focusEntity('device', f.deviceId)}>
                <div className="fc-top">
                  <span className="fc-id">{f.deviceId}</span>
                  <span className="fc-name">{f.deviceName}</span>
                  <span className={`fc-level ${f.level === '严重' ? 'sev' : 'warn'}`}>{f.level}</span>
                </div>
                <div className="fc-row">
                  <span>故障类型</span>
                  <b>{f.faultType}</b>
                </div>
                <div className="fc-row">
                  <span>发生时间</span>
                  <b>{fmtTime(f.occurredAt)}</b>
                </div>
                <div className="fc-row">
                  <span>处理状态</span>
                  <b>{f.status}</b>
                </div>
                <div className="fc-row">
                  <span>预计恢复</span>
                  <b>{fmtTime(f.recoverAt)}</b>
                </div>
                <div className="fc-btns" onClick={(e) => e.stopPropagation()}>
                  <button disabled={f.status !== '待处理'} onClick={() => dispatch(f.id)}>
                    派单处理
                  </button>
                  <button onClick={() => resolve(f.id)}>标记恢复</button>
                  <button onClick={() => focusEntity('device', f.deviceId)}>定位</button>
                </div>
              </div>
            ))}
          </div>
        </Section>}
      </div>
    </aside>
  );
}
