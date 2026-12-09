// 배경음악 (2026-12-09) — 홈스쿨(eunhye-homeschool index.html musicToggle)과 같은 사용감, 단 '처음엔 꺼짐'.
//  · 모든 화면 오른쪽 아래 '배경음악' 버튼. 처음 방문에서는 버튼을 눌러야만 소리가 나요(브라우저도 사람이 누르기 전엔 소리를 막아요).
//  · 켜 둔 적이 있으면(이 기기 localStorage 'seowon.music' = 'on') 다음 방문에서는 처음 누르거나 키를 칠 때 작게 다시 시작해요.
//  · 소리는 작게(0.2), 3초에 걸쳐 서서히 커지고, 끌 때는 서서히 작아져요. 창을 내리면 멈추고 돌아오면 이어져요.
//  · 곡: 바흐 「골드베르크 변주곡」 아리아 — 석기미코(Kimiko Ishizaka) 연주, 녹음 CC0 · 출처와 확인 기록은 docs/MUSIC-LICENSE.md
const SRC = 'assets/music/goldberg-aria.mp3';
const VOL = 0.2;
const PREF = 'seowon.music';
const m = { el: null, ctx: null, gain: null, started: false, trying: false, fadeT: 0, stopT: 0, target: 0, btn: null };

const pref = () => {
  try {
    return localStorage.getItem(PREF);
  } catch {
    return null;
  }
};
const setPref = (v) => {
  try {
    localStorage.setItem(PREF, v);
  } catch {}
};
const playing = () => !!(m.el && !m.el.paused) && pref() === 'on';

function sync() {
  const b = m.btn;
  if (!b) return;
  const on = playing();
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  b.title = on ? '배경음악 끄기' : '배경음악 켜기';
}

function setVol(v, sec) {
  const el = m.el;
  if (!el) return;
  clearInterval(m.fadeT);
  m.target = v;
  if (m.gain) {
    const g = m.gain.gain, t = m.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(v, t + sec);
    return;
  }
  const from = el.volume, steps = Math.max(1, Math.round(sec * 20));
  let i = 0;
  m.fadeT = setInterval(() => {
    i++;
    el.volume = Math.min(1, Math.max(0, from + ((v - from) * i) / steps));
    if (i >= steps) clearInterval(m.fadeT);
  }, 50);
}

function start() {
  if (pref() !== 'on' || document.hidden) return;
  if (!m.el) {
    const el = new Audio();
    el.src = SRC;
    el.loop = true;
    el.preload = 'auto';
    m.el = el;
    // 아이폰은 audio.volume 을 바꿀 수 없어서 Web Audio 로 작게 만들어요
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        m.ctx = new AC();
        m.gain = m.ctx.createGain();
        m.gain.gain.value = 0;
        m.ctx.createMediaElementSource(el).connect(m.gain).connect(m.ctx.destination);
      }
    } catch {
      m.ctx = m.gain = null;
    }
    if (!m.gain) el.volume = 0;
    el.addEventListener('error', () => { m.started = false; sync(); }, { once: true });
    el.addEventListener('play', sync);
    el.addEventListener('pause', sync);
  }
  if (m.ctx && m.ctx.state === 'suspended') m.ctx.resume().catch(() => {});
  // 끄자마자(서서히 작아지는 0.4초 안에) 다시 켠 경우: 멈추기 예약을 지우고 다시 서서히 키운다 (R1 M2)
  clearTimeout(m.stopT);
  if (!m.el.paused) {
    if (m.started) setVol(VOL, 1);
    sync();
    return;
  }
  if (m.gain) m.gain.gain.value = 0;
  else m.el.volume = 0;
  m.trying = true;
  m.el.play()
    .then(() => {
      m.trying = false;
      m.started = true;
      if (pref() !== 'on' || document.hidden) return m.el.pause();
      setVol(VOL, 3);
      sync();
    })
    .catch(() => { m.trying = false; m.started = false; sync(); }); // 막히면 다음 누름 때 다시
}

function stop(sec = 0.5) {
  const el = m.el;
  if (!el || el.paused) return;
  setVol(0, sec);
  clearTimeout(m.stopT);
  m.stopT = setTimeout(() => { if (pref() !== 'on' || document.hidden) el.pause(); }, sec * 1000 + 60);
}

export function toggleMusic() {
  if (playing()) {
    setPref('off');
    stop(0.4);
  } else {
    setPref('on');
    start();
  }
  sync();
}

export function mountMusic() {
  if (m.btn) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'music-btn';
  b.id = 'music-btn';
  b.setAttribute('aria-pressed', 'false');
  b.title = '배경음악 켜기';
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/><path class="mb-off" d="M3 3l18 18"/></svg>배경음악';
  b.addEventListener('click', toggleMusic);
  document.body.appendChild(b);
  m.btn = b;
  // 켜 둔 적이 있는 사람만: 처음 누르거나 키를 칠 때 다시 시작 (버튼을 누른 경우는 버튼이 알아서 해요)
  ['pointerdown', 'keydown', 'touchend'].forEach((t) =>
    window.addEventListener(t, (e) => {
      if (pref() !== 'on' || m.started || m.trying || e.target?.closest?.('#music-btn')) return;
      start();
    }, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (m.el && !m.el.paused) m.el.pause();
    } else if (m.started && pref() === 'on') start();
  });
  sync();
}

// 검사용(헤드리스): 지금 상태
export const musicState = () => ({ pref: pref(), playing: playing(), started: m.started, src: m.el?.src || null, paused: m.el ? m.el.paused : null, target: m.target, vol: m.el ? (m.gain ? m.gain.gain.value : m.el.volume) : null });
