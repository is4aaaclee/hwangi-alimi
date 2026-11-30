// 환기 알리미 — 지금 창문 열까 말까 추천
// F-01 [AI] 추천(칠판) · F-02 [AI] 교실 안(① 사람 수, ② 교실 상태, 선택: micro:bit + HAIP 모델) · F-03 [AI] 바깥(날씨·미세먼지·AI 예보)
// 답을 바꾸면 바로 /api/decide를 다시 불러 추천을 바꾼다. 아무것도 저장하지 않는다 (화면 모드만 theme.js가 저장)
const $ = (id) => document.getElementById(id);
const FILL = { stable: 'var(--st-stable)', 'gentle rise': 'var(--st-gentle)', 'sharp rise': 'var(--st-sharp)', falling: 'var(--st-falling)' };
const KEEP_MIN = 120; // 판단에 보내는 센서 기록: 최근 2시간

let people = null; //          ① 'few' | 'some' | 'many'
const feelings = new Set(); // ② 고른 교실 상태 (괜찮아요 = 비어 있음)
let readings = []; //          센서 기록 [{time: 'YYYY-MM-DD HH:MM:SS', temp, humid}] — 이 화면에서만 (새로고침하면 사라짐)
let outside = null; //         /api/outside 응답
let demo = null; //            시연 입력 중이면 { i, timer }

// ───────── 작은 도구 ─────────
const pad = (n) => String(n).padStart(2, '0');
// 화면이 쓰는 '지금' (한국 시각 글자). 시연 중에는 시연 기록의 시각을 '지금'으로 쓴다
function nowText(withSec = false) {
  if (demo && readings.length) return readings[readings.length - 1].time.slice(0, withSec ? 19 : 16);
  const d = new Date();
  const s = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return withSec ? `${s}:${pad(d.getSeconds())}` : s;
}
const toMs = (t) => Date.parse(t.replace(' ', 'T'));
function say(text, isError = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', isError);
}

// ───────── F-01 추천 받기 ─────────
let pending = false, again = false;
async function refresh() {
  if (pending) { again = true; return; } // 요청 중에 또 바뀌면 끝난 뒤 한 번 더
  pending = true;
  const cut = toMs(nowText()) - KEEP_MIN * 60000;
  const rows = readings.filter((r) => toMs(r.time) >= cut).map((r) => ({ time: r.time.slice(0, 16), temp: r.temp, humid: r.humid }));
  try {
    const res = await fetch('/api/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ people, feelings: [...feelings], rows: rows.length ? rows : undefined, outside }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error);
    renderBoard(j.decision);
    renderSensor(j.indoor.sensor);
  } catch (e) {
    say(`추천을 받지 못했어요: ${e.message}`, true);
  } finally {
    pending = false;
    if (again) { again = false; refresh(); }
  }
}

// 칠판: 추천 문장 + 이유 2~3줄 ([교실 안] [바깥] [AI 예보])
function renderBoard(d) {
  $('bTime').textContent = nowText().slice(5).replace('-', '/');
  $('bSub').textContent = demo ? '시연 중' : (d.sub || '');
  const a = $('bAction');
  if (a.textContent !== d.title) {
    a.textContent = d.title;
    a.classList.remove('changed'); void a.offsetWidth; a.classList.add('changed'); // 바뀔 때만 분필로 쓰는 효과
  }
  $('board').dataset.action = d.action;
  $('bReasons').replaceChildren(...d.reasons.map((r) => {
    const li = document.createElement('li');
    const who = document.createElement('b'); who.textContent = r.who;
    li.append(who, document.createTextNode(r.text));
    return li;
  }));
}

// ───────── F-02 교실 안: ① 사람 수, ② 교실 상태 ─────────
document.querySelectorAll('input[name="people"]').forEach((r) => {
  r.addEventListener('change', () => { people = r.value; refresh(); });
});

document.querySelectorAll('[data-feel]').forEach((b) => {
  b.addEventListener('click', () => {
    const f = b.dataset.feel;
    if (f === 'ok') feelings.clear(); //           괜찮아요 = 나머지를 모두 끈다
    else if (feelings.has(f)) feelings.delete(f); // 다시 누르면 끈다
    else feelings.add(f);
    renderFeelings();
    refresh();
  });
});
// '괜찮아요'는 다른 것을 하나도 안 골랐을 때만 켜진 것으로 보인다 (처음에는 아무것도 안 켜짐)
let feltOnce = false;
function renderFeelings() {
  feltOnce = true;
  document.querySelectorAll('[data-feel]').forEach((b) => {
    const on = b.dataset.feel === 'ok' ? feelings.size === 0 && feltOnce : feelings.has(b.dataset.feel);
    b.setAttribute('aria-pressed', String(on));
  });
}

// ───────── F-02 (선택) 센서: micro:bit 연결 (Web Serial, 크롬·엣지) ─────────
// 연결 상태를 두 곳에 쓴다: 메뉴 안의 자세한 글(full)과, 접는 메뉴 제목 옆의 짧은 글(short)
function setSensorStatus(full, short) {
  $('sensorStatus').textContent = full;
  $('sensorBadge').textContent = `· ${short}`;
}
function addReading(temp, humid, time = nowText(true)) {
  if (!Number.isFinite(temp) || !Number.isFinite(humid)) return;
  readings.push({ time, temp, humid });
  const cut = toMs(time) - KEEP_MIN * 60000; // 2시간보다 오래된 건 버린다
  readings = readings.filter((r) => toMs(r.time) >= cut);
  refresh();
}

$('connectBtn').addEventListener('click', async () => {
  if (!('serial' in navigator)) return say('이 브라우저는 micro:bit 연결을 못 해요. 크롬이나 엣지로 열어 주세요.', true);
  try {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 115200 });
    stopDemo();
    setSensorStatus('연결됨 · 1분마다 값을 받아요', '연결됨');
    const reader = port.readable.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop(); // 아직 덜 온 줄은 남겨 둔다
      for (const line of lines) {
        const [t, h] = line.trim().split(',').map(Number); // micro:bit가 보내는 "온도,습도"
        addReading(t, h);
      }
    }
  } catch (e) {
    say(`micro:bit 연결이 끊겼어요: ${e.message}. ‘micro:bit 연결’을 다시 눌러 주세요.`, true);
  }
  setSensorStatus('연결 안 됨', '연결 안 됨');
});

// 시연 입력: DS 기록(11/19 아침)을 2초에 5분씩 흘려보낸다 — 센서 없이 확인할 때
$('demoBtn').addEventListener('click', async () => {
  if (demo) return stopDemo();
  const text = await (await fetch('data/ds_squad08_sungheun_dataset.csv')).text();
  const lines = text.replace(/^﻿/, '').trim().split(/\r?\n/);
  const head = lines[0].split(',');
  const start = Date.UTC(2026, 10, 18, 16, 0, 0); // DS 측정 시작 2026-11-18 16:00 (한국 시각 그대로)
  const rows = lines.slice(1).map((l) => {
    const c = l.split(',');
    const t = new Date(start + Math.round(+c[head.indexOf('Time (seconds)')]) * 1000).toISOString().slice(0, 19).replace('T', ' ');
    return { time: t, temp: +c[head.indexOf('temp_C')], humid: +c[head.indexOf('humid_pct')] };
  }).filter((r) => r.time >= '2026-11-19 07:00' && r.time <= '2026-11-19 11:00');
  readings = rows.filter((r) => r.time <= '2026-11-19 08:55'); // 앞의 2시간은 한 번에 채운다
  const rest = rows.slice(readings.length);
  demo = { i: 0, timer: setInterval(() => {
    if (demo.i >= rest.length) return stopDemo();
    const r = rest[demo.i++];
    addReading(r.temp, r.humid, r.time);
  }, 2000) };
  $('demoBtn').textContent = '시연 멈추기';
  setSensorStatus('시연 중 · DS 기록 11/19 아침을 2초에 5분씩', '시연 중');
  refresh();
});
function stopDemo() {
  if (!demo) return;
  clearInterval(demo.timer);
  demo = null;
  readings = []; // 시연 기록은 버린다
  $('demoBtn').textContent = '시연 입력';
  setSensorStatus('연결 안 됨', '연결 안 됨');
  refresh();
}

// 센서 값·HAIP 상태·판정 준비 막대
function renderSensor(s) {
  const chip = $('stateChip');
  chip.hidden = !s?.state;
  if (s?.state) {
    chip.querySelector('.key').style.background = FILL[s.state];
    chip.querySelector('span').textContent = `${s.stateKo} · ${s.runMin}분째`;
  }
  $('readings').hidden = !s;
  if (s) {
    $('rTemp').textContent = `${s.temp.toFixed(1)}℃`;
    $('rHumid').textContent = `${Math.round(s.humid)}%`;
    $('rAbs').textContent = s.absHumid != null ? `${s.absHumid.toFixed(1)}g/m³` : '–';
  }
  const ready = $('ready');
  ready.hidden = !(s && !s.state);
  if (!ready.hidden) {
    $('readyFill').style.width = `${Math.max(4, ((25 - s.waitLeft) / 25) * 100)}%`;
    $('readyText').textContent = `HAIP 판정까지 ${s.waitLeft}분 남았어요 (25분 치 기록이 필요해요)`;
  }
}

// ───────── F-03 바깥 · AI 예보 ─────────
async function loadOutside() {
  try {
    const res = await fetch('/api/outside');
    const j = await res.json();
    if (!res.ok) throw new Error(j.error);
    outside = j;
    say('');
  } catch (e) {
    say(`바깥 날씨를 못 받았어요 (${e.message || '연결 문제'}). 교실 안 정보만으로 추천해요.`, true);
  }
  renderOutside();
}

function renderOutside() {
  if (!outside) return;
  const n = outside.now;
  $('outTime').textContent = `${n.time.slice(11, 16)} 기준`;
  $('oTemp').textContent = `${n.temp}℃`;
  $('oRain').textContent = n.precip >= 0.1 ? `오는 중 (${n.precip}mm)` : '없음';
  const pm = outside.air?.pm25;
  $('oPm').textContent = pm == null ? '–' : `${Math.round(pm)}㎍/㎥ · ${pm >= 76 ? '매우 나쁨' : pm >= 36 ? '나쁨' : pm >= 16 ? '보통' : '좋음'}`;
  // AI 예보 6칸: ECMWF AIFS (못 받으면 일반 예보로 대신)
  let points, title;
  if (outside.ai?.points?.length) {
    title = 'AI 예보 · ECMWF AIFS (앞으로 6시간)';
    points = outside.ai.points;
  } else {
    title = '예보 · Open-Meteo (AI 예보를 못 받아 일반 예보로 대신)';
    points = outside.next || [];
  }
  $('aiTitle').textContent = title;
  $('aiStrip').replaceChildren(...points.slice(0, 6).map((p) => {
    const li = document.createElement('li');
    const t = document.createElement('span'); t.textContent = p.time.slice(11, 16);
    const b = document.createElement('b'); b.textContent = `${Math.round(p.temp)}℃`;
    const r = document.createElement('small'); r.textContent = p.precip >= 0.2 ? `비 ${p.precip}mm` : '–';
    li.append(t, b, r);
    return li;
  }));
}

// ───────── 시작 ─────────
setInterval(loadOutside, 10 * 60000); //                         10분마다 바깥 날씨
setInterval(() => readings.length && !demo && refresh(), 60000); // 센서가 있으면 1분마다 다시 판단
loadOutside().then(refresh);
