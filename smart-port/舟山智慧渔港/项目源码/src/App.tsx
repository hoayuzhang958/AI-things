import { useEffect } from 'react';
import { engine, saveSimState } from './sim';
import { useUI } from './store';
import { PortScene } from './scene/PortScene';
import { Fleet } from './components/Fleet';
import { TopBar } from './components/TopBar';
import { ViewControls } from './components/ViewControls';
import { LeftPanel } from './components/LeftPanel';
import { RightPanel } from './components/RightPanel';
import { BottomBar } from './components/BottomBar';
import { ChatPanel } from './components/ChatPanel';
import { DetailCard, HoverCard } from './components/Cards';
import { KnowledgeModal, QAModal, SettingsModal, SourceModal } from './components/Modals';

export default function App() {
  const hover = useUI((s) => s.hover);
  const toast = useUI((s) => s.toast);

  useEffect(() => {
    document.body.style.cursor = hover ? 'pointer' : 'default';
  }, [hover]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let saveAcc = 0;
    const loop = (now: number) => {
      const dtReal = Math.min(0.1, (now - last) / 1000);
      last = now;
      const st = useUI.getState();
      if (!st.paused) engine.step(dtReal * st.speed);
      acc += dtReal;
      saveAcc += dtReal;
      if (acc >= 1) {
        acc = 0;
        st.refresh();
      }
      if (saveAcc >= 20) {
        saveAcc = 0;
        saveSimState();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const dismiss = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const ui = useUI.getState();
      if (ui.modal !== 'none') ui.openModal('none');
      else if (ui.selected) ui.select(null);
      else if (ui.panel) ui.togglePanel(ui.panel);
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, []);
  const panel = useUI(s => s.panel);
  return (
    <div className={panel ? 'app inspecting' : 'app'}>
      <PortScene />

      <div className="overlay">
        <TopBar />
        <ViewControls />
        <LeftPanel />
        <RightPanel />
        <Fleet />
        <BottomBar />
        <ChatPanel />
        <DetailCard />
        <HoverCard />
        {toast && <div className="toast">{toast}</div>}
      </div>
      <SourceModal />
      <KnowledgeModal />
      <QAModal />
      <SettingsModal />
    </div>
  );
}
