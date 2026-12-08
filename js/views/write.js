// 기록(省察): 글방 · 감상문 목록 · 글 편집기(자동 저장·집중 모드)
import * as S from '../store.js';
import { esc, fmtDate, fmtTime, snippet } from '../util.js';
import { go } from '../app.js';
import { W_TYPES, W_STATUS, ex, empty, opts, safe, booksMap, recRow, confirmDel } from './common.js';
import { mountCls } from './cls.js';

export function record(ctx) {
  const v = ctx.query.get('v') || '';
  const ty = ctx.query.get('type') || '';
  const st = ctx.query.get('st') || '';
  const tabs = `<div class="tabs"><a class="tab${!v ? ' on' : ''}" href="#/record">글방</a><a class="tab${v === 'reviews' ? ' on' : ''}" href="#/record?v=reviews">독서 감상문</a></div>`;
  if (v === 'reviews') {
    const rv = S.list('review');
    const bm = booksMap();
    return { html: `<h1>기록 <span class="muted small">省察</span></h1>${tabs}${rv.length ? `<ul class="list">${rv.map((r) => recRow('review', r, bm)).join('')}</ul>` : empty('아직 감상문이 없어요. 책 화면에서 쓸 수 있어요.', '#/research/books', '독서록')}` };
  }
  const all = S.list('writing');
  const rows = all.filter((w) => (!ty || w.type === ty) && (!st || w.status === st));
  const q = (t, s) => `#/record?type=${t}&st=${s}`;
  return {
    html: `<h1>기록 <span class="muted small">省察 · 글방</span></h1>${tabs}
    <div class="actions" style="margin-top:0"><a class="btn" href="#/write/new">새 글</a></div>
    <div class="tabs"><a class="tab${!ty ? ' on' : ''}" href="${q('', st)}">모든 유형</a>${Object.entries(W_TYPES).map(([k, l]) => `<a class="tab${k === ty ? ' on' : ''}" href="${q(k, st)}">${l}</a>`).join('')}</div>
    <div class="tabs"><a class="tab${!st ? ' on' : ''}" href="${q(ty, '')}">모든 상태</a>${Object.entries(W_STATUS).map(([k, l]) => `<a class="tab${k === st ? ' on' : ''}" href="${q(ty, k)}">${l}</a>`).join('')}</div>
    ${rows.length ? `<ul class="list">${rows.map((w) => `<li><a class="row" href="#/write/${w.id}"><b>${esc(w.title || '(제목 없음)')}</b>${ex(w)} <span class="badge">${W_TYPES[w.type] || ''}</span> <span class="badge">${W_STATUS[w.status] || ''}</span><div class="meta">${esc(snippet(w.body, 70))}</div><div class="meta">작성 ${fmtDate(w.createdAt)} · 수정 ${fmtDate(w.updatedAt)}</div></a></li>`).join('')}</ul>` : empty(all.length ? '이 조건의 글이 없어요.' : '아직 쓴 글이 없어요. 생각의 씨앗 한 줄부터 시작해도 좋아요.', '#/write/new', '새 글')}`,
  };
}

export function write(ctx) {
  let id = ctx.parts[1] === 'new' ? null : ctx.parts[1];
  const w = id ? S.get('writing', id) : { type: ctx.query.get('type') || 'essay', status: 'seed', title: '', body: '' };
  if (!w) return { html: `<h1>글을 찾지 못했어요</h1><a class="btn ghost" href="#/record">글방으로</a>` };
  const preQ = ctx.query.get('q');
  const q = preQ ? S.get('question', preQ) : null;
  return {
    html: `<p class="small hide-in-focus"><a href="#/record">← 글방</a></p>
    <div class="actions" style="margin-top:0"><span id="save-state" class="meta" role="status" aria-live="polite">${id ? '저장돼 있어요' : '쓰기 시작하면 자동으로 저장돼요'}</span><span style="flex:1"></span>
      <button type="button" class="btn ghost" id="focus-btn">집중 모드</button>
      <button type="button" class="btn ghost hide-in-focus" id="save-now">지금 저장</button>
      <button type="button" class="btn danger hide-in-focus" id="del-btn"${id ? '' : ' hidden'}>지우기</button></div>
    ${q ? `<p class="note hide-in-focus">연구 질문과 연결해 쓰는 글이에요: ${esc(q.text)}</p>` : ''}
    <form id="wform">
      <input type="text" name="title" id="w-title" placeholder="제목" value="${esc(w.title || '')}" aria-label="제목" style="font-family:var(--serif);font-size:1.3rem">
      <div class="row2 hide-in-focus">
        <div><label for="w-type">유형</label><select id="w-type" name="type">${opts(W_TYPES, w.type)}</select></div>
        <div><label for="w-status">상태</label><select id="w-status" name="status">${opts(W_STATUS, w.status)}</select></div>
      </div>
      <label for="w-body" class="hide-in-focus">본문</label>
      <textarea id="w-body" name="body" class="big" aria-label="본문">${esc(w.body || '')}</textarea>
    </form>
    <p class="meta hide-in-focus" id="w-dates">${id ? `작성 ${fmtDate(w.createdAt)} · 수정 ${fmtDate(w.updatedAt)}` : ''}</p>
    <section id="cls" class="card hide-in-focus"${id ? '' : ' hidden'}></section>`,
    mount(root) {
      const form = root.querySelector('#wform');
      const stEl = root.querySelector('#save-state');
      const clsEl = root.querySelector('#cls');
      let timer = null, dirty = false, panel = null;
      const save = () => {
        clearTimeout(timer); timer = null;
        if (!dirty) return;
        const d = Object.fromEntries(new FormData(form).entries());
        if (!id && !d.title.trim() && !d.body.trim()) return;
        const rec = { title: d.title, body: d.body, type: d.type, status: d.status };
        if (id) rec.id = id;
        else {
          rec.cls = S.newCls();
          if (q) rec.cls = S.setClsField(rec.cls, 'questionIds', [q.id]);
        }
        const saved = safe(() => S.put('writing', rec));
        if (!saved) { stEl.textContent = '저장하지 못했어요 — 글은 화면에 그대로 있어요'; return; }
        dirty = false;
        stEl.textContent = `저장됐어요 ${fmtTime(saved.updatedAt)}`;
        root.querySelector('#w-dates').textContent = `작성 ${fmtDate(saved.createdAt)} · 수정 ${fmtDate(saved.updatedAt)}`;
        if (!id) {
          id = saved.id;
          history.replaceState(null, '', '#/write/' + id);
          root.querySelector('#del-btn').hidden = false;
          clsEl.hidden = false;
          panel = mountCls(clsEl, 'writing', id);
        } else if (panel) panel.redraw();
      };
      const schedule = () => {
        dirty = true;
        stEl.textContent = '저장 중…';
        clearTimeout(timer);
        timer = setTimeout(save, 1000); // 입력이 1초 멈추면 저장
      };
      form.addEventListener('input', schedule);
      form.addEventListener('change', schedule);
      form.addEventListener('submit', (e) => e.preventDefault());
      root.querySelector('#save-now').addEventListener('click', () => { dirty = true; save(); });
      root.querySelector('#focus-btn').addEventListener('click', (e) => {
        const on = document.body.classList.toggle('focus');
        e.target.textContent = on ? '집중 모드 끄기' : '집중 모드';
      });
      root.querySelector('#del-btn').addEventListener('click', () => {
        if (!id || !confirmDel('이 글')) return;
        clearTimeout(timer); dirty = false;
        if (safe(() => S.remove('writing', id), '지웠어요')) go('#/record');
      });
      if (id) panel = mountCls(clsEl, 'writing', id);
      const onUnload = () => save();
      window.addEventListener('pagehide', onUnload);
      return () => { window.removeEventListener('pagehide', onUnload); save(); };
    },
  };
}
