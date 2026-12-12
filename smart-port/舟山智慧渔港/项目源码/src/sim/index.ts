import { PortEngine } from './engine';

export { DESTINATIONS } from './engine';

const SIM_KEY = 'sp_sim_state_v1';

export const engine = new PortEngine();

(function bootstrap() {
  try {
    const raw = localStorage.getItem(SIM_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && typeof data.time === 'number' && Array.isArray(data.hourly) && data.hourly.length === 24) {
        engine.restore(data);
        engine.log('info', '已恢复上次模拟系统状态（吞吐量历史与作业进度）');
        return;
      }
    }
  } catch {
    // 忽略损坏的状态数据
  }
  engine.warmUp(8.5);
})();

export function saveSimState() {
  try {
    localStorage.setItem(SIM_KEY, JSON.stringify(engine.serialize()));
  } catch {
    // 存储不可用时忽略
  }
}

export function resetSimState() {
  try {
    localStorage.removeItem(SIM_KEY);
  } catch {
    // ignore
  }
  location.reload();
}
