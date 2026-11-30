// 환기 알리미 — 실시간 모드
// F-05 실시간 상태 판정 [AI]: micro:bit이 보내는 "온도,습도"를 받아 5분마다 AI 판정을 받아 칠판에 보여 준다
// F-06 사건 기록: '창문 열었어요' 같은 버튼을 누르면 시각과 함께 저장한다 (모델 재학습 때 실제 정답)
//
// 흐름: micro:bit ─(USB 시리얼 115200)─▶ 브라우저(Web Serial) ─▶ 5분 칸으로 묶기 ─▶ localStorage
//        ─▶ 5분 칸이 하나 끝날 때마다 최근 2시간 치를 /api/classify로 ─▶ 마지막 줄의 상태·안내를 칠판에
const $ = (id) => document.getElementById(id);
const FILL = { stable: 'var(--st-stable)', 'gentle rise': 'var(--st-gentle)', 'sharp rise': 'var(--st-sharp)', falling: 'var(--st-falling)' };

const STORE_KEY = 'hwangi.live.v1'; // localStorage에 기록을 넣어 두는 이름
const STEP_MIN = 5; //       모델이 배운 기록 간격 (5분)
const NEED = 6; //           판정에 필요한 칸 수 (30분 = 5분 × 6칸)
const SEND_MIN = 120; //     판정 요청에 보내는 기록 길이 (최근 2시간)
const KEEP_MIN = 3 * 24 * 60; // localStorage에 남기는 기록 길이 (3일) — 그보다 오래된 칸은 지운다
const DEMO = { url: 'data/ds_squad08_sungheun_dataset.csv', start: Date.UTC(2026, 10, 18, 16, 0, 0), from: '2026-11-19 08:00', everyMs: 1000 };
const EVENT_KO = { window_open: '창문 열었어요', window_close: '창문 닫았어요', heater_on: '히터 켰어요' };

// ───────── 시각 다루기 ─────────
// 시각은 모두 'YYYY-MM-DD HH:MM' 글자로 다룬다 (서버·CSV와 같은 모양, 시간대 변환 없음)
const pad = (n) => String(n).padStart(2, '0');
// 지금 시각(내 컴퓨터 시계) → 'YYYY-MM-DD HH:MM'
const nowText = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
// 5분 칸의 이름: 09:27에 온 값은 '09:25' 칸에 들어간다
const bucketOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes() - (d.getMinutes() % STEP_MIN))}`;
// 'YYYY-MM-DD HH:MM' → 비교·뺄셈용 '분' 숫자
const minutesOf = (t) => Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10), +t.slice(11, 13), +t.slice(14, 16)) / 60000;
const hhmm = (t) => t.slice(11, 16);
const dateHHMM = (t) => `${+t.slice(5, 7)}월 ${+t.slice(8, 10)}일 ${hhmm(t)}`;

// ───────── 기록 보관 (localStorage) ─────────
// rows: [{ time: '2026-11-30 09:25', temp: 평균 온도, humid: 평균 습도, n: 그 칸에 들어온 값 개수 }]
// 마지막 칸은 아직 채우는 중일 수 있다 → 판정에는 '다 찬 칸'(마지막 칸 앞까지)만 쓴다
let rows = loadRows();

function loadRows() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((r) => r && typeof r.time === 'string' && Number.isFinite(r.temp) && Number.isFinite(r.humid)) : [];
  } catch {
    return []; // 개인 정보 보호 창 등에서 막혀 있으면 빈 기록으로 시작
  }
}
function saveRows() {
  // 3일보다 오래된 칸은 지운다 (localStorage 용량 보호)
  if (rows.length) {
    const newest = minutesOf(rows[rows.length - 1].time);
    rows = rows.filter((r) => newest - minutesOf(r.time) <= KEEP_MIN);
  }
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(rows));
  } catch {
    /* 저장이 막혀도 화면은 계속 동작한다 */
  }
}

// 센서 값 하나가 들어왔을 때: 지금 5분 칸에 평균으로 더하고, 칸이 바뀌었으면 판정을 요청한다
function addReading(temp, humid, at = new Date()) {
  const key = bucketOf(at);
  const last = rows[rows.length - 1];
  if (last && last.time === key) {
    // 같은 칸 → 평균을 다시 계산 (이전 평균 × 개수 + 새 값) ÷ (개수 + 1)
    last.temp = (last.temp * last.n + temp) / (last.n + 1);
    last.humid = (last.humid * last.n + humid) / (last.n + 1);
    last.n += 1;
  } else if (!last || minutesOf(key) > minutesOf(last.time)) {
    // 새 칸 시작 → 바로 앞 칸은 '다 찬 칸'이 되었으니 판정한다
    // 단, 바로 앞 칸이 지금과 이어져 있을 때만 (어제 기록 같은 오래된 칸을 '지금 상태'로 보여 주지 않게)
    const prev = last && minutesOf(key) - minutesOf(last.time) <= 6;
    rows.push({ time: key, temp, humid, n: 1 });
    if (prev) judge(rows.slice(0, -1));
    else showReady(0);
  }
  // (시계가 거꾸로 간 경우에는 값을 버린다)
  saveRows();
  showReading(temp, humid, nowText(at));
}

// 끝에서부터 5분 간격으로 끊기지 않고 이어진 칸이 몇 개인지 (최대 6) — '판정 준비 중 (n/6)'의 n
function readyCount(list) {
  if (!list.length) return 0;
  let n = 1;
  for (let i = list.length - 1; i > 0 && n < NEED; i--) {
    const gap = minutesOf(list[i].time) - minutesOf(list[i - 1].time);
    if (gap < 4 || gap > 6) break; // 서버(features.js)와 같은 기준: 간격 4~6분
    n++;
  }
  return n;
}

// ───────── AI 판정 요청 ─────────
let askNo = 0; // 요청 번호 — 늦게 도착한 옛 응답이 새 결과를 덮지 않게 한다

async function judge(done) {
  if (!done.length) return showReady(0);
  const n = readyCount(done);
  if (n < NEED) return showReady(n, done[done.length - 1]); // 6칸이 안 되면 서버에 묻지 않는다
  const lastMin = minutesOf(done[done.length - 1].time);
  const send = done
    .filter((r) => lastMin - minutesOf(r.time) < SEND_MIN) // 최근 2시간 치만
    .map((r) => ({ time: r.time, temp: +r.temp.toFixed(2), humid: +r.humid.toFixed(1) }));
  const my = ++askNo;
  try {
    const res = await fetch('/api/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // live: true → 서버가 sessions 테이블에 쌓지 않는다 (5분마다 보내기 때문)
      body: JSON.stringify({ fileName: demo ? '시연 입력' : 'micro:bit 실시간', rows: send, live: true }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `서버가 응답하지 않았어요 (${res.status}).`);
    if (my !== askNo) return; // 그새 더 새로운 요청을 보냈으면 이 응답은 버린다
    const r = json.results[json.results.length - 1]; // ★ 마지막 줄 = 지금 교실 상태
    showJudged(r, json.states);
  } catch (e) {
    if (my === askNo) say(`판정을 받지 못했어요: ${e.message}`, true);
  }
}

// ───────── 칠판에 보여 주기 ─────────
let lastTitle = '';
function setAction(title) {
  const a = $('liveAction');
  if (title === lastTitle) return;
  a.textContent = title;
  a.classList.remove('changed');
  void a.offsetWidth; // 분필 애니메이션을 다시 시작하기 위한 줄
  if (lastTitle) a.classList.add('changed');
  lastTitle = title;
}
function setState(color, text) {
  $('liveState').querySelector('.dot').style.background = color || 'transparent';
  $('liveState').querySelector('.txt').textContent = text;
}
// 센서 값이 올 때마다: 칠판 위쪽의 시각·온도·습도만 바로 바꾼다
function showReading(temp, humid, time) {
  $('liveTime').textContent = demo ? `시연 ${dateHHMM(time)}` : `지금 ${hhmm(time)}`;
  $('liveReading').textContent = `${temp.toFixed(1)}℃ · 습도 ${Math.round(humid)}%`;
}
// 6칸이 모이기 전
function showReady(n, lastRow) {
  setState(null, `판정 준비 중 (${n}/${NEED})`);
  setAction(`판정 준비 중 (${n}/${NEED})`);
  const left = (NEED - n) * STEP_MIN;
  $('liveReason').textContent =
    n === 0
      ? '5분 동안 기록이 모이면 첫 칸이 채워져요. 30분 치(6칸)가 모이면 AI가 판정해요.'
      : `5분 칸 ${n}개가 모였어요. 약 ${left}분 뒤부터 AI가 판정해요.${lastRow ? ` (마지막 칸 ${hhmm(lastRow.time)})` : ''}`;
}
// AI 판정 결과
function showJudged(r, states) {
  if (!r.state) {
    // 서버에서도 판정하지 못한 경우 (간격이 끊김 등)
    setState(null, '판정 준비 중');
  } else {
    const run = r.runMin ? `${r.runMin}분째` : '방금 바뀜';
    setState(FILL[r.state], `${states[r.state].ko} · ${run} · ${hhmm(r.time)} 칸 기준`);
  }
  setAction(r.advice.title);
  $('liveReason').textContent = r.advice.reason;
}

function say(text, isError = false) {
  const m = $('liveMsg');
  m.textContent = text;
  m.classList.toggle('error', isError);
}

// 연결 상태 표시: idle(연결 전) · connected(연결됨) · lost(끊김) · demo(시연 중) · unsupported(브라우저 미지원)
function setStatus(state, text) {
  const s = $('liveStatus');
  s.dataset.state = state;
  s.textContent = text;
  const btn = $('connectBtn');
  btn.disabled = state === 'connected' || state === 'unsupported';
  btn.textContent = state === 'connected' ? '센서 연결됨' : state === 'lost' ? '다시 연결' : '센서 연결';
  $('demoBtn').disabled = state === 'connected'; // 센서가 연결돼 있으면 시연 입력은 막는다
}

// ───────── micro:bit 연결 (Web Serial) ─────────
let port = null;

async function connect() {
  stopDemo();
  try {
    // 전에 허락한 micro:bit이 있으면 그걸 먼저 쓰고(다시 연결), 없으면 브라우저 선택 창을 띄운다
    const known = (await navigator.serial.getPorts())[0];
    try {
      port = known || (await navigator.serial.requestPort());
      await port.open({ baudRate: 115200 });
    } catch (e) {
      if (!known || e.name === 'NotFoundError') throw e;
      port = await navigator.serial.requestPort(); // 예전 장치를 못 열면 다시 고르게 한다
      await port.open({ baudRate: 115200 });
    }
  } catch (e) {
    port = null;
    if (e.name === 'NotFoundError') return say('micro:bit을 고르지 않았어요. 다시 ‘센서 연결’을 눌러 주세요.');
    if (e.name === 'InvalidStateError') return say('micro:bit이 이미 다른 창(MakeCode 등)에 연결돼 있어요. 그 창을 닫고 다시 눌러 주세요.', true);
    return say(`연결하지 못했어요: ${e.message}`, true);
  }
  setStatus('connected', '센서 연결됨 · 값을 기다리는 중');
  say('micro:bit에 연결했어요. "온도,습도" 한 줄이 올 때마다 기록에 더해요.');
  readLoop(port);
}

// 시리얼에서 글자를 계속 읽어 줄(\n) 단위로 자른다
async function readLoop(p) {
  const decoder = new TextDecoderStream(); // 바이트 → 글자
  const piped = p.readable.pipeTo(decoder.writable).catch(() => {});
  const reader = decoder.readable.getReader();
  let buf = '';
  try {
    for (;;) {
      const { value, done } = await reader.read(); // 선이 빠지면 여기서 오류가 난다 → catch로
      if (done) break;
      buf += value;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop(); // 마지막 조각은 아직 줄이 안 끝났으니 남겨 둔다
      lines.forEach(handleLine);
      if (buf.length > 200) buf = ''; // 줄바꿈 없이 이상한 글자만 오면 버린다
    }
  } catch {
    /* 연결 끊김 */
  } finally {
    reader.releaseLock();
    await piped;
    try {
      await p.close();
    } catch {
      /* 이미 닫힘 */
    }
    if (port === p) lost();
  }
}

let badLines = 0;
// "23.5,40.2" 한 줄 → 온도·습도 숫자. 다른 모양의 줄(시작 메시지 등)은 무시한다
function handleLine(line) {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*$/.exec(line);
  const temp = m && +m[1], humid = m && +m[2];
  // 서버 검사(analyze.js)와 같은 범위: 온도 -20~60℃, 습도 0~100%
  if (!m || temp < -20 || temp > 60 || humid > 100) {
    if (line.trim() && ++badLines % 10 === 1) say(`알아볼 수 없는 줄을 건너뛰었어요: "${line.trim().slice(0, 40)}" — micro:bit이 "온도,습도" 모양으로 보내는지 확인해 주세요.`, true);
    return;
  }
  setStatus('connected', '센서 연결됨 · 기록 중');
  addReading(temp, humid);
}

// 연결이 끊겼을 때: 알리고 '다시 연결' 버튼을 보여 준다 (지금까지의 기록은 localStorage에 남아 있다)
function lost() {
  port = null;
  setStatus('lost', '연결이 끊겼어요');
  say('micro:bit 연결이 끊겼어요. USB 선을 확인하고 ‘다시 연결’을 눌러 주세요. 지금까지 기록은 남아 있어요.', true);
}

// ───────── 시연 입력: DS 측정 기록을 1초에 한 줄씩 ─────────
// 센서 없이 실시간 모드를 확인하는 용도. DS 기록의 원래 시각(5분 간격)을 그대로 쓰고,
// 실제 센서 기록(localStorage)과 섞이지 않도록 따로(메모리에만) 둔다
let demo = null; // { rows: 지금까지 흘려보낸 줄, timer, time: 칠판에 보이는 시연 시각 }

async function startDemo() {
  let all;
  try {
    const text = await (await fetch(DEMO.url)).text();
    const lines = text.replace(/^﻿/, '').trim().split(/\r?\n/);
    const head = lines[0].split(',');
    const iSec = head.indexOf('Time (seconds)'), iT = head.indexOf('temp_C'), iH = head.indexOf('humid_pct');
    all = lines.slice(1).map((l) => {
      const c = l.split(',');
      const ms = DEMO.start + Math.round(+c[iSec]) * 1000; // 측정 시작 + 지난 초
      return { time: new Date(ms).toISOString().slice(0, 16).replace('T', ' '), temp: +c[iT], humid: +c[iH] };
    });
  } catch {
    return say('시연용 기록을 불러오지 못했어요.', true);
  }
  // 11/19 아침 08:00부터 시작 → 약 1분 30초 뒤(09:25)에 '창문을 여세요'가 나온다
  const queue = all.filter((r) => r.time >= DEMO.from);
  demo = { rows: [], time: queue[0].time, timer: null };
  $('demoBtn').textContent = '시연 멈추기';
  setStatus('demo', '시연 입력 중 (1초 = 5분)');
  say(`DS 측정 기록을 ${dateHHMM(DEMO.from)}부터 1초에 한 줄(5분)씩 흘려보내요. 실제 센서 기록에는 섞이지 않아요.`);
  showReady(0);
  demo.timer = setInterval(() => {
    const r = queue.shift();
    if (!r) return stopDemo('시연 기록을 끝까지 보냈어요.');
    demo.rows.push(r);
    demo.time = r.time;
    showReading(r.temp, r.humid, r.time);
    judge(demo.rows.slice(-SEND_MIN / STEP_MIN)); // 시연 기록은 한 줄이 곧 다 찬 5분 칸
  }, DEMO.everyMs);
}

function stopDemo(message) {
  if (!demo) return;
  clearInterval(demo.timer);
  demo = null;
  askNo++; // 아직 오고 있는 시연 응답은 버린다
  $('demoBtn').textContent = '시연 입력';
  setStatus('idle', '연결 전');
  if (message) say(message);
  showStored(); // 칠판을 실제 센서 기록으로 되돌린다
}

// ───────── F-06 사건 기록 ─────────
async function sendEvent(type, btn) {
  // 시연 중이면 칠판의 시연 시각, 아니면 지금 시각
  const time = demo ? demo.time : nowText();
  btn.disabled = true;
  const msg = $('eventMsg');
  try {
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'event', eventType: type, eventTime: time, note: demo ? '시연 입력 중에 누름' : '' }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `저장하지 못했어요 (${res.status}).`);
    msg.textContent = `${hhmm(time)} ‘${EVENT_KO[type]}’ 저장했어요.`;
  } catch (e) {
    msg.textContent = e.message;
  } finally {
    setTimeout(() => (btn.disabled = false), 1500); // 두 번 눌림 방지
  }
}

// ───────── 처음 열었을 때 ─────────
// 전에 모아 둔 기록이 있으면 그걸로 칠판을 채운다
function showStored() {
  lastTitle = '';
  if (!rows.length) {
    $('liveTime').textContent = '--:--';
    $('liveReading').textContent = '';
    return showReady(0);
  }
  const last = rows[rows.length - 1];
  $('liveTime').textContent = `마지막 기록 ${dateHHMM(last.time)}`;
  $('liveReading').textContent = `${last.temp.toFixed(1)}℃ · 습도 ${Math.round(last.humid)}%`;
  // 마지막 기록이 10분보다 오래됐으면 그때 판정을 '지금 안내'처럼 보여 주지 않는다
  if (minutesOf(nowText()) - minutesOf(last.time) > 10) {
    showReady(0);
    $('liveReason').textContent = `${dateHHMM(last.time)} 이후로 들어온 기록이 없어요. ‘센서 연결’을 누르면 이어서 기록해요.`;
    return;
  }
  judge(rows.slice(0, -1));
}

$('connectBtn').addEventListener('click', connect);
$('demoBtn').addEventListener('click', () => (demo ? stopDemo('시연을 멈췄어요.') : startDemo()));
document.querySelectorAll('[data-event]').forEach((b) => b.addEventListener('click', () => sendEvent(b.dataset.event, b)));
$('clearBtn').addEventListener('click', () => {
  if (!confirm('이 브라우저에 모아 둔 센서 기록을 모두 지울까요?')) return;
  rows = [];
  saveRows();
  showStored();
  say('기록을 지웠어요.');
});

if (!('serial' in navigator)) {
  // Web Serial은 크롬·엣지(컴퓨터)에서만 된다. 시연 입력은 어느 브라우저에서나 된다
  setStatus('unsupported', '센서 연결 안 됨');
  say('이 브라우저에서는 micro:bit을 연결할 수 없어요. 크롬이나 엣지로 열어 주세요. (시연 입력은 쓸 수 있어요)', true);
} else {
  setStatus('idle', '연결 전');
  // 연결된 micro:bit의 USB 선이 빠졌을 때 (readLoop의 오류로도 잡히지만 한 번 더)
  navigator.serial.addEventListener('disconnect', (e) => {
    if (port && e.target === port) lost();
  });
}
showStored();
