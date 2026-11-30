// 몇 분 열까? — 교실이 식는 빠르기 k 맞추기 (tools/fit_cooling.py와 같은 계산을 Node.js로)
// 학교 컴퓨터에서 pandas가 '애플리케이션 제어 정책'에 막혀 같은 단계를 그대로 옮겼다. 추가 설치 없이 실행된다.
//
// 1) DS 기록에서 '온도와 절대습도가 함께 떨어진' 구간 = 창문 환기로 본다
//    (겨울 바깥 공기는 건조해서, 창문을 열면 절대습도도 같이 떨어진다. 히터만 꺼지면 습도는 거의 그대로)
// 2) 그 시각 학교의 실제 바깥 기온을 Open-Meteo 과거 기록(archive)에서 받는다
// 3) 1분에 떨어진 온도 = k × (교실 온도 − 바깥 온도)  →  최소제곱으로 k 하나를 맞춘다
// 4) api/_lib/cooling.json 에 k와 계산 근거(구간별 표)를 적는다
//
// 실행:  node tools/fit_cooling.mjs            (인터넷 필요)
// 시험:  node tools/fit_cooling.mjs --dry-run  (cooling.json은 바꾸지 않음)
import fs from 'node:fs';

const ROOT = new URL('..', import.meta.url);
const CSV = new URL('data/ds_squad08_sungheun_dataset.csv', ROOT);
const OUT = new URL('api/_lib/cooling.json', ROOT);
const START = Date.UTC(2026, 10, 18, 16, 0, 0); // DS 측정 시작 2026-11-18 16:00:00 (한국 시각 그대로, 시간대 변환 없음)
const LAT = +(process.env.SCHOOL_LAT || 36.5765), LON = +(process.env.SCHOOL_LON || 128.244);
const DROP = -0.15; // 5분에 온도와 절대습도가 모두 이만큼 넘게 떨어지면 환기로 본다
const dryRun = process.argv.includes('--dry-run');

const fmt = (ms, from = 0, to = 16) => new Date(ms).toISOString().replace('T', ' ').slice(from, to); // 시각 → 글자

// ── 1) 교실 기록: 시각, 온도, 절대습도, 바로 앞 줄과의 차이 ──
const lines = fs.readFileSync(CSV, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/);
const head = lines[0].split(',');
const df = lines.slice(1).map((l) => {
  const c = l.split(',');
  const T = +c[head.indexOf('temp_C')], RH = +c[head.indexOf('humid_pct')];
  return {
    t: START + Math.round(+c[head.indexOf('Time (seconds)')]) * 1000,
    temp: T,
    ah: (6.112 * Math.exp((17.67 * T) / (T + 243.5)) * RH * 2.1674) / (273.15 + T), // 절대습도 g/m³
  };
});
df.forEach((r, i) => {
  r.dT = i ? r.temp - df[i - 1].temp : NaN; //  5분 동안 온도 변화
  r.dAH = i ? r.ah - df[i - 1].ah : NaN; //     5분 동안 절대습도 변화
});

// ── 환기 구간 찾기: 조건에 맞는 줄이 연달아 이어진 묶음 하나 = 환기 한 번 ──
const events = [];
let group = null;
df.forEach((r, i) => {
  if (r.dT < DROP && r.dAH < DROP) {
    if (group && group.last === i - 1) group.last = i;
    else events.push((group = { first: i, last: i }));
  }
});
const rows = events.map(({ first, last }) => {
  const a = df[first - 1], b = df[last]; // 떨어지기 바로 전 줄 ~ 마지막으로 떨어진 줄
  return { start: a.t, end: b.t, minutes: (b.t - a.t) / 60000, tin_start: a.temp, tin_end: b.temp, tin_mean: (a.temp + b.temp) / 2 };
});

// ── 2) 바깥 기온 (1시간 간격) → 원하는 시각의 값을 앞뒤 시간 사이로 이어서 구한다 ──
const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${LAT}&longitude=${LON}&start_date=2026-11-18&end_date=2026-11-20&hourly=temperature_2m&timezone=Asia%2FSeoul`;
const j = await (await fetch(url, { signal: AbortSignal.timeout(30000) })).json();
const hours = j.hourly.time.map((t, i) => ({ t: Date.parse(t + ':00Z'), temp: j.hourly.temperature_2m[i] }));
function outdoorAt(ms) {
  const m = Math.floor(ms / 60000) * 60000; // pandas asof처럼: 그 분(分)으로 내림
  const i = hours.findIndex((h) => h.t > m) - 1; // m 바로 앞의 정시
  const h0 = hours[i], h1 = hours[i + 1];
  return h0.temp + ((h1.temp - h0.temp) * (m - h0.t)) / (h1.t - h0.t); // 두 정시 사이를 직선으로
}

// ── 3) k 맞추기: 실제 하강 ≈ k × (교실−바깥) × 분  (원점을 지나는 직선의 최소제곱) ──
rows.forEach((r) => {
  r.tout = outdoorAt(r.start + (r.end - r.start) / 2); // 구간 가운데 시각의 바깥 기온
  r.x = (r.tin_mean - r.tout) * r.minutes; //            (교실−바깥) × 분
  r.drop = r.tin_end - r.tin_start; //                   실제로 떨어진 온도 (음수)
});
const k = rows.reduce((s, r) => s + r.x * -r.drop, 0) / rows.reduce((s, r) => s + r.x * r.x, 0);

console.log(`환기 구간 ${rows.length}개, 바깥 기온 출처: Open-Meteo archive`);
console.log('시각               분  교실           바깥   실제 하강  식으로 계산');
rows.forEach((r) => {
  console.log(`${fmt(r.start, 5)}~${fmt(r.end, 11)} ${r.minutes.toFixed(0).padStart(3)}  ${r.tin_start.toFixed(2)}→${r.tin_end.toFixed(2)}  ${r.tout.toFixed(1).padStart(5)}  ${r.drop.toFixed(2).padStart(8)}  ${(-k * r.x).toFixed(2).padStart(9)}`);
});
console.log(`k = ${k.toFixed(5)} (1분에 (교실−바깥)의 ${(k * 100).toFixed(2)}%만큼 식는다)`);
console.log(`예: 교실 20℃, 바깥 2℃면 1분에 ${(k * 18).toFixed(2)}℃ → 10분이면 ${(k * 180).toFixed(1)}℃`);

// ── 4) 저장 ──
if (dryRun) {
  console.log('--dry-run: cooling.json은 바꾸지 않음');
} else {
  const r2 = (v, n) => +v.toFixed(n);
  fs.writeFileSync(OUT, JSON.stringify({
    k_vent: r2(k, 6),
    note: '1분에 떨어지는 온도 = k × (교실 온도 − 바깥 온도). DS 3일 기록의 환기 구간으로 맞춘 어림값',
    fitted_at: new Date().toISOString().slice(0, 10),
    outdoor_source: 'Open-Meteo Historical Weather API (CC BY 4.0)',
    events: rows.map((r) => ({
      start: fmt(r.start), end: fmt(r.end, 11), minutes: r.minutes,
      tin_start: r2(r.tin_start, 2), tin_end: r2(r.tin_end, 2), tout: r2(r.tout, 1), drop: r2(r.drop, 2), model_drop: r2(-k * r.x, 2),
    })),
  }, null, 1) + '\n');
  console.log('저장: api/_lib/cooling.json');
}
