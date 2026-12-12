import { Icon } from './Icon';
import { useEffect, useRef, useState } from 'react';
import { askAI, loadAIConfig } from '../ai/provider';
import { fmtClock, loadSessions, newSession, saveSessions, titleFromQuestion, type ChatMessage, type ChatSession } from '../ai/sessions';
import { engine } from '../sim';
import { fmtDateTime } from '../sim/util';
import { useUI } from '../store';
import type { SourceRef } from '../types';

const QUICK = [
  '今天干了多少活？',
  '哪个码头最忙？',
  '有没有机器出毛病？',
  '哪艘船卸货最快？',
  '金枪鱼在哪儿？',
  '哪些船快走了？',
];

const CUR_KEY = 'sp_chat_current';

function loadCurrent(): { sessions: ChatSession[]; cur: string } {
  const sessions = loadSessions();
  let cur = '';
  try {
    cur = localStorage.getItem(CUR_KEY) ?? '';
  } catch {
    cur = '';
  }
  if (!sessions.find((s) => s.id === cur)) {
    if (sessions.length) cur = sessions[0].id;
    else {
      const s = newSession();
      sessions.unshift(s);
      cur = s.id;
      saveSessions(sessions);
    }
  }
  return { sessions, cur };
}

export function ChatPanel() {
  const open = useUI((s) => s.panel === 'chat');
  const toggle = useUI((s) => s.togglePanel);
  const docs = useUI((s) => s.docs);
  const focusEntity = useUI((s) => s.focusEntity);
  const openModal = useUI((s) => s.openModal);
  const showToast = useUI((s) => s.showToast);

  const [init] = useState(loadCurrent);
  const [sessions, setSessions] = useState<ChatSession[]>(init.sessions);
  const [curId, setCurId] = useState(init.cur);
  const [showHistory, setShowHistory] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const cfg = loadAIConfig();
  const remoteOn = cfg.enabled && !!cfg.apiKey.trim();

  const cur = sessions.find((s) => s.id === curId) ?? sessions[0];

  const persist = (list: ChatSession[], id: string) => {
    setSessions(list);
    saveSessions(list);
    try {
      localStorage.setItem(CUR_KEY, id);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.lastElementChild instanceof HTMLElement
      ? listRef.current.lastElementChild.offsetTop - 10 : 0;
  }, [cur?.messages.length, busy, open, curId, showHistory]);

  const send = async (qText: string) => {
    const q = qText.trim();
    if (!q || busy || !cur) return;
    const now = Date.now();
    const userMsg: ChatMessage = { id: `U-${now}`, role: 'user', content: q, time: now, simTime: fmtDateTime(engine.time) };
    const withUser = sessions.map((s) =>
      s.id === cur.id
        ? { ...s, title: s.messages.length === 0 ? titleFromQuestion(q) : s.title, updatedAt: now, messages: [...s.messages, userMsg] }
        : s,
    );
    persist(withUser, cur.id);
    setInput('');
    setBusy(true);
    const previous = cur.messages[cur.messages.length - 1];
    const ans = await askAI(q, docs, previous?.role==='ai' ? previous : undefined);
    const aiMsg: ChatMessage = {
      id: `A-${Date.now()}`,
      role: 'ai',
      content: ans.text,
      intent: ans.intent,
      time: Date.now(),
      simTime: fmtDateTime(engine.time),
      sources: ans.sources,
      actions: ans.actions,
      conflicts: ans.conflicts,
      refused: ans.refused,
      mode: ans.mode,
      note: ans.note,
    };
    const merged = withUser.map((s) => (s.id === cur.id ? { ...s, updatedAt: Date.now(), messages: [...s.messages, aiMsg] } : s));
    persist(merged, cur.id);
    setBusy(false);
    if (ans.locate && useUI.getState().panel === 'chat') {
      focusEntity(ans.locate.kind, ans.locate.id);
      showToast(`已定位到 ${ans.locate.id}`);
    }
  };

  const clearCurrent = () => {
    if (!cur) return;
    persist(
      sessions.map((s) => (s.id === cur.id ? { ...s, messages: [], title: '新对话', updatedAt: Date.now() } : s)),
      cur.id,
    );
  };

  const createNew = () => {
    const s = newSession();
    persist([s, ...sessions], s.id);
    setCurId(s.id);
    setShowHistory(false);
  };

  const removeSession = (id: string) => {
    let list = sessions.filter((s) => s.id !== id);
    let next = curId;
    if (id === curId) {
      if (!list.length) {
        const s = newSession();
        list = [s];
      }
      next = list[0].id;
    }
    persist(list, next);
    setCurId(next);
  };

  const openSource = (s: SourceRef) => {
    if (s.entity) openModal('source', { kind: s.entity.kind, id: s.entity.id });
    else if (s.docId) openModal('source', { docId: s.docId });
    else openModal('source', { metric: s.dataId });
  };

  if (!open) return null;

  return (
    <div className="chat">
      <div className="chat-h">
        <div className="ai-badge">
          <Icon name="message" size={26}/>
          <div>
            <b>港口助手</b>
            <small>{remoteOn ? '外部大模型 + 本地检索' : '本地检索 · 模拟数据'}</small>
          </div>
        </div>
        <div className="chat-btns">
          <button disabled={busy} className={showHistory ? 'on' : ''} onClick={() => setShowHistory(!showHistory)}>
            历史
          </button>
          <button disabled={busy} onClick={clearCurrent}>清空</button>
          <button onClick={() => toggle('chat')}>收起</button>
        </div>
      </div>

      {showHistory ? (
        <div className="chat-history">
          <div className="ch-top">
            <span>历史会话（{sessions.length}）</span>
            <button onClick={createNew}>新建对话</button>
          </div>
          <div className="ch-list">
            {sessions.map((s) => (
              <div key={s.id} className={`ch-item ${s.id === cur?.id ? 'on' : ''}`} onClick={() => { setCurId(s.id); setShowHistory(false); persist(sessions, s.id); }}>
                <div className="ch-title">{s.title}</div>
                <div className="ch-meta">
                  <span>{fmtClock(s.updatedAt)}</span>
                  <span>{s.messages.length} 条消息</span>
                </div>
                <button className="ch-del" onClick={(e) => { e.stopPropagation(); removeSession(s.id); }} title="删除该会话">
                  删除
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="chat-body" ref={listRef}>
            {cur && cur.messages.length === 0 && (
              <div className="chat-welcome">
                <p>想了解港区的哪些情况？直接提问，或选择下面的问题。还可以追问“第二个呢”“它在哪”。</p>
                <div className="quick">
                  {QUICK.map((q) => (
                    <button key={q} onClick={() => send(q)}>
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {cur?.messages.map((msg) => (
              <div key={msg.id} className={`msg ${msg.role} ${msg.refused ? 'refused' : ''}`}>
                <div className="msg-meta">
                  <span>{msg.role === 'ai' ? '港口助手' : '调度员'}</span>
                  <span>{msg.simTime}</span>
                </div>
                <div className="msg-text">
                  {msg.role==='ai' && !msg.conflicts?.length && msg.content.split('\n').length>4 ? <>
                    {msg.content.split('\n').slice(0,2).join('\n')}
                    <details><summary>展开详细回答</summary>{msg.content.split('\n').slice(2).join('\n')}</details>
                  </> : msg.content}
                </div>
                {msg.conflicts && msg.conflicts.length > 0 && (
                  <div className="msg-conflict">
                    <b>冲突识别</b>
                    {msg.conflicts.map((c) => (
                      <div key={c.field}>
                        <span>{c.label}</span>
                        <p>{c.basis}</p>
                      </div>
                    ))}
                  </div>
                )}
                {msg.actions && msg.actions.length > 0 && (
                  <div className="msg-actions">
                    {msg.actions.slice(0,3).map((a) => (
                      <button key={`${a.kind}-${a.id}`} onClick={() => focusEntity(a.kind, a.id)}>
                        {a.label}
                      </button>
                    ))}
                    {msg.actions.length>3 && <details><summary>更多定位 · {msg.actions.length-3}</summary>
                      {msg.actions.slice(3).map(a=><button key={a.kind+a.id} onClick={()=>focusEntity(a.kind,a.id)}>{a.label}</button>)}
                    </details>}
                  </div>
                )}
                {msg.sources && msg.sources.length > 0 && (
                  <details className="msg-sources">
                    <summary>查看来源 · {msg.sources.length} 条</summary>
                    {msg.sources.map((s) => (
                      <button key={s.sid} className="src" onClick={() => openSource(s)}>
                        <b>{s.title}</b>
                        <i>{s.dataId}</i>
                        <span>
                          {s.field}：{s.value}
                        </span>
                        <em>{s.updatedAt}</em>
                      </button>
                    ))}
                  </details>
                )}
                {msg.note && <div className="msg-note">{msg.note}</div>}
              </div>
            ))}
            {busy && (
              <div className="msg ai thinking">
                <div className="msg-meta">
                  <span>港口助手</span>
                </div>
                <div className="msg-text">
                  正在检索港口数据并分析<i className="dots" />
                </div>
              </div>
            )}
          </div>
          <div className="chat-input">
            <input
              value={input}
              aria-label="向港口助手提问" placeholder="问问港区情况，或输入编号…"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(input);
                }
              }}
            />
            <button disabled={busy || !input.trim()} onClick={() => send(input)}>
              发送
            </button>
          </div>
        </>
      )}
    </div>
  );
}
