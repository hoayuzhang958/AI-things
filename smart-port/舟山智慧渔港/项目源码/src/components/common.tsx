import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as echarts from 'echarts';

export function RollNumber({ value, digits = 0, duration = 700 }: { value: number; digits?: number; duration?: number }) {
  const [disp, setDisp] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      const v = a + (value - a) * e;
      from.current = v;
      setDisp(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{disp.toLocaleString('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: digits })}</>;
}

export function EChart({ option, height = 140 }: { option: echarts.EChartsOption; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const c = echarts.init(ref.current);
    inst.current = c;
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      c.dispose();
      inst.current = null;
    };
  }, []);
  useEffect(() => {
    inst.current?.setOption(option, { notMerge: false, lazyUpdate: true });
  }, [option]);
  return <div ref={ref} style={{ height, width: '100%' }} />;
}

export function Section({
  title,
  tag,
  children,
  defaultOpen = true,
}: {
  title: string;
  tag?: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`sec ${open ? '' : 'closed'}`}>
      <button aria-expanded={open} className="sec-h" onClick={() => setOpen(!open)}>
        <span className="sec-dot" />
        <span className="sec-t">{title}</span>
        {tag && <span className="sec-tag">{tag}</span>}
        <span className="sec-arrow">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="sec-b">{children}</div>}
    </section>
  );
}

export const STATUS_LABEL: Record<string, string> = {
  normal: '正常运行',
  warn: '运行异常',
  fault: '严重故障',
  maintenance: '维护中',
};

export const STATUS_COLOR: Record<string, string> = {
  normal: '#137361',
  warn: '#b6680b',
  fault: '#c43823',
  maintenance: '#656b60',
};
