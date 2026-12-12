import { useUI } from '../store';
import { fmtTimeSec } from '../sim/util';

export function BottomBar() {
  const open = useUI((s) => s.panel === 'bottom');
  const toggle = useUI((s) => s.togglePanel);
  const logs = useUI((s) => s.snap.logs);
  const focusEntity = useUI((s) => s.focusEntity);

  if (!open) return null;


  const locate = (l: (typeof logs)[number]) => {
    if (l.refKind && l.refId) focusEntity(l.refKind, l.refId);
  };

  return (
    <div className="panel">
      <div className="panel-h">
        <span>运行日志</span>
        <button onClick={() => toggle('bottom')}>收起</button>
      </div>
      <div className="panel-b">
        <div className="logs">
          {logs.slice(0, 30).map((l) => (
            <div key={l.id} className={`log-row ${l.level} ${l.refId ? 'click' : ''}`} onClick={() => locate(l)}>
              <span className="tl-dot"/><span className="log-t">{fmtTimeSec(l.time)}</span>
              <span className="log-x">{l.text}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
