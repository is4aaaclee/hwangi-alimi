// 기록 한 묶음을 받아: 검사 → 특징 계산 → AI 판정 → 안내 규칙 → 하루 리포트
import { createRequire } from 'node:module';
import { computeFeatures, absHumidity, LOOKBACK_MIN } from './features.js';
import { predict } from './forest.js';
import { adviceFor, STATE_INFO, RULES } from './rules.js';

const require = createRequire(import.meta.url);
export const model = require('./model.json'); // HAIP 모델 (tools/export_model.py로 만듦)

export const MAX_ROWS = 5000; // 5분 간격으로 약 17일
const TIME_RE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;

// "2026-11-19 09:55:02" → 비교용 분(minute). 시간대 변환 없이 적힌 시각 그대로 쓴다
function toMinutes(time) {
  const m = TIME_RE.exec(time);
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '0'] = m;
  return Date.UTC(+y, +mo - 1, +d, +h, +mi, +s) / 60000;
}

export function validateRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return '기록(rows)이 비어 있어요.';
  if (rows.length > MAX_ROWS) return `기록은 ${MAX_ROWS}줄까지만 받아요.`;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || typeof r.time !== 'string' || toMinutes(r.time) === null) return `${i + 1}번째 줄의 시각 형식이 맞지 않아요 (예: 2026-11-19 09:55).`;
    if (!Number.isFinite(r.temp) || r.temp < -20 || r.temp > 60) return `${i + 1}번째 줄의 온도 값이 이상해요.`;
    if (!Number.isFinite(r.humid) || r.humid < 0 || r.humid > 100) return `${i + 1}번째 줄의 습도 값이 이상해요.`;
  }
  return null;
}

export function analyze(rawRows) {
  const rows = rawRows
    .map((r) => ({ time: r.time.replace('T', ' ').slice(0, 16), temp: r.temp, humid: r.humid, minutes: toMinutes(r.time) }))
    .sort((a, b) => a.minutes - b.minutes);

  const feats = computeFeatures(rows);
  const warnings = [];
  // 기록 간격(분): 5분 기록이면 5, micro:bit 1분 기록이면 1 — 구간 길이 계산에 쓴다
  const gapsAll = rows.slice(1).map((r, i) => r.minutes - rows[i].minutes).sort((a, b) => a - b);
  const STEP_MIN = Math.max(1, Math.round(gapsAll[Math.floor(gapsAll.length / 2)] || 5));
  const gaps = feats.filter((f, i) => f === null && rows[i].minutes - rows[0].minutes >= LOOKBACK_MIN).length;
  if (gaps > 0) warnings.push(`기록이 끊긴 곳이 있어 ${gaps}줄은 판정하지 못했어요.`);

  // 1) 줄마다 AI 판정 + 안내
  let prevState = null, runStart = 0;
  const results = rows.map((r, i) => {
    const f = feats[i];
    const out = f ? predict(model, f) : null;
    const state = out ? out.state : null;
    if (state !== prevState || state === null) runStart = r.minutes; // 상태가 바뀌면 새로 센다
    prevState = state;
    const runMin = Math.round(r.minutes - runStart);
    return {
      time: r.time,
      temp: r.temp,
      humid: r.humid,
      absHumid: +absHumidity(r.temp, r.humid).toFixed(2),
      state,
      confidence: out ? +out.confidence.toFixed(3) : null,
      features: f && Object.fromEntries(Object.entries(f).map(([k, v]) => [k, +v.toFixed(3)])),
      runMin,
      advice: adviceFor(state, runMin, r.temp),
    };
  });

  // 2) 같은 상태가 이어진 구간
  const segments = [];
  results.forEach((r) => {
    const last = segments[segments.length - 1];
    if (last && last.state === r.state) {
      last.end = r.time;
      last.count++;
    } else segments.push({ state: r.state, start: r.time, end: r.time, count: 1 });
  });
  segments.forEach((s) => (s.minutes = s.count * STEP_MIN));

  // 3) 알림: 안내가 '여세요/닫으세요'로 바뀌는 순간
  const alerts = [];
  results.forEach((r, i) => {
    const before = i > 0 ? results[i - 1].advice.action : null;
    if ((r.advice.action === 'open' || r.advice.action === 'close') && r.advice.action !== before) {
      alerts.push({ time: r.time, action: r.advice.action, title: r.advice.title });
    }
  });

  return { results, segments: segments.filter((s) => s.state !== null), alerts, days: dailyReports(results, segments, alerts, STEP_MIN), warnings, stepMin: STEP_MIN };
}

function dailyReports(results, segments, alerts, STEP_MIN) {
  const byDate = {};
  results.forEach((r) => (byDate[r.time.slice(0, 10)] ??= []).push(r));
  return Object.entries(byDate).map(([date, rs]) => {
    const temps = rs.map((r) => r.temp);
    const stateMinutes = Object.fromEntries(Object.keys(STATE_INFO).map((s) => [s, 0]));
    rs.forEach((r) => r.state && (stateMinutes[r.state] += STEP_MIN));
    const daySegs = segments.filter((s) => s.start.startsWith(date) && s.state !== null);
    const warming = daySegs.filter((s) => s.state === 'gentle rise').sort((a, b) => b.minutes - a.minutes)[0] ?? null;
    return {
      date,
      from: rs[0].time.slice(11),
      to: rs[rs.length - 1].time.slice(11),
      rows: rs.length,
      temp: { min: Math.min(...temps), max: Math.max(...temps), mean: +(temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1) },
      stateMinutes,
      openAlerts: alerts.filter((a) => a.action === 'open' && a.time.startsWith(date)).map((a) => a.time.slice(11)),
      closeAlerts: alerts.filter((a) => a.action === 'close' && a.time.startsWith(date)).map((a) => a.time.slice(11)),
      ventilations: daySegs.filter((s) => s.state === 'falling').length,
      longestWarming: warming && { start: warming.start.slice(11), end: warming.end.slice(11), minutes: warming.minutes },
      // 학교보건법 시행규칙: 실내온도 18~28℃, 비교습도 30~80%
      outOfRangeMinutes: rs.filter((r) => r.temp < 18 || r.temp > 28 || r.humid < 30 || r.humid > 80).length * STEP_MIN,
    };
  });
}

export function modelInfo() {
  return { name: model.name, source: model.source, trainedOn: model.trained_on, features: model.features, trees: model.trees.length, rules: RULES };
}
export { STATE_INFO };
