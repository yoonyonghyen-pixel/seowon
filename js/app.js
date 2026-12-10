// 서원 앱 진입점: 로그인 → 내 기록 불러오기 → 메뉴 → 해시 라우팅
// 저장: Supabase(기본, 3차). 개발 컴퓨터(127.0.0.1)에서 주소에 ?backend=local 을 붙였을 때만 이 브라우저 저장(검증용).
import * as S from './store.js';
import { createLocalAdapter } from './adapters/local.js';
import { createSupabaseAdapter } from './adapters/supabase.js';
import { SUPABASE } from './config.js';
import { routes } from './views.js';
import { loginHtml, mountLogin, mountRecover, passwordHtml, mountPassword, mountSignup, waitingHtml } from './views/login.js';
import { mountMusic } from './music.js';
import { esc } from './util.js';

const MENU = [
  { href: '#/', key: '', label: '홈' },
  { href: '#/direction', key: 'direction', label: '방향', hz: '立志' },
  { href: '#/research', key: 'research', label: '연구', hz: '窮理' },
  { href: '#/practice', key: 'practice', label: '실천', hz: '躬行' },
  { href: '#/record', key: 'record', label: '기록', hz: '省察' },
  { href: '#/share', key: 'share', label: '나눔', hz: '傳學' },
];
// 어느 메뉴에 속한 화면인지
const SECTION = { question: 'direction', book: 'research', excerpt: 'research', review: 'research', search: 'research', project: 'practice', write: 'record' };

export function toast(msg, isErr = false) {
  document.querySelectorAll('.toast').forEach((x) => x.remove()); // 겹쳐 보이지 않게 하나만
  const t = document.createElement('div');
  t.className = 'toast' + (isErr ? ' err' : '');
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), isErr ? 6000 : 2200);
}

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { parts, query: new URLSearchParams(qs || '') };
}

// S-ADMIN (2026-12-10): 승인된 관리자에게만 '관리자' 메뉴를 따로 둔다(은혜의 홈스쿨처럼) — 회원 관리(승인) 화면으로 · 승인 기다리는 신청 수 배지
let adminPending = 0;
const adminBadge = () => (adminPending ? `<span class="nbadge" aria-hidden="true">${adminPending}</span>` : '');
const adminLabel = () => (adminPending ? `관리자 — 승인 기다리는 신청 ${adminPending}개` : '관리자');
function renderMenu(section) {
  const menu = isAdmin() ? [...MENU, { href: '#/members', key: 'members', label: '관리자', admin: true }] : MENU;
  const attrs = (m) => `href="${m.href}" class="${m.key === section ? 'on' : ''}${m.admin ? ' nav-admin' : ''}"${m.admin ? ` id="nav-admin" aria-label="${adminLabel()}"` : ''}`;
  const html = menu.map((m) => `<a ${attrs(m)}>${m.label}${m.hz ? `<span class="hz">${m.hz}</span>` : ''}${m.admin ? adminBadge() : ''}</a>`).join('');
  document.getElementById('nav').innerHTML = html;
  const bn = document.getElementById('bottom-nav');
  bn.innerHTML = menu.map((m) => `<a ${attrs(m).replace(' id="nav-admin"', ' id="bnav-admin"')}>${m.label}${m.admin ? adminBadge() : ''}</a>`).join('');
  bn.style.gridTemplateColumns = `repeat(${menu.length}, 1fr)`;
}

let cleanup = null;
let started = false;
let A = null; // 저장 어댑터
async function render() {
  if (!started) return; // 로그인 전에는 어떤 기록 화면도 그리지 않는다
  if (cleanup) {
    try { cleanup(); } catch (e) { console.error(e); }
    cleanup = null;
  }
  document.body.classList.remove('focus');
  const ctx = parseHash();
  const head = ctx.parts[0] || '';
  renderMenu(SECTION[head] ?? head);
  const view = routes[head] || routes['404'];
  const root = document.getElementById('app');
  try {
    const out = view(ctx);
    root.innerHTML = out.html;
    cleanup = out.mount ? out.mount(root, ctx) || null : null;
    root.dataset.hash = location.hash; // 어느 주소의 화면을 그렸는지 (검증 스크립트가 그리기 완료를 기다릴 때 씀)
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="alert">화면을 그리지 못했어요: ${esc(e.message)}</div>`;
  }
  window.scrollTo(0, 0);
}

export function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}
export function rerender() {
  render();
}

export const backendName = () => A?.name || '';
// 회원 상태 (2026-12-09): 서버 명단(profiles)의 내 줄. 로컬 모드·SQL 실행 전(legacy)이면 관리자 기능 없음
let me = null;
export const isAdmin = () => !!(me && !me.legacy && me.role === 'admin' && me.status === 'approved');
export const adminApi = () => (isAdmin() ? { list: () => A.listProfiles(), setStatus: (id, st) => A.setMemberStatus(id, st), myId: () => A.user()?.id } : null);
export const currentUser = () => (A?.user ? A.user() : null);
export const syncStatus = () => (A?.syncStatus ? A.syncStatus() : { unsaved: 0 });

const isDevHost = ['127.0.0.1', 'localhost'].includes(location.hostname);
const app = () => document.getElementById('app');
const friendly = (e) => (e instanceof TypeError ? '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.' : e.message || String(e));

function start() {
  document.body.classList.remove('signed-out');
  started = true;
  window.addEventListener('hashchange', render);
  render();
  if (isAdmin()) refreshMembersLink();
}

// 관리자에게만: 위 도구 칸의 '회원' 링크 + 승인 기다리는 사람 수
export async function refreshMembersLink() {
  let a = document.getElementById('members-link');
  if (!a) {
    a = document.createElement('a');
    a.id = 'members-link';
    a.className = 'icon-btn';
    a.href = '#/members';
    document.querySelector('.tools').prepend(a);
  }
  a.textContent = '회원';
  try {
    const n = (await A.listProfiles()).filter((p) => p.status === 'pending').length;
    a.textContent = n ? `회원 ${n}` : '회원';
    a.setAttribute('aria-label', n ? `회원 관리 — 승인 기다리는 신청 ${n}개` : '회원 관리');
    adminPending = n; // S-ADMIN: '관리자' 메뉴 배지도 같은 수로
    for (const id of ['nav-admin', 'bnav-admin']) {
      const m = document.getElementById(id);
      if (!m) continue;
      m.querySelector('.nbadge')?.remove();
      m.insertAdjacentHTML('beforeend', adminBadge());
      m.setAttribute('aria-label', adminLabel());
    }
  } catch (e) {
    console.warn(e);
  }
}

async function enter() {
  app().innerHTML = '<p class="muted">내 기록을 불러오는 중…</p>';
  try {
    // 승인 전·정지된 계정은 기록을 하나도 불러오지 않고 안내만 (서버 RLS 도 같은 규칙으로 막는다)
    me = await A.profile();
    if (!me || (!me.legacy && me.status !== 'approved')) return showWaiting();
    await A.load();
    S.init(A); // 처음 들어온 빈 계정이면 여기서 '예시' 기록이 만들어져 서버로 올라간다
  } catch (e) {
    console.error(e);
    app().innerHTML = `<div class="alert">기록을 불러오지 못했어요. 서버의 기록은 그대로예요.\n${esc(friendly(e))}</div><button class="btn" id="retry">다시 불러오기</button>`;
    app().querySelector('#retry').onclick = () => enter();
    return;
  }
  start();
}

// 메일 링크가 돌아올 주소: 개발 컴퓨터에서는 지금 연 주소, 그 밖에서는 배포 주소(config.js siteUrl)
const redirectTo = () => (isDevHost ? location.origin + location.pathname : SUPABASE.siteUrl);

function showWaiting(note = '') {
  document.body.classList.add('signed-out');
  app().innerHTML = waitingHtml({ status: me?.status, email: A.user()?.email });
  if (note) app().querySelector('#w-msg').textContent = note;
  app().querySelector('#w-again').onclick = async () => {
    const msg = app().querySelector('#w-msg');
    msg.textContent = '확인하는 중…';
    try {
      const p = await A.profile();
      if (p && (p.legacy || p.status === 'approved')) return enter();
      const text = p?.status === 'suspended' ? '지금은 이 계정을 쓸 수 없어요.' : p?.status === 'pending' ? '아직 승인 전이에요. 조금 뒤 다시 확인해 주세요.' : '가입 신청 기록을 찾지 못했어요.';
      // 그사이 상태가 바뀌었으면(예: 대기 → 정지) 제목·안내까지 새 상태로 다시 그린다 (R1 m6)
      if ((p?.status || null) !== (me?.status || null)) {
        me = p;
        return showWaiting(text);
      }
      msg.textContent = text;
    } catch (e) {
      msg.textContent = friendly(e);
    }
  };
  app().querySelector('#w-out').onclick = () => signOut();
}

const SIGNUP_SENT = '가입 신청을 받았어요. 메일함에 온 확인 메일의 링크를 눌러 주세요. 그다음 관리자가 승인하면 들어올 수 있어요. (이미 가입한 이메일이라면 새 메일이 가지 않아요 — 그때는 로그인해 주세요.)';
function showLogin(note = '') {
  document.body.classList.add('signed-out');
  app().innerHTML = loginHtml({ forgot: true, note, signup: true });
  mountSignup(app(), async ({ email, password, name }) => {
    let r;
    try {
      r = await A.signUp(email, password, name, redirectTo());
    } catch (e) {
      throw new Error(friendly(e));
    }
    if (r.session) {
      await enter(); // 메일 확인이 꺼진 서버: 바로 '승인 대기' 화면
      return null;
    }
    return SIGNUP_SENT;
  });
  mountLogin(app(), async (email, pw) => {
    try {
      await A.signIn(email, pw);
    } catch (e) {
      throw new Error(friendly(e));
    }
    await enter();
  });
  mountRecover(app(), async (email) => {
    try {
      await A.recover(email, redirectTo());
    } catch (e) {
      throw new Error(friendly(e));
    }
  });
}

// ── 초대·재설정 메일 링크 (4차) ──
// Supabase 는 링크를 누르면 redirect 주소 끝에 #access_token=…&refresh_token=…&type=invite|recovery 를 붙여 보낸다.
// 실패하면 #error=…&error_code=otp_expired&error_description=… . 해시 라우팅(#/…)이 이 값을 화면 주소로 읽지 않도록,
// 라우팅을 시작하기 전에 읽고 주소창에서 바로 지운다(토큰이 방문 기록·화면에 남지 않게).
function takeAuthLink() {
  const h = location.hash.replace(/^#/, '');
  if (h.startsWith('/') || !/(^|&)(access_token|error|error_code)=/.test(h)) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return Object.fromEntries(new URLSearchParams(h));
}
const LINK_BAD = '이 링크는 만료됐거나 이미 쓰였어요. 초대 링크라면 초대를 다시 받고, 비밀번호 재설정이라면 아래 "비밀번호를 잊었어요"로 새 링크를 받아 주세요.';
async function handleAuthLink(link) {
  if (link.error || link.error_code || !link.access_token) {
    showLogin(LINK_BAD + (link.error_code ? ` (${link.error_code})` : ''));
    return;
  }
  if (link.type !== 'invite' && link.type !== 'recovery') {
    // 가입 확인 메일 링크(type=signup)와 그 밖의 링크는 세션을 열지 않고 로그인 화면으로
    showLogin(link.type === 'signup' ? '메일 확인이 끝났어요. 이메일과 비밀번호로 로그인하면 승인 상태를 볼 수 있어요. 관리자가 승인하면 바로 쓸 수 있어요.' : '링크를 확인했어요. 이메일과 비밀번호로 로그인해 주세요.');
    return;
  }
  let user;
  try {
    user = await A.adoptLink(link);
  } catch (e) {
    showLogin(e instanceof TypeError ? friendly(e) : LINK_BAD);
    return;
  }
  document.body.classList.add('signed-out');
  app().innerHTML = passwordHtml({ kind: link.type, email: user.email || '' });
  mountPassword(app(), async (pw) => {
    try {
      await A.setPassword(pw);
    } catch (e) {
      throw new Error(friendly(e));
    }
    toast(link.type === 'invite' ? '비밀번호를 정했어요. 환영해요!' : '새 비밀번호로 바꿨어요.');
    await enter();
  });
}

export async function signOut() {
  if (!A || A.name !== 'supabase') return;
  await A.flush().catch(() => {});
  const n = A.syncStatus().unsaved;
  if (n && !window.confirm(`아직 서버에 보내지 못한 변경 ${n}개가 있어요. 로그아웃하면 이 변경은 사라져요. 그래도 로그아웃할까요?`)) return;
  await A.signOut();
  location.replace(location.pathname + location.search); // 화면·메모리를 깨끗이 비우고 로그인 화면으로
}

// 서버 저장 상태 띠: 실패하면 늘 보이게, 다시 보내기·다시 로그인 버튼
let bannerShownFor = 0;
function onSync(st) {
  let el = document.getElementById('sync-banner');
  if (!st.failures && !st.needLogin) {
    if (el) el.remove();
    bannerShownFor = 0;
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'sync-banner';
    el.className = 'alert sync-banner';
    el.setAttribute('role', 'alert');
    document.body.insertBefore(el, document.body.firstChild);
  }
  if (st.needLogin) {
    el.innerHTML = `<span>로그인이 끝나서 바뀐 내용 ${st.unsaved}개를 서버에 보내지 못했어요. 창을 닫지 말고 다시 로그인해 주세요.</span><button class="btn" type="button" id="sync-relogin">다시 로그인</button>`;
    el.querySelector('#sync-relogin').onclick = () => {
      const back = document.createElement('div');
      back.className = 'modal-back';
      back.innerHTML = loginHtml({ title: '다시 로그인', note: '처음에 로그인했던 계정으로 들어가면 보내지 못한 변경을 이어서 보내요.' });
      document.body.appendChild(back);
      mountLogin(back, async (email, pw) => {
        try {
          await A.signIn(email, pw);
        } catch (e) {
          throw new Error(friendly(e));
        }
        back.remove();
      });
    };
  } else {
    el.innerHTML = `<span>서버에 저장하지 못했어요 — 바뀐 내용 ${st.unsaved}개를 이 화면에 들고 있다가 자동으로 다시 보내요. 창을 닫지 마세요.<br><small>${esc(st.error || '')}</small></span><button class="btn" type="button" id="sync-retry">지금 다시 보내기</button>`;
    el.querySelector('#sync-retry').onclick = () => A.flush();
    if (bannerShownFor === 0) toast('서버에 저장하지 못했어요. 자동으로 다시 보낼게요.', true);
  }
  bannerShownFor = st.failures || 1;
}

window.addEventListener('beforeunload', (e) => {
  if (A?.syncStatus && A.syncStatus().unsaved > 0) {
    e.preventDefault();
    e.returnValue = '';
  }
});
window.addEventListener('online', () => A?.flush?.());

async function boot() {
  mountMusic(); // 배경음악 버튼: 모든 화면 오른쪽 아래 · 처음엔 꺼짐 · 누를 때만 시작
  if (isDevHost && new URLSearchParams(location.search).get('backend') === 'local') {
    try {
      A = createLocalAdapter();
      S.init(A);
    } catch (e) {
      app().innerHTML = `<div class="alert">저장된 기록을 읽지 못했어요. 데이터를 지우지 않았어요.\n${esc(e.message)}</div>`;
      return;
    }
    start();
    return;
  }
  document.body.classList.add('signed-out');
  A = createSupabaseAdapter({ url: SUPABASE.url, anonKey: SUPABASE.anonKey, onSync });
  app().innerHTML = '<p class="muted">여는 중…</p>';
  const link = takeAuthLink();
  if (link) return handleAuthLink(link);
  let user = null;
  try {
    user = await A.restore();
  } catch (e) {
    app().innerHTML = `<div class="alert">${esc(friendly(e))}</div><button class="btn" onclick="location.reload()">다시 시도</button>`;
    return;
  }
  if (user) await enter();
  else showLogin();
}
boot();
