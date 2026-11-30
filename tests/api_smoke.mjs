// 시험 T-03~T-05: 서버 함수가 요청을 제대로 받고, 잘못된 요청은 막는가?
// 실행: (다른 창에서 node dev-server.mjs 를 켠 뒤)  node tests/api_smoke.mjs [주소]
const BASE = process.argv[2] || 'http://localhost:3000';
const post = async (path, body) => {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const check = (name, ok, extra = '') => { console.log(`${ok ? '✅' : '❌'} ${name} ${extra}`); if (!ok) process.exitCode = 1; };

// T-03 바깥 날씨: Open-Meteo가 응답하면 200, 바깥 서비스가 실패하면 502
const o = await fetch(BASE + '/api/outside');
const oj = await o.json().catch(() => null);
check('T-03 /api/outside 응답', [200, 502].includes(o.status), `(${o.status}, AI 예보 ${oj?.ai ? `${oj.ai.model} ${oj.ai.points.length}칸` : '없음'})`);

// T-04 추천: 정상 요청 → 200 + 추천 문장
const d1 = await post('/api/decide', { people: 'many', feelings: ['stuffy'], outside: oj });
check('T-04 /api/decide 사람 많음 + 답답 → 200', d1.status === 200 && !!d1.json?.decision?.title, `("${d1.json?.decision?.title}")`);
const d2 = await post('/api/decide', { people: 'few', outside: oj });
check('T-04 /api/decide 사람 적음만 → 그대로 두세요', d2.status === 200 && d2.json?.decision?.action === 'keep', `("${d2.json?.decision?.title}")`);

// T-05 잘못된 요청은 막는다
check('T-05 모르는 사람 수 → 400', (await post('/api/decide', { people: 'lots' })).status === 400);
check('T-05 모르는 교실 상태 → 400', (await post('/api/decide', { people: 'few', feelings: ['hack'] })).status === 400);
check('T-05 잘못된 센서 기록 → 400', (await post('/api/decide', { rows: [{ time: 'x', temp: 1, humid: 1 }] })).status === 400);
check('T-05 GET 요청 → 405', (await fetch(BASE + '/api/decide')).status === 405);
