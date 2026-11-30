// 시험 T-07~T-12, T-14(F-07 교실 상황): '지금 열까?' 판단이 상황마다 맞게 나오는가 (인터넷 없이, 가짜 날씨로)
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

const stale = slice('19 07:15:00', '19 09:15:00'); // 실시간 모드처럼 최근 2시간 치를 보낸다 // 11/19 09:15 = 데워지는 중 10분째 (기록 화면 '열기' 안내 시각)
check('T-07 센서: 공기 탁해짐 + 바깥 좋음', decide({ rows: stale, outside: sky(), now: '2026-11-19 09:15' }), 'open');
check('T-08 센서: 공기 탁해짐 + 미세먼지 나쁨', decide({ rows: stale, outside: sky({ pm25: 52 }), now: '2026-11-19 09:15' }), 'closed');
check('T-08 센서: 공기 탁해짐 + 비 오는 중', decide({ rows: stale, outside: sky({ precip: 1.2 }), now: '2026-11-19 09:15' }), 'short');
check('T-09 센서: 안정 (11/19 08:45)', decide({ rows: slice('19 06:45:00', '19 08:45:00'), outside: sky(), now: '2026-11-19 08:45' }), 'keep');
check('T-10 센서: 환기 15분 넘음 (11/19 10:00) → 닫기', decide({ rows: slice('19 08:00:00', '19 10:00:00'), outside: sky(), now: '2026-11-19 10:00' }), 'close');
check('T-11 센서 1분 간격(micro:bit처럼)도 같은 판단', decide({ rows: slice('19 07:15:00', '19 09:15:00', true), outside: sky(), now: '2026-11-19 09:15' }), 'open');
check('T-12 센서 준비 중 → 사람 많음·환기 30분 전', decide({ rows: slice('19 09:05:00', '19 09:15:00'), people: 'many', lastVentAt: '2026-11-19 08:45', now: '2026-11-19 09:15', outside: sky() }), 'open');
check('T-12 센서 없음 → 사람 적음·환기 30분 전', decide({ people: 'few', lastVentAt: '2026-11-19 08:45', now: '2026-11-19 09:15', outside: sky() }), 'keep');
check('T-12 Earth-2 예보에 비 → 이유에 표시', decide({ people: 'some', now: '2026-11-19 09:15', outside: sky(), earth2: { points: [{ time: '2026-11-19T09:00+09:00', t2m: 5, tp6h: 0 }, { time: '2026-11-19T15:00+09:00', t2m: 4, tp6h: 2.4 }] } }), 'open');

// T-14 F-07 사람이 알려 준 교실 상황 — 센서가 '안정'(11/19 08:45, 그대로 두라는 때)이어도 상황을 따르는가
const calm = slice('19 06:45:00', '19 08:45:00');
const at = '2026-11-19 08:45';
const has = (out, who, word) => out.decision?.reasons.some((r) => r.who === who && r.text.includes(word));
// 확인할 것이 행동(action) 말고도 있을 때: 조건이 틀리면 실패로 센다
const extra = (name, ok) => { if (!ok) { fails++; console.log(`❌ ${name}`); } };
let o;
o = decide({ rows: calm, outside: sky(), now: at, situations: ['purifier_red'] });
check('T-14 공기청정기 빨강 + 바깥 좋음 → 연다', o, 'open');
extra('   이유에 [사람이 알려 줌] 줄', has(o, '사람이 알려 줌', '공기청정기'));
o = decide({ rows: calm, outside: sky({ pm25: 52 }), now: at, situations: ['purifier_red'] });
check('T-14 공기청정기 빨강 + 바깥 미세먼지 나쁨 → 닫고 공기청정기 세게', o, 'closed');
extra('   제목에 "공기청정기를 세게"', o.decision.title.includes('공기청정기를 세게'));
check('T-14 더러움·냄새 → 탁해지는 중으로 보고 연다', decide({ rows: calm, outside: sky(), now: at, situations: ['dirty_smell'] }), 'open');
check('T-14 답답·졸림 (센서 없음, 사람 적음·방금 환기) → 연다', decide({ people: 'few', lastVentAt: '2026-11-19 08:40', now: at, outside: sky(), situations: ['stuffy_sleepy'] }), 'open');
o = decide({ rows: stale, outside: sky(), now: '2026-11-19 09:15', situations: ['heater_broken'] });
check('T-14 공기 탁해짐 + 히터 안 됨 → 3분만', o, 'open');
extra('   열 시간 3분', o.decision.minutes === 3);
extra('   "선생님께 알려 주세요"', has(o, '알려 주세요', '선생님께'));
o = decide({ rows: calm, outside: sky(), now: at, situations: ['too_cold'] });
check('T-14 안정 + 너무 추움 → 그대로 두고 선생님께 알림', o, 'keep');
extra('   "선생님께 알려 주세요"', has(o, '알려 주세요', '선생님께'));
o = decide({ rows: calm, outside: sky(), now: at, situations: ['stuffy_sleepy', 'too_cold'] });
check('T-14 답답·졸림 + 너무 추움 → 3분만 연다', o, 'open');
extra('   열 시간 3분', o.decision.minutes === 3);
check('T-14 모르는 상황 이름은 무시', decide({ rows: calm, outside: sky(), now: at, situations: ['hack'] }), 'keep');
console.log(fails ? `❌ ${fails}개 실패` : '✅ 모두 통과');
process.exit(fails ? 1 : 0);
