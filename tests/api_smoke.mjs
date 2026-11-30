// 시험 T-03~T-06: 서버 함수가 요청을 제대로 받고, 잘못된 요청은 막는가?
// 실행: (다른 창에서 node dev-server.mjs 를 켠 뒤)  node tests/api_smoke.mjs [주소]
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:3000';
const csv = fs.readFileSync(new URL('../data/ds_squad08_sungheun_dataset.csv', import.meta.url), 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/);
const head = csv[0].split(',');
const start = Date.UTC(2026, 10, 18, 16, 0, 0); // DS 측정 시작 2026-11-18 16:00
const fmt = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const rows = csv.slice(1).map((l) => {
  const c = l.split(',');
  return { time: fmt(start + Math.round(+c[head.indexOf('Time (seconds)')]) * 1000), temp: +c[head.indexOf('temp_C')], humid: +c[head.indexOf('humid_pct')] };
});
const post = async (path, body) => {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const check = (name, ok, extra = '') => { console.log(`${ok ? '✅' : '❌'} ${name} ${extra}`); if (!ok) process.exitCode = 1; };

const t = performance.now();
const a = await post('/api/classify', { fileName: 'ds_squad08_sungheun_dataset.csv', rows });
const ms = Math.round(performance.now() - t);
check('T-03 정상 요청 → 200, 592줄 판정', a.status === 200 && a.json.results.length === 592, `(${ms} ms, 판정 ${a.json?.results.filter((r) => r.state).length}줄, 알림 ${a.json?.alerts.length}번)`);
const counts = {};
a.json.results.forEach((r) => r.state && (counts[r.state] = (counts[r.state] || 0) + 1));
console.log('   상태 개수:', counts, '| 날짜:', a.json.days.map((d) => `${d.date} 열기 안내 ${d.openAlerts.join(', ') || '없음'}`).join(' / '));
check('T-04 빈 요청 → 400', (await post('/api/classify', { rows: [] })).status === 400);
check('T-04 이상한 온도 → 400', (await post('/api/classify', { rows: [{ time: '2026-11-19 09:00', temp: 999, humid: 40 }] })).status === 400);
check('T-05 GET 요청 → 405', (await fetch(BASE + '/api/classify')).status === 405);
const fb = await post('/api/feedback', { kind: 'segment', segmentStart: '2026-11-19 09:45', segmentEnd: '2026-11-19 10:10', state: 'falling', verdict: 'up', note: '이때 창문 열었음' });
check('T-06 피드백 저장 요청', [201, 503].includes(fb.status), `(${fb.status} ${fb.json?.error || 'ok'})`);
check('T-06 잘못된 피드백 → 400', (await post('/api/feedback', { kind: 'hack', verdict: 'up' })).status === 400);

// T-13 v2: 지금 열까? 판단·바깥 날씨
const d1 = await post('/api/decide', { people: 'many', lastVentAt: '2026-11-30 08:00', now: '2026-11-30 09:00' });
check('T-13 /api/decide 사람 수만으로 판단 → 200', d1.status === 200 && !!d1.json?.decision?.title, `("${d1.json?.decision?.title}")`);
check('T-13 /api/decide 잘못된 기록 → 400', (await post('/api/decide', { rows: [{ time: 'x', temp: 1, humid: 1 }] })).status === 400);
const o = await fetch(BASE + '/api/outside');
check('T-13 /api/outside 응답', [200, 502].includes(o.status), `(${o.status})`);

// T-15 F-07 교실 상황: 정해 둔 이름만 받고, AI 변환은 키가 없거나 실패하면 503(버튼으로 안내)
const d2 = await post('/api/decide', { people: 'few', lastVentAt: '2026-11-30 08:50', now: '2026-11-30 09:00', situations: ['stuffy_sleepy'] });
check('T-15 /api/decide 상황 "답답·졸림" → 열기', d2.status === 200 && d2.json?.decision?.action === 'open', `("${d2.json?.decision?.title}")`);
check('T-15 /api/decide 모르는 상황 → 400', (await post('/api/decide', { people: 'few', situations: ['hack'] })).status === 400);
check('T-15 /api/situation 빈 문장 → 400', (await post('/api/situation', { text: '' })).status === 400);
const s1 = await post('/api/situation', { text: '애들이 다 졸고 있어요' });
check('T-15 /api/situation 응답 (키 있으면 200, 없으면 503)', s1.status === 200 || (s1.status === 503 && /버튼/.test(s1.json?.error)), `(${s1.status} ${JSON.stringify(s1.json)})`);
const ev = await post('/api/feedback', { kind: 'event', event: 'situation_stuffy_sleepy', at: '2026-11-30 09:00', source: 'button' });
check('T-15 상황 사건 저장 요청', [201, 503].includes(ev.status), `(${ev.status} ${ev.json?.error || 'ok'})`);
check('T-15 모르는 사건 이름 → 400', (await post('/api/feedback', { kind: 'event', event: 'situation_hack', at: '2026-11-30 09:00' })).status === 400);
