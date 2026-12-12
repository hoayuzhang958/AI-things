import { Compass, Pictogram } from './Maritime';
import { PRESETS, useUI } from '../store';
import { fmtNum } from '../sim/util';
import { Icon } from './Icon';
import { Menu } from './TopBar';

const layerNames = { terminals:'码头标注', ships:'船舶名称', channel:'航道与锚地', faults:'设备预警' };
export function ViewControls() {
  const m = useUI(s=>s.snap.metrics);
  const ships = useUI(s=>s.snap.shipIds);
  const panel = useUI(s=>s.panel);
  const layers = useUI(s=>s.layers);
  const paused = useUI(s=>s.paused);
  const {togglePanel, preset, toggleLayer, zoom} = useUI.getState();
  const alerts = m.deviceCounts.fault + m.deviceCounts.warn;
  const stats = [
    ['left','cube','今日吞吐量',fmtNum(m.todayCum),'吨'],
    ['ships','ship','港区船舶',ships.length,'艘'],
    ['right','pulse','设备利用率',Math.round(m.utilization*100),'%'],
    ['alerts','alert','当前预警',alerts,'项'],
  ] as const;
  return <>
    <div className="scene-title">
      <Compass onClick={()=>preset('top')}/>
      <div><h1>舟山港区</h1><span className={paused?'simulation stopped':'simulation'}><i/>{paused?'模拟暂停':'模拟运行中'}</span></div>
    </div>
    <div className="viewctl">
      <Menu title="切换视角" label={<><Icon name="cube"/>切换视角<Icon name="down" size={14}/></>}>
        {Object.entries(PRESETS).map(([id,p])=><button key={id} onClick={()=>preset(id)}>{p.label}</button>)}
      </Menu>
      <Menu title="图层" label={<><Icon name="layers"/>图层</>}>
        {(Object.keys(layerNames) as Array<keyof typeof layers>).map(k=><label key={k}><input type="checkbox" checked={layers[k]} onChange={()=>toggleLayer(k)}/>{layerNames[k]}</label>)}
      </Menu>
    </div>
    <div className="map-tools">
      <button title="全景复位" aria-label="全景复位" onClick={()=>preset('reset')}><Icon name="target" size={21}/></button>
      <button title="放大" aria-label="放大" onClick={()=>zoom(.74)}><Icon name="plus" size={21}/></button>
      <button title="缩小" aria-label="缩小" onClick={()=>zoom(1.35)}><Icon name="minus" size={21}/></button>
      <Menu title="操作指南" label={<Icon name="help"/>}><b>场景操作</b><p>单击查看详情，双击聚焦</p><p>左键旋转，右键平移，滚轮缩放</p><p>Esc 逐层关闭详情与面板</p></Menu>
    </div>
    <div className="scale" aria-hidden><span>500 m</span><i/></div>
    <div className="dock">
      {stats.map(([id,icon,label,value,unit])=><button key={id} onClick={()=>togglePanel(id)}>
        <i><Pictogram name={icon}/></i>
        <div>{label}<strong>{value}<small>{unit}</small></strong></div><Icon name="next" size={16}/>
      </button>)}
    </div>
    {panel!=='chat' && <button className="ask" onClick={()=>togglePanel('chat')}><Icon name="message" size={22}/>港口助手</button>}
  </>
}
