// 기록 보기 화면 (v1.0의 첫 화면을 옮김)
// F-01 기록 올리고 판정 요청 · F-02 재생 모드(칠판) · F-03 하루 리포트 · F-04 판정 피드백 · F-06 이 기기의 환기 기록
const $ = (id) => document.getElementById(id);
const CLS = { stable: 's-stable', 'gentle rise': 's-gentle', 'sharp rise': 's-sharp', falling: 's-falling' };
const FILL = { stable: 'var(--st-stable)', 'gentle rise': 'var(--st-gentle)', 'sharp rise': 'var(--st-sharp)', falling: 'var(--st-falling)' };
const SAMPLE = { url: 'data/ds_squad08_sungheun_dataset.csv', start: '2026-11-18T16:00:00', name: 'ds_squad08_sungheun_dataset.csv' };
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

let data = null; //  서버 응답 (/api/classify)
let day = null; //   고른 날짜 'YYYY-MM-DD'
let rows = []; //    고른 날짜의 5분 기록
let pos = 0; //      칠판이 보여 주는 위치
let timer = null; // 재생 타이머
let lastAction = '';

// ───────── 작은 도구 ─────────
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text; // 데이터는 항상 textContent로 넣는다
  return e;
};
const stateName = (s) => (s ? data.states[s].ko : '판정 준비 중');
const hhmm = (time) => time.slice(11, 16);
const dateLabel = (d) => {
  const [y, m, dd] = d.split('-').map(Number);
  return `${m}월 ${dd}일 (${WEEK[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]})`;
};
const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`);
const minuteOfDay = (time) => +time.slice(11, 13) * 60 + +time.slice(14, 16);

function say(text, isError = false) {
  const m = $('message');
  m.textContent = text;
  m.classList.toggle('error', isError);
}
function busy(on) {
  ['sampleBtn', 'fileInput'].forEach((id) => ($(id).disabled = on));
}

// ───────── F-01 CSV 읽기 → 판정 요청 ─────────
// "2026-11-18T16:00:00" → 계산용 밀리초 (시간대 변환 없이 적힌 그대로)
function localMs(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
}
const msToText = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

function csvToRows(text, start) {
  const lines = text.replace(/^﻿/, '').trim().split(/\r?\n/).filter((l) => l.trim());
  const head = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const iTemp = col('temp_c', 'temp', 'temperature', '온도');
  const iHum = col('humid_pct', 'humidity', 'humid', 'rh', '습도');
  const iSec = col('time (seconds)');
  const iTime = col('datetime', 'time', 'timestamp', '시각');
  if (iTemp < 0 || iHum < 0) throw new Error('온도(temp_C)와 습도(humid_pct) 열을 찾지 못했어요. 첫 줄의 열 이름을 확인해 주세요.');

  let timeOf;
  if (iSec >= 0) {
    const base = localMs(start || '');
    if (base === null) throw new Error('이 파일은 Time (seconds) 열만 있어요. 위의 ‘측정 시작 시각’을 넣고 다시 올려 주세요.');
    timeOf = (c) => msToText(base + Math.round(+c[iSec]) * 1000);
  } else if (iTime >= 0) {
    timeOf = (c) => c[iTime].trim().replace(/^"|"$/g, '').replace('T', ' ').slice(0, 19);
  } else throw new Error('시각 열(datetime 또는 Time (seconds))을 찾지 못했어요.');

  return lines.slice(1).map((line) => {
    const c = line.split(',');
    return { time: timeOf(c), temp: +c[iTemp], humid: +c[iHum] };
  });
}

async function classify(rowsIn, fileName) {
  busy(true);
  say(`${rowsIn.length}줄을 보내 판정하는 중이에요…`);
  try {
    const res = await fetch('/api/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName, rows: rowsIn }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `서버가 응답하지 않았어요 (${res.status}).`);
    data = json;
    const judged = data.results.filter((r) => r.state).length;
    const opens = data.alerts.filter((a) => a.action === 'open').length;
    say([`${data.results.length}줄 중 ${judged}줄을 판정했어요. 창문 열기 안내는 모두 ${opens}번이에요.`, ...data.warnings].join(' '));
    showAll();
  } catch (e) {
    say(e.message, true);
  } finally {
    busy(false);
  }
}

$('sampleBtn').addEventListener('click', async () => {
  try {
    const text = await (await fetch(SAMPLE.url)).text();
    $('startInput').value = SAMPLE.start;
    await classify(csvToRows(text, SAMPLE.start), SAMPLE.name);
  } catch (e) {
    say(e.message, true);
  }
});
$('fileInput').addEventListener('change', async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  try {
    await classify(csvToRows(await file.text(), $('startInput').value), file.name);
  } catch (e) {
    say(e.message, true);
  }
});

// ───────── 결과 보여 주기 ─────────
function showAll() {
  ['dayTabs', 'player', 'report', 'chartPanel', 'feedbackPanel'].forEach((id) => ($(id).hidden = false));
  const tabs = $('dayTabs');
  tabs.replaceChildren(
    ...data.days.map((d) => {
      const b = el('button', null, dateLabel(d.date));
      b.type = 'button';
      b.addEventListener('click', () => selectDay(d.date));
      b.dataset.date = d.date;
      return b;
    }),
  );
  const m = data.model;
  $('modelInfo').textContent = `판정: ${m.name} · 나무 ${m.trees}그루 · 서버 함수(/api/classify)에서 실행 · 상태는 K-means로 만든 라벨을 배운 추정이에요.`;
  // 기록이 가장 많은 날부터 보여 준다
  selectDay([...data.days].sort((a, b) => b.rows - a.rows)[0].date);
}

function selectDay(date) {
  stop();
  day = date;
  rows = data.results.filter((r) => r.time.startsWith(date));
  [...$('dayTabs').children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.date === date)));
  const firstOpen = rows.findIndex((r) => r.advice.action === 'open');
  lastAction = '';
  renderReport();
  renderChart();
  renderTable();
  renderSegments();
  paintScrub();
  setPos(firstOpen >= 0 ? firstOpen : 0);
}

// ───────── F-02 칠판(재생 모드) ─────────
function setPos(i) {
  pos = Math.max(0, Math.min(rows.length - 1, i));
  const r = rows[pos];
  const [, m, d] = r.time.slice(0, 10).split('-').map(Number);
  $('bTime').textContent = `${m}월 ${d}일 ${hhmm(r.time)}`;
  $('bReading').textContent = `${r.temp.toFixed(1)}℃ · 습도 ${Math.round(r.humid)}% · 수증기 ${r.absHumid.toFixed(1)}g/m³`;
  const st = $('bState');
  st.querySelector('.dot').style.background = r.state ? FILL[r.state] : 'transparent';
  st.querySelector('.txt').textContent = r.state ? `${stateName(r.state)} · ${r.runMin ? `${r.runMin}분째` : '방금 바뀜'}` : '판정 준비 중';
  const action = $('bAction');
  if (r.advice.title !== lastAction) {
    action.textContent = r.advice.title;
    action.classList.remove('changed');
    void action.offsetWidth; // 애니메이션을 다시 시작하기 위한 줄
    if (lastAction) action.classList.add('changed');
    lastAction = r.advice.title;
  }
  $('bReason').textContent = r.advice.reason;
  const s = $('scrub');
  s.max = rows.length - 1;
  s.value = pos;
  s.setAttribute('aria-valuetext', `${hhmm(r.time)} ${stateName(r.state)}`);
  moveNowLine();
}

function play() {
  if (pos >= rows.length - 1) setPos(0);
  $('playBtn').textContent = '⏸ 멈춤';
  $('playBtn').setAttribute('aria-pressed', 'true');
  timer = setInterval(() => (pos >= rows.length - 1 ? stop() : setPos(pos + 1)), +$('speedSel').value);
}
function stop() {
  clearInterval(timer);
  timer = null;
  $('playBtn').textContent = '▶ 재생';
  $('playBtn').setAttribute('aria-pressed', 'false');
}
$('playBtn').addEventListener('click', () => (timer ? stop() : play()));
$('speedSel').addEventListener('change', () => timer && (stop(), play()));
$('scrub').addEventListener('input', (e) => setPos(+e.target.value));

// 재생 막대 바탕을 상태 색 띠로 칠한다
function paintScrub() {
  const n = rows.length, stops = [];
  rows.forEach((r, i) => {
    const c = r.state ? FILL[r.state] : 'var(--hair)';
    stops.push(`${c} ${((i / n) * 100).toFixed(2)}% ${(((i + 1) / n) * 100).toFixed(2)}%`);
  });
  $('scrub').style.setProperty('--scrub-bg', `linear-gradient(90deg, ${stops.join(',')})`);
}

// ───────── F-03 하루 리포트 ─────────
function renderReport() {
  const d = data.days.find((x) => x.date === day);
  $('rTitle').textContent = `${dateLabel(day)} 리포트`;

  const open = $('rOpen');
  open.replaceChildren(document.createTextNode(`${d.openAlerts.length}번`));
  if (d.openAlerts.length) {
    const times = el('span', 'times');
    d.openAlerts.forEach((t) => {
      const b = el('button', null, t.slice(0, 5));
      b.type = 'button';
      b.title = '칠판을 이 시각으로';
      b.addEventListener('click', () => (stop(), setPos(rows.findIndex((r) => hhmm(r.time) === t.slice(0, 5)))));
      times.append(b);
    });
    open.append(times);
  }
  $('rVent').replaceChildren(document.createTextNode(`${d.ventilations}번`), el('small', null, '온도·습도가 함께 떨어진 구간'));
  $('rWarm').replaceChildren(
    ...(d.longestWarming
      ? [document.createTextNode(`${d.longestWarming.start.slice(0, 5)}~${d.longestWarming.end.slice(0, 5)}`), el('small', null, `${mins(d.longestWarming.minutes)} 동안`)]
      : [document.createTextNode('없음')]),
  );
  $('rOut').replaceChildren(document.createTextNode(mins(d.outOfRangeMinutes)), el('small', null, '18~28℃ · 습도 30~80% 밖'));

  const total = Object.values(d.stateMinutes).reduce((a, b) => a + b, 0) || 1;
  const order = ['stable', 'gentle rise', 'sharp rise', 'falling'];
  $('rBar').replaceChildren(
    ...order.filter((s) => d.stateMinutes[s] > 0).map((s) => {
      const sp = el('span', CLS[s]);
      sp.style.flexGrow = d.stateMinutes[s];
      sp.title = `${stateName(s)} ${mins(d.stateMinutes[s])} (${Math.round((d.stateMinutes[s] / total) * 100)}%)`;
      return sp;
    }),
  );
  $('rBar').setAttribute('aria-label', order.map((s) => `${stateName(s)} ${mins(d.stateMinutes[s])}`).join(', '));
  $('rLegend').replaceChildren(
    ...order.map((s) => {
      const li = el('li');
      li.append(el('i', CLS[s]), el('span', null, stateName(s)), el('b', null, mins(d.stateMinutes[s])));
      return li;
    }),
  );

  let tip;
  if (d.longestWarming && d.longestWarming.minutes >= 20) {
    tip = `이날은 ${d.longestWarming.start.slice(0, 5)}부터 ${mins(d.longestWarming.minutes)} 동안 교실이 계속 데워졌어요. 다음엔 데워지기 시작하고 20분쯤 지났을 때 창문을 열어 보세요.`;
  } else if (d.openAlerts.length === 0) {
    tip = '이날은 창문을 열라는 안내가 없었어요.';
  } else tip = `창문 열기 안내가 ${d.openAlerts.length}번 있었어요.`;
  $('rTip').textContent = `${tip} (기록 ${d.from.slice(0, 5)}~${d.to.slice(0, 5)})`;
}

// ───────── 그래프 (SVG) ─────────
let geo = null; // 그래프 좌표 정보 (마우스 위치 → 기록 번호)

function scale(d0, d1, r0, r1) {
  return (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
}
function niceTicks(min, max, count) {
  const raw = (max - min) / count;
  const step = [0.2, 0.5, 1, 2, 5].find((s) => s >= raw) || 10;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(2));
  return out;
}
function linePath(xs, ys, times) {
  let d = '';
  ys.forEach((y, i) => {
    const jump = i === 0 || minuteOfDay(times[i]) - minuteOfDay(times[i - 1]) > 6; // 기록이 끊긴 곳은 선을 끊는다
    d += `${jump ? 'M' : 'L'}${xs[i].toFixed(1)},${y.toFixed(1)}`;
  });
  return d;
}

function renderChart() {
  const box = $('chart');
  const W = Math.max(320, box.clientWidth);
  const L = 46, R = 14;
  const S = { y: 34, h: 16 }; //  상태 띠
  const T = { y: 92, h: 150 }; // 온도
  const A = { y: 290, h: 110 }; // 절대습도
  const H = A.y + A.h + 30;

  const mm = rows.map((r) => minuteOfDay(r.time));
  const x0 = Math.floor(mm[0] / 60) * 60, x1 = Math.max(Math.ceil((mm[mm.length - 1] + 5) / 60) * 60, x0 + 60);
  const x = scale(x0, x1, L, W - R);
  const temps = rows.map((r) => r.temp), ahs = rows.map((r) => r.absHumid);
  const tMin = Math.floor(Math.min(...temps) - 0.3), tMax = Math.ceil(Math.max(...temps) + 0.3);
  const aMin = Math.floor(Math.min(...ahs) * 2) / 2 - 0.25, aMax = Math.ceil(Math.max(...ahs) * 2) / 2 + 0.25;
  const yT = scale(tMin, tMax, T.y + T.h, T.y), yA = scale(aMin, aMax, A.y + A.h, A.y);
  const xs = mm.map(x);
  geo = { xs, x, W, top: S.y - 22, bottom: A.y + A.h };

  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${dateLabel(day)} 온도·절대습도와 AI 판정 상태">`;
  // 상태 띠: 같은 상태가 이어진 구간마다 사각형 하나, 구간 사이 2px 틈
  s += `<text class="title" x="${L}" y="${S.y - 8}">AI 판정 상태</text>`;
  let i = 0;
  while (i < rows.length) {
    let j = i;
    while (j + 1 < rows.length && rows[j + 1].state === rows[i].state && mm[j + 1] - mm[j] <= 6) j++;
    if (rows[i].state) {
      const a = x(mm[i]), b = x(mm[j] + 5);
      s += `<rect x="${(a + 1).toFixed(1)}" y="${S.y}" width="${Math.max(1, b - a - 2).toFixed(1)}" height="${S.h}" rx="3" fill="${FILL[rows[i].state]}"/>`;
    }
    i = j + 1;
  }
  // 창문 열기/닫기 안내 시각
  let lastLabelX = -99;
  data.alerts.filter((a) => a.time.startsWith(day)).forEach((a) => {
    const ax = x(minuteOfDay(a.time) + 2.5);
    const fill = a.action === 'open' ? 'var(--ink)' : 'var(--surface)'; // 열기 = 채운 점, 닫기 = 빈 점
    s += `<circle class="alert-dot ${a.action}" cx="${ax.toFixed(1)}" cy="${S.y + S.h + 9}" r="4.5" fill="${fill}"/>`;
    if (ax - lastLabelX > 34) {
      s += `<text class="alert-label" x="${ax.toFixed(1)}" y="${S.y + S.h + 26}" text-anchor="middle">${a.action === 'open' ? '열기' : '닫기'}</text>`;
      lastLabelX = ax;
    }
  });

  // 온도
  s += `<text class="title" x="${L}" y="${T.y - 12}">온도 (℃)</text>`;
  niceTicks(tMin, tMax, 4).forEach((v) => {
    s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${yT(v)}" y2="${yT(v)}"/><text class="tick" x="${L - 8}" y="${yT(v) + 4}" text-anchor="end">${v}</text>`;
  });
  if (18 > tMin && 18 < tMax) {
    // 글자는 선과 가장 멀리 떨어진 쪽 끝(왼쪽/오른쪽)에, 선이 없는 위/아래에 둔다
    const n = Math.max(1, Math.round(rows.length * 0.15));
    const ends = [{ part: temps.slice(0, n), x: L + 4, anchor: 'start' }, { part: temps.slice(-n), x: W - R - 4, anchor: 'end' }]
      .map((e) => ({ ...e, gap: Math.min(...e.part.map((t) => Math.abs(t - 18))), above: Math.max(...e.part) < 18 }));
    const e = ends[0].gap >= ends[1].gap ? ends[0] : ends[1];
    s += `<line class="ref" x1="${L}" x2="${W - R}" y1="${yT(18)}" y2="${yT(18)}"/><text class="ref-label" x="${e.x}" y="${yT(18) + (e.above ? -6 : 14)}" text-anchor="${e.anchor}">난방 기준 18℃</text>`;
  }
  s += `<path class="series" d="${linePath(xs, temps.map(yT), rows.map((r) => r.time))}"/>`;

  // 절대습도
  s += `<text class="title" x="${L}" y="${A.y - 12}">절대습도: 공기 속 수증기 양 (g/m³)</text>`;
  niceTicks(aMin, aMax, 3).forEach((v) => {
    s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${yA(v)}" y2="${yA(v)}"/><text class="tick" x="${L - 8}" y="${yA(v) + 4}" text-anchor="end">${v}</text>`;
  });
  s += `<path class="series" d="${linePath(xs, ahs.map(yA), rows.map((r) => r.time))}"/>`;

  // 시각 눈금
  s += `<line class="base" x1="${L}" x2="${W - R}" y1="${A.y + A.h}" y2="${A.y + A.h}"/>`;
  const stepH = (x1 - x0) / 60 > 12 ? (W < 640 ? 4 : 2) : 1;
  for (let m = x0; m <= x1; m += 60 * stepH) {
    s += `<text class="tick" x="${x(m)}" y="${A.y + A.h + 20}" text-anchor="middle">${String(Math.floor(m / 60) % 24).padStart(2, '0')}시</text>`;
  }
  s += `<line class="now" id="nowLine" y1="${S.y}" y2="${A.y + A.h}"/>`;
  s += `<line class="cross" id="cross" y1="${S.y - 4}" y2="${A.y + A.h}" visibility="hidden"/>`;
  s += `<rect id="hit" x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/>`;
  s += '</svg>';
  box.innerHTML = s; // 숫자와 고정 글자만 들어간 SVG

  const svg = box.querySelector('svg');
  const idxAt = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    xs.forEach((v, k) => Math.abs(v - px) < Math.abs(xs[best] - px) && (best = k));
    return best;
  };
  svg.addEventListener('pointermove', (e) => showCross(idxAt(e.clientX)));
  svg.addEventListener('pointerleave', hideCross);
  svg.addEventListener('click', (e) => (stop(), setPos(idxAt(e.clientX))));
  moveNowLine();
}

function moveNowLine() {
  const line = document.getElementById('nowLine');
  if (!line || !geo) return;
  line.setAttribute('x1', geo.xs[pos]);
  line.setAttribute('x2', geo.xs[pos]);
}

function showCross(k) {
  const cross = document.getElementById('cross');
  if (!cross) return;
  cross.setAttribute('x1', geo.xs[k]);
  cross.setAttribute('x2', geo.xs[k]);
  cross.setAttribute('visibility', 'visible');
  const r = rows[k];
  const tip = $('tooltip');
  const row = (value, label, cls) => {
    const d = el('div', 'row');
    if (cls) d.append(el('i', `key ${cls}`));
    d.append(el('strong', null, value), el('span', null, label));
    return d;
  };
  tip.replaceChildren(
    el('div', 't', hhmm(r.time)),
    row(stateName(r.state), '상태', r.state ? CLS[r.state] : null),
    row(`${r.temp.toFixed(2)}℃`, '온도'),
    row(`${r.absHumid.toFixed(2)} g/m³`, `절대습도 (상대습도 ${r.humid}%)`),
    el('div', 'adv', r.advice.title),
  );
  tip.hidden = false;
  const panel = $('chartPanel').getBoundingClientRect();
  const svgRect = $('chart').querySelector('svg').getBoundingClientRect();
  const px = svgRect.left - panel.left + (geo.xs[k] / geo.W) * svgRect.width;
  const left = px + 14 + tip.offsetWidth > panel.width ? px - 14 - tip.offsetWidth : px + 14;
  tip.style.left = `${left}px`;
  tip.style.top = `${svgRect.top - panel.top + 60}px`;
}
function hideCross() {
  document.getElementById('cross')?.setAttribute('visibility', 'hidden');
  $('tooltip').hidden = true;
}
// 키보드: 그래프에 초점을 두고 ←/→
$('chart').addEventListener('keydown', (e) => {
  if (!rows.length || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  stop();
  setPos(pos + (e.key === 'ArrowRight' ? 1 : -1));
  showCross(pos);
});
$('chart').addEventListener('blur', hideCross);
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => rows.length && renderChart(), 150);
});

// 표 보기 (그래프를 못 보는 사람도 모든 값을 읽을 수 있게)
function renderTable() {
  const t = $('dataTable');
  const head = el('tr');
  ['시각', '온도(℃)', '습도(%)', '절대습도(g/m³)', 'AI 상태', '안내'].forEach((h) => head.append(el('th', null, h)));
  const body = rows.map((r) => {
    const tr = el('tr');
    [hhmm(r.time), r.temp.toFixed(2), r.humid, r.absHumid.toFixed(2), stateName(r.state), r.advice.title].forEach((v) => tr.append(el('td', null, v)));
    return tr;
  });
  const thead = el('thead'), tbody = el('tbody');
  thead.append(head);
  tbody.append(...body);
  t.replaceChildren(thead, tbody);
}

// ───────── F-04 판정 피드백 ─────────
async function sendFeedback(payload) {
  const res = await fetch('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: data.sessionId, ...payload }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `저장하지 못했어요 (${res.status}).`);
}

function renderSegments() {
  const list = $('segments');
  // 15분 넘게 이어진, '안정'이 아닌 구간만 묻는다 (짧게 깜빡인 구간은 뺀다)
  const segs = data.segments.filter((g) => g.start.startsWith(day) && g.state !== 'stable' && g.count >= 3);
  if (!segs.length) {
    list.replaceChildren(el('li', 'empty', '이날은 물어볼 만한 구간(15분 넘게 이어진 변화)이 없어요.'));
    return;
  }
  list.replaceChildren(
    ...segs.map((g) => {
      const li = el('li', 'seg');
      const name = el('div', 'seg-name');
      const jump = el('button', 'seg-jump', `${hhmm(g.start)}–${hhmm(g.end)}`);
      jump.type = 'button';
      jump.title = '칠판을 이 구간으로';
      jump.addEventListener('click', () => (stop(), setPos(rows.findIndex((r) => r.time === g.start))));
      const text = el('div');
      text.append(jump, el('small', null, `${stateName(g.state)} · ${mins(g.minutes)}`));
      name.append(el('i', `key ${CLS[g.state]}`), text);

      let verdict = null;
      const vbox = el('div', 'verdict');
      const up = el('button', null, '👍 맞아요'), down = el('button', null, '👎 아니에요');
      [up, down].forEach((b, k) => {
        b.type = 'button';
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', () => {
          verdict = verdict === (k ? 'down' : 'up') ? null : k ? 'down' : 'up';
          up.setAttribute('aria-pressed', String(verdict === 'up'));
          down.setAttribute('aria-pressed', String(verdict === 'down'));
        });
      });
      vbox.append(up, down);

      const note = el('input');
      note.maxLength = 300;
      note.placeholder = '메모 (예: 이때 창문 열었어요)';
      note.setAttribute('aria-label', `${hhmm(g.start)} 구간 메모`);
      const save = el('button', 'btn', '저장');
      save.type = 'button';
      const msg = el('p', 'state-msg');
      msg.setAttribute('role', 'status');
      save.addEventListener('click', async () => {
        if (!verdict && !note.value.trim()) return (msg.textContent = '👍/👎를 고르거나 메모를 써 주세요.');
        save.disabled = true;
        try {
          await sendFeedback({ kind: 'segment', segmentStart: g.start, segmentEnd: g.end, state: g.state, verdict, note: note.value });
          msg.textContent = '저장했어요. 고마워요!';
          save.textContent = '저장됨';
        } catch (e) {
          msg.textContent = e.message;
          save.disabled = false;
        }
      });
      li.append(name, vbox, note, save, msg);
      return li;
    }),
  );
}

$('overallForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const note = $('overallNote').value.trim();
  if (!note) return ($('overallMsg').textContent = '의견을 한 줄 써 주세요.');
  try {
    await sendFeedback({ kind: 'overall', note });
    $('overallMsg').textContent = '의견을 보냈어요. 고마워요!';
    $('overallNote').value = '';
  } catch (err) {
    $('overallMsg').textContent = err.message;
  }
});

// ───────── F-06 이 기기에서 누른 환기 기록 (첫 화면이 localStorage에 남긴 것) ─────────
function renderEvents() {
  let events = [];
  try { events = JSON.parse(localStorage.getItem('hwangi.events') || '[]'); } catch { events = []; }
  const t = $('eventTable');
  const NAME = { window_open: '창문 열었어요', window_close: '창문 닫았어요', heater_on: '히터 켰어요' };
  const head = el('tr');
  ['시각', '누른 것', '안내한 시간', '실제로 연 시간', '그때 AI 상태'].forEach((h) => head.append(el('th', null, h)));
  const rowsEl = events.slice().reverse().map((e) => {
    const tr = el('tr');
    [e.at, NAME[e.event] || e.event, e.plannedMin != null ? `${e.plannedMin}분` : '–', e.actualMin != null ? `${e.actualMin}분` : '–', e.stateKo || '–'].forEach((v) => tr.append(el('td', null, v)));
    return tr;
  });
  const thead = el('thead'), tbody = el('tbody');
  thead.append(head);
  if (rowsEl.length) tbody.append(...rowsEl);
  else { const tr = el('tr'); const td = el('td', 'empty', '아직 누른 기록이 없어요.'); td.colSpan = 5; tr.append(td); tbody.append(tr); }
  t.replaceChildren(thead, tbody);
}
renderEvents();
