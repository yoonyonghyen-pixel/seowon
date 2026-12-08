// AI 자동 분류 (§24, D2 · 2차: 오너 결정 '돈이 들지 않게' → Google Gemini API 무료 키).
// 조건을 모두 갖췄을 때만 호출한다: 설정에서 켬 + 외부 전송 동의(Gemini 기준) + API 키 입력.
// 키는 이 브라우저(localStorage)에만 있고 백업·서버·코드에는 들어가지 않는다.
// 응답은 그대로 믿지 않는다: KDC 대분류 10개 밖 번호·없는 질문 ID 는 버리고 '검토 필요'로 표시한다.
import { KDC_MAIN, isValidKdcMain } from './kdc.js';

export const AI_PROVIDER = 'gemini';
export const AI_DEFAULT_MODEL = 'gemini-3-flash-preview';
export const AI_MODELS = [{ id: AI_DEFAULT_MODEL, label: 'Gemini 3 Flash (미리보기 · 무료 구간)' }];
const ENDPOINT = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

const AREAS = ['spirit', 'book', 'nature', 'art'];

export function aiReadiness(settings) {
  const ai = settings?.ai || {};
  if (!ai.enabled) return { ok: false, why: 'AI 분류가 꺼져 있어요 (설정에서 켤 수 있어요).' };
  if (!ai.consent || ai.provider !== AI_PROVIDER) return { ok: false, why: '외부 전송 동의가 아직 없어요 (설정).' };
  if (!ai.apiKey) return { ok: false, why: 'API 키가 아직 없어요 (설정).' };
  return { ok: true, why: '' };
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['kdcMain', 'kdcRelated', 'topics', 'newTopicSuggestions', 'keywords', 'areas', 'questionIds', 'rationale', 'needsReview'],
  properties: {
    kdcMain: { type: 'string', enum: [...KDC_MAIN.map((k) => k.code), 'none'] },
    kdcRelated: { type: 'array', items: { type: 'string', enum: KDC_MAIN.map((k) => k.code) } },
    topics: { type: 'array', items: { type: 'string' } },
    newTopicSuggestions: { type: 'array', items: { type: 'string' } },
    keywords: { type: 'array', items: { type: 'string' } },
    areas: { type: 'array', items: { type: 'string', enum: AREAS } },
    questionIds: { type: 'array', items: { type: 'string' } },
    rationale: { type: 'string' },
    needsReview: { type: 'boolean' },
  },
};

export function buildPrompt({ text, kindLabel, topics, questions }) {
  const system = [
    '당신은 개인 지식서고의 분류 보조자입니다. 사용자의 기록을 읽고 분류만 제안합니다.',
    '규칙:',
    '- 기록 본문을 고치거나 다시 쓰지 않습니다.',
    '- 한국십진분류법(KDC)은 아래 대분류 10개 중에서만 고릅니다. 중·소분류 번호를 만들지 않습니다. 맞는 것이 없으면 "none".',
    KDC_MAIN.map((k) => `  ${k.code} ${k.name} (${k.examples})`).join('\n'),
    '- topics 는 아래 [기존 주제] 이름 중에서만 고릅니다. 새 주제가 필요하면 newTopicSuggestions 에 적습니다.',
    '- keywords 는 글의 중심 의미를 이루는 어휘 3~7개입니다(단순 빈도가 아니라).',
    '- areas 는 서원의 배움 영역: spirit(영성), book(책), nature(자연), art(예술) 중 관련된 것.',
    '- questionIds 는 아래 [연구 질문] 의 id 중 실제로 관련된 것만.',
    '- 분류가 불확실하거나 여러 해석이 가능하면 needsReview=true. rationale 에 한국어로 짧게 근거를 씁니다.',
  ].join('\n');
  const user = [
    `[기록 유형] ${kindLabel}`,
    `[기존 주제] ${topics.join(', ')}`,
    `[연구 질문]\n${questions.map((q) => `${q.id}: ${q.text}`).join('\n')}`,
    `[기록 본문]\n${text}`,
  ].join('\n\n');
  return { system, user };
}

// 응답 검증 — 실패해도 예외 대신 걸러낸 결과 + 경고를 돌려준다
export function sanitize(raw, { topicNameToId, questionIds }) {
  const warn = [];
  let kdcMain = raw.kdcMain === 'none' ? null : raw.kdcMain;
  if (kdcMain !== null && !isValidKdcMain(kdcMain)) {
    warn.push(`없는 분류번호 "${raw.kdcMain}" 를 버렸어요`);
    kdcMain = null;
  }
  const rel = (raw.kdcRelated || []).filter((c) => {
    const ok = isValidKdcMain(c);
    if (!ok) warn.push(`없는 관련 분류번호 "${c}" 를 버렸어요`);
    return ok && c !== kdcMain;
  });
  const topics = [];
  for (const t of raw.topics || []) {
    const id = topicNameToId.get(t);
    if (id) topics.push(id);
    else warn.push(`목록에 없는 주제 "${t}" 는 제안으로만 둬요`);
  }
  const qs = (raw.questionIds || []).filter((id) => {
    const ok = questionIds.has(id);
    if (!ok) warn.push(`없는 연구 질문 "${id}" 를 버렸어요`);
    return ok;
  });
  const areas = (raw.areas || []).filter((a) => AREAS.includes(a));
  const keywords = [...new Set((raw.keywords || []).map((k) => String(k).trim()).filter(Boolean))].slice(0, 10);
  return {
    cls: { kdcMain, kdcRelated: [...new Set(rel)], topics: [...new Set(topics)], keywords, areas, questionIds: qs },
    newTopicSuggestions: (raw.newTopicSuggestions || []).filter((t) => !topicNameToId.has(t)),
    rationale: String(raw.rationale || ''),
    needsReview: Boolean(raw.needsReview) || warn.length > 0,
    warnings: warn,
  };
}

// HTTP 오류를 사람이 읽을 안내로 바꾼다. 어떤 경우에도 기록·저장·수동 분류는 그대로다
// (그 문장은 분류 패널이 오류 위에 늘 붙인다 — views/cls.js. 여기서 또 붙이면 두 번 보인다).
export function aiErrorMessage(status, apiStatus = '') {
  if (status === 429 || status === 503 || status === 500 || status === 504 || status === 0 || apiStatus === 'RESOURCE_EXHAUSTED' || apiStatus === 'UNAVAILABLE')
    return '지금은 AI가 바쁘거나 무료 사용량이 다 찼어요. 잠시 뒤 다시 눌러 주세요.';
  if (status === 400 && /API_KEY|API key/i.test(apiStatus)) return 'API 키가 맞지 않아요. 설정에서 키를 확인해 주세요.';
  if (status === 401 || status === 403) return 'API 키로 이 모델을 쓸 수 없어요. 설정에서 키를 확인해 주세요.';
  return `AI 분류에 실패했어요(${status || '연결 오류'}).`;
}

export async function classify({ settings, text, kindLabel, topics, questions, fetchImpl = globalThis.fetch.bind(globalThis) }) {
  const r = aiReadiness(settings);
  if (!r.ok) throw new Error(r.why);
  const model = AI_MODELS.some((m) => m.id === settings.ai.model) ? settings.ai.model : AI_DEFAULT_MODEL;
  const { system, user } = buildPrompt({ text, kindLabel, topics: topics.map((t) => t.name), questions });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60_000);
  let resp, body;
  try {
    resp = await fetchImpl(ENDPOINT(model), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': settings.ai.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: SCHEMA, maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: 'low' } },
      }),
      signal: ctrl.signal,
    });
    body = await resp.json().catch(() => ({}));
  } catch {
    throw new Error(aiErrorMessage(0));
  } finally {
    clearTimeout(timer);
  }
  if (!resp.ok) throw new Error(aiErrorMessage(resp.status, `${body?.error?.status || ''} ${body?.error?.message || ''}`));
  if (body?.promptFeedback?.blockReason) throw new Error('AI가 이 요청을 거절했어요. 수동으로 분류해 주세요.');
  const cand = body?.candidates?.[0];
  if (cand?.finishReason === 'MAX_TOKENS') throw new Error('AI 응답이 잘렸어요. 다시 시도하거나 수동으로 분류해 주세요.');
  const txt = (cand?.content?.parts || []).filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('');
  let raw;
  try {
    raw = JSON.parse(txt);
  } catch {
    throw new Error('AI 응답을 읽지 못했어요. 수동 분류는 그대로 할 수 있어요.');
  }
  const topicNameToId = new Map(topics.map((t) => [t.name, t.id]));
  const out = sanitize(raw, { topicNameToId, questionIds: new Set(questions.map((q) => q.id)) });
  out.usage = body.usageMetadata || null;
  out.model = body.modelVersion || model;
  return out;
}

// AI 없이 쓰는 간이 어휘 후보 (AI 아님 — 빈도 기반). 조사 일부를 떼어 낸다.
const STOP = new Set(['그리고', '그러나', '하지만', '그것', '이것', '저것', '있다', '없다', '한다', '하는', '것이', '것은', '것을', '수가', '우리', '나는', '내가', '그는', '그의', '또한', '때문', '위해', '대한', '통해', '같은', '이런', '그런', '어떤', '모든', '있는', '없는', '되는', '된다', '이다', '아니라']);
const JOSA = /(으로써|으로서|에게서|으로|에서|에게|까지|부터|처럼|보다|과|와|은|는|이|가|을|를|의|에|도|만|로)$/;
export function localKeywords(text, n = 5) {
  const freq = new Map();
  for (let w of String(text || '').split(/[^가-힣A-Za-z0-9]+/)) {
    if (w.length >= 3) w = w.replace(JOSA, '');
    if (w.length < 2 || STOP.has(w) || /^\d+$/.test(w)) continue;
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, n).map((x) => x[0]);
}
