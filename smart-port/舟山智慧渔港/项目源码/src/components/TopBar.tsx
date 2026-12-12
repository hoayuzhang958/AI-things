import { Lighthouse } from './Maritime';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import { useUI } from '../store';
import { fmtDate, fmtTimeSec } from '../sim/util';
import { Icon } from './Icon';

export function Menu({title,label,children}:{title:string;label:ReactNode;children:ReactNode}) {
  const [open,setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e:PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) };
    const escape = (e:KeyboardEvent) => { if(e.key==='Escape'){e.preventDefault(); setOpen(false)} };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape);
    return () => { document.removeEventListener('pointerdown',outside); document.removeEventListener('keydown',escape) };
  },[open]);
  return <div ref={root} className="menu">
    <button title={title} aria-label={title} aria-expanded={open} onClick={()=>setOpen(!open)}>{label}</button>
    {open && <div className="popover" onClick={e=>{if((e.target as Element).closest('button')) setOpen(false)}}>{children}</div>}
  </div>
}

const nav = [[null,'map','港区总览'], ['left','chart','运营分析'], ['right','cpu','设备监控'], ['bottom','log','运行日志']] as const;

export function TopBar() {
  const m = useUI(s => s.snap.metrics);
  const {env} = m;
  const panel = useUI(s=>s.panel);
  const toggle = useUI(s=>s.togglePanel);
  const open = useUI(s=>s.openModal);
  const preset = useUI(s=>s.preset);
  const paused = useUI(s=>s.paused);
  const speed = useUI(s=>s.speed);
  return <header className="topbar">
    <div className="brand">
      <Lighthouse />
      <div>舟山智慧渔港<small>ZHOUSHAN PORT</small></div>
    </div>
    <nav>{nav.map(([id,icon,title])=><button key={title} aria-pressed={id===panel || (id==='right' && panel==='alerts')} onClick={()=>{
      if(id) toggle(id); else {if(panel) toggle(panel); preset('reset')}
    }}><Icon name={icon}/>{title}</button>)}</nav>
    <div className="tools">
      <Menu title="天气与海况" label={<><Icon name="weather" size={21}/><span>{env.weather}　{env.temp}°C</span></>}>
        <b>{env.weather} · {env.temp} °C</b><p>{env.windDir}风 {env.windLevel} 级 · 海况 {env.seaState} 级</p><p>浪高 {env.wave} m · 能见度 {env.visibility} km</p>
      </Menu>
      <i/>
      <Menu title="模拟时间与速度" label={<><span className="date">{fmtDate(m.time)}</span><strong>{fmtTimeSec(m.time)}</strong><Icon name="down" size={14}/></>}>
        <b>{fmtDate(m.time)} · 模拟速度</b>{[10,30,90].map((v,i)=><button key={v} className={v===speed?'on':''} onClick={()=>useUI.getState().setSpeed(v)}>{['慢速','标准','快速'][i]} · {v}×</button>)}
      </Menu>
      <button className="pause" aria-label={paused?'继续模拟':'暂停模拟'} title={paused?'继续模拟':'暂停模拟'} onClick={useUI.getState().togglePause}><Icon name={paused?'play':'pause'} size={15}/></button>
      <i/>
      <Menu title="知识库与设置" label={<Icon name="settings" size={21}/>}>
        <button onClick={()=>open('knowledge')}>知识库</button><button onClick={()=>open('qa')}>问答测试</button><button onClick={()=>open('settings')}>AI 设置</button>
      </Menu>
    </div>
  </header>
}
