// 연구(窮理): 지식서고 · 서랍 · 독서록 · 학문 지도 · 책 · 발췌 · 감상문
import * as S from '../store.js';
import { KDC_MAIN, kdcName, isValidKdcMain } from '../kdc.js';
import { SEED } from '../seed.js';
import { esc, fmtDate, snippet, nowIso } from '../util.js';
import { go, rerender, toast } from '../app.js';
import { BOOK_STATUS, ex, empty, opts, safe, formData, onAct, bookSource, excerptSource, recRow, booksMap, confirmDel } from './common.js';
import { mountCls } from './cls.js';

const subTabs = (on) => `<div class="tabs">${[['', '지식서고'], ['books', '독서록'], ['map', '학문 지도']].map(([k, l]) => `<a class="tab${k === on ? ' on' : ''}" href="#/research${k ? '/' + k : ''}">${l}</a>`).join('')}</div>`;

const inKdc = (code) => (c) => c.kdcMain === code || (c.kdcRelated || []).includes(code);
const inTopic = (id) => (c) => (c.topics || []).includes(id);

function library() {
  const bm = booksMap();
  const topics = S.list('topic').sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const ex5 = S.list('excerpt').slice(0, 5);
  const rv3 = S.list('review').slice(0, 3);
  return {
    html: `<h1>연구 <span class="muted small">窮理 · 지식서고</span></h1>${subTabs('')}
    <form id="sform" class="actions" role="search" style="margin-top:0"><input type="search" name="q" placeholder="책·발췌·감상문·글·질문·어휘·주제·분류번호(예: 200)" aria-label="검색" style="flex:1"><button class="btn">검색</button></form>
    <h2>분류 서랍 <span class="muted small">KDC 대분류</span></h2>
    <div class="drawers">${KDC_MAIN.map((k) => `<a class="drawer" href="#/research/drawer/kdc/${k.code}"><span class="n">${S.byClassification(inKdc(k.code)).length}</span><b>${k.code}</b>${esc(k.name)}<div class="meta">${esc(k.examples)}</div></a>`).join('')}</div>
    <p class="meta">분류법 판본: 미확인 · 세부(중·소) 분류는 공식 자료를 확보하지 못해 아직 없어요.</p>
    <h2>주제 서랍</h2>
    <div class="chips">${topics.map((t) => `<a class="chip" href="#/research/drawer/topic/${t.id}">${esc(t.name)} <span class="muted">${S.byClassification(inTopic(t.id)).length}</span>${t.isExample ? ' <span class="badge ex">예시</span>' : ''}</a>`).join('') || '<span class="empty">주제가 없어요.</span>'}</div>
    <form id="tform" class="actions"><input type="text" name="name" placeholder="새 주제" required style="max-width:16rem"><button class="btn ghost">주제 추가</button></form>
    <div class="grid2">
      <div><h2>최근 초서</h2>${ex5.length ? `<ul class="list">${ex5.map((e) => recRow('excerpt', e, bm)).join('')}</ul>` : empty('아직 발췌한 문장이 없어요.', '#/excerpt/new', '문장 발췌')}</div>
      <div><h2>최근 감상문</h2>${rv3.length ? `<ul class="list">${rv3.map((r) => recRow('review', r, bm)).join('')}</ul>` : empty('아직 감상문이 없어요.')}</div>
    </div>`,
    mount(root) {
      root.querySelector('#sform').addEventListener('submit', (e) => {
        e.preventDefault();
        go('#/search?q=' + encodeURIComponent(formData(e.target).q));
      });
      root.querySelector('#tform').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = formData(e.target).name;
        if (S.topicsByName().has(name)) return toast('이미 있는 주제예요', true);
        if (safe(() => S.put('topic', { name }), '주제를 추가했어요')) rerender();
      });
    },
  };
}

function drawer(ctx) {
  const [, , type, key] = ctx.parts;
  let title, pred, head = '';
  if (type === 'kdc' && isValidKdcMain(key)) {
    title = kdcName(key) + ' 서랍';
    pred = inKdc(key);
    head = '<p class="note">세부 분류는 아직 없어요 (공식 자료 미확보). 주분류나 관련 분류가 이 번호인 기록이 모여요.</p>';
  } else if (type === 'topic' && S.get('topic', key)) {
    const t = S.get('topic', key);
    title = `주제: ${t.name}`;
    pred = inTopic(key);
    head = t.isExample ? '<p class="meta">예시로 넣어 둔 주제예요.</p>' : '';
  } else return notFound();
  const t = ctx.query.get('t') || '';
  const o = ctx.query.get('o') || 'new';
  let rows = S.byClassification(pred).filter((r) => !t || r.kind === t);
  if (o === 'old') rows = rows.reverse();
  const bm = booksMap();
  const base = `#/research/drawer/${type}/${key}`;
  const link = (nt, no) => `${base}?t=${nt}&o=${no}`;
  return {
    html: `<p class="small"><a href="#/research">← 지식서고</a></p><h1>${esc(title)}</h1>${head}
    <div class="tabs">${[['', '전체'], ['excerpt', '발췌'], ['review', '감상문'], ['writing', '글']].map(([k, l]) => `<a class="tab${k === t ? ' on' : ''}" href="${link(k, o)}">${l}</a>`).join('')}
    <span style="flex:1"></span><a class="tab${o === 'new' ? ' on' : ''}" href="${link(t, 'new')}">최신순</a><a class="tab${o === 'old' ? ' on' : ''}" href="${link(t, 'old')}">오래된순</a></div>
    ${rows.length ? `<ul class="list" id="drawer-list">${rows.map((r) => recRow(r.kind, r, bm)).join('')}</ul>` : empty('이 서랍은 아직 비어 있어요. 기록의 분류에서 이 서랍을 고르면 여기에 모여요.')}`,
  };
}

function books(ctx) {
  const s = ctx.query.get('s') || '';
  const all = S.list('book');
  const rows = all.filter((b) => !s || b.status === s);
  return {
    html: `<h1>연구 <span class="muted small">독서록</span></h1>${subTabs('books')}
    <div class="tabs"><a class="tab${!s ? ' on' : ''}" href="#/research/books">전체 ${all.length}</a>${Object.entries(BOOK_STATUS).map(([k, l]) => `<a class="tab${k === s ? ' on' : ''}" href="#/research/books?s=${k}">${l} ${all.filter((b) => b.status === k).length}</a>`).join('')}</div>
    <div class="actions" style="margin-top:0"><a class="btn" href="#/book/new">책 등록</a></div>
    ${rows.length ? `<ul class="list">${rows.map((b) => `<li><a class="row" href="#/book/${b.id}"><b>${esc(b.title)}</b>${ex(b)}${b.bibUnverified ? ' <span class="badge">서지 미확인</span>' : ''}<div class="meta">${esc(b.author || '저자 미입력')} · ${BOOK_STATUS[b.status] || ''}${b.kdc ? ' · ' + esc(kdcName(b.kdc)) : ''}</div></a></li>`).join('')}</ul>` : empty('이 상태의 책이 없어요.', '#/book/new', '책 등록')}`,
  };
}

function map() {
  return {
    html: `<h1>연구 <span class="muted small">학문 지도</span></h1>${subTabs('map')}
    <p class="note">아래 분야·과목·사상가·도서는 서원 기획 문서에서 옮겨 온 <b>예시</b>예요. 연구하면서 고치거나 늘려 가요. 도서는 서지를 확인하지 않은 연구 후보예요.</p>
    ${SEED.academicMap.map((f) => `<div class="card"><h3>${esc(f.field)} <span class="badge ex">예시</span></h3>${f.question ? `<p class="muted">${esc(f.question)}</p>` : ''}<div class="chips">${f.subjects.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div></div>`).join('')}
    <h2>함께 읽을 사상가 <span class="badge ex">예시</span></h2>
    <ul class="list">${SEED.thinkers.map((t) => `<li><b>${esc(t.name)}</b> <span class="muted">— ${esc(t.theme)}</span></li>`).join('')}</ul>
    <h2>사상가를 읽을 때의 공통 질문 <span class="badge ex">예시</span></h2>
    <ol>${SEED.commonQuestions.map((q) => `<li>${esc(q)}</li>`).join('')}</ol>`,
  };
}

export function research(ctx) {
  const sub = ctx.parts[1];
  if (!sub) return library();
  if (sub === 'drawer') return drawer(ctx);
  if (sub === 'books') return books(ctx);
  if (sub === 'map') return map();
  return notFound();
}

function notFound() {
  return { html: `<h1>찾는 기록이 없어요</h1><p class="muted">지워졌거나 주소가 바뀌었을 수 있어요.</p><a class="btn ghost" href="#/research">지식서고로</a>` };
}

// ── 책 ──
function bookForm(b) {
  b = b || { status: 'want' };
  const f = (name, label, type = 'text') => `<div><label for="b-${name}">${label}</label><input type="${type}" id="b-${name}" name="${name}" value="${esc(b[name] || '')}"></div>`;
  return {
    html: `<p class="small"><a href="${b.id ? '#/book/' + b.id : '#/research/books'}">← 돌아가기</a></p>
    <h1>${b.id ? '책 정보 고치기' : '책 등록'}</h1>
    <p class="note">제목만 있어도 저장돼요. 모르는 값은 비워 두세요 — 서원이 대신 지어 넣지 않아요.</p>
    <form id="bform">
      <label for="b-title">제목 (필수)</label><input type="text" id="b-title" name="title" required value="${esc(b.title || '')}">
      <div class="row2">${f('subtitle', '부제')}${f('author', '저자')}${f('translator', '역자')}${f('publisher', '출판사')}${f('year', '출판 연도')}${f('edition', '판본')}${f('isbn', 'ISBN')}${f('originalTitle', '원서 제목')}</div>
      <div class="row2">
        <div><label for="b-kdc">KDC 대분류</label><select id="b-kdc" name="kdc"><option value="">모름 / 미분류</option>${KDC_MAIN.map((k) => `<option value="${k.code}"${k.code === b.kdc ? ' selected' : ''}>${k.code} ${esc(k.name)}</option>`).join('')}</select></div>
        ${f('subject', '주제')}
      </div>
      <label for="b-purpose">독서 목적</label><input type="text" id="b-purpose" name="purpose" value="${esc(b.purpose || '')}">
      <div class="row3">
        <div><label for="b-status">독서 상태</label><select id="b-status" name="status">${opts(BOOK_STATUS, b.status)}</select></div>
        ${f('startDate', '읽기 시작한 날', 'date')}${f('endDate', '다 읽은 날', 'date')}
      </div>
      ${b.bibUnverified ? '<label class="check"><input type="checkbox" name="bibOk"> 서지 정보를 확인했어요 (‘서지 미확인’ 표시를 뗍니다)</label>' : ''}
      <div class="actions"><button class="btn">저장</button></div>
    </form>`,
    mount(root) {
      root.querySelector('#bform').addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(e.target);
        if (!d.title) return toast('제목을 넣어 주세요', true);
        const rec = { ...d, kdc: d.kdc || null, isExample: false };
        delete rec.bibOk;
        if (d.bibOk) rec.bibUnverified = false;
        if (b.id) rec.id = b.id;
        const saved = safe(() => S.put('book', rec), '책을 저장했어요');
        if (saved) go('#/book/' + saved.id);
      });
    },
  };
}

function bookDetail(b) {
  const exs = S.list('excerpt').filter((e) => e.bookId === b.id).sort((x, y) => (parseInt(x.page) || 1e9) - (parseInt(y.page) || 1e9) || x.createdAt.localeCompare(y.createdAt));
  const rvs = S.list('review').filter((r) => r.bookId === b.id).reverse();
  const bib = [['부제', b.subtitle], ['저자', b.author], ['역자', b.translator], ['출판사', b.publisher], ['출판 연도', b.year], ['판본', b.edition], ['ISBN', b.isbn], ['원서 제목', b.originalTitle], ['KDC', b.kdc ? kdcName(b.kdc) : ''], ['주제', b.subject], ['독서 목적', b.purpose], ['시작', b.startDate], ['완독', b.endDate]].filter((x) => x[1]);
  return {
    html: `<p class="small"><a href="#/research/books">← 독서록</a></p>
    <h1>${esc(b.title)}${ex(b)}${b.bibUnverified ? ' <span class="badge">서지 미확인</span>' : ''}</h1>
    ${bib.length ? `<p class="meta">${bib.map(([k, v]) => `${k}: ${esc(v)}`).join(' · ')}</p>` : '<p class="meta">서지 정보가 아직 없어요.</p>'}
    <div class="actions"><label for="bk-status" style="margin:0">독서 상태</label><select id="bk-status" data-act="status" style="width:auto">${opts(BOOK_STATUS, b.status)}</select>
      <a class="btn ghost" href="#/book/${b.id}/edit">책 정보 고치기</a>
      ${b.isExample ? '<button class="btn ghost" data-act="own">내 기록으로 삼기</button>' : ''}
      <button class="btn danger" data-act="del">책 지우기</button></div>
    <div class="actions"><a class="btn" href="#/excerpt/new?book=${b.id}">문장 발췌</a><a class="btn" href="#/review/new?book=${b.id}">감상문 쓰기</a></div>
    <h2>이 책의 발췌 <span class="muted small">${exs.length}개 · 페이지 순</span></h2>
    ${exs.length ? `<ul class="list" id="book-excerpts">${exs.map((e) => `<li><a class="row" href="#/excerpt/${e.id}"><div class="quote">${esc(e.text)}</div><div class="meta">${e.page ? 'p.' + esc(e.page) + ' · ' : ''}${e.quoteType === 'summary' ? '요약' : '직접 인용'} · ${fmtDate(e.createdAt)}</div></a></li>`).join('')}</ul>` : empty('아직 발췌한 문장이 없어요.')}
    <h2>감상문 <span class="muted small">${rvs.length}개 · 다시 읽고 쓴 감상문도 모두 남아요</span></h2>
    ${rvs.length ? `<ul class="list" id="book-reviews">${rvs.map((r) => `<li><a class="row" href="#/review/${r.id}"><b>${esc(r.title || '감상문')}</b> <span class="badge">${r.form === 'trivium' ? '트리비움' : '자유 양식'}</span><div class="meta">${fmtDate(r.createdAt)}</div></a></li>`).join('')}</ul>` : empty('아직 감상문이 없어요.')}`,
    mount(root) {
      onAct(root, {
        status(el) {
          const st = el.value;
          const today = new Date().toISOString().slice(0, 10);
          const patch = { id: b.id, status: st };
          if ((st === 'reading' || st === 'rereading') && !b.startDate) patch.startDate = today;
          if (st === 'done' && !b.endDate) patch.endDate = today;
          if (safe(() => S.put('book', patch), '독서 상태를 바꿨어요')) rerender();
        },
        own() {
          if (safe(() => S.put('book', { id: b.id, isExample: false }), '내 기록이 됐어요 (서지는 아직 미확인)')) rerender();
        },
        del() {
          if (!confirmDel(`『${b.title}』` + (exs.length + rvs.length ? ` (발췌·감상문 ${exs.length + rvs.length}개는 남고 '출처 미확인'이 돼요)` : ''))) return;
          if (safe(() => S.remove('book', b.id), '지웠어요')) go('#/research/books');
        },
      });
    },
  };
}

export function book(ctx) {
  const [, id, sub] = ctx.parts;
  if (id === 'new') return bookForm(null);
  const b = S.get('book', id);
  if (!b) return notFound();
  if (sub === 'edit') return bookForm(b);
  return bookDetail(b);
}

// ── 발췌 ──
function bookSelect(sel, allowNone, noneLabel) {
  return `${allowNone ? `<option value="">${noneLabel}</option>` : ''}${S.list('book').map((b) => `<option value="${b.id}"${b.id === sel ? ' selected' : ''}>${esc(b.title)}${b.author ? ' — ' + esc(b.author) : ''}</option>`).join('')}`;
}

export function excerpt(ctx) {
  const id = ctx.parts[1];
  const isNew = id === 'new';
  const e = isNew ? { bookId: ctx.query.get('book') || '', quoteType: 'quote' } : S.get('excerpt', id);
  if (!e) return notFound();
  const b = e.bookId ? S.get('book', e.bookId) : null;
  const more = !isNew && (e.chapter || e.url || e.accessedDate || e.reason || e.thought || e.question);
  const back = b ? `#/book/${b.id}` : '#/research';
  return {
    html: `<p class="small"><a href="${back}">← 돌아가기</a></p>
    <h1>${isNew ? '문장 발췌' : '발췌'}${ex(e)}</h1>
    ${!isNew ? `<p class="meta">출처: ${excerptSource(e, b)} · 작성 ${fmtDate(e.createdAt)} · 수정 ${fmtDate(e.updatedAt)}</p>` : ''}
    <form id="eform">
      <label for="e-book">책</label><select id="e-book" name="bookId">${bookSelect(e.bookId, true, '책 없음 (웹 자료·기타)')}</select>
      <p class="meta">책이 목록에 없으면 <a href="#/book/new">먼저 책을 등록</a>해 주세요. 서지는 책에 한 번만 적어요.</p>
      <label for="e-text">원문 (필수) — 쓴 그대로 남고, AI가 고치지 않아요</label><textarea id="e-text" name="text" required>${esc(e.text || '')}</textarea>
      <div class="row2">
        <div><label>구분</label><label class="check"><input type="radio" name="quoteType" value="quote"${e.quoteType !== 'summary' ? ' checked' : ''}> 직접 인용</label><label class="check"><input type="radio" name="quoteType" value="summary"${e.quoteType === 'summary' ? ' checked' : ''}> 요약</label></div>
        <div><label for="e-page">페이지</label><input type="text" id="e-page" name="page" inputmode="numeric" value="${esc(e.page || '')}"></div>
      </div>
      <details${more ? ' open' : ''}><summary>더 적기 (장·절, 웹 주소, 이유, 생각, 질문)</summary>
        <div class="row2">
          <div><label for="e-chapter">장·절</label><input type="text" id="e-chapter" name="chapter" value="${esc(e.chapter || '')}"></div>
          <div><label for="e-url">웹 주소 (URL)</label><input type="url" id="e-url" name="url" value="${esc(e.url || '')}"></div>
          <div><label for="e-acc">열람일</label><input type="date" id="e-acc" name="accessedDate" value="${esc(e.accessedDate || '')}"></div>
        </div>
        <label for="e-reason">발췌한 이유</label><textarea id="e-reason" name="reason" style="min-height:4rem">${esc(e.reason || '')}</textarea>
        <label for="e-thought">나의 생각</label><textarea id="e-thought" name="thought" style="min-height:4rem">${esc(e.thought || '')}</textarea>
        <label for="e-question">떠오른 질문</label><textarea id="e-question" name="question" style="min-height:3rem">${esc(e.question || '')}</textarea>
      </details>
      <div class="actions"><button class="btn">저장</button>${!isNew ? '<button type="button" class="btn danger" data-act="del">지우기</button>' : ''}${!isNew && e.isExample ? '<button type="button" class="btn ghost" data-act="own">내 기록으로 삼기</button>' : ''}</div>
    </form>
    ${isNew ? '<p class="meta">저장하면 아래에 분류 칸이 열려요.</p>' : '<section id="cls" class="card"></section>'}`,
    mount(root) {
      root.querySelector('#eform').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const d = formData(ev.target);
        if (!d.text) return toast('원문을 넣어 주세요', true);
        const rec = { ...d, bookId: d.bookId || null };
        if (!isNew) rec.id = e.id;
        else rec.cls = S.newCls();
        const saved = safe(() => S.put('excerpt', rec), '발췌를 저장했어요');
        if (saved) go(`#/excerpt/${saved.id}?saved=1`);
      });
      onAct(root, {
        del() {
          if (!confirmDel('이 발췌')) return;
          if (safe(() => S.remove('excerpt', e.id), '지웠어요')) go(back);
        },
        own() {
          if (safe(() => S.put('excerpt', { id: e.id, isExample: false }))) rerender();
        },
      });
      if (!isNew) mountCls(root.querySelector('#cls'), 'excerpt', e.id, { auto: ctx.query.get('saved') === '1' });
    },
  };
}

// ── 감상문 ──
const TRIV = [['grammar', '문법 — 이해', '저자는 무엇을 말하는가? 핵심 개념과 주장을 정리해요.'], ['logic', '논리 — 검토', '그 주장은 타당한가? 근거와 한계를 따져요.'], ['rhetoric', '수사 — 나의 생각', '나는 어떻게 생각하고 표현하는가?'], ['praxis', '실천', '이 책을 읽고 무엇을 살아 볼 것인가?']];

export function review(ctx) {
  const id = ctx.parts[1];
  const isNew = id === 'new';
  const r = isNew ? { bookId: ctx.query.get('book') || '', form: ctx.query.get('form') || 'free', trivium: {} } : S.get('review', id);
  if (!r) return notFound();
  const b = r.bookId ? S.get('book', r.bookId) : null;
  const exs = b ? S.list('excerpt').filter((e) => e.bookId === b.id).sort((x, y) => (parseInt(x.page) || 1e9) - (parseInt(y.page) || 1e9)) : [];
  const tri = r.form === 'trivium';
  const back = b ? `#/book/${b.id}` : '#/record?v=reviews';
  return {
    html: `<p class="small"><a href="${back}">← 돌아가기</a></p>
    <h1>${isNew ? '감상문 쓰기' : esc(r.title || '감상문')}${ex(r)}</h1>
    ${!isNew ? `<p class="meta">${bookSource(b)} · 작성 ${fmtDate(r.createdAt)} · 수정 ${fmtDate(r.updatedAt)}</p>` : ''}
    <div class="grid2">
      <form id="rform">
        <label for="r-book">책</label><select id="r-book" name="bookId" data-act="book">${bookSelect(r.bookId, true, '책을 골라 주세요')}</select>
        <label>양식</label>
        <div class="tabs"><a class="tab${!tri ? ' on' : ''}" href="#" data-act="form" data-form="free">자유 양식</a><a class="tab${tri ? ' on' : ''}" href="#" data-act="form" data-form="trivium">트리비움 양식</a></div>
        <input type="hidden" name="form" value="${tri ? 'trivium' : 'free'}">
        <label for="r-title">제목</label><input type="text" id="r-title" name="title" value="${esc(r.title || '')}">
        ${tri ? TRIV.map(([k, l, h]) => `<label for="r-${k}">${l}</label><p class="meta">${h}</p><textarea id="r-${k}" name="t_${k}">${esc(r.trivium?.[k] || '')}</textarea>`).join('') : `<label for="r-body">감상</label><textarea id="r-body" name="body" class="big">${esc(r.body || '')}</textarea>`}
        <div class="actions"><button class="btn">저장</button>${!isNew ? '<button type="button" class="btn danger" data-act="del">지우기</button>' : ''}</div>
        ${isNew ? '' : '<p class="meta">다시 읽고 새로 쓰려면 책 화면에서 ‘감상문 쓰기’를 눌러요. 이 감상문은 그대로 남아요.</p>'}
      </form>
      <aside><h2 style="margin-top:0">이 책의 발췌</h2>${b ? (exs.length ? `<ul class="list" id="review-excerpts">${exs.map((e) => `<li><div class="quote">${esc(e.text)}</div><div class="meta">${e.page ? 'p.' + esc(e.page) : ''}</div></li>`).join('')}</ul>` : empty('이 책에서 발췌한 문장이 아직 없어요.')) : '<p class="muted">책을 고르면 그 책의 발췌가 여기 보여요.</p>'}</aside>
    </div>
    ${isNew ? '<p class="meta">저장하면 아래에 분류 칸이 열려요.</p>' : '<section id="cls" class="card"></section>'}`,
    mount(root) {
      const form = root.querySelector('#rform');
      const collect = () => {
        const d = formData(form);
        const rec = { bookId: d.bookId || null, title: d.title, form: d.form };
        if (d.form === 'trivium') rec.trivium = Object.fromEntries(TRIV.map(([k]) => [k, d['t_' + k] || '']));
        else rec.body = d.body || '';
        return rec;
      };
      // 양식·책을 바꾸면 입력을 잃지 않게 새 주소로 다시 그린다(새 글일 때만; 저장된 글은 저장 후 바꾼다)
      onAct(root, {
        form(el) {
          const f = el.dataset.form;
          if (isNew) return go(`#/review/new?book=${encodeURIComponent(form.bookId.value)}&form=${f}`);
          // 두 양식의 내용은 모두 보존된다(양식만 바뀐다)
          if (safe(() => S.put('review', { ...collect(), id: r.id, form: f }))) rerender();
        },
        book(el) {
          if (isNew) return go(`#/review/new?book=${encodeURIComponent(el.value)}&form=${r.form}`);
        },
        del() {
          if (!confirmDel('이 감상문')) return;
          if (safe(() => S.remove('review', r.id), '지웠어요')) go(back);
        },
      });
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const rec = collect();
        if (!rec.bookId) return toast('책을 골라 주세요', true);
        if (!isNew) rec.id = r.id;
        else rec.cls = S.newCls();
        const saved = safe(() => S.put('review', rec), '감상문을 저장했어요');
        if (saved) go(`#/review/${saved.id}?saved=1`);
      });
      if (!isNew) mountCls(root.querySelector('#cls'), 'review', r.id, { auto: ctx.query.get('saved') === '1' });
    },
  };
}
