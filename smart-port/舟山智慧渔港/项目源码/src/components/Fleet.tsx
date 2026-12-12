import { engine } from '../sim';
import { SHIP_STATUS_TEXT } from '../sim/engine';
import { fmtNum } from '../sim/util';
import { useUI } from '../store';

export function Fleet() {
  const panel = useUI(s=>s.panel);
  const ids = useUI(s=>s.snap.shipIds);
  const { togglePanel,focusEntity } = useUI.getState();
  if(panel!=='ships') return null;
  return <aside className="panel fleet">
    <div className="panel-h">港区船舶 · {ids.length} 艘<button onClick={()=>togglePanel('ships')}>收起</button></div>
    <div className="panel-b">{engine.ships.map(s=><button key={s.id} onClick={()=>focusEntity('ship',s.id)}>
      <span><b>{s.name}</b>　{s.id}</span><span>{SHIP_STATUS_TEXT[s.status]} {s.berthId}</span>
      <small>{s.type}　载货 {fmtNum(s.cargo)} 吨</small>
    </button>)}</div>
  </aside>
}
