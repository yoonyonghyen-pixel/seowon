// 분류 패널 (S11) — 수동 분류는 언제나 되고, AI 는 조건을 갖췄을 때만 제안한다.
import * as S from '../store.js';
import { KDC_MAIN, kdcName } from '../kdc.js';
import { aiReadiness, classify, localKeywords } from '../ai.js';
import { SEED } from '../seed.js';
import { esc, fmtDate, snippet, nowIso } from '../util.js';
import { safe } from './common.js';
import { toast } from '../app.js';

const KIND_TEXT = {
  excerpt: (r) => [r.text, r.thought, r.reason, r.question].filter(Boolean).join('\n'),
  review: (r) => [r.title, r.form === 'trivium' && r.trivium ? Object.values(r.trivium).join('\n') : r.body].filter(Boolean).join('\n'),
  writing: (r) => [r.title, r.body].filter(Boolean).join('\n'),
};
const KIND_LABEL = { excerpt: '발췌(초서)', review: '독서 감상문', writing: '글' };
const FIELD_LABEL = { kdcMain: '주분류', kdcRelated: '관련 분류', topics: '주제', keywords: '핵심 어휘', areas: '배움 영역', questionIds: '관련 연구 질문' };

function srcTag(cls, f) {
  const s = cls.source?.[f];
  if (s === 'user') return '<span class="badge">직접 지정</span>';
  if (s === 'ai') return '<span class="badge ai">AI 제안</span>';
  return '';
}

export function textOf(kind, rec) {
  return KIND_TEXT[kind](rec || {});
}

function panelHtml(kind, rec, state) {
  const cls = { ...S.newCls(), ...(rec.cls || {}) };
  const topics = S.list('topic').sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const qs = S.list('question');
  const ready = aiReadiness(S.getSettings());
  const cand = localKeywords(textOf(kind, rec), 6).filter((k) => !cls.keywords.includes(k));
  const ai = cls.ai;
  const p = state.proposal;
  return `
  <h2>분류</h2>
  <p class="muted small">이 기록을 다시 찾을 서랍을 정해요. 직접 고친 칸은 AI가 덮어쓰지 않아요.</p>
  <div class="row2">
    <div>
      <label for="c-main">${FIELD_LABEL.kdcMain} (KDC 대분류) ${srcTag(cls, 'kdcMain')}</label>
      <select id="c-main" data-cls="kdcMain">
        <option value="">미분류</option>
        ${KDC_MAIN.map((k) => `<option value="${k.code}"${k.code === cls.kdcMain ? ' selected' : ''}>${k.code} ${esc(k.name)}</option>`).join('')}
      </select>
      <p class="meta">세부(중·소) 분류는 공식 자료를 확보하지 못해 아직 없어요.</p>
    </div>
    <div>
      <label>${FIELD_LABEL.areas} ${srcTag(cls, 'areas')}</label>
      <div class="chips">${SEED.areas.map((a) => `<label class="check"><input type="checkbox" data-cls="areas" value="${a.key}"${cls.areas.includes(a.key) ? ' checked' : ''}> ${esc(a.name)}</label>`).join('')}</div>
    </div>
  </div>
  <label>${FIELD_LABEL.kdcRelated} ${srcTag(cls, 'kdcRelated')}</label>
  <div class="chips">${KDC_MAIN.filter((k) => k.code !== cls.kdcMain).map((k) => `<label class="check"><input type="checkbox" data-cls="kdcRelated" value="${k.code}"${cls.kdcRelated.includes(k.code) ? ' checked' : ''}> ${k.code} ${esc(k.name)}</label>`).join('')}</div>
  <label>${FIELD_LABEL.topics} ${srcTag(cls, 'topics')}</label>
  <div class="chips">${topics.map((t) => `<button type="button" class="chip${cls.topics.includes(t.id) ? ' on' : ''}" data-topic="${t.id}" aria-pressed="${cls.topics.includes(t.id)}">${esc(t.name)}</button>`).join('')}</div>
  <div class="actions"><input type="text" id="c-newtopic" placeholder="새 주제 이름" style="max-width:16rem"><button type="button" class="btn ghost" data-cact="addtopic">주제 추가</button></div>
  <label for="c-kw">${FIELD_LABEL.keywords} (쉼표로 구분) ${srcTag(cls, 'keywords')}</label>
  <input type="text" id="c-kw" data-cls="keywords" value="${esc(cls.keywords.join(', '))}">
  ${cand.length ? `<div class="chips" style="margin-top:.4rem"><span class="meta">간이 어휘 후보 (AI 아님 · 많이 나온 낱말):</span>${cand.map((k) => `<button type="button" class="chip sugg" data-kw="${esc(k)}">+ ${esc(k)}</button>`).join('')}</div>` : ''}
  <label>${FIELD_LABEL.questionIds} ${srcTag(cls, 'questionIds')}</label>
  ${qs.length ? `<div>${qs.map((q) => `<label class="check"><input type="checkbox" data-cls="questionIds" value="${q.id}"${cls.questionIds.includes(q.id) ? ' checked' : ''}> ${esc(snippet(q.text, 60))}</label>`).join('')}</div>` : '<p class="meta">연구 질문이 아직 없어요.</p>'}

  <div class="card quiet">
    <div class="actions" style="margin-top:0">
      <button type="button" class="btn ghost" data-cact="ai"${ready.ok && !state.busy ? '' : ' disabled'}>${state.busy ? 'AI가 분류하는 중…' : 'AI 분류 제안'}</button>
      ${ready.ok ? '' : `<span class="meta">${esc(ready.why)}</span>`}
    </div>
    ${state.error ? `<div class="alert">AI 분류 실패 — 기록은 저장돼 있고 수동 분류는 그대로 돼요.\n${esc(state.error)}</div>` : ''}
    ${p ? proposalHtml(p, topics, qs) : ''}
    ${ai && !p ? `<p class="meta">최근 AI 분류: ${fmtDate(ai.at)} · ${esc(ai.model || '')}${ai.needsReview ? ' <span class="badge warn">검토 필요</span>' : ''}<br>근거: ${esc(ai.rationale || '')}${ai.warnings?.length ? '<br>걸러낸 값: ' + ai.warnings.map(esc).join(' / ') : ''}${ai.skippedUserFields?.length ? '<br>직접 지정해서 그대로 둔 칸: ' + ai.skippedUserFields.map((f) => FIELD_LABEL[f]).join(', ') : ''}</p>` : ''}
  </div>`;
}

function proposalHtml(p, topics, qs) {
  const tn = new Map(topics.map((t) => [t.id, t.name]));
  const qn = new Map(qs.map((q) => [q.id, q.text]));
  const c = p.cls;
  return `<div class="note" id="ai-proposal">
    <b>AI 제안</b>${p.needsReview ? ' <span class="badge warn">검토 필요</span>' : ''}
    <div>주분류: ${esc(kdcName(c.kdcMain))}${c.kdcRelated.length ? ' · 관련: ' + c.kdcRelated.map((x) => esc(kdcName(x))).join(', ') : ''}</div>
    <div>주제: ${c.topics.map((t) => esc(tn.get(t))).join(', ') || '없음'}</div>
    <div>핵심 어휘: ${c.keywords.map(esc).join(', ') || '없음'}</div>
    <div>배움 영역: ${c.areas.map((a) => esc(SEED.areas.find((x) => x.key === a)?.name)).join(', ') || '없음'}</div>
    <div>관련 질문: ${c.questionIds.map((q) => esc(snippet(qn.get(q), 40))).join(' / ') || '없음'}</div>
    <div class="meta">근거: ${esc(p.rationale)}</div>
    ${p.warnings.length ? `<div class="meta">걸러낸 값: ${p.warnings.map(esc).join(' / ')}</div>` : ''}
    ${p.newTopicSuggestions.length ? `<div class="chips" style="margin-top:.3rem"><span class="meta">새 주제 제안:</span>${p.newTopicSuggestions.map((t) => `<button type="button" class="chip sugg" data-newtopic="${esc(t)}">+ ${esc(t)}</button>`).join('')}</div>` : ''}
    ${p.applied ? '<p class="meta">자동 적용했어요 (직접 지정한 칸은 그대로 뒀어요).</p>' : '<div class="actions"><button type="button" class="btn" data-cact="apply">제안 적용</button><button type="button" class="btn ghost" data-cact="dismiss">닫기</button></div>'}
  </div>`;
}

// 저장된 기록에 분류 패널을 붙인다. getText: 편집 중인 최신 본문(없으면 저장본)
export function mountCls(container, kind, id, { auto = false } = {}) {
  const state = { proposal: null, busy: false, error: '' };
  const rec = () => S.get(kind, id);
  const draw = () => {
    const r = rec();
    if (!r) return;
    container.innerHTML = panelHtml(kind, r, state);
  };
  const setField = (field, value) => {
    const r = rec();
    const cls = { ...S.newCls(), ...(r.cls || {}) };
    if (safe(() => S.setClsField(cls, field, value)) === null) return draw();
    safe(() => S.put(kind, { id, cls }));
    draw();
  };
  const addTopic = (name) => {
    name = (name || '').trim();
    if (!name) return;
    const exist = S.topicsByName().get(name);
    const t = exist || safe(() => S.put('topic', { name }));
    if (!t) return;
    const cls = rec().cls || S.newCls();
    if (!(cls.topics || []).includes(t.id)) setField('topics', [...(cls.topics || []), t.id]);
    else draw();
  };
  const apply = (p) => {
    const r = rec();
    const merged = S.mergeAiCls(r.cls || S.newCls(), p.cls, { rationale: p.rationale, needsReview: p.needsReview, warnings: p.warnings, at: nowIso(), model: p.model });
    safe(() => S.put(kind, { id, cls: merged }));
  };
  const runAi = async () => {
    state.busy = true; state.error = ''; state.proposal = null; draw();
    try {
      const r = rec();
      const p = await classify({ settings: S.getSettings(), text: textOf(kind, r), kindLabel: KIND_LABEL[kind], topics: S.list('topic'), questions: S.list('question') });
      if (S.getSettings().ai.autoApply) { apply(p); p.applied = true; }
      state.proposal = p;
    } catch (e) {
      console.warn('AI 분류 실패', e);
      state.error = e.message || String(e);
    }
    state.busy = false;
    draw();
  };

  container.addEventListener('change', (e) => {
    const el = e.target.closest('[data-cls]');
    if (!el) return;
    const f = el.dataset.cls;
    if (f === 'kdcMain') return setField(f, el.value || null);
    if (f === 'keywords') return setField(f, [...new Set(el.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean))]);
    const vals = [...container.querySelectorAll(`[data-cls="${f}"]:checked`)].map((x) => x.value);
    setField(f, vals);
  });
  container.addEventListener('click', (e) => {
    const t = e.target.closest('[data-topic],[data-kw],[data-cact],[data-newtopic]');
    if (!t) return;
    if (t.dataset.topic) {
      const cur = rec().cls?.topics || [];
      setField('topics', cur.includes(t.dataset.topic) ? cur.filter((x) => x !== t.dataset.topic) : [...cur, t.dataset.topic]);
    } else if (t.dataset.kw) {
      setField('keywords', [...(rec().cls?.keywords || []), t.dataset.kw]);
    } else if (t.dataset.newtopic) {
      addTopic(t.dataset.newtopic);
      if (state.proposal) state.proposal.newTopicSuggestions = state.proposal.newTopicSuggestions.filter((x) => x !== t.dataset.newtopic);
      draw();
    } else if (t.dataset.cact === 'addtopic') {
      addTopic(container.querySelector('#c-newtopic').value);
    } else if (t.dataset.cact === 'ai') {
      runAi();
    } else if (t.dataset.cact === 'apply') {
      apply(state.proposal);
      state.proposal = null;
      toast('AI 제안을 적용했어요');
      draw();
    } else if (t.dataset.cact === 'dismiss') {
      state.proposal = null;
      draw();
    }
  });
  draw();
  const s = S.getSettings();
  if (auto) history.replaceState(null, '', location.hash.replace(/[?&]saved=1/, '')); // 다시 그려도 AI 를 또 부르지 않게
  if (auto && s?.ai?.autoApply && aiReadiness(s).ok) runAi();
  return { redraw: draw };
}
