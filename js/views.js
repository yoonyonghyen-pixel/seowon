// 화면 모음 — app.js 가 해시의 첫 칸으로 고른다.
import * as S from './store.js';
import { SEED } from './seed.js';
import { esc, fmtDate, snippet, nowIso, download } from './util.js';
import { go, rerender, toast, backendName, currentUser, signOut, syncStatus } from './app.js';
import { members } from './views/members.js';
import { createLocalAdapter } from './adapters/local.js';
import { AI_MODELS, AI_PROVIDER } from './ai.js';
import { toMarkdown, excerptsCsv } from './export.js';
import { HORIZONS, TASK_STATUS, BOOK_STATUS, P_STATUS, LOG_KINDS, W_TYPES, ex, empty, opts, safe, formData, onAct, recRow, booksMap, confirmDel } from './views/common.js';
import { research, book, excerpt, review } from './views/research.js';
import { record, write } from './views/write.js';

const H = Object.fromEntries(HORIZONS);
const currentQuestion = () => {
  const qs = S.list('question');
  return qs.find((q) => q.isCurrent) || qs.find((q) => q.isCentral) || null;
};

// ── 홈 (S1) ──
function home(ctx) {
  const p = S.getProfile() || {};
  const h = ctx.query.get('h') || 'year';
  const tasks = S.list('task').filter((t) => t.status !== 'done');
  const focus = tasks.filter((t) => t.focus);
  const cq = currentQuestion();
  const reading = S.list('book').filter((b) => b.status === 'reading' || b.status === 'rereading');
  const bm = booksMap();
  const exs = S.list('excerpt').slice(0, 3);
  const recent = [...S.list('writing').map((r) => ['writing', r]), ...S.list('review').map((r) => ['review', r])].sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt)).slice(0, 3);
  const hTasks = tasks.filter((t) => t.horizon === h);
  return {
    html: `<section class="hero"><div class="title">서원 書院</div><div class="slogan">되어가는 삶, 이루어가는 배움</div><div class="ask">나는 어떤 사람으로 되어가고 있는가?</div></section>
    <div class="quick" id="quick"><a class="btn ghost" href="#/excerpt/new">문장 발췌</a><a class="btn ghost" href="#/write/new?type=thought">새 생각</a><a class="btn ghost" href="#/write/new">글쓰기</a><a class="btn ghost" href="#/direction/questions?add=1">연구 질문 추가</a></div>
    <div class="card"><h3 style="margin-top:0">평생의 과업${ex(p)}</h3><p>${esc(p.lifeTask) || '<span class="muted">아직 적지 않았어요. <a href="#/direction">방향</a>에서 적어요.</span>'}</p></div>
    <div class="card"><h3 style="margin-top:0">지금의 연구 질문${ex(cq)}</h3>${cq ? `<p><a href="#/question/${cq.id}">${esc(cq.text)}</a></p>` : empty('연구 질문이 없어요.', '#/direction/questions?add=1', '질문 추가')}</div>
    <div class="card"><h3 style="margin-top:0">시간의 관점</h3>
      <div class="tabs">${HORIZONS.map(([k, l]) => `<a class="tab${k === h ? ' on' : ''}" href="#/?h=${k}">${l}</a>`).join('')}</div>
      ${hTasks.length ? `<ul class="list">${hTasks.map((t) => `<li>${esc(t.title)}${ex(t)} <span class="badge">${TASK_STATUS[t.status]}</span>${t.focus ? ' <span class="badge ai">집중</span>' : ''}</li>`).join('')}</ul>` : empty(`${H[h]}의 과업이 없어요.`, '#/direction', '과업 적기')}
    </div>
    <div class="card"><h3 style="margin-top:0">지금 집중하는 과업</h3>${focus.length ? `<ul class="list">${focus.map((t) => `<li>${esc(t.title)} <span class="muted small">${H[t.horizon] || ''}</span></li>`).join('')}</ul>` : '<p class="muted small">방향 화면에서 과업에 ‘집중’ 표시를 하면 여기 보여요.</p>'}</div>
    <div class="grid2">
      <div class="card"><h3 style="margin-top:0">읽는 중인 책</h3>${reading.length ? `<ul class="list">${reading.map((b) => `<li><a href="#/book/${b.id}">${esc(b.title)}</a>${ex(b)}</li>`).join('')}</ul>` : '<p class="muted small">읽는 중인 책이 없어요.</p>'}
        <h3>최근 초서</h3>${exs.length ? `<ul class="list">${exs.map((e) => recRow('excerpt', e, bm)).join('')}</ul>` : '<p class="muted small">아직 발췌가 없어요.</p>'}</div>
      <div class="card"><h3 style="margin-top:0">최근 글·감상문</h3>${recent.length ? `<ul class="list">${recent.map(([k, r]) => recRow(k, r, bm)).join('')}</ul>` : '<p class="muted small">아직 쓴 글이 없어요.</p>'}</div>
    </div>`,
  };
}

// ── 방향 (S2) ──
const PF = [['lifeTask', '평생의 과업'], ['philosophy', '나의 철학'], ['humanIdeal', '지향하는 인간상'], ['manifesto', '서원 철학 선언문']];
const PFL = Object.fromEntries(PF);

function direction(ctx) {
  if (ctx.parts[1] === 'questions') return questions(ctx);
  const p = S.getProfile() || {};
  const h = ctx.query.get('h') || 'year';
  const tasks = S.list('task').filter((t) => t.horizon === h);
  const edit = ctx.query.get('edit');
  return {
    html: `<h1>방향 <span class="muted small">立志</span></h1>
    <div class="tabs"><a class="tab on" href="#/direction">삶의 방향</a><a class="tab" href="#/direction/questions">연구 질문</a></div>
    ${p.isExample ? '<p class="note">지금 보이는 방향은 서원 기획 문서에서 옮겨 온 <b>예시</b>예요. 고치면 내 기록이 되고, 고치기 전 문장은 ‘방향의 역사’에 남아요.</p>' : ''}
    ${PF.map(([k, l]) => `<div class="card" id="pf-${k}"><h3 style="margin-top:0">${l}</h3>${edit === k ? `<form data-pf="${k}"><textarea name="value" aria-label="${l}">${esc(p[k] || '')}</textarea><label for="why-${k}">바꾼 이유 (방향의 역사에 남아요)</label><input type="text" id="why-${k}" name="reason"><div class="actions"><button class="btn">저장</button><a class="btn ghost" href="#/direction">취소</a></div></form>` : `<p style="white-space:pre-wrap">${esc(p[k]) || '<span class="muted">아직 적지 않았어요.</span>'}</p><a class="btn ghost" href="#/direction?edit=${k}">고치기</a>`}</div>`).join('')}
    <h2>다섯 가지 역할${ex(p)}</h2>
    <ul class="list">${(p.roles || []).map((r) => `<li><b>${esc(r.name)}</b> <span class="muted">— ${esc(r.desc)}</span></li>`).join('')}</ul>
    <h2>과업</h2>
    <div class="tabs">${HORIZONS.map(([k, l]) => `<a class="tab${k === h ? ' on' : ''}" href="#/direction?h=${k}">${l}</a>`).join('')}</div>
    ${tasks.length ? `<ul class="list" id="task-list">${tasks.map((t) => `<li data-id="${t.id}"><b>${esc(t.title)}</b>${ex(t)}${t.note ? `<div class="meta">${esc(t.note)}</div>` : ''}
      <div class="actions" style="margin-top:.3rem"><select data-act="tstatus" style="width:auto" aria-label="상태">${opts(TASK_STATUS, t.status)}</select>
      <label class="check" style="margin:0"><input type="checkbox" data-act="tfocus"${t.focus ? ' checked' : ''}> 집중</label>
      <select data-act="thorizon" style="width:auto" aria-label="기간">${opts(H, t.horizon)}</select>
      ${t.isExample ? '<button class="btn ghost" data-act="town">내 기록으로 삼기</button>' : ''}
      <button class="btn danger" data-act="tdel">지우기</button></div></li>`).join('')}</ul>` : empty(`${H[h]}의 과업이 없어요.`)}
    <form id="taskform" class="card"><h3 style="margin-top:0">과업 추가</h3><div class="row2"><div><label for="t-title">과업</label><input type="text" id="t-title" name="title" required></div><div><label for="t-h">기간</label><select id="t-h" name="horizon">${opts(H, h)}</select></div></div><label for="t-note">메모</label><input type="text" id="t-note" name="note"><div class="actions"><button class="btn">추가</button></div></form>
    <h2>방향의 역사</h2>
    ${(p.history || []).length ? `<ul class="list" id="history">${[...p.history].reverse().map((x) => `<li><div class="meta">${fmtDate(x.at)} · ${esc(PFL[x.field] || x.field)}</div><div class="quote">${esc(snippet(x.before, 200)) || '(비어 있었음)'}</div>${x.reason ? `<div class="small">바꾼 이유: ${esc(x.reason)}</div>` : ''}</li>`).join('')}</ul>` : '<p class="muted small">아직 바꾼 적이 없어요. 고친 전 문장과 이유가 여기 쌓여요.</p>'}`,
    mount(root) {
      root.querySelectorAll('form[data-pf]').forEach((f) =>
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          const d = formData(f);
          if (safe(() => S.updateProfileField(f.dataset.pf, d.value, d.reason), '저장했어요 (이전 문장은 방향의 역사에 남았어요)')) go('#/direction');
        })
      );
      root.querySelector('#taskform').addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(e.target);
        if (safe(() => S.put('task', { title: d.title, horizon: d.horizon, note: d.note, status: 'active', focus: false, history: [] }), '과업을 추가했어요')) go('#/direction?h=' + d.horizon);
      });
      const tid = (el) => el.closest('[data-id]').dataset.id;
      const patch = (el, field, value, msg) => {
        const t = S.get('task', tid(el));
        const history = [...(t.history || []), { at: nowIso(), field, before: t[field] }];
        if (safe(() => S.put('task', { id: t.id, [field]: value, history }), msg)) rerender();
      };
      onAct(root, {
        tstatus: (el) => patch(el, 'status', el.value, '상태를 바꿨어요'),
        thorizon: (el) => patch(el, 'horizon', el.value, '기간을 바꿨어요'),
        tfocus: (el) => patch(el, 'focus', el.checked),
        town: (el) => safe(() => S.put('task', { id: tid(el), isExample: false })) && rerender(),
        tdel: (el) => confirmDel('이 과업') && safe(() => S.remove('task', tid(el)), '지웠어요') && rerender(),
      });
    },
  };
}

// ── 연구 질문 (S3) ──
function questions(ctx) {
  const qs = S.list('question').sort((a, b) => (b.isCentral - a.isCentral) || (b.isCurrent - a.isCurrent));
  return {
    html: `<h1>방향 <span class="muted small">연구 질문</span></h1>
    <div class="tabs"><a class="tab" href="#/direction">삶의 방향</a><a class="tab on" href="#/direction/questions">연구 질문</a></div>
    <form id="qform" class="card"><label for="q-text" style="margin-top:0">새 연구 질문</label><input type="text" id="q-text" name="text" required><label for="q-note">메모</label><input type="text" id="q-note" name="note"><div class="actions"><button class="btn">추가</button></div></form>
    ${qs.length ? `<ul class="list" id="q-list">${qs.map((q) => `<li data-id="${q.id}"><a href="#/question/${q.id}">${esc(q.text)}</a>${ex(q)}${q.isCentral ? ' <span class="badge">중심 질문</span>' : ''}${q.isCurrent ? ' <span class="badge ai">지금의 질문</span>' : ''}
      <div class="actions" style="margin-top:.3rem">${q.isCurrent ? '' : '<button class="btn ghost" data-act="cur">지금의 질문으로</button>'}<button class="btn danger" data-act="del">지우기</button></div></li>`).join('')}</ul>` : empty('연구 질문이 없어요.')}`,
    mount(root) {
      const f = root.querySelector('#qform');
      if (ctx.query.get('add')) f.querySelector('input').focus();
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(f);
        const q = safe(() => S.put('question', { text: d.text, note: d.note, isCentral: false, isCurrent: false, history: [] }), '질문을 추가했어요');
        if (q) go('#/question/' + q.id);
      });
      const qid = (el) => el.closest('[data-id]').dataset.id;
      onAct(root, {
        cur(el) {
          const id = qid(el);
          safe(() => S.list('question').forEach((q) => { if (q.isCurrent !== (q.id === id)) S.put('question', { id: q.id, isCurrent: q.id === id }); }), '지금의 질문으로 정했어요');
          rerender();
        },
        del(el) {
          if (confirmDel('이 질문 (연결된 기록은 남아요)') && safe(() => S.remove('question', qid(el)), '지웠어요')) rerender();
        },
      });
    },
  };
}

function question(ctx) {
  const q = S.get('question', ctx.parts[1]);
  if (!q) return notFound();
  const bm = booksMap();
  const linked = S.linkedToQuestion(q.id);
  const bookIds = new Set(linked.map((r) => r.bookId).filter(Boolean));
  const projects = S.list('project').filter((p) => (p.questionIds || []).includes(q.id));
  const edit = ctx.query.get('edit');
  return {
    html: `<p class="small"><a href="#/direction/questions">← 연구 질문</a></p>
    <h1>${esc(q.text)}${ex(q)}</h1>
    ${q.isCentral ? '<span class="badge">중심 질문</span>' : ''}${q.isCurrent ? ' <span class="badge ai">지금의 질문</span>' : ''}
    ${q.note ? `<p class="muted">${esc(q.note)}</p>` : ''}
    ${edit ? `<form id="qedit" class="card"><label for="qe-text" style="margin-top:0">질문</label><input type="text" id="qe-text" name="text" value="${esc(q.text)}" required><label for="qe-note">메모</label><input type="text" id="qe-note" name="note" value="${esc(q.note || '')}"><p class="meta">고치기 전 문구는 이력에 남아요.</p><div class="actions"><button class="btn">저장</button><a class="btn ghost" href="#/question/${q.id}">취소</a></div></form>` : `<div class="actions"><a class="btn ghost" href="#/question/${q.id}?edit=1">질문 고치기</a><a class="btn" href="#/write/new?type=research&q=${q.id}">이 질문으로 연구 글 쓰기</a></div>`}
    <h2>관련 책</h2>
    ${bookIds.size ? `<ul class="list">${[...bookIds].map((id) => bm.get(id)).filter(Boolean).map((b) => recRow('book', b)).join('')}</ul>` : '<p class="muted small">이 질문에 연결된 발췌·감상문이 생기면 그 책이 여기 보여요.</p>'}
    <h2>연결된 기록 <span class="muted small">${linked.length}개</span></h2>
    ${linked.length ? `<ul class="list" id="q-linked">${linked.map((r) => recRow(r.kind, r, bm)).join('')}</ul>` : empty('아직 연결된 기록이 없어요. 발췌·감상문·글의 분류 칸에서 ‘관련 연구 질문’으로 이 질문을 고르면 여기 모여요.')}
    ${projects.length ? `<h2>연결된 실천</h2><ul class="list">${projects.map((p) => recRow('project', p)).join('')}</ul>` : ''}
    <h2>질문의 이력</h2>
    ${(q.history || []).length ? `<ul class="list">${[...q.history].reverse().map((x) => `<li><span class="meta">${fmtDate(x.at)}</span> ${esc(x.before)}</li>`).join('')}</ul>` : '<p class="muted small">아직 고친 적이 없어요.</p>'}`,
    mount(root) {
      const f = root.querySelector('#qedit');
      if (f)
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          const d = formData(f);
          const history = d.text !== q.text ? [...(q.history || []), { at: nowIso(), before: q.text }] : q.history || [];
          if (safe(() => S.put('question', { id: q.id, text: d.text, note: d.note, history, isExample: false }), '질문을 고쳤어요')) go('#/question/' + q.id);
        });
    },
  };
}

// ── 실천 (S13) ──
function practice() {
  const ps = S.list('project');
  const tasks = S.list('task');
  const qs = S.list('question');
  return {
    html: `<h1>실천 <span class="muted small">躬行</span></h1>
    <p class="muted">배운 것을 삶에서 살아 보는 기록이에요. 쉼과 중단도 성장의 한 부분으로 남겨요.</p>
    ${ps.length ? `<ul class="list">${ps.map((p) => `<li><a class="row" href="#/project/${p.id}"><b>${esc(p.title)}</b>${ex(p)} <span class="badge">${P_STATUS[p.status]}</span><div class="meta">${esc(SEED.growthAreas.find((a) => a.key === p.area)?.name || '')} · 기록 ${(p.logs || []).length}개</div></a></li>`).join('')}</ul>` : empty('아직 실천 프로젝트가 없어요.')}
    <form id="pform" class="card"><h3 style="margin-top:0">실천 프로젝트 만들기</h3>
      <label for="p-title">이름</label><input type="text" id="p-title" name="title" required>
      <div class="row3">
        <div><label for="p-area">성장 영역</label><select id="p-area" name="area">${SEED.growthAreas.map((a) => `<option value="${a.key}">${esc(a.name)}</option>`).join('')}</select></div>
        <div><label for="p-task">연결할 과업</label><select id="p-task" name="taskId"><option value="">없음</option>${tasks.map((t) => `<option value="${t.id}">${esc(snippet(t.title, 30))}</option>`).join('')}</select></div>
        <div><label for="p-q">연결할 연구 질문</label><select id="p-q" name="questionId"><option value="">없음</option>${qs.map((q) => `<option value="${q.id}">${esc(snippet(q.text, 30))}</option>`).join('')}</select></div>
      </div>
      <p class="meta">성장 영역의 예: ${SEED.growthAreas.map((a) => `${esc(a.name)}(${esc(a.practices)})`).join(' · ')}</p>
      <div class="actions"><button class="btn">만들기</button></div></form>`,
    mount(root) {
      root.querySelector('#pform').addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const p = safe(() => S.put('project', { title: d.title, area: d.area, taskId: d.taskId || null, questionIds: d.questionId ? [d.questionId] : [], status: 'active', logs: [] }), '만들었어요');
        if (p) go('#/project/' + p.id);
      });
    },
  };
}

function project(ctx) {
  const p = S.get('project', ctx.parts[1]);
  if (!p) return notFound();
  const t = p.taskId ? S.get('task', p.taskId) : null;
  const qs = (p.questionIds || []).map((id) => S.get('question', id)).filter(Boolean);
  return {
    html: `<p class="small"><a href="#/practice">← 실천</a></p>
    <h1>${esc(p.title)}${ex(p)}</h1>
    <p class="meta">${esc(SEED.growthAreas.find((a) => a.key === p.area)?.name || '')}${t ? ` · 과업: ${esc(t.title)}` : ''}${qs.map((q) => ` · 질문: <a href="#/question/${q.id}">${esc(snippet(q.text, 40))}</a>`).join('')}</p>
    <div class="actions"><label for="p-st" style="margin:0">상태</label><select id="p-st" data-act="st" style="width:auto">${opts(P_STATUS, p.status)}</select><button class="btn danger" data-act="del">지우기</button></div>
    <form id="lform" class="card"><div class="row2"><div><label for="l-kind" style="margin-top:0">기록 종류</label><select id="l-kind" name="kind">${opts(LOG_KINDS, 'practice')}</select></div></div>
      <label for="l-text">무엇을 했고, 무엇을 느꼈나요?</label><textarea id="l-text" name="text" required></textarea><div class="actions"><button class="btn">기록 남기기</button></div></form>
    <h2>기록</h2>
    ${(p.logs || []).length ? `<ul class="list" id="logs">${[...p.logs].reverse().map((l) => `<li><span class="badge">${LOG_KINDS[l.kind]}</span> <span class="meta">${fmtDate(l.at)}</span><div style="white-space:pre-wrap">${esc(l.text)}</div></li>`).join('')}</ul>` : empty('아직 기록이 없어요.')}`,
    mount(root) {
      root.querySelector('#lform').addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const patch = { id: p.id, logs: [...(p.logs || []), { at: nowIso(), kind: d.kind, text: d.text }] };
        if (d.kind === 'rest' || d.kind === 'stop') patch.status = 'paused';
        if (d.kind === 'restart') patch.status = 'active';
        if (safe(() => S.put('project', patch), '기록했어요')) rerender();
      });
      onAct(root, {
        st: (el) => safe(() => S.put('project', { id: p.id, status: el.value }), '상태를 바꿨어요') && rerender(),
        del: () => confirmDel('이 실천 프로젝트') && safe(() => S.remove('project', p.id), '지웠어요') && go('#/practice'),
      });
    },
  };
}

// ── 나눔 (S15) ──
function share() {
  const p = S.getProfile() || {};
  return {
    html: `<h1>나눔 <span class="muted small">傳學</span></h1>
    <p class="note">공개 기능은 아직 없어요. 서원의 모든 기록은 비공개예요. ${backendName() === 'supabase' ? '서원 서버에 저장되지만 이 계정으로 로그인한 사람만 볼 수 있어요' : '이 브라우저 밖으로 나가지 않아요'} (AI 분류에 동의해 켠 경우의 분류 요청은 Google로 가요).</p>
    <h2>서원 철학${ex(p)}</h2>
    <div class="card">${(p.manifesto || '').split('\n').filter(Boolean).map((l) => `<p style="font-family:var(--serif)">${esc(l)}</p>`).join('') || '<p class="muted">선언문이 아직 없어요.</p>'}</div>`,
  };
}

// ── 검색 (S16) ──
function search(ctx) {
  const q = ctx.query.get('q') || '';
  const res = S.search(q);
  const bm = booksMap();
  return {
    html: `<h1>검색</h1>
    <form id="sform" class="actions" role="search" style="margin-top:0"><input type="search" name="q" value="${esc(q)}" placeholder="책·저자·발췌·감상문·글·질문·어휘·주제·분류번호" aria-label="검색어" style="flex:1"><button class="btn">검색</button></form>
    <p class="meta">분류번호(예: 200)를 넣으면 그 서랍의 기록도 찾아요. 뜻이 비슷한 말을 찾는 검색은 아직 없어요.</p>
    ${q ? (res.length ? `<p class="muted small">${res.length}개를 찾았어요.</p><ul class="list" id="results">${res.map((x) => recRow(x.kind, x.rec, bm)).join('')}</ul>` : empty('찾는 기록이 없어요.')) : ''}`,
    mount(root) {
      const f = root.querySelector('#sform');
      if (!q) f.q.focus();
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        go('#/search?q=' + encodeURIComponent(formData(f).q));
      });
    },
  };
}

// 서버 모드에서, 연결 전 이 브라우저에 저장해 둔 기록이 남아 있는지 (읽기만 한다)
function oldLocalInfo() {
  try {
    const raw = localStorage.getItem('seowon.v1');
    if (!raw) return null;
    const recs = JSON.parse(raw).records || {};
    let mine = 0;
    for (const [k, m] of Object.entries(recs)) if (k !== 'settings') for (const r of Object.values(m || {})) if (!r.isExample) mine++;
    return { mine };
  } catch {
    return { mine: '?' };
  }
}

// ── 설정 (S17) ──
function settings() {
  const s = S.getSettings();
  const ai = s.ai || {};
  const kb = Math.round(S.usageBytes() / 1024);
  const server = backendName() === 'supabase';
  const user = currentUser();
  const sync = syncStatus();
  const oldLocal = server ? oldLocalInfo() : null;
  const nEx = S.KINDS.filter((k) => k !== 'profile' && k !== 'settings').reduce((n, k) => n + S.list(k).filter((r) => r.isExample).length, 0);
  return {
    html: `<h1>설정</h1>
    ${server ? `<div class="card" id="account-card"><h3 style="margin-top:0">계정 · 저장 위치</h3>
      <p><b>${esc(user?.email || '')}</b> 으로 들어와 있어요. 기록은 서원 서버(Supabase, 서울)에 저장되고 <b>이 계정으로 로그인한 사람만</b> 볼 수 있어요(지금 기록 약 ${kb}KB).</p>
      <p class="small ${sync.unsaved ? '' : 'muted'}" id="sync-state">${sync.unsaved ? `아직 서버에 보내지 않은 변경 ${sync.unsaved}개` : '바뀐 내용은 모두 서버에 저장됐어요.'}</p>
      <div class="actions"><button class="btn ghost" data-act="logout">로그아웃</button></div></div>
    ${oldLocal ? `<div class="card" id="old-local-card"><h3 style="margin-top:0">이 브라우저에 남은 예전 기록</h3>
      <p class="small">서버 연결 전에 이 브라우저에만 저장해 둔 기록이 있어요(예시 제외 ${oldLocal.mine}개). 옮기려면 ① 아래에서 내려받고 ② 이 화면 ‘백업에서 되살리기’에서 그 파일을 고르세요. 되살리면 지금 계정의 기록이 그 파일 내용으로 <b>바뀌어요</b>.</p>
      <button class="btn ghost" data-act="oldlocal">예전 기록 내려받기 (JSON)</button></div>` : ''}` : `<div class="card"><h3 style="margin-top:0">저장 위치</h3>
      <p>기록은 <b>이 브라우저 안</b>에만 저장돼요 (지금 약 ${kb}KB 사용 · 브라우저가 주는 공간은 보통 5MB 안팎). 개발·검증용 모드예요.</p>
      <p class="muted small">브라우저 방문 기록을 지우면 기록도 지워질 수 있으니, 가끔 아래에서 전체 백업을 내려받아 두세요.</p></div>`}
    <div class="card"><h3 style="margin-top:0">내보내기 · 백업</h3>
      <div class="actions"><button class="btn" data-act="json">전체 백업 (JSON)</button><button class="btn ghost" data-act="md">글·감상문·발췌 (Markdown)</button><button class="btn ghost" data-act="csv">발췌 목록 (CSV)</button></div>
      <h3>백업에서 되살리기</h3><p class="muted small">백업 파일을 고르면 확인한 뒤, 지금 기록을 백업 내용으로 <b>바꿔요</b>.</p>
      <input type="file" id="restore" accept="application/json,.json" aria-label="백업 파일 고르기"></div>
    <div class="card" id="ai-card"><h3 style="margin-top:0">AI 자동 분류</h3>
      <p class="small">켜면 기록을 저장한 뒤 ‘AI 분류 제안’을 받을 수 있어요. 이때 <b>분류할 기록의 본문, 내 주제 목록, 연구 질문 목록</b>이 Google(Gemini API)로 전송돼요. 책·기록 전체가 한꺼번에 가지는 않아요. AI가 꺼져 있어도 기록·저장·검색·수동 분류는 모두 돼요.</p>
      <div class="note small" id="ai-free-notice"><b>무료 구간에서 알아 둘 것</b> — Gemini API 추가 약관(2026-12-08 확인)에 따르면 무료 사용량으로 보낸 내용과 AI 응답은 구글이 서비스를 제공·개선·개발하는 데 쓰고, <b>사람 검토자가 읽고 표시할 수 있어요</b>. 구글은 무료 구간에 민감하거나 개인적인 정보를 보내지 말라고 안내해요. 그런 기록은 AI 분류를 누르지 말고 직접 분류해 주세요. <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener">약관 원문</a></div>
      <p class="small muted">요금: 결제가 연결되지 않은 무료 키로 쓰면 0원이에요. 무료 사용량이 다 차면 결제되는 대신 오류가 나고, 그때는 잠시 뒤 다시 누르면 돼요. 결제가 연결된 구글 클라우드 프로젝트의 키는 유료로 청구될 수 있어요.</p>
      <label class="check"><input type="checkbox" data-act="consent"${ai.consent ? ' checked' : ''}> 위 내용을 읽었고, 분류할 기록이 Google(Gemini API)로 전송되는 데 동의해요${ai.consentAt ? ` <span class="meta">(${fmtDate(ai.consentAt)} 동의)</span>` : ''}</label>
      <label class="check"><input type="checkbox" data-act="enabled"${ai.enabled ? ' checked' : ''}${ai.consent ? '' : ' disabled'}> AI 분류 사용</label>
      <label for="ai-key">Gemini API 키 <span class="meta">— Google AI Studio에서 만든 키 · 이 브라우저에만 저장되고 백업 파일·서버에는 들어가지 않아요</span></label>
      <div class="actions" style="margin-top:0"><input type="password" id="ai-key" autocomplete="off" placeholder="${ai.apiKey ? '저장돼 있어요 (바꾸려면 새로 입력)' : 'AIza…'}" style="flex:1"><button class="btn ghost" data-act="key">키 저장</button>${ai.apiKey ? '<button class="btn danger" data-act="keydel">키 지우기</button>' : ''}</div>
      <label for="ai-model">모델</label><select id="ai-model" data-act="model">${AI_MODELS.map((m) => `<option value="${m.id}"${m.id === ai.model ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
      <label class="check"><input type="checkbox" data-act="auto"${ai.autoApply ? ' checked' : ''}> 발췌·감상문을 저장하면 바로 분류하고 자동 적용 (직접 지정한 칸은 그대로 둬요)</label></div>
    <div class="card"><h3 style="margin-top:0">예시 기록</h3><p class="small">처음에 넣어 둔 예시 ${nEx}개 (방향·질문·과업·책·주제). 내 기록으로 삼은 것은 지워지지 않아요.</p>
      <button class="btn danger" data-act="clearex"${nEx ? '' : ' disabled'}>예시 모두 지우기</button></div>`,
    mount(root) {
      const setAi = (patch, msg) => {
        const cur = S.getSettings();
        return safe(() => S.put('settings', { id: 'settings', ai: { ...cur.ai, ...patch } }), msg);
      };
      const stamp = () => new Date().toISOString().slice(0, 10);
      onAct(root, {
        logout: () => signOut(),
        oldlocal() {
          const la = createLocalAdapter();
          download(`seowon-browser-backup-${stamp()}.json`, JSON.stringify(S.exportAll(la), null, 2));
        },
        json: () => download(`seowon-backup-${stamp()}.json`, JSON.stringify(S.exportAll(), null, 2)),
        md: () => download(`seowon-${stamp()}.md`, toMarkdown(), 'text/markdown'),
        csv: () => download(`seowon-excerpts-${stamp()}.csv`, excerptsCsv(), 'text/csv'),
        consent(el) {
          if (el.checked) setAi({ consent: true, consentAt: nowIso(), provider: AI_PROVIDER }, '동의를 기록했어요');
          else setAi({ consent: false, consentAt: null, enabled: false }, '동의를 거두고 AI 분류를 껐어요');
          rerender();
        },
        enabled(el) {
          setAi({ enabled: el.checked }, el.checked ? 'AI 분류를 켰어요' : 'AI 분류를 껐어요');
          rerender();
        },
        key() {
          const v = root.querySelector('#ai-key').value.trim();
          if (!v) return toast('키를 입력해 주세요', true);
          setAi({ apiKey: v }, '키를 이 브라우저에 저장했어요');
          rerender();
        },
        keydel() {
          setAi({ apiKey: '' }, '키를 지웠어요');
          rerender();
        },
        model: (el) => setAi({ model: el.value }, '모델을 바꿨어요'),
        auto: (el) => setAi({ autoApply: el.checked }, el.checked ? '자동 적용을 켰어요' : '자동 적용을 껐어요'),
        clearex() {
          if (!window.confirm('예시 기록을 모두 지울까요? (방향 예시 문장은 남아요 — 방향 화면에서 고칠 수 있어요)')) return;
          if (safe(() => S.clearExamples(), '예시를 지웠어요')) rerender();
        },
      });
      root.querySelector('#restore').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        let obj;
        try {
          obj = JSON.parse(await file.text());
        } catch {
          e.target.value = '';
          return toast('JSON 파일을 읽지 못했어요. 지금 기록은 그대로예요.', true);
        }
        const v = S.validateBackup(obj);
        if (!v.ok) {
          e.target.value = '';
          return toast('이 백업 파일은 쓸 수 없어요. 지금 기록은 그대로예요.\n' + v.errs.slice(0, 5).join('\n'), true);
        }
        if (!window.confirm(`백업(${fmtDate(obj.exportedAt)} 만든 것, 기록 ${v.count}개)으로 지금 기록을 바꿀까요?`)) return (e.target.value = '');
        if (safe(() => S.importAll(obj), `되살렸어요 (기록 ${v.count}개)`)) rerender();
      });
    },
  };
}

function notFound() {
  return { html: `<h1>찾는 화면이 없어요</h1><p class="muted">주소가 바뀌었거나 지워진 기록일 수 있어요.</p><a class="btn ghost" href="#/">홈으로</a>` };
}

export const routes = {
  '': home,
  direction,
  question,
  research,
  book,
  excerpt,
  review,
  practice,
  project,
  record,
  write,
  share,
  search,
  settings,
  members,
  404: notFound,
};
