// 시험 T-03~T-08: 서버 함수가 요청을 제대로 받고, 잘못된 요청은 막는가?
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

// T-07 F-06 사건 기록: kind 'event'는 종류·시각만 맞으면 저장, 틀리면 400
const ev = await post('/api/feedback', { kind: 'event', eventType: 'window_open', eventTime: '2026-11-19 09:30', note: '시험' });
check('T-07 사건 저장 요청', [201, 503].includes(ev.status), `(${ev.status} ${ev.json?.error || 'ok'})`);
check('T-07 없는 사건 종류 → 400', (await post('/api/feedback', { kind: 'event', eventType: 'door_open', eventTime: '2026-11-19 09:30' })).status === 400);
check('T-07 사건 시각 없음 → 400', (await post('/api/feedback', { kind: 'event', eventType: 'heater_on' })).status === 400);

// T-08 F-05 실시간 판정: 최근 2시간(24칸)만 보내도 마지막 줄이 판정되고, live 요청은 sessions에 쌓지 않는다
const i0925 = rows.findIndex((r) => r.time.startsWith('2026-11-19 09:25'));
const lv = await post('/api/classify', { fileName: '시연 입력', rows: rows.slice(i0925 - 23, i0925 + 1), live: true });
const lastRow = lv.json?.results.at(-1);
check('T-08 실시간 24칸 → 마지막 줄 "창문을 여세요"', lv.status === 200 && lastRow?.advice.action === 'open', `(${lastRow?.time} ${lastRow?.state} ${lastRow?.advice.title})`);
check('T-08 live 요청은 sessionId 없음', lv.json?.sessionId === null);
