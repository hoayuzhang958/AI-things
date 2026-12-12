import { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { engine } from '../sim';
import { useUI } from '../store';
import { EChart, RollNumber, Section } from './common';

const AXIS = {
  axisLine: { lineStyle: { color: 'rgba(81,96,86,0.35)' } },
  axisLabel: { color: '#53645d', fontSize: 12 },
  splitLine: { lineStyle: { color: 'rgba(81,96,86,0.10)' } },
};

export function LeftPanel() {
  const open = useUI((s) => s.panel === 'left');
  const toggle = useUI((s) => s.togglePanel);
  const m = useUI((s) => s.snap.metrics);
  const focusEntity = useUI((s) => s.focusEntity);

  const hourlyOpt = useMemo<EChartsOption>(() => {
    const hours = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}`);
    const actual = m.hourlyActual.map((v, i) => (i <= m.hour ? v : null));
    return {
      grid: { left: 38, right: 10, top: 24, bottom: 20 },
      tooltip: { trigger: 'axis', backgroundColor: 'rgba(255,254,247,0.92)', borderColor: '#c6d1c5', textStyle: { color: '#273e37', fontSize: 13 } },
      legend: { top: 0, right: 0, itemWidth: 12, itemHeight: 6, textStyle: { color: '#4d5a50', fontSize: 12 } },
      xAxis: { type: 'category', data: hours, ...AXIS, axisTick: { show: false } },
      yAxis: { type: 'value', ...AXIS, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => `${v / 1000}k` } },
      series: [
        {
          name: '实际',
          type: 'line',
          data: actual,
          smooth: true,
          symbol: 'none',
          lineStyle: { color: '#187464', width: 2 },
          areaStyle: { color: 'rgba(26,117,97,0.16)' },
        },
        {
          name: '预测',
          type: 'line',
          data: m.hourlyPredicted.map((v,i)=>i<m.hour || !v ? null : v),
          smooth: true,
          symbol: 'none',
          lineStyle: { color: '#ce512d', width: 1.5, type: 'dashed' },
        },
      ],
    };
  }, [m]);

  const terminalOpt = useMemo<EChartsOption>(
    () => ({
      grid: { left: 44, right: 10, top: 24, bottom: 20 },
      tooltip: { trigger: 'axis', backgroundColor: 'rgba(255,254,247,0.92)', borderColor: '#c6d1c5', textStyle: { color: '#273e37', fontSize: 13 } },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 6, textStyle: { color: '#4d5a50', fontSize: 12 } },
      xAxis: { type: 'category', data: m.terminals.map((t) => t.short), ...AXIS, axisTick: { show: false } },
      yAxis: { type: 'value', ...AXIS, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => `${v / 1000}k` } },
      series: [
        { name: '今日实际', type: 'bar', barWidth: 14, data: m.terminals.map((t) => t.actualToday), itemStyle: { color: '#187464', borderRadius: [2, 2, 0, 0] } },
        { name: '今日预测', type: 'bar', barWidth: 14, data: m.terminals.map((t) => t.forecastToday), itemStyle: { color: 'rgba(223,106,52,0.45)', borderColor: '#ce512d', borderWidth: 1, borderType: 'dashed', borderRadius: [2, 2, 0, 0] } },
      ],
    }),
    [m],
  );

  const forecastOpt = useMemo<EChartsOption>(
    () => ({
      grid: { left: 38, right: 10, top: 24, bottom: 20 },
      tooltip: { trigger: 'axis', backgroundColor: 'rgba(255,254,247,0.92)', borderColor: '#c6d1c5', textStyle: { color: '#273e37', fontSize: 13 } },
      legend: { top: 0, right: 0, itemWidth: 12, itemHeight: 6, textStyle: { color: '#4d5a50', fontSize: 12 } },
      xAxis: { type: 'category', data: m.forecast6h.map((f) => `${String(f.hour).padStart(2, '0')}:00`), ...AXIS, axisTick: { show: false } },
      yAxis: { type: 'value', ...AXIS, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => `${v / 1000}k` } },
      series: [
        {
          name: '预测吞吐',
          type: 'line',
          data: m.forecast6h.map((f) => f.value),
          smooth: true,
          symbol: 'circle',
          symbolSize: 5,
          lineStyle: { color: '#ce512d', width: 2, type: 'dashed' },
          itemStyle: { color: '#ce512d' },
          areaStyle: { color: 'rgba(223,106,52,0.12)' },
        },
        {
          name: '当前实时',
          type: 'line',
          data: m.forecast6h.map(() => m.realtimeRate),
          symbol: 'none',
          lineStyle: { color: '#187464', width: 1.2, type: 'dotted' },
        },
      ],
    }),
    [m],
  );

  const gaugeOpt = useMemo<EChartsOption>(
    () => ({
      series: [
        {
          type: 'gauge',
          startAngle: 210,
          endAngle: -30,
          min: 0,
          max: 100,
          radius: '92%',
          center: ['50%', '60%'],
          progress: { show: true, width: 8, itemStyle: { color: m.utilization > 0.85 ? '#ff9f43' : '#187464' } },
          axisLine: { lineStyle: { width: 8, color: [[1, 'rgba(81,96,86,0.18)']] } },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          pointer: { width: 3, length: '62%', itemStyle: { color: '#273e37' } },
          detail: { valueAnimation: true, fontSize: 18, color: '#273e37', offsetCenter: [0, '32%'], formatter: '{value}%' },
          title: { show: true, offsetCenter: [0, '72%'], fontSize: 12, color: '#53645d' },
          data: [{ value: Math.round(m.utilization * 100), name: '设备利用率' }],
        },
      ],
    }),
    [m.utilization],
  );

  const [tab,setTab] = useState(0);
  if (!open) return null;

  const inTransit = engine.jobs.filter((j) => !j.done).length;
  const curHour = m.hourlyActual[m.hour] ?? 0;
  const topShips = m.shipEff.slice(0, 3);
  const maxEff = Math.max(1, topShips[0]?.value ?? 1);

  return (
    <aside className="panel left">
      <div className="panel-h">
        <span>运营分析</span>
        <button onClick={() => toggle('left')}>收起</button>
      </div>
      <div className="tabs">{['吞吐量','作业效率','预测对比'].map((label,i)=><button key={label} className={tab===i?'on':''} onClick={()=>setTab(i)}>{label}</button>)}</div>
      <div className="panel-b" key={tab}>
        {tab===0 && <>
        <Section title="核心吞吐量" tag="实时">
          <div className="kpi big">
            <label>今日累计吞吐量</label>
            <div className="kpi-v">
              <RollNumber value={m.todayCum} />
              <small>吨</small>
            </div>
          </div>
          <div className="kpi-grid">
            <div className="kpi">
              <label>当前实时吞吐率</label>
              <div className="kpi-v">
                <RollNumber value={m.realtimeRate} />
                <small>吨/时</small>
              </div>
            </div>
            <div className="kpi">
              <label>今日预计吞吐量</label>
              <div className="kpi-v">
                <RollNumber value={m.forecastFinal} />
                <small>吨</small>
              </div>
            </div>
            <div className="kpi">
              <label>本月累计</label>
              <div className="kpi-v">
                <RollNumber value={m.monthCum} />
                <small>吨</small>
              </div>
            </div>
            <div className="kpi">
              <label>同比 / 环比</label>
              <div className="kpi-v small">
                <span className={m.yoy >= 0 ? 'up' : 'down'}>{m.yoy >= 0 ? '+' : ''}{m.yoy}%</span>
                <span className="sep">/</span>
                <span className={m.mom >= 0 ? 'up' : 'down'}>{m.mom >= 0 ? '+' : ''}{m.mom}%</span>
              </div>
            </div>
          </div>
        </Section>

        <Section title="每小时货物处理量" tag="实际 vs 预测">
          <EChart option={hourlyOpt} height={184} />
        </Section></>}
        {tab===1 && <Section title="实时吞吐效率" tag="效率">
          <div className="eff-row">
            <div className="eff-gauge">
              <EChart option={gaugeOpt} height={118} />
            </div>
            <div className="eff-stats">
              <div>
                <label>本小时货物处理量</label>
                <b>
                  <RollNumber value={curHour} />
                  <small> 吨</small>
                </b>
              </div>
              <div>
                <label>集装箱装卸效率</label>
                <b>
                  <RollNumber value={m.boxRate} />
                  <small> 箱/时</small>
                </b>
              </div>
              <div>
                <label>平均单箱处理时间</label>
                <b>
                  {m.avgBoxMinutes}
                  <small> 分钟</small>
                </b>
              </div>
              <div>
                <label>在途集装箱</label>
                <b>
                  {inTransit}
                  <small> 箱</small>
                </b>
              </div>
            </div>
          </div>
          <div className="sub-t">在泊船舶装卸效率 TOP3</div>
          <div className="ship-eff">
            {topShips.map((s) => (
              <div key={s.shipId} className="ship-eff-row" onClick={() => focusEntity('ship', s.shipId)} title="点击定位船舶">
                <span className="nm">{s.name}</span>
                <span className="bar">
                  <i style={{ width: `${(s.value / maxEff) * 100}%` }} />
                </span>
                <span className="val">{s.value.toLocaleString()} 吨/时</span>
              </div>
            ))}
            {!topShips.length && <div className="empty">暂无在泊船舶</div>}
          </div>
        </Section>}
        {tab===2 && <>

        <Section title="未来 6 小时吞吐量预测" tag="模型">
          <EChart option={forecastOpt} height={140} />
        </Section>

        <Section title="分码头吞吐量" tag="实际 vs 预测">
          <EChart option={terminalOpt} height={140} />
        </Section></>}
      </div>
    </aside>
  );
}
