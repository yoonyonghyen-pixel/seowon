// 로그인 화면 (3차) · 비밀번호 잊음·초대 수락·재설정 (4차) · 회원가입 신청·승인 대기 (2026-12-09).
// 가입은 누구나 '신청'할 수 있고, 관리자가 승인해야 기록을 쓸 수 있다(서버: docs/sql/2026-12-09-signup-approval.sql).
import { esc } from '../util.js';

export function loginHtml({ title = '서원에 들어가기', note = '', forgot = false, signup = false } = {}) {
  return `<div class="card login-wrap"><h1 style="margin-top:0">${esc(title)}</h1>
    ${signup ? `<div class="auth-tabs" role="group" aria-label="로그인 또는 회원가입"><button class="tab on" type="button" id="tab-login" aria-pressed="true">로그인</button><button class="tab" type="button" id="tab-signup" aria-pressed="false">회원가입</button></div>` : ''}
    ${note ? `<p class="small">${esc(note)}</p>` : '<p class="small muted" id="l-lead">기록은 로그인한 뒤에만 보여요. 내 기록은 나만 볼 수 있어요.</p>'}
    <form id="login-form">
      <label for="l-email">이메일</label><input type="email" id="l-email" autocomplete="username" required>
      <label for="l-pw">비밀번호</label><input type="password" id="l-pw" autocomplete="current-password" required>
      <div class="actions"><button class="btn" type="submit" id="l-go">로그인</button>${forgot ? '<button class="btn ghost" type="button" id="l-forgot">비밀번호를 잊었어요</button>' : ''}</div>
      <p class="small" id="l-msg" role="status"></p>
    </form>
    ${signup ? `<form id="signup-form" hidden>
      <p class="small">서원에 함께하고 싶다면 가입을 신청해 주세요. <b>관리자가 승인하면</b> 그때부터 기록을 쓸 수 있어요.</p>
      <label for="s-name">이름 <span class="meta">— 관리자가 누구인지 알아볼 수 있게</span></label><input type="text" id="s-name" autocomplete="name" maxlength="60">
      <label for="s-email">이메일</label><input type="email" id="s-email" autocomplete="username" required>
      <label for="s-pw">비밀번호 (${MIN_PW}자 이상)</label><input type="password" id="s-pw" autocomplete="new-password" required>
      <label for="s-pw2">비밀번호 한 번 더</label><input type="password" id="s-pw2" autocomplete="new-password" required>
      <p class="note small">내 기록은 나만 볼 수 있게 잠겨 있어요. 관리자 화면에서도 다른 회원의 기록은 보이지 않고, 가입 신청 명단(이메일·이름·상태)만 보여요.</p>
      <div class="actions"><button class="btn" type="submit" id="s-go">가입 신청</button></div>
      <p class="small" id="s-msg" role="status"></p>
    </form>` : ''}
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

// 로그인/회원가입 버튼 (2026-12-09). onSignUp({ email, password, name }) 이 끝나면 돌려준 안내를 보여 준다.
export function mountSignup(root, onSignUp) {
  const login = root.querySelector('#login-form');
  const form = root.querySelector('#signup-form');
  if (!form) return;
  const recover = root.querySelector('#recover-form');
  const lead = root.querySelector('#l-lead');
  const show = (su) => {
    login.hidden = su;
    form.hidden = !su;
    if (recover) recover.hidden = true;
    if (lead) lead.hidden = su;
    root.querySelector('#tab-login').classList.toggle('on', !su);
    root.querySelector('#tab-signup').classList.toggle('on', su);
    root.querySelector('#tab-login').setAttribute('aria-pressed', String(!su));
    root.querySelector('#tab-signup').setAttribute('aria-pressed', String(su));
    root.querySelector(su ? '#s-email' : '#l-email').focus();
  };
  root.querySelector('#tab-login').addEventListener('click', () => show(false));
  root.querySelector('#tab-signup').addEventListener('click', () => {
    if (!root.querySelector('#s-email').value) root.querySelector('#s-email').value = root.querySelector('#l-email').value.trim();
    show(true);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = root.querySelector('#s-msg');
    const btn = root.querySelector('#s-go');
    const pw = root.querySelector('#s-pw').value, pw2 = root.querySelector('#s-pw2').value;
    msg.className = 'small alert';
    if (pw.length < MIN_PW) return (msg.textContent = `비밀번호는 ${MIN_PW}자 이상이어야 해요.`);
    if (pw !== pw2) return (msg.textContent = '두 칸의 비밀번호가 달라요.');
    msg.className = 'small';
    msg.textContent = '신청하는 중…';
    btn.disabled = true;
    try {
      const done = await onSignUp({ email: root.querySelector('#s-email').value.trim(), password: pw, name: root.querySelector('#s-name').value.trim() });
      if (done) {
        msg.className = 'small note';
        msg.textContent = done;
        form.querySelectorAll('input').forEach((x) => { x.disabled = true; });
        return; // 같은 신청을 두 번 보내지 않게 버튼은 꺼 둔다
      }
    } catch (err) {
      msg.className = 'small alert';
      msg.textContent = err.message || String(err);
    }
    btn.disabled = false;
  });
}

// 승인 대기·정지 화면 (2026-12-09) — 이 화면에서는 기록을 하나도 불러오지 않는다
export function waitingHtml({ status, email }) {
  const pending = status === 'pending';
  const title = pending ? '가입 신청을 받았어요' : status === 'suspended' ? '지금은 이 계정을 쓸 수 없어요' : '가입 신청을 확인하지 못했어요';
  const lead = pending
    ? '관리자가 승인하면 바로 쓸 수 있어요. 승인된 뒤 아래 \'다시 확인\'을 눌러 주세요.'
    : status === 'suspended'
      ? '관리자가 이 계정의 사용을 멈춰 두었어요. 그동안 적은 기록은 지워지지 않고 그대로 있어요. 궁금한 점은 관리자에게 물어봐 주세요.'
      : '이 계정의 가입 신청 기록이 없어요. 관리자에게 물어봐 주세요.';
  return `<div class="card login-wrap" id="waiting" data-status="${esc(status || 'none')}"><h1 style="margin-top:0">${esc(title)}</h1>
    <p>${esc(lead)}</p><p class="small muted">계정: <b>${esc(email || '')}</b></p>
    <div class="actions"><button class="btn" type="button" id="w-again">다시 확인</button><button class="btn ghost" type="button" id="w-out">로그아웃</button></div>
    <p class="small" id="w-msg" role="status"></p></div>`;
}
