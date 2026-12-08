// 데이터 계층 — 어댑터(local / 이후 supabase)와 무관한 도메인 API.
import { uid, nowIso } from './util.js';
import { SEED, SEED_TASK_HORIZON } from './seed.js';
import { isValidKdcMain, KDC_EDITION } from './kdc.js';
import { AI_PROVIDER, AI_DEFAULT_MODEL } from './ai.js';

export const KINDS = ['profile', 'task', 'question', 'book', 'excerpt', 'review', 'writing', 'project', 'topic', 'settings'];

let A = null; // adapter
const listeners = new Set();

export function onChange(fn) {
  listeners.add(fn);
}
function emit() {
  listeners.forEach((f) => f());
}

export function init(adapter) {
  A = adapter;
  if (A.isFresh()) seedExamples();
  const st = getSettings();
  if (!st) put('settings', { id: 'settings', ai: { provider: AI_PROVIDER, enabled: false, consent: false, consentAt: null, model: AI_DEFAULT_MODEL, autoApply: false } });
  else if (st.ai?.provider !== AI_PROVIDER) {
    // 2차: Claude → Gemini. 예전 동의(Anthropic 전송)와 키는 옮기지 않는다 — 다시 동의·입력해야 켜진다.
    put('settings', { ...st, ai: { ...st.ai, provider: AI_PROVIDER, enabled: false, consent: false, consentAt: null, apiKey: '', model: AI_DEFAULT_MODEL } });
  }
}

export function adapterName() {
  return A.name;
}
export function usageBytes() {
  return A.usageBytes ? A.usageBytes() : 0;
}

export function list(kind) {
  return A.list(kind).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}
export function get(kind, id) {
  return A.get(kind, id);
}

export function put(kind, data) {
  const t = nowIso();
  const prev = data.id ? A.get(kind, data.id) : null;
  const rec = {
    visibility: 'private',
    isExample: false,
    ...prev,
    ...data,
    id: data.id || uid(),
    kind,
    createdAt: prev?.createdAt || data.createdAt || t,
    updatedAt: t,
  };
  A.put(kind, rec);
  emit();
  return rec;
}

export function remove(kind, id) {
  A.remove(kind, id);
  emit();
}

export function newCls() {
  return { kdcMain: null, kdcRelated: [], topics: [], keywords: [], areas: [], questionIds: [], source: {}, ai: null };
}

// 사용자가 직접 바꾼 분류 필드 표시
export function setClsField(cls, field, value) {
  if (field === 'kdcMain' && value !== null && !isValidKdcMain(value)) throw new Error('KDC 대분류 10개 밖의 번호예요: ' + value);
  if (field === 'kdcRelated') value = value.filter(isValidKdcMain);
  cls[field] = value;
  cls.source = { ...(cls.source || {}), [field]: 'user' };
  return cls;
}

// AI 결과를 사용자 지정 필드는 건드리지 않고 반영
export function mergeAiCls(cls, ai, meta) {
  const out = { ...newCls(), ...cls, source: { ...(cls.source || {}) } };
  const fields = ['kdcMain', 'kdcRelated', 'topics', 'keywords', 'areas', 'questionIds'];
  const skipped = [];
  for (const f of fields) {
    if (ai[f] === undefined) continue;
    if (out.source[f] === 'user') {
      skipped.push(f);
      continue;
    }
    out[f] = ai[f];
    out.source[f] = 'ai';
  }
  out.ai = { ...meta, skippedUserFields: skipped };
  return out;
}

export function getProfile() {
  return A.get('profile', 'profile');
}
export function getSettings() {
  return A.get('settings', 'settings');
}

// 방향 수정 — 이전 값과 이유를 이력에 남긴다(§12)
export function updateProfileField(field, value, reason) {
  const p = getProfile();
  const history = [...(p.history || []), { at: nowIso(), field, before: p[field], reason: reason || '' }];
  return put('profile', { ...p, [field]: value, history, isExample: false });
}

export function topicsByName() {
  const m = new Map();
  list('topic').forEach((t) => m.set(t.name, t));
  return m;
}

function seedExamples() {
  const ex = { isExample: true };
  put('profile', {
    id: 'profile',
    ...ex,
    lifeTask: SEED.lifeTask,
    philosophy: '',
    humanIdeal: '',
    manifesto: SEED.manifesto.join('\n'),
    roles: SEED.roles,
    history: [],
  });
  const central = put('question', { ...ex, text: SEED.centralQuestion, isCentral: true, isCurrent: true, history: [] });
  SEED.subQuestions.forEach((q) => put('question', { ...ex, text: q, isCentral: false, isCurrent: false, parentId: central.id, history: [] }));
  SEED.roadmap[0].items.forEach((t) => put('task', { ...ex, title: t, horizon: SEED_TASK_HORIZON, status: 'active', focus: false, note: SEED.roadmap[0].stage, history: [] }));
  SEED.books.forEach((b) =>
    put('book', { ...ex, title: b.title, author: b.author, status: 'want', bibUnverified: true, purpose: '', kdc: null })
  );
  SEED.topics.forEach((name) => put('topic', { ...ex, name }));
}

export function clearExamples() {
  for (const k of KINDS) {
    if (k === 'profile' || k === 'settings') continue;
    A.list(k).filter((r) => r.isExample).forEach((r) => A.remove(k, r.id));
  }
  emit();
}

// ── 백업 / 복원 ──
export function exportAll(adapter = A) {
  const dump = adapter.dump();
  const s = dump.records.settings?.settings;
  if (s && s.ai) delete s.ai.apiKey; // 키는 백업에 넣지 않는다
  return { app: 'seowon', format: 1, exportedAt: nowIso(), kdcEdition: KDC_EDITION, ...dump };
}

export function validateBackup(obj) {
  const errs = [];
  if (!obj || obj.app !== 'seowon') errs.push('서원 백업 파일이 아니에요.');
  if (!obj?.records || typeof obj.records !== 'object') errs.push('records 가 없어요.');
  let n = 0;
  for (const [kind, recs] of Object.entries(obj?.records || {})) {
    if (!KINDS.includes(kind)) errs.push('알 수 없는 종류: ' + kind);
    for (const r of Object.values(recs || {})) {
      n++;
      const c = r.cls;
      if (c && c.kdcMain != null && !isValidKdcMain(c.kdcMain)) errs.push(`${kind}/${r.id}: 잘못된 분류번호 ${c.kdcMain}`);
      if (c && (c.kdcRelated || []).some((x) => !isValidKdcMain(x))) errs.push(`${kind}/${r.id}: 잘못된 관련 분류번호`);
    }
  }
  return { ok: errs.length === 0, errs, count: n };
}

export function importAll(obj) {
  const v = validateBackup(obj);
  if (!v.ok) throw new Error(v.errs.join('\n'));
  const keepKey = getSettings()?.ai?.apiKey;
  A.replaceAll({ version: obj.version || 1, records: obj.records });
  const s = getSettings();
  if (s && keepKey) A.put('settings', { ...s, ai: { ...s.ai, apiKey: keepKey } });
  emit();
  return v.count;
}

// ── 검색 (§41 기본) ──
export function search(q) {
  q = (q || '').trim().toLowerCase();
  if (!q) return [];
  const kdcQ = /^\d{3}$/.test(q) ? q : null;
  const books = new Map(list('book').map((b) => [b.id, b]));
  const topics = new Map(list('topic').map((t) => [t.id, t.name]));
  const out = [];
  const has = (...xs) => xs.some((x) => String(x || '').toLowerCase().includes(q));
  const clsHit = (c) => c && (kdcQ ? c.kdcMain === kdcQ || (c.kdcRelated || []).includes(kdcQ) : (c.keywords || []).some((k) => k.toLowerCase().includes(q)) || (c.topics || []).some((t) => (topics.get(t) || '').toLowerCase().includes(q)));
  for (const b of list('book')) if (has(b.title, b.subtitle, b.author, b.translator, b.publisher, b.isbn) || (kdcQ && b.kdc === kdcQ)) out.push({ kind: 'book', rec: b });
  for (const e of list('excerpt')) if (has(e.text, e.thought, e.reason, e.question) || clsHit(e.cls)) out.push({ kind: 'excerpt', rec: e, book: books.get(e.bookId) });
  for (const r of list('review')) if (has(r.title, r.body, ...(r.trivium ? Object.values(r.trivium) : [])) || clsHit(r.cls)) out.push({ kind: 'review', rec: r, book: books.get(r.bookId) });
  for (const w of list('writing')) if (has(w.title, w.body) || clsHit(w.cls)) out.push({ kind: 'writing', rec: w });
  for (const x of list('question')) if (has(x.text, x.note)) out.push({ kind: 'question', rec: x });
  for (const p of list('project')) if (has(p.title, ...(p.logs || []).map((l) => l.text))) out.push({ kind: 'project', rec: p });
  return out;
}

// 분류 기준으로 기록 모으기 (서랍)
export function byClassification(pred) {
  const res = [];
  for (const kind of ['excerpt', 'review', 'writing']) for (const r of list(kind)) if (r.cls && pred(r.cls)) res.push(r);
  return res;
}

export function linkedToQuestion(qid) {
  return byClassification((c) => (c.questionIds || []).includes(qid)).concat(list('writing').filter((w) => (w.questionIds || []).includes(qid) && !(w.cls?.questionIds || []).includes(qid)));
}
