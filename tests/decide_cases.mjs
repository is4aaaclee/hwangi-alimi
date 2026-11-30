// 시험 T-06~T-10: '지금 열까 말까' 추천이 상황마다 맞게 나오는가 (인터넷 없이, 가짜 날씨로)
// 실행: node tests/decide_cases.mjs
import fs from 'node:fs';
import { decide } from '../api/_lib/decide.js';

const csv = fs.readFileSync(new URL('../data/ds_squad08_sungheun_dataset.csv', import.meta.url), 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/);
const h = csv[0].split(',');
const start = Date.UTC(2026, 10, 18, 16, 0, 0);
const fmt = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
const ds = csv.slice(1).map((l) => {
  const c = l.split(',');
  return { ms: start + Math.round(+c[h.indexOf('Time (seconds)')]) * 1000, temp: +c[h.indexOf('temp_C')], humid: +c[h.indexOf('humid_pct')] };
});
// DS 기록에서 [from, to] 구간을 꺼낸다. perMinute=true면 1분 간격으로 이어 붙여 micro:bit처럼 만든다
function slice(from, to, perMinute = false) {
  const a = Date.UTC(2026, 10, +from.slice(0, 2), +from.slice(3, 5), +from.slice(6, 8));
  const b = Date.UTC(2026, 10, +to.slice(0, 2), +to.slice(3, 5), +to.slice(6, 8));
  const part = ds.filter((r) => r.ms >= a - 60000 && r.ms <= b + 60000);
  if (!perMinute) return part.map((r) => ({ time: fmt(r.ms), temp: r.temp, humid: r.humid }));
  const out = [];
  for (let i = 0; i < part.length - 1; i++) {
    for (let m = 0; m < 5; m++) {
      const f = m / 5;
      out.push({ time: fmt(part[i].ms + m * 60000), temp: +(part[i].temp + f * (part[i + 1].temp - part[i].temp)).toFixed(2), humid: +(part[i].humid + f * (part[i + 1].humid - part[i].humid)).toFixed(1) });
    }
  }
  const last = part[part.length - 1];
  out.push({ time: fmt(last.ms), temp: last.temp, humid: last.humid });
  return out;
}
const sky = (o = {}) => ({
  now: { time: '2026-11-19T09:15', temp: o.temp ?? 5, precip: o.precip ?? 0, rh: 60 },
  air: { pm25: o.pm25 ?? 12, pm10: o.pm10 ?? 25 },
  next: [], ai: { name: 'ECMWF AIFS (AI 날씨 모델)', points: o.aiPoints ?? [{ time: '2026-11-19T09:00', temp: 5, precip: 0 }, { time: '2026-11-19T10:00', temp: 6, precip: 0 }] },
});
let fails = 0;
const check = (name, out, want) => {
  const got = out.decision?.action;
  const ok = got === want;
  if (!ok) fails++;
  console.log(`${ok ? '✅' : '❌'} ${name} → ${got} "${out.decision?.title}"${ok ? '' : ` (기대: ${want})`}`);
  out.decision?.reasons.forEach((r) => console.log(`      [${r.who}] ${r.text}`));
};

// 센서 기록 (DS 11/19): 09:15 = '데워지는 중'이 오래 이어짐(탁해지는 중), 08:45 = 안정
const stale = slice('19 07:15:00', '19 09:15:00');
const calm = slice('19 06:45:00', '19 08:45:00');

// T-06 열 이유가 없으면 그대로
check('T-06 사람 적음 → 그대로', decide({ people: 'few', outside: sky() }), 'keep');
check('T-06 사람 보통 → 그대로', decide({ people: 'some', outside: sky() }), 'keep');
check('T-06 아무것도 안 고름 → 사람 수를 골라 주세요', decide({ outside: sky() }), 'wait');
// T-07 열어야 함 = 사람 많음 / 답답·냄새·공기청정기 빨강 / 센서 '탁해지는 중'
check('T-07 사람 많음 → 지금 여세요', decide({ people: 'many', outside: sky() }), 'open');
check('T-07 사람 적음 + 답답 → 지금 여세요', decide({ people: 'few', feelings: ['stuffy'], outside: sky() }), 'open');
check('T-07 냄새 → 지금 여세요', decide({ people: 'some', feelings: ['smell'], outside: sky() }), 'open');
check('T-07 공기청정기 빨강 → 지금 여세요', decide({ people: 'few', feelings: ['purifier_red'], outside: sky() }), 'open');
check('T-07 센서: 탁해지는 중 (사람 적음이어도)', decide({ people: 'few', rows: stale, outside: sky() }), 'open');
check('T-07 센서 1분 간격(micro:bit처럼)도 같은 판단', decide({ people: 'few', rows: slice('19 07:15:00', '19 09:15:00', true), outside: sky() }), 'open');
check('T-07 센서: 안정 + 사람 적음 → 그대로', decide({ people: 'few', rows: calm, outside: sky() }), 'keep');
// T-08 바깥이 나쁘면
check('T-08 열어야 함 + 미세먼지 나쁨 → 닫아 두세요', decide({ people: 'many', outside: sky({ pm25: 52 }) }), 'closed');
check('T-08 열어야 함 + 비 오는 중 → 짧게 3분만', decide({ people: 'many', outside: sky({ precip: 1.2 }) }), 'short');
check('T-08 열 이유 없음 + 미세먼지 나쁨 → 그대로', decide({ people: 'few', outside: sky({ pm25: 52 }) }), 'keep');
// T-09 추워요·히터 안 됨 → 열더라도 짧게
check('T-09 답답 + 추워요 → 짧게 3분만', decide({ people: 'some', feelings: ['stuffy', 'cold'], outside: sky() }), 'short');
check('T-09 사람 많음 + 히터 안 됨 → 짧게 3분만', decide({ people: 'many', feelings: ['heater_broken'], outside: sky() }), 'short');
check('T-09 추워요만 → 그대로 (열 이유 없음)', decide({ people: 'few', feelings: ['cold'], outside: sky() }), 'keep');
// T-10 이유 줄: [교실 안] [바깥] [AI 예보], 그리고 '몇 분'은 말하지 않는다
const r = decide({ people: 'many', feelings: ['stuffy'], outside: sky({ aiPoints: [{ time: '2026-11-19T09:00', temp: 5, precip: 0 }, { time: '2026-11-19T10:00', temp: 5, precip: 1.1 }] }) });
const whos = r.decision.reasons.map((x) => x.who).join(',');
const ok10 = whos === '교실 안,바깥,AI 예보' && /10:00쯤 비/.test(r.decision.reasons[2].text) && !/\d+분/.test(r.decision.title);
if (!ok10) fails++;
console.log(`${ok10 ? '✅' : '❌'} T-10 이유 3줄(${whos}), AI 예보 비 소식, 제목에 '몇 분' 없음 → "${r.decision.title}"`);
console.log(fails ? `❌ ${fails}개 실패` : '✅ 모두 통과');
process.exit(fails ? 1 : 0);
