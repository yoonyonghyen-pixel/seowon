// 회원 관리 (2026-12-09) — 관리자만. 가입 신청 승인·사용 멈춤(정지)·다시 승인.
// 이 화면은 회원 명단(이메일·이름·상태)만 다룬다. 회원들의 기록은 서버 RLS 때문에 관리자도 볼 수 없다.
import { esc } from '../util.js';
import { adminApi, toast, refreshMembersLink } from '../app.js';

const ST = { pending: '승인 대기', approved: '승인됨', suspended: '정지' };
const day = (iso) => (iso ? String(iso).slice(0, 10).replace(/-/g, '.') : '');
// 서버 오류 '서버 400: {"code":"42501","message":"관리자만 할 수 있어요"}' 에서 사람이 읽을 말만
function reason(e) {
  const m = /^서버 \d+: (.*)$/s.exec(e?.message || '');
  if (m) {
    try {
      return JSON.parse(m[1]).message || m[1];
    } catch {
      return m[1];
    }
  }
  return e instanceof TypeError ? '서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.' : e?.message || String(e);
}

function row(p, myId) {
  const who = `<b>${esc(p.name || '(이름 없음)')}</b> <span class="meta">${esc(p.email || '')}</span>`;
  const me = p.id === myId;
  let acts = '';
  if (me) acts = '<span class="meta">나 (관리자)</span>';
  else if (p.status === 'pending') acts = `<button class="btn" data-id="${esc(p.id)}" data-st="approved">승인</button><button class="btn danger" data-id="${esc(p.id)}" data-st="suspended">거절(정지)</button>`;
  else if (p.status === 'approved') acts = `<button class="btn danger" data-id="${esc(p.id)}" data-st="suspended">정지</button>`;
  else acts = `<button class="btn ghost" data-id="${esc(p.id)}" data-st="approved">다시 승인</button>`;
  return `<li class="member" data-status="${esc(p.status)}" data-email="${esc(p.email || '')}">
    <div>${who} <span class="badge st-${esc(p.status)}">${esc(ST[p.status] || p.status)}</span>${p.role === 'admin' ? '<span class="badge">관리자</span>' : ''}</div>
    <div class="meta">신청 ${esc(day(p.created_at))}${p.decided_at ? ` · 처리 ${esc(day(p.decided_at))}` : ''}</div>
    <div class="actions">${acts}</div></li>`;
}

export function members() {
  const api = adminApi();
  if (!api) return { html: '<h1>회원 관리</h1><p class="muted">관리자만 볼 수 있는 화면이에요.</p><a class="btn ghost" href="#/">홈으로</a>' };
  return {
    html: `<h1>회원 관리</h1>
      <p class="small muted">가입 신청을 승인하거나, 쓰던 사람의 사용을 멈출 수 있어요. 여기에는 명단만 보이고, 회원들의 기록은 관리자에게도 보이지 않아요. 정지해도 그 사람의 기록은 지워지지 않아요.</p>
      <div id="m-list" aria-live="polite"><p class="muted">명단을 불러오는 중…</p></div>`,
    mount(root) {
      let alive = true;
      const box = root.querySelector('#m-list');
      async function load() {
        let rows;
        try {
          rows = await api.list();
        } catch (e) {
          if (alive) box.innerHTML = `<div class="alert">명단을 불러오지 못했어요: ${esc(reason(e))}</div>`;
          return;
        }
        if (!alive) return;
        const order = { pending: 0, approved: 1, suspended: 2 };
        rows.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3) || String(b.created_at).localeCompare(String(a.created_at)));
        const n = rows.filter((r) => r.status === 'pending').length;
        box.innerHTML = `<p id="m-count">${n ? `승인을 기다리는 신청이 <b>${n}개</b> 있어요.` : '승인을 기다리는 신청은 없어요.'} <span class="meta">(전체 ${rows.length}명)</span></p>
          <ul class="list" id="m-rows">${rows.map((p) => row(p, api.myId())).join('')}</ul>`;
      }
      box.addEventListener('click', async (e) => {
        const b = e.target.closest('button[data-id]');
        if (!b) return;
        const st = b.dataset.st;
        const email = b.closest('li').dataset.email;
        if (st === 'suspended' && !window.confirm(`${email} 계정의 사용을 멈출까요? 기록은 지워지지 않고, 나중에 '다시 승인'할 수 있어요.`)) return;
        box.querySelectorAll('button').forEach((x) => { x.disabled = true; });
        try {
          await api.setStatus(b.dataset.id, st);
          toast(st === 'approved' ? `${email} 님을 승인했어요.` : `${email} 님의 사용을 멈췄어요.`);
        } catch (err) {
          toast('바꾸지 못했어요: ' + reason(err), true);
        }
        await load();
        refreshMembersLink();
      });
      load();
      return () => { alive = false; };
    },
  };
}
