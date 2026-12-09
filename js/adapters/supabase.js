// Supabase 어댑터 (3차, 2026-12-08) — 로컬 어댑터와 같은 동기 인터페이스(list/get/put/remove/dump/replaceAll/usageBytes).
//  1) 로그인(signIn) 또는 저장된 세션 되살리기(restore) → 2) 내 기록 전체를 한 번 불러와 메모리에 둔다(load)
//  3) 화면은 메모리에서 읽고, put/remove 는 메모리를 먼저 바꾼 뒤 '보낼 목록'에 넣어 잠시 뒤 한꺼번에 보낸다.
//  4) 보내기에 실패하면 목록을 그대로 들고 있다가 다시 보내고(점점 간격을 늘려), 그동안 onSync 로 화면에 알린다.
// 기록 본문은 이 브라우저(localStorage)에 남기지 않는다 — 남는 것은 로그인 세션 토큰과(로그아웃 시 지움) AI 키뿐.
// AI 키는 서버로 보내지 않는다: settings 를 보낼 때 빼고, 이 브라우저에 사용자별로 따로 둔다(schema 의 records_no_api_key 와 이중 방어).
// 테이블: supabase/schema.sql 의 public.records(user_id, kind, id, data jsonb). user_id 는 서버 기본값 auth.uid(), RLS 로 내 것만.

const SESSION_KEY = 'seowon.session';
const AIKEY_PREFIX = 'seowon.aikey.';
const PAGE = 1000; // PostgREST 기본 최대 행 수
const CHUNK = 500; // 한 번에 올리는 행 수
const k2 = (kind, id) => kind + '\u0000' + id;

export class AuthError extends Error {}

export function createSupabaseAdapter({ url, anonKey, storage = window.localStorage, fetchImpl = globalThis.fetch.bind(globalThis), onSync = () => {}, flushDelay = 300 }) {
  let session = null; // { access_token, refresh_token, expires_at, user: { id, email } }
  let db = { version: 1, records: {} };
  let pending = new Map(); // key → { op: 'put'|'del', kind, id, data }
  let timer = null;
  let inflight = null;
  let inflightN = 0;
  let lastUserId = null; // 세션이 끝난 뒤 다시 로그인할 때 같은 사람인지 확인(보내지 못한 변경을 남의 계정에 올리지 않게)
  let failures = 0;
  let lastError = null;
  let needLogin = false;

  // ── 세션 ──
  let persist = true; // 초대·재설정 링크로 받은 세션은 비밀번호를 정하기 전까지 이 브라우저에 남기지 않는다(4차)
  function setSession(s) {
    session = s ? { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: +s.expires_at || Math.floor(Date.now() / 1000) + (+s.expires_in || 3600), user: { id: s.user.id, email: s.user.email } } : null;
    if (session && persist) storage.setItem(SESSION_KEY, JSON.stringify(session));
    else storage.removeItem(SESSION_KEY);
  }
  const AUTH_MSG = {
    invalid_credentials: '이메일 또는 비밀번호가 맞지 않아요.',
    weak_password: '비밀번호가 너무 쉬워요. 더 길게, 글자·숫자를 섞어 정해 주세요.',
    same_password: '지금 비밀번호와 다른 비밀번호로 정해 주세요.',
    over_email_send_rate_limit: '메일을 너무 자주 요청했어요. 잠시 뒤 다시 해 주세요.',
    over_request_rate_limit: '요청이 너무 잦아요. 잠시 뒤 다시 해 주세요.',
    // 가입(2026-12-09) — 실서버 응답 코드: 가입이 꺼져 있으면 422 signup_disabled(_work/supabase_noacct.log)
    signup_disabled: '지금은 새 가입을 받지 않고 있어요. 관리자에게 문의해 주세요.',
    user_already_exists: '이미 가입한 이메일이에요. 로그인하거나 "비밀번호를 잊었어요"를 눌러 주세요.',
    email_exists: '이미 가입한 이메일이에요. 로그인하거나 "비밀번호를 잊었어요"를 눌러 주세요.',
    email_address_invalid: '이메일 주소를 다시 확인해 주세요.',
    email_not_confirmed: '아직 메일 확인이 끝나지 않았어요. 받은 메일의 링크를 먼저 눌러 주세요.',
  };
  async function auth(path, body, { method = 'POST', token } = {}) {
    const headers = { apikey: anonKey, 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    const r = await fetchImpl(url + '/auth/v1/' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const code = j.error_code || j.error || '';
      const e = new AuthError(AUTH_MSG[code] || (r.status === 429 ? AUTH_MSG.over_request_rate_limit : `처리하지 못했어요 (${r.status} ${code}).`));
      e.status = r.status;
      e.code = j.error_code || j.error || '';
      throw e;
    }
    return j;
  }
  async function refresh() {
    if (!session?.refresh_token) throw new AuthError('다시 로그인해 주세요.');
    try {
      setSession(await auth('token?grant_type=refresh_token', { refresh_token: session.refresh_token }));
    } catch (e) {
      if (e.status >= 400 && e.status < 500) { // 토큰이 무효 — 세션을 버린다. 연결 오류(던져진 TypeError)는 세션을 지키고 다시 시도
        setSession(null);
        needLogin = true;
        throw new AuthError('로그인이 끝났어요. 다시 로그인해 주세요.');
      }
      throw e;
    }
  }

  // ── REST (만료 직전이면 먼저 갱신, 401 이면 한 번 갱신 뒤 재시도) ──
  async function rest(path, opts = {}, retried = false) {
    if (!session) throw new AuthError('로그인이 필요해요.');
    if (session.expires_at - Date.now() / 1000 < 60) await refresh();
    const r = await fetchImpl(url + '/rest/v1/' + path, {
      ...opts,
      headers: { apikey: anonKey, authorization: 'Bearer ' + session.access_token, 'content-type': 'application/json', ...(opts.headers || {}) },
    });
    if (r.status === 401 && !retried) {
      await refresh();
      return rest(path, opts, true);
    }
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      const e = new Error(`서버 ${r.status}: ${t.slice(0, 200)}`);
      e.status = r.status;
      throw e;
    }
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }

  // ── AI 키: 이 브라우저에만, 사용자별 ──
  const aiKeyName = () => AIKEY_PREFIX + session.user.id;
  function withLocalKey(rec) {
    const key = storage.getItem(aiKeyName());
    return key ? { ...rec, ai: { ...(rec.ai || {}), apiKey: key } } : rec;
  }
  function serverCopy(kind, rec) {
    if (kind !== 'settings' || !rec.ai || !('apiKey' in rec.ai)) return rec;
    const { apiKey, ...ai } = rec.ai;
    return { ...rec, ai };
  }

  // ── 보내기 ──
  const status = () => ({ unsaved: pending.size + inflightN, sending: !!inflight, failures, error: lastError, needLogin });
  const notify = () => onSync(status());
  function schedule(delay = flushDelay) {
    if (timer) return;
    timer = setTimeout(() => { timer = null; flush(); }, delay);
  }
  function enqueue(op) {
    pending.set(k2(op.kind, op.id), op);
    notify();
    if (!failures) schedule(); // 실패 중이면 정해 둔 재시도 때 함께 보낸다
  }
  async function sendBatch(batch) {
    const puts = batch.filter((o) => o.op === 'put');
    for (let i = 0; i < puts.length; i += CHUNK) {
      const rows = puts.slice(i, i + CHUNK).map((o) => ({ kind: o.kind, id: o.id, data: serverCopy(o.kind, o.data) }));
      await rest('records?on_conflict=user_id,kind,id', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
    }
    // 지우기는 올리기가 모두 성공한 뒤에 — 중간에 실패해도 서버에서 기록이 사라지는 쪽으로는 가지 않는다
    const dels = new Map();
    batch.filter((o) => o.op === 'del').forEach((o) => dels.set(o.kind, [...(dels.get(o.kind) || []), o.id]));
    for (const [kind, ids] of dels) {
      for (let i = 0; i < ids.length; i += 100) {
        const list = ids.slice(i, i + 100).map((x) => '"' + String(x).replace(/["\\]/g, '\\$&') + '"').join(',');
        await rest(`records?kind=eq.${encodeURIComponent(kind)}&id=in.(${encodeURIComponent(list)})`, { method: 'DELETE', headers: { prefer: 'return=minimal' } });
      }
    }
  }
  function flush() {
    if (inflight) return inflight.then(() => (pending.size ? flush() : undefined));
    if (!pending.size || !session) return Promise.resolve();
    if (timer) { clearTimeout(timer); timer = null; }
    const batch = [...pending.values()];
    pending = new Map();
    inflightN = batch.length;
    inflight = sendBatch(batch)
      .then(() => {
        failures = 0;
        lastError = null;
      })
      .catch((e) => {
        // 보내지 못한 것을 되돌려 놓는다(그 사이 더 새 변경이 들어온 것은 새 것을 둔다)
        for (const o of batch) if (!pending.has(k2(o.kind, o.id))) pending.set(k2(o.kind, o.id), o);
        failures++;
        lastError = e.message || String(e);
        if (!needLogin) schedule(Math.min(60_000, 2000 * 2 ** Math.min(failures, 5)));
      })
      .finally(() => {
        inflight = null;
        inflightN = 0;
        notify();
        if (pending.size && !failures) schedule();
      });
    notify();
    return inflight;
  }

  return {
    name: 'supabase',
    // ── 로그인 ──
    async restore() {
      const raw = storage.getItem(SESSION_KEY);
      if (!raw) return null;
      try {
        session = JSON.parse(raw);
        await refresh(); // 저장된 토큰이 아직 유효한지 서버에 확인하며 새로 받는다
        lastUserId = session.user.id;
        return session.user;
      } catch (e) {
        if (e instanceof AuthError) return null; // 세션은 refresh() 가 지웠다
        throw e; // 연결 오류 등 — 세션은 남겨 두고 화면에서 다시 시도
      }
    },
    async signIn(email, password) {
      const s = await auth('token?grant_type=password', { email, password });
      if (needLogin && lastUserId && s.user.id !== lastUserId) {
        throw new AuthError('처음에 로그인했던 계정으로 다시 로그인해 주세요. (보내지 못한 변경이 그 계정 것이에요)');
      }
      persist = true;
      setSession(s);
      lastUserId = s.user.id;
      needLogin = false;
      failures = 0;
      if (pending.size) schedule(0);
      notify();
      return session.user;
    },
    async signOut() {
      clearTimeout(timer);
      timer = null;
      const token = session?.access_token;
      setSession(null);
      lastUserId = null;
      needLogin = false;
      failures = 0;
      db = { version: 1, records: {} };
      pending = new Map();
      if (token) await fetchImpl(url + '/auth/v1/logout', { method: 'POST', headers: { apikey: anonKey, authorization: 'Bearer ' + token } }).catch(() => {});
    },
    user: () => session?.user || null,
    // ── 초대·비밀번호 재설정 링크(4차) ──
    // 메일 링크가 주소 끝(#access_token=…&type=invite|recovery)에 실어 준 토큰으로 그 사람의 세션을 연다. 이 브라우저에는 아직 남기지 않는다.
    async adoptLink(t) {
      if (!t.access_token || !t.refresh_token) throw new AuthError('링크에 필요한 값이 없어요.');
      const u = await auth('user', undefined, { method: 'GET', token: t.access_token });
      persist = false;
      storage.removeItem(SESSION_KEY); // 이 브라우저에 남아 있던 (다른 사람일 수 있는) 세션은 버린다
      setSession({ ...t, user: u });
      lastUserId = u.id;
      needLogin = false;
      return session.user;
    },
    // 지금 세션의 비밀번호를 정한다. 성공하면 세션을 이 브라우저에 남긴다(=로그인 상태)
    async setPassword(password) {
      if (!session) throw new AuthError('링크가 만료됐어요. 다시 받아 주세요.');
      if (session.expires_at - Date.now() / 1000 < 60) await refresh();
      await auth('user', { password }, { method: 'PUT', token: session.access_token });
      persist = true;
      setSession(session);
    },
    // 비밀번호 재설정 메일 요청. 가입되지 않은 주소여도 서버는 같은 답을 준다(누가 가입했는지 알 수 없게)
    async recover(email, redirectTo) {
      await auth('recover?redirect_to=' + encodeURIComponent(redirectTo), { email });
    },
    // ── 회원가입·승인 (2026-12-09, docs/sql/2026-12-09-signup-approval.sql) ──
    // 가입 신청. 메일 확인이 켜져 있으면(서원 기본) 세션 없이 끝나고 { session: false }, 꺼져 있으면 바로 로그인 상태가 된다.
    async signUp(email, password, name, redirectTo) {
      const j = await auth('signup?redirect_to=' + encodeURIComponent(redirectTo), { email, password, data: { name } });
      if (!j.access_token) return { session: false };
      persist = true;
      setSession(j);
      lastUserId = j.user.id;
      needLogin = false;
      return { session: true, user: session.user };
    },
    // 내 회원 상태. 명단 표가 아직 없으면(SQL 실행 전) { legacy: true } — 그때는 예전처럼 들어간다(가입도 아직 꺼져 있음)
    async profile() {
      try {
        const rows = await rest(`profiles?select=id,email,name,role,status&id=eq.${encodeURIComponent(session.user.id)}`);
        return rows && rows[0] ? rows[0] : null;
      } catch (e) {
        if (e.status === 404 && /PGRST205|42P01/.test(e.message)) return { legacy: true };
        throw e;
      }
    },
    // 관리자: 회원 명단 (RLS 가 관리자에게만 전체를 준다)
    listProfiles: () => rest('profiles?select=id,email,name,role,status,created_at,decided_at&order=created_at.desc&limit=1000'),
    // 관리자: 승인·정지 (서버 함수가 관리자인지·자기 자신인지 다시 확인한다)
    async setMemberStatus(id, status) {
      await rest('rpc/seowon_admin_set_status', { method: 'POST', body: JSON.stringify({ p_id: id, p_status: status }) });
    },
    // 처음 한 번: 내 기록 전체 (RLS 가 내 것만 준다)
    async load() {
      const next = { version: 1, records: {} };
      for (let off = 0; ; off += PAGE) {
        const rows = await rest(`records?select=kind,id,data&order=kind.asc,id.asc&limit=${PAGE}&offset=${off}`);
        for (const r of rows) (next.records[r.kind] ||= {})[r.id] = r.data;
        if (rows.length < PAGE) break;
      }
      if (next.records.settings?.settings) next.records.settings.settings = withLocalKey(next.records.settings.settings);
      db = next;
    },
    // ── 로컬 어댑터와 같은 동기 인터페이스 ──
    isFresh: () => Object.values(db.records).every((m) => Object.keys(m).length === 0),
    list: (kind) => Object.values(db.records[kind] || {}),
    get: (kind, id) => (db.records[kind] || {})[id] || null,
    put(kind, rec) {
      if (kind === 'settings' && session) {
        const key = rec.ai?.apiKey;
        if (key) storage.setItem(aiKeyName(), key);
        else if (rec.ai && 'apiKey' in rec.ai) storage.removeItem(aiKeyName());
      }
      (db.records[kind] ||= {})[rec.id] = rec;
      enqueue({ op: 'put', kind, id: rec.id, data: rec });
      return rec;
    },
    remove(kind, id) {
      if (db.records[kind]) delete db.records[kind][id];
      enqueue({ op: 'del', kind, id });
    },
    dump: () => JSON.parse(JSON.stringify(db)),
    // 복원: 새 기록을 모두 올린 뒤, 새 백업에 없는 옛 기록을 지운다(순서는 sendBatch 가 지킨다)
    replaceAll(next) {
      const old = [];
      for (const [kind, m] of Object.entries(db.records)) for (const id of Object.keys(m)) old.push([kind, id]);
      db = JSON.parse(JSON.stringify({ version: next.version || 1, records: next.records || {} }));
      const keep = new Set();
      for (const [kind, m] of Object.entries(db.records)) for (const [id, rec] of Object.entries(m)) { keep.add(k2(kind, id)); pending.set(k2(kind, id), { op: 'put', kind, id, data: rec }); }
      for (const [kind, id] of old) if (!keep.has(k2(kind, id))) pending.set(k2(kind, id), { op: 'del', kind, id });
      notify();
      schedule();
    },
    usageBytes: () => JSON.stringify(db).length * 2,
    // 보내기 상태 · 지금 바로 보내기(다시 시도 버튼·로그아웃 전)
    syncStatus: status,
    flush() {
      failures = 0;
      return flush();
    },
  };
}
