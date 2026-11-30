// 지금 창문 열까 말까? — 교실 안(사람 수·교실 상태·센서) × 바깥(미세먼지·비)을 합쳐 추천 한 문장을 낸다
// 네트워크 없이 시험할 수 있게 순수 함수로 둔다 (tests/decide_cases.mjs)
import { analyze, validateRows } from './analyze.js';
import { isStale, STATE_INFO } from './rules.js';
import { LOOKBACK_MIN } from './features.js';

// 미세먼지 '나쁨' 기준 (환경부 예보 등급): PM2.5 36 이상, PM10 81 이상
export const DUST = { PM25_BAD: 36, PM10_BAD: 81 };
const PEOPLE_KO = { few: '적음', some: '보통', many: '많음' };

// ② 지금 교실은 어때요? — 이름은 main.js·index.html(data-feel)과 같아야 한다 ('괜찮아요'는 아무것도 안 고른 것과 같다)
export const FEELINGS = {
  stuffy: '답답하고 졸려요',
  smell: '냄새나요',
  purifier_red: '공기청정기가 빨간색이에요',
  cold: '추워요',
  heater_broken: '히터가 안 돼요',
};
const AIR_BAD = ['stuffy', 'smell', 'purifier_red']; // 하나라도 있으면 '열어야 함'
const COLD = ['cold', 'heater_broken']; //             있으면 열더라도 짧게

// ── 교실 안: 센서가 있으면 HAIP 모델 판정도 함께 본다 ──
export function judgeIndoor({ rows, people, feelings = [] }) {
  const reasons = [];
  const why = []; // 열어야 하는 이유들
  if (people) {
    reasons.push(`사람 ${PEOPLE_KO[people]}`);
    if (people === 'many') why.push('사람 많음');
  }
  const felt = feelings.filter((f) => f in FEELINGS);
  felt.forEach((f) => reasons.push(FEELINGS[f]));
  felt.filter((f) => AIR_BAD.includes(f)).forEach((f) => why.push(FEELINGS[f]));

  let sensor = null;
  if (Array.isArray(rows) && rows.length) {
    const problem = validateRows(rows);
    if (problem) return { error: problem };
    const out = analyze(rows); // ← 8분대 HAIP 모델 (model.json 랜덤포레스트)
    const last = out.results[out.results.length - 1];
    sensor = { temp: last.temp, humid: last.humid, absHumid: last.absHumid, state: last.state, runMin: last.runMin };
    if (last.state) {
      sensor.stateKo = STATE_INFO[last.state].ko;
      sensor.stale = isStale(last.state, last.runMin); // '데워지는 중'이 오래 이어짐 = 공기가 탁해지는 중
      reasons.push(`센서: ${sensor.stateKo} ${last.runMin}분째`);
      if (sensor.stale) why.push('센서: 탁해지는 중');
    } else {
      // 센서 판정에는 25분 치가 필요하다
      const span = (Date.parse(last.time.replace(' ', 'T')) - Date.parse(out.results[0].time.replace(' ', 'T'))) / 60000;
      sensor.waitLeft = Math.max(1, Math.ceil(LOOKBACK_MIN - span));
      reasons.push(`센서 판정까지 ${sensor.waitLeft}분`);
    }
  }
  return {
    known: Boolean(people || felt.length || sensor?.state), // 교실 정보가 하나라도 있나
    needOpen: why.length > 0,
    cold: felt.some((f) => COLD.includes(f)),
    text: reasons.join(' · '),
    why,
    sensor,
  };
}

// ── 바깥: 미세먼지·비·AI 예보 ──
export function judgeOutside(outside) {
  if (!outside?.now) return { known: false, text: '바깥 날씨를 아직 못 받았어요' };
  const { temp, precip } = outside.now;
  const pm25 = outside.air?.pm25, pm10 = outside.air?.pm10;
  const dust = (pm25 ?? 0) >= DUST.PM25_BAD || (pm10 ?? 0) >= DUST.PM10_BAD;
  const rainNow = (precip ?? 0) >= 0.1;
  const bits = [`${temp}℃`];
  if (rainNow) bits.push('비 오는 중');
  // 등급 이름은 바깥 카드(main.js)와 같게: 좋음 0~15 · 보통 16~35 · 나쁨 36~75 · 매우 나쁨 76~
  if (pm25 != null) bits.push(`초미세먼지 ${Math.round(pm25)}㎍/㎥ ${pm25 >= 76 ? '매우 나쁨' : pm25 >= 36 ? '나쁨' : pm25 >= 16 ? '보통' : '좋음'}`);
  // AI 예보(ECMWF AIFS): 앞으로 3시간 안에 비 소식이 있나
  let ai = null;
  if (outside.ai?.points?.length) {
    const p = outside.ai.points.slice(1, 4).find((x) => (x.precip ?? 0) >= 0.2);
    ai = p ? `${outside.ai.name}: ${p.time.slice(11, 16)}쯤 비 소식 (${p.precip}mm/1시간)` : `${outside.ai.name}: 앞으로 3시간 비 소식 없어요`;
  }
  return { known: true, temp, dust, rainNow, pm25, pm10, text: bits.join(' · '), ai };
}

// ── 합치기: 추천 한 문장 + 이유 2~3줄 ──
export function decide(input) {
  const indoor = judgeIndoor(input);
  if (indoor.error) return { error: indoor.error };
  const outside = judgeOutside(input.outside);
  const reasons = [
    { who: '교실 안', text: indoor.text || '사람 수를 골라 주세요' },
    { who: '바깥', text: outside.text },
  ];
  if (outside.ai) reasons.push({ who: 'AI 예보', text: outside.ai });

  let d;
  if (!indoor.known) d = { action: 'wait', title: '사람 수를 골라 주세요' };
  else if (!indoor.needOpen) d = { action: 'keep', title: '그대로 두세요' }; //       열 이유가 없음
  else if (outside.dust) d = { action: 'closed', title: '닫아 두세요', sub: '공기청정기를 켜세요' }; // 바깥 공기가 더 나쁨
  else if (outside.rainNow) d = { action: 'short', title: '짧게 3분만', sub: '비가 와서 짧게만 열어요' };
  else if (indoor.cold) d = { action: 'short', title: '짧게 3분만', sub: '교실이 추우니 짧게만 열어요' };
  else d = { action: 'open', title: '지금 여세요', sub: `${indoor.why.join(' · ')} — 환기가 필요해요` };
  return { decision: { ...d, reasons }, indoor, outside };
}
