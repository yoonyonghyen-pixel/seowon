// 내보내기 (§45): 전체 JSON 백업 · Markdown · CSV
import * as S from './store.js';
import { kdcName, KDC_EDITION } from './kdc.js';
import { fmtDate } from './util.js';

function clsLines(c, topicName, qText) {
  if (!c) return [];
  return [
    `- 주분류: ${kdcName(c.kdcMain)}${c.kdcRelated?.length ? ` · 관련: ${c.kdcRelated.map(kdcName).join(', ')}` : ''} (분류법 판본: ${KDC_EDITION})`,
    c.topics?.length ? `- 주제: ${c.topics.map(topicName).join(', ')}` : '',
    c.keywords?.length ? `- 핵심 어휘: ${c.keywords.join(', ')}` : '',
    c.questionIds?.length ? `- 연구 질문: ${c.questionIds.map(qText).join(' / ')}` : '',
  ].filter(Boolean);
}

export function toMarkdown() {
  const books = new Map(S.list('book').map((b) => [b.id, b]));
  const topics = new Map(S.list('topic').map((t) => [t.id, t.name]));
  const qs = new Map(S.list('question').map((q) => [q.id, q.text]));
  const tn = (id) => topics.get(id) || id;
  const qt = (id) => qs.get(id) || id;
  const src = (b) => (b ? `『${b.title}』${b.author ? ' — ' + b.author : ''}` : '출처 미확인');
  const out = [`# 서원 기록 내보내기 (${fmtDate(new Date().toISOString())})`, ''];
  out.push('## 글방', '');
  for (const w of S.list('writing')) {
    out.push(`### ${w.title || '(제목 없음)'}`, `- 작성 ${fmtDate(w.createdAt)} · 수정 ${fmtDate(w.updatedAt)} · id ${w.id}`, ...clsLines(w.cls, tn, qt), '', w.body || '', '');
  }
  out.push('## 독서 감상문', '');
  for (const r of S.list('review')) {
    out.push(`### ${r.title || '감상문'} — ${src(books.get(r.bookId))}`, `- 작성 ${fmtDate(r.createdAt)} · 수정 ${fmtDate(r.updatedAt)} · id ${r.id}`, ...clsLines(r.cls, tn, qt), '');
    if (r.form === 'trivium' && r.trivium) {
      for (const [k, label] of [['grammar', '문법(이해)'], ['logic', '논리(검토)'], ['rhetoric', '수사(나의 생각)'], ['praxis', '실천']]) out.push(`**${label}**`, '', r.trivium[k] || '', '');
    } else out.push(r.body || '', '');
  }
  out.push('## 초서(발췌)', '');
  for (const e of S.list('excerpt')) {
    const b = books.get(e.bookId);
    out.push(`> ${e.text.replace(/\n/g, '\n> ')}`, '', `- 출처: ${e.url ? e.url + (e.accessedDate ? ` (열람 ${e.accessedDate})` : '') : src(b)}${e.page ? ` · p.${e.page}` : ''}${e.chapter ? ` · ${e.chapter}` : ''} · ${e.quoteType === 'summary' ? '요약' : '직접 인용'}`, `- 발췌일 ${fmtDate(e.createdAt)} · id ${e.id}`, ...clsLines(e.cls, tn, qt));
    if (e.thought) out.push(`- 나의 생각: ${e.thought}`);
    out.push('');
  }
  return out.join('\n');
}

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

export function excerptsCsv() {
  const books = new Map(S.list('book').map((b) => [b.id, b]));
  const topics = new Map(S.list('topic').map((t) => [t.id, t.name]));
  const head = ['id', '원문', '구분', '책', '저자', '페이지', '장절', 'URL', '열람일', '발췌이유', '나의생각', 'KDC주분류', 'KDC관련', '주제', '핵심어휘', '분류법판본', '작성일', '수정일'];
  const rows = S.list('excerpt').map((e) => {
    const b = books.get(e.bookId);
    const c = e.cls || {};
    return [e.id, e.text, e.quoteType === 'summary' ? '요약' : '직접인용', b?.title, b?.author, e.page, e.chapter, e.url, e.accessedDate, e.reason, e.thought, c.kdcMain, (c.kdcRelated || []).join(' '), (c.topics || []).map((t) => topics.get(t)).join(' | '), (c.keywords || []).join(' | '), KDC_EDITION, e.createdAt, e.updatedAt];
  });
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}
