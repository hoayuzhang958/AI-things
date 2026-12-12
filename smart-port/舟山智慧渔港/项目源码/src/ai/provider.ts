import type { PreviousAnswer } from './language';
import { localAsk } from './local';
import type { AIAnswer, KBDoc } from '../types';

export interface AIConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

const CFG_KEY = 'sp_ai_config_v1';

export function loadAIConfig(): AIConfig {
  try {
    const raw = localStorage.getItem(CFG_KEY);
    if (raw) return { enabled: false, baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini', ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return { enabled: false, baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' };
}

export function saveAIConfig(cfg: AIConfig) {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

/**
 * 统一问答入口。
 * 默认使用本地规则引擎（关键词识别 + 港口数据查询 + 场景定位）。
 * 若用户在设置中配置了兼容 OpenAI 的 API，则在本地检索结果基础上调用大模型生成自然语言回答。
 */
export async function askAI(question: string, docs: KBDoc[], previous?: PreviousAnswer): Promise<AIAnswer> {
  const local = localAsk(question, docs, previous);
  const cfg = loadAIConfig();
  if (local.refused || !cfg.enabled || !cfg.apiKey.trim()) return local;
  try {
    const remote = await remoteAsk(question, local, cfg);
    return { ...local, text: remote, mode: 'remote', note: '回答由外部大模型基于本地检索数据生成' };
  } catch (err) {
    return { ...local, note: `外部大模型调用失败，已回退到本地规则引擎（${(err as Error).message}）` };
  }
}

async function remoteAsk(question: string, local: AIAnswer, cfg: AIConfig): Promise<string> {
  const sys =
    '你是智慧数字渔港调度中心的 AI 助手。只能依据提供的【本地检索结果】回答，严禁编造船舶编号、集装箱编号、设备状态或数值。回答使用简体中文，分条简洁输出，保留关键编号与数值。';
  const srcText = local.sources.map((s) => `- ${s.title} ${s.dataId}：${s.field} = ${s.value}（更新于 ${s.updatedAt}）`).join('\n');
  const user = `用户问题：${question}\n\n【本地检索结果（唯一事实来源）】\n${local.text}\n\n【引用来源】\n${srcText || '无'}\n\n请基于以上数据直接回答用户问题。若检索结果为"无法找到可靠依据"，请如实说明无法回答。`;
  const res = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('返回内容为空');
  return String(content);
}
