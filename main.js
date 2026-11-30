// 환기 알리미 첫 화면 — 지금 창문 열까?
// 흐름: ① 사람 수 → ② 교실 상황(있으면) → [지금 열까?] → 바로 아래에 답 (그 뒤로는 고른 값이 바뀌면 답도 바뀜)
// F-01 [AI] 판단(교실 안 × 바깥) · F-02 [AI] 교실 안(사람 수 / 선택: micro:bit + HAIP 모델) · F-03 [AI] 바깥(날씨·미세먼지·AI 예보)
// F-04 창문 상태(열었어요·닫았어요) · F-06 사건 기록(창문·히터) · F-07 [AI] 교실 상황 알려 주기
const $ = (id) => document.getElementById(id);
const KEY = { readings: 'hwangi.readings', people: 'hwangi.people', lastVent: 'hwangi.lastVent', window: 'hwangi.window', events: 'hwangi.events', earth2: 'hwangi.earth2', situations: 'hwangi.situations' };
const FILL = { stable: 'var(--st-stable)', 'gentle rise': 'var(--st-gentle)', 'sharp rise': 'var(--st-sharp)', falling: 'var(--st-falling)' };
const KEEP_MIN = 120; // 판단에 보내는 기록: 최근 2시간

// ───────── 저장 (이 기기 브라우저에만) ─────────
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장이 막힌 브라우저 — 이번 화면에서만 쓴다 */ } };

let readings = load(KEY.readings, []); // [{time: 'YYYY-MM-DD HH:MM:SS', temp, humid}]
let people = load(KEY.people, null);
let lastVent = load(KEY.lastVent, null); // 마지막으로 '창문 닫았어요'를 누른 시각
let windowOpen = load(KEY.window, false); // 지금 창문이 열려 있나 (몇 분 열지는 세지 않는다)
let asked = false; //                       '지금 열까?'를 한 번 눌렀나 — 누르기 전에는 답을 숨긴다
let outside = null, earth2 = null, last = null;
let demo = null; // 시연 입력 중이면 { rows, i, timer }
// F-07 켜 둔 교실 상황: { 상황 이름: 꺼지는 시각(ms) } — 새로고침해도 30분 동안 남는다
let situations = load(KEY.situations, {});

// ───────── 시각 ─────────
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

// ───────── F-02 micro:bit 연결 (Web Serial, 크롬·엣지) ─────────
// 연결 상태를 두 곳에 쓴다: 메뉴 안의 자세한 글(full)과, 접는 메뉴 제목 옆의 짧은 글(short)
// — 메뉴를 접어 둬도 센서가 연결됐는지 보이게
function setSensorStatus(full, short) {
  $('sensorStatus').textContent = full;
  $('sensorBadge').textContent = `· ${short}`;
}
function addReading(temp, humid, time = nowText(true)) {
  if (!Number.isFinite(temp) || !Number.isFinite(humid)) return;
  readings.push({ time, temp, humid });
  const cut = toMs(time) - 10 * 60 * 60000; // 10시간보다 오래된 건 지운다
  readings = readings.filter((r) => toMs(r.time) >= cut);
  save(KEY.readings, readings);
  refresh();
}

$('connectBtn').addEventListener('click', async () => {
  if (!('serial' in navigator)) return say('이 브라우저는 micro:bit 연결을 못 해요. 크롬이나 엣지로 열어 주세요.', true);
  try {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 115200 });
    stopDemo();
    setSensorStatus('연결됨 · 1분마다 값을 받아요', '연결됨'); // 연결 성공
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
  setSensorStatus('연결 안 됨', '연결 안 됨'); // 연결이 끊김
});

// 시연 입력: DS 기록(11/19 아침)을 2초에 5분씩 흘려보낸다 — 센서 없이도 실시간처럼 확인
$('demoBtn').addEventListener('click', async () => {
  if (demo) return stopDemo();
  const text = await (await fetch('data/ds_squad08_sungheun_dataset.csv')).text();
  const lines = text.replace(/^﻿/, '').trim().split(/\r?\n/);
  const head = lines[0].split(',');
  const start = Date.UTC(2026, 10, 18, 16, 0, 0);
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
  lastVent = null;
  $('demoBtn').textContent = '시연 멈추기';
  setSensorStatus('시연 중 · DS 기록 11/19 아침을 2초에 5분씩', '시연 중'); // 시연 시작
  refresh();
});
function stopDemo() {
  if (!demo) return;
  clearInterval(demo.timer);
  demo = null;
  readings = load(KEY.readings, []); // 시연 전 기록으로 되돌린다
  $('demoBtn').textContent = '시연 입력';
  setSensorStatus('연결 안 됨', '연결 안 됨'); // 시연 멈춤
  refresh();
}

// 사람 수 (센서가 없거나 준비 중일 때)
document.querySelectorAll('input[name="people"]').forEach((r) => {
  r.checked = r.value === people;
  r.addEventListener('change', () => { people = r.value; save(KEY.people, people); say(''); refresh(); }); // 바꾸면 답도 바로 바뀐다
});

// ───────── F-03 바깥 · AI 예보 ─────────
async function loadOutside() {
  try {
    const res = await fetch('/api/outside');
    const j = await res.json();
    if (!res.ok) throw new Error(j.error);
    outside = j;
  } catch (e) {
    say(`바깥 날씨를 못 받았어요 (${e.message || '연결 문제'}). 교실 안 정보만으로 판단해요.`, true);
  }
  renderOutside();
}

async function loadEarth2() {
  const url = load(KEY.earth2, '');
  earth2 = null;
  if (!url) return renderOutside();
  $('earth2Status').textContent = 'Earth-2 서버에 연결하는 중…';
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(`${url.replace(/\/$/, '')}/forecast`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    earth2 = await res.json();
    $('earth2Status').textContent = `Earth-2 연결됨 · 예보 시작 ${String(earth2.init || '').slice(5, 16).replace('T', ' ')}`;
  } catch {
    $('earth2Status').textContent = 'Earth-2 서버가 꺼져 있어요 → ECMWF AIFS 예보로 대신해요.';
  }
  renderOutside();
  refresh();
}
$('earth2Url').value = load(KEY.earth2, '');
$('earth2Form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('earth2Url').value.trim();
  if (v && !/^https:\/\//.test(v)) return ($('earth2Status').textContent = 'https:// 로 시작하는 주소를 넣어 주세요.');
  save(KEY.earth2, v);
  loadEarth2();
});

function renderOutside() {
  if (!outside) return;
  const n = outside.now;
  $('outTime').textContent = `· ${n.time.slice(11, 16)} 기준`;
  $('oTemp').textContent = `${n.temp}℃`;
  $('oRain').textContent = n.precip >= 0.1 ? `오는 중 (${n.precip}mm)` : '없음';
  const pm = outside.air?.pm25;
  const pmKo = pm == null ? null : pm >= 76 ? '매우 나쁨' : pm >= 36 ? '나쁨' : pm >= 16 ? '보통' : '좋음';
  $('oPm').textContent = pm == null ? '–' : `${Math.round(pm)}㎍/㎥ · ${pmKo}`;
  // 접어 둔 메뉴 제목 옆에도 한 줄 요약 — 펴지 않아도 바깥 상태가 보이게
  $('outBadge').textContent = `· ${n.temp}℃${n.precip >= 0.1 ? ' · 비' : ''}${pmKo ? ` · 미세먼지 ${pmKo}` : ''}`;
  // AI 예보 띠: Earth-2(6시간 간격)가 있으면 그것, 없으면 AIFS(1시간 간격으로 이어 붙인 값) 6칸
  const strip = $('aiStrip');
  let points, title;
  if (earth2?.points?.length) {
    title = 'AI 예보 · NVIDIA Earth-2 FourCastNet (6시간 간격)';
    points = earth2.points.slice(0, 5).map((p) => ({ t: p.time.slice(11, 16), temp: p.t2m, rain: p.tp6h }));
  } else if (outside.ai?.points?.length) {
    title = 'AI 예보 · ECMWF AIFS (앞으로 6시간)';
    points = outside.ai.points.slice(0, 6).map((p) => ({ t: p.time.slice(11, 16), temp: p.temp, rain: p.precip }));
  } else {
    title = '예보 · Open-Meteo (AI 예보를 못 받아 일반 예보로 대신)';
    points = (outside.next || []).slice(0, 6).map((p) => ({ t: p.time.slice(11, 16), temp: p.temp, rain: p.precip }));
  }
  $('aiTitle').textContent = title;
  strip.replaceChildren(...points.map((p) => {
    const li = document.createElement('li');
    const b = document.createElement('b'); b.textContent = `${Math.round(p.temp)}℃`;
    const s = document.createElement('span'); s.textContent = p.t;
    const r = document.createElement('small'); r.textContent = p.rain >= 0.2 ? `비 ${p.rain}mm` : '–';
    li.append(s, b, r);
    return li;
  }));
}

// ───────── F-01 판단 받기 ─────────
let pending = false;
async function refresh() {
  if (pending) return;
  pending = true;
  const now = nowText();
  const cut = toMs(now) - KEEP_MIN * 60000;
  const rows = readings.filter((r) => toMs(r.time) >= cut).map((r) => ({ time: r.time.slice(0, 16), temp: r.temp, humid: r.humid }));
  try {
    const res = await fetch('/api/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: rows.length ? rows : undefined, people, lastVentAt: lastVent, now, outside, earth2, situations: activeSituations() }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error);
    last = j;
    if (asked) renderBoard(); // 답은 '지금 열까?'를 누른 뒤부터 보여 준다
    renderIndoor();
  } catch (e) {
    say(`판단을 받지 못했어요: ${e.message}`, true);
  } finally {
    pending = false;
  }
}

function renderBoard() {
  const d = last.decision;
  $('answer').hidden = false;
  $('bTime').textContent = nowText().slice(5).replace('-', '/');
  $('bUpdated').textContent = demo ? '시연 중' : '고른 값이 바뀌면 다시 판단해요';
  // 창문이 이미 열려 있으면 '여세요' 대신 지금 상태에 맞는 말로 바꿔 보여 준다
  let title = d.title;
  if (windowOpen && (d.action === 'open' || d.action === 'short')) title = '지금 환기 중이에요';
  else if (windowOpen && d.action === 'keep') title = '이제 닫아도 돼요';
  const a = $('bAction');
  if (a.textContent !== title) {
    a.textContent = title;
    a.classList.remove('changed'); void a.offsetWidth; a.classList.add('changed'); // 바뀔 때만 분필로 쓰는 효과
  }
  $('board').dataset.action = d.action;
  $('bReasons').replaceChildren(...d.reasons.map((r) => {
    const li = document.createElement('li');
    const who = document.createElement('b'); who.textContent = r.who;
    li.append(who, document.createTextNode(r.text));
    return li;
  }));
  renderWindow();
}

// [지금 열까?] — ① 사람 수를 안 골랐고 센서도 없으면 먼저 고르게 한다
$('askBtn').addEventListener('click', async () => {
  if (!people && !readings.length) {
    say('① 지금 사람이 얼마나 있는지 먼저 골라 주세요.', true);
    document.querySelector('input[name="people"]').focus();
    return;
  }
  asked = true;
  say('');
  await refresh();
  $('answer').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); // 버튼 바로 아래의 답으로
});

function renderIndoor() {
  const i = last.indoor;
  const chip = $('stateChip');
  if (i.state) {
    chip.hidden = false;
    chip.querySelector('.key').style.background = FILL[i.state];
    chip.querySelector('span').textContent = `${i.stateKo} · ${i.runMin}분째`;
  } else chip.hidden = true;
  const hasSensor = readings.length > 0;
  $('readings').hidden = !hasSensor;
  if (hasSensor) {
    const r = readings[readings.length - 1];
    $('rTemp').textContent = `${r.temp.toFixed(1)}℃`;
    $('rHumid').textContent = `${Math.round(r.humid)}%`;
    $('rAbs').textContent = i.absHumid != null ? `${i.absHumid.toFixed(1)}g/m³` : '–';
  }
  const ready = $('ready');
  ready.hidden = !(hasSensor && i.ready === false);
  if (!ready.hidden) {
    const done = 25 - i.waitLeft;
    $('readyFill').style.width = `${Math.max(4, (done / 25) * 100)}%`;
    $('readyText').textContent = `AI 판정까지 ${i.waitLeft}분 남았어요 (25분 치 기록이 필요해요)`;
  }
}

// ───────── F-04 창문 상태 · F-06 사건 기록 ─────────
function logEvent(event, extra = {}) {
  const e = { event, at: nowText(), state: last?.indoor?.state ?? null, stateKo: last?.indoor?.stateKo ?? null, ...extra };
  const events = load(KEY.events, []);
  events.push(e);
  save(KEY.events, events.slice(-500));
  // 서버에도 남긴다 (Supabase 설정이 없으면 조용히 넘어간다)
  fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'event', event, at: e.at, state: e.state, source: extra.source ?? null }) }).catch(() => {});
}

// 창문 열림 ↔ 닫힘. 몇 분 열지는 정하지 않는다 — 닫은 시각만 '마지막 환기'로 기억해 사람 수 판단에 쓴다
function setWindow(open) {
  windowOpen = open;
  save(KEY.window, open);
  logEvent(open ? 'window_open' : 'window_close');
  if (!open) { lastVent = nowText(); save(KEY.lastVent, lastVent); }
  renderWindow();
  refresh();
}
// 머리말 버튼과 답 안의 버튼을 지금 상태에 맞게
function renderWindow() {
  const w = $('winBtn');
  w.textContent = windowOpen ? '창문 열려 있어요' : '창문 닫혀 있어요';
  w.setAttribute('aria-pressed', String(windowOpen));
  w.title = windowOpen ? '누르면 닫았다고 기록해요' : '누르면 열었다고 기록해요';
  $('openBtn').textContent = windowOpen ? '창문 닫았어요' : '창문 열었어요';
}
$('winBtn').addEventListener('click', () => setWindow(!windowOpen));
$('openBtn').addEventListener('click', () => setWindow(!windowOpen));
$('heaterBtn').addEventListener('click', () => { logEvent('heater_on'); say('히터 켠 시각을 기록했어요.'); });

// 머리말 시계
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
function tickClock() {
  const d = new Date();
  $('cDate').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`;
  $('cTime').textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ───────── F-07 [AI] 교실 상황 알려 주기 ─────────
const SIT_MIN = 30; // 누른 상황을 판단에 넣어 두는 시간(분)
// 화면에 보일 이름 — api/_lib/decide.js의 SITUATIONS와 같게 맞춘다
const SIT_KO = { purifier_red: '공기청정기가 빨간색이에요', heater_broken: '히터가 안 돼요', dirty_smell: '교실이 더러워요·냄새나요', stuffy_sleepy: '답답하고 졸려요', too_cold: '너무 추워요' };

// 아직 30분이 안 지난 상황 이름 목록. 시간이 지난 건 여기서 지운다
function activeSituations() {
  const now = Date.now();
  let changed = false;
  for (const [id, until] of Object.entries(situations)) {
    if (until <= now) { delete situations[id]; changed = true; }
  }
  if (changed) save(KEY.situations, situations);
  return Object.keys(situations);
}

// 상황 켜기/끄기. 켤 때는 사건 기록으로 남긴다 (source: 'button' 버튼 / 'ai' AI가 바꿈)
function setSituation(id, on, source) {
  if (on) {
    situations[id] = Date.now() + SIT_MIN * 60000; // 이미 켜져 있었으면 30분을 새로 센다
    logEvent(`situation_${id}`, { source });
  } else delete situations[id];
  save(KEY.situations, situations);
  renderSituations();
  refresh(); // 바뀐 상황으로 바로 다시 판단
}

// 버튼의 켜짐 표시와 남은 시간 (1초마다 tick에서 부른다)
let shownSits = '';
function renderSituations() {
  const active = activeSituations();
  document.querySelectorAll('[data-sit]').forEach((b) => {
    const on = active.includes(b.dataset.sit);
    b.setAttribute('aria-pressed', String(on));
    b.querySelector('small').textContent = on ? ` ${Math.ceil((situations[b.dataset.sit] - Date.now()) / 60000)}분` : ''; // 켜진 상황: 남은 시간
  });
  // 30분이 지나 꺼진 상황이 있으면 다시 판단한다
  const key = active.join(',');
  if (key !== shownSits) { const before = shownSits; shownSits = key; if (before && last) refresh(); }
}

document.querySelectorAll('[data-sit]').forEach((b) => {
  b.addEventListener('click', () => {
    const id = b.dataset.sit;
    const on = !activeSituations().includes(id); // 켜져 있으면 끄고, 꺼져 있으면 켠다
    setSituation(id, on, 'button');
    $('sitMsg').textContent = on ? `‘${SIT_KO[id]}’를 30분 동안 판단에 넣어요.` : `‘${SIT_KO[id]}’를 껐어요.`;
  });
});

// 자유 입력 → /api/situation (AI가 상황 하나로 바꾸거나, 애매하면 되묻는다)
let askedQuestion = null; // AI가 되물은 질문 — 다음 입력 때 함께 보낸다
$('sitForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('sitText').value.trim();
  if (!text) return ($('sitMsg').textContent = '문장을 써 주세요.');
  $('sitSend').disabled = true;
  $('sitMsg').textContent = 'AI가 읽는 중이에요…';
  try {
    const res = await fetch('/api/situation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, question: askedQuestion }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || '지금은 AI가 답하지 못해요. 위의 버튼으로 골라 주세요.');
    $('sitText').value = '';
    if (j.situation) {
      askedQuestion = null;
      $('sitFold').open = false; // 알아들었으면 입력칸을 접는다 (되물을 때는 열어 둔다)
      setSituation(j.situation, true, 'ai');
      $('sitMsg').textContent = `AI가 ‘${SIT_KO[j.situation]}’로 알아들었어요. 30분 동안 판단에 넣어요. 틀렸으면 버튼을 눌러 꺼 주세요.`;
    } else if (j.question) {
      askedQuestion = j.question; // 되묻기: 질문을 보여 주고 대답을 기다린다
      $('sitMsg').textContent = `AI가 물어요: ${j.question}`;
      $('sitText').placeholder = '대답을 써 주세요';
      $('sitText').focus();
    } else {
      askedQuestion = null;
      $('sitMsg').textContent = '환기와 관계있는 상황을 찾지 못했어요. 맞는 게 있으면 위의 버튼으로 골라 주세요.';
    }
  } catch (err) {
    askedQuestion = null;
    $('sitMsg').textContent = err.message;
  } finally {
    $('sitSend').disabled = false;
  }
});

// ───────── 시작 ─────────
setInterval(tickClock, 1000);
setInterval(renderSituations, 1000); //                 상황 버튼의 남은 시간
setInterval(() => !demo && refresh(), 60000); //      1분마다 다시 판단 (센서 값·시간이 흐르므로)
setInterval(loadOutside, 10 * 60000); //               10분마다 바깥 날씨
setInterval(loadEarth2, 30 * 60000); //                30분마다 Earth-2
tickClock();
renderSituations();
renderWindow();
loadOutside().then(() => { refresh(); loadEarth2(); });
