// 화면 공통 도구
import { esc, fmtDate, snippet } from '../util.js';
import { toast } from '../app.js';
import * as S from '../store.js';

export const HORIZONS = [['month', '이번 달'], ['year', '올해'], ['5y', '5년'], ['10y', '10년'], ['life', '평생']];
export const TASK_STATUS = { active: '진행', paused: '잠시 멈춤', done: '마침' };
export const BOOK_STATUS = { want: '읽고 싶은 책', reading: '읽는 중', done: '완독', paused: '잠시 중단', rereading: '재독 중' };
export const W_TYPES = { essay: '에세이', research: '연구 글', meditation: '묵상문', thought: '사유 노트', education: '교육 글', other: '기타' };
export const W_STATUS = { seed: '생각의 씨앗', draft: '초고', revising: '다듬는 중', done: '완성', prepub: '출판 준비', published: '출판 또는 공개' };
export const P_STATUS = { active: '진행', paused: '잠시 멈춤', done: '마침' };
export const LOG_KINDS = { practice: '실천', reflection: '성찰', rest: '쉼', stop: '중단', restart: '재시작' };
export const KIND_LABEL = { book: '책', excerpt: '발췌', review: '감상문', writing: '글', question: '연구 질문', project: '실천' };

export const ex = (r) => (r && r.isExample ? '<span class="badge ex">예시</span>' : '');
export const empty = (msg, href, label) => `<div class="empty">${esc(msg)}${href ? ` <a class="btn ghost" href="${href}">${esc(label)}</a>` : ''}</div>`;

export function opts(map, sel) {
  return Object.entries(map).map(([k, v]) => `<option value="${esc(k)}"${k === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');
}

// 저장 실패를 조용히 넘기지 않는다
export function safe(fn, okMsg) {
  try {
    const r = fn();
    if (okMsg) toast(okMsg);
    return r ?? true;
  } catch (e) {
    console.error(e);
    toast('저장하지 못했어요: ' + e.message, true);
    return null;
  }
}

export function formData(form) {
  const o = {};
  for (const [k, v] of new FormData(form).entries()) o[k] = typeof v === 'string' ? v.trim() : v;
  return o;
}

// data-act 클릭 위임
export function onAct(root, handlers) {
  const h = (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || !root.contains(el)) return;
    const fn = handlers[el.dataset.act];
    if (!fn) return;
    if (e.type === 'click' && (el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type !== 'button'))) return;
    if (e.type === 'change' && !(el.tagName === 'SELECT' || el.tagName === 'INPUT')) return;
    if (e.type === 'click') e.preventDefault();
    fn(el, e);
  };
  root.addEventListener('click', h);
  root.addEventListener('change', h);
}

export function bookSource(b) {
  if (!b) return '<span class="badge warn">출처 미확인</span>';
  return `『${esc(b.title)}』${b.author ? ' ' + esc(b.author) : ''}`;
}

export function excerptSource(e, b) {
  if (b) return bookSource(b) + (e.page ? ` · p.${esc(e.page)}` : '');
  if (e.url) return `<span class="small">${esc(e.url)}</span>${e.accessedDate ? ` (열람 ${esc(e.accessedDate)})` : ''}`;
  return '<span class="badge warn">출처 미확인</span>';
}

// 기록 한 줄 (서랍·검색·질문 연결 공용)
export function recRow(kind, r, booksMap) {
  const b = booksMap ? booksMap.get(r.bookId) : null;
  let href = '', title = '', src = '';
  if (kind === 'excerpt') { href = `#/excerpt/${r.id}`; title = snippet(r.text, 90); src = excerptSource(r, b); }
  else if (kind === 'review') { href = `#/review/${r.id}`; title = r.title || '감상문'; src = bookSource(b); }
  else if (kind === 'writing') { href = `#/write/${r.id}`; title = r.title || '(제목 없음)'; src = W_TYPES[r.type] || ''; }
  else if (kind === 'book') { href = `#/book/${r.id}`; title = r.title; src = esc(r.author || ''); }
  else if (kind === 'question') { href = `#/question/${r.id}`; title = r.text; }
  else if (kind === 'project') { href = `#/project/${r.id}`; title = r.title; }
  return `<li><a class="row" href="${href}"><span class="badge">${KIND_LABEL[kind]}</span> ${esc(title)}${ex(r)}<div class="meta">${src ? src + ' · ' : ''}${fmtDate(r.createdAt)}</div></a></li>`;
}

export function kindOf(r) {
  return r.kind;
}

export function booksMap() {
  return new Map(S.list('book').map((b) => [b.id, b]));
}

export function confirmDel(what) {
  return window.confirm(`${what}을(를) 지울까요? 지운 기록은 되돌릴 수 없어요.`);
}
