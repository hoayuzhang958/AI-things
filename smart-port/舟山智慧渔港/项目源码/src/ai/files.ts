import { unzipSync, strFromU8 } from 'fflate';
import type { KBEntry, KBDoc } from '../types';

export async function extractText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.txt') || name.endsWith('.md') || name.endsWith('.csv') || name.endsWith('.json')) {
    return await file.text();
  }
  if (name.endsWith('.docx')) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const files = unzipSync(buf);
    const xmlFile = files['word/document.xml'];
    if (!xmlFile) throw new Error('DOCX 中未找到正文内容');
    const xml = strFromU8(xmlFile);
    return xml
      .replace(/<\/w:p>/g, '\n')
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
  }
  if (name.endsWith('.pdf')) {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    const buf = await file.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: buf }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map((it) => ('str' in it ? it.str : '')).join(' '));
    }
    return pages.join('\n');
  }
  throw new Error('暂不支持该文件格式，请上传 PDF、TXT、DOCX、MD、CSV 或 JSON 文件');
}

export function buildDoc(fileName: string, text: string): KBDoc {
  const base = fileName.replace(/\.[^.]+$/, '');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1);
  const entries: KBEntry[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    if (entries.length >= 80) break;
    const m = line.match(/^(?:[\d一二三四五六七八九十]+[、.．)\s]*)?([^:：]{2,24})[:：]\s*(.{1,200})$/);
    if (m) {
      const label = m[1].trim();
      if (seen.has(label)) continue;
      seen.add(label);
      entries.push({ key: `u_${entries.length + 1}`, label, value: m[2].trim() });
    }
  }
  if (!entries.length) {
    lines.slice(0, 40).forEach((l, i) => {
      entries.push({ key: `u_${i + 1}`, label: `第 ${i + 1} 条`, value: l.slice(0, 240) });
    });
  }
  if (!entries.length) entries.push({ key: 'u_1', label: '文件内容', value: '（文件为空或未能解析出文本）' });
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    id: `DOC-${Date.now().toString(36).toUpperCase()}`,
    title: `《${base}》`,
    category: '用户上传资料',
    version: 'v1.0（上传）',
    updatedAt: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
    status: '有效',
    origin: 'user',
    fileName,
    summary: `由用户上传文件 ${fileName} 解析生成，共 ${entries.length} 个条目。`,
    entries,
  };
}
