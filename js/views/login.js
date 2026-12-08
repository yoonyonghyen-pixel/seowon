// 로그인 화면 (3차) · 비밀번호 잊음·초대 수락·재설정 (4차). 가입 화면은 없다 — 계정은 오너가 Supabase 대시보드에서 만든다(SUPABASE_SETUP.md §3).
import { esc } from '../util.js';

export function loginHtml({ title = '서원에 들어가기', note = '', forgot = false } = {}) {
  return `<div class="card login-wrap"><h1 style="margin-top:0">${esc(title)}</h1>
    ${note ? `<p class="small">${esc(note)}</p>` : '<p class="small muted">기록은 로그인한 뒤에만 보여요. 내 기록은 나만 볼 수 있어요.</p>'}
    <form id="login-form">
      <label for="l-email">이메일</label><input type="email" id="l-email" autocomplete="username" required>
      <label for="l-pw">비밀번호</label><input type="password" id="l-pw" autocomplete="current-password" required>
      <div class="actions"><button class="btn" type="submit" id="l-go">들어가기</button>${forgot ? '<button class="btn ghost" type="button" id="l-forgot">비밀번호를 잊었어요</button>' : ''}</div>
      <p class="small" id="l-msg" role="status"></p>
    </form>
    ${forgot ? `<form id="recover-form" hidden>
      <p class="small">가입한 이메일을 적으면 비밀번호를 다시 정하는 링크를 메일로 보내요.</p>
      <label for="r-email">이메일</label><input type="email" id="r-email" autocomplete="username" required>
      <div class="actions"><button class="btn" type="submit" id="r-go">링크 보내기</button><button class="btn ghost" type="button" id="r-back">로그인으로</button></div>
      <p class="small" id="r-msg" role="status"></p>
    </form>` : ''}</div>`;
}

// onSignIn(email, password) 이 실패하면 그 메시지를 보여 준다
export function mountLogin(root, onSignIn) {
  const form = root.querySelector('#login-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = root.querySelector('#l-msg');
    const btn = root.querySelector('#l-go');
    msg.className = 'small';
    msg.textContent = '확인하는 중…';
    btn.disabled = true;
    try {
      await onSignIn(root.querySelector('#l-email').value.trim(), root.querySelector('#l-pw').value);
    } catch (err) {
      msg.className = 'small alert';
      msg.innerHTML = esc(err.message || String(err));
      btn.disabled = false;
    }
  });
  root.querySelector('#l-email').focus();
}

// '비밀번호를 잊었어요' (4차): onRecover(email) 이 끝나면 같은 안내를 보여 준다(가입 여부는 알려 주지 않는다)
export function mountRecover(root, onRecover) {
  const login = root.querySelector('#login-form');
  const form = root.querySelector('#recover-form');
  if (!form) return;
  const show = (rec) => {
    login.hidden = rec;
    form.hidden = !rec;
    root.querySelector(rec ? '#r-email' : '#l-email').focus();
  };
  root.querySelector('#l-forgot').addEventListener('click', () => {
    root.querySelector('#r-email').value = root.querySelector('#l-email').value.trim();
    show(true);
  });
  root.querySelector('#r-back').addEventListener('click', () => show(false));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = root.querySelector('#r-msg');
    const btn = root.querySelector('#r-go');
    msg.className = 'small';
    msg.textContent = '보내는 중…';
    btn.disabled = true;
    try {
      await onRecover(root.querySelector('#r-email').value.trim());
      msg.textContent = '보냈어요. 가입된 주소라면 몇 분 안에 메일이 와요. 메일의 링크를 눌러 새 비밀번호를 정하세요(링크는 한 번만, 정해진 시간 안에만 쓸 수 있어요).';
    } catch (err) {
      msg.className = 'small alert';
      msg.textContent = err.message || String(err);
    }
    btn.disabled = false;
  });
}

// 비밀번호 정하기 (4차) — 초대 수락(type=invite)·재설정(type=recovery) 링크로 들어왔을 때
export const MIN_PW = 8;
export function passwordHtml({ kind, email }) {
  const title = kind === 'invite' ? '서원에 오신 것을 환영해요' : '새 비밀번호 정하기';
  const lead = kind === 'invite' ? '앞으로 들어올 때 쓸 비밀번호를 정해 주세요.' : '새로 쓸 비밀번호를 정해 주세요.';
  return `<div class="card login-wrap"><h1 style="margin-top:0">${esc(title)}</h1>
    <p class="small">${esc(lead)} 계정: <b id="p-email">${esc(email)}</b></p>
    <form id="pw-form">
      <input type="email" autocomplete="username" value="${esc(email)}" hidden readonly>
      <label for="p-new">비밀번호 (${MIN_PW}자 이상)</label><input type="password" id="p-new" autocomplete="new-password" required>
      <label for="p-new2">한 번 더</label><input type="password" id="p-new2" autocomplete="new-password" required>
      <div class="actions"><button class="btn" type="submit" id="p-go">비밀번호 정하고 들어가기</button></div>
      <p class="small" id="p-msg" role="status"></p>
    </form></div>`;
}
export function mountPassword(root, onSet) {
  const form = root.querySelector('#pw-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = root.querySelector('#p-msg');
    const btn = root.querySelector('#p-go');
    const a = root.querySelector('#p-new').value, b = root.querySelector('#p-new2').value;
    msg.className = 'small alert';
    if (a.length < MIN_PW) return (msg.textContent = `비밀번호는 ${MIN_PW}자 이상이어야 해요.`);
    if (a !== b) return (msg.textContent = '두 칸의 비밀번호가 달라요.');
    msg.className = 'small';
    msg.textContent = '정하는 중…';
    btn.disabled = true;
    try {
      await onSet(a);
    } catch (err) {
      msg.className = 'small alert';
      msg.textContent = err.message || String(err);
      btn.disabled = false;
    }
  });
  root.querySelector('#p-new').focus();
}
