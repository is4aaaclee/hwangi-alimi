// 지금 창문을 열까? — 교실 안 판단 × 바깥 판단을 합친다 (네트워크 없이 시험할 수 있게 순수 함수로)
import { analyze, validateRows } from './analyze.js';
import { isStale, RULES, STATE_INFO } from './rules.js';
import { ventMinutes } from './cooling.js';
import { LOOKBACK_MIN } from './features.js';

// 미세먼지 '나쁨' 기준 (환경부 예보 등급): PM2.5 36 이상, PM10 81 이상
export const DUST = { PM25_BAD: 36, PM10_BAD: 81 };
// 센서가 없을 때: 사람 수별로 '마지막 환기 뒤 몇 분이면 탁해졌다고 볼까' (사람이 정한 어림 규칙)
export const PEOPLE_STALE_MIN = { many: 20, some: 40, few: 60 };
const PEOPLE_KO = { many: '많음', some: '보통', few: '적음' };

// F-07 교실 상황 — 센서가 못 재는 것을 사람이 알려 준다 (버튼 또는 AI가 문장을 바꾼 결과)
// 이름은 api/feedback.js, api/situation.js, main.js, supabase 사건 이름(situation_…)과 똑같이 맞춘다
export const SITUATIONS = {
  purifier_red: '공기청정기가 빨간색이에요',
  heater_broken: '히터가 안 돼요',
  dirty_smell: '교실이 더러워요·냄새나요',
  stuffy_sleepy: '답답하고 졸려요',
  too_cold: '너무 추워요',
};
export const COLD_VENT_MIN = 3; // 히터가 안 되거나 너무 추울 때 여는 시간 (사람이 정한 값)

const toMin = (t) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(t || '');
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) / 60000 : null;
};

// ── 교실 안 ──
export function judgeIndoor({ rows, people, lastVentAt, now }) {
  if (Array.isArray(rows) && rows.length) {
    const problem = validateRows(rows);
    if (problem) return { error: problem };
    const out = analyze(rows); // ← HAIP 모델 (model.json 랜덤포레스트)
    const last = out.results[out.results.length - 1];
    const span = toMin(last.time) - toMin(out.results[0].time);
    const base = { source: 'sensor', temp: last.temp, humid: last.humid, absHumid: last.absHumid, time: last.time };
    if (last.state) {
      const stale = isStale(last.state, last.runMin);
      const forgotten = last.state === 'falling' && last.runMin >= RULES.CLOSE_AFTER_MIN; // 창문을 잊고 열어 둔 것 같음
      return {
        ...base, state: last.state, stateKo: STATE_INFO[last.state].ko, runMin: last.runMin, confidence: last.confidence, stale, forgotten,
        text: stale
          ? `온도와 절대습도가 ${last.runMin}분째 함께 오르고 있어요. 공기가 탁해지고 있을 수 있어요.`
          : forgotten ? `${last.runMin}분째 교실이 식고 있어요. 창문이 열려 있다면 충분히 환기됐어요.`
          : `${STATE_INFO[last.state].ko}: ${STATE_INFO[last.state].desc}.`,
      };
    }
    // 아직 25분 치가 없으면 사람 수로 대신한다
    const waitLeft = Math.max(1, Math.ceil(LOOKBACK_MIN - span));
    const fallback = people ? judgeByPeople(people, lastVentAt, now) : null;
    return { ...base, ...(fallback || {}), source: fallback ? 'people' : 'sensor', ready: false, waitLeft, state: null,
      text: `${fallback ? fallback.text + ' ' : ''}(센서 판정까지 ${waitLeft}분 남음)` };
  }
  if (people) return judgeByPeople(people, lastVentAt, now);
  return { source: 'none', stale: null, text: '교실 정보가 없어요. 센서를 연결하거나 사람 수를 골라 주세요.' };
}

function judgeByPeople(people, lastVentAt, now) {
  if (!(people in PEOPLE_STALE_MIN)) return { source: 'none', stale: null, text: '사람 수 값이 맞지 않아요.' };
  const since = lastVentAt && now ? toMin(now) - toMin(lastVentAt) : null;
  const limit = PEOPLE_STALE_MIN[people];
  const stale = since === null ? people !== 'few' : since >= limit;
  return {
    source: 'people', people, sinceVentMin: since, stale,
    text: since === null
      ? `사람 ${PEOPLE_KO[people]} · 오늘 환기 기록이 없어요.${stale ? ' 공기가 탁해졌을 수 있어요.' : ''}`
      : `사람 ${PEOPLE_KO[people]} · 마지막 환기 ${since}분 전${stale ? ` (${limit}분 넘음) — 공기가 탁해졌을 수 있어요.` : '.'}`,
  };
}

// ── 바깥 ──
export function judgeOutside(outside, earth2) {
  if (!outside?.now) return { ok: null, text: '바깥 날씨를 아직 못 받았어요.' };
  const { temp, precip } = outside.now;
  const pm25 = outside.air?.pm25, pm10 = outside.air?.pm10;
  const dust = (pm25 ?? 0) >= DUST.PM25_BAD || (pm10 ?? 0) >= DUST.PM10_BAD;
  const rainNow = (precip ?? 0) >= 0.1;

  // AI 예보: Earth-2(Colab 서버가 켜져 있을 때) → 없으면 ECMWF AIFS → 없으면 일반 예보
  let ai = null, rainSoon = null;
  if (earth2?.points?.length) {
    ai = { name: 'NVIDIA Earth-2 FourCastNet', source: 'earth2' };
    const p = earth2.points.slice(1, 3).find((x) => (x.tp6h ?? 0) >= 0.5); // 앞으로 6~12시간
    if (p) rainSoon = { time: p.time.slice(11, 16), mm: p.tp6h, by: ai.name, window: '6시간' };
  } else if (outside.ai?.points?.length) {
    ai = { name: outside.ai.name, source: 'aifs' };
    const p = outside.ai.points.slice(1, 4).find((x) => (x.precip ?? 0) >= 0.2); // 앞으로 3시간
    if (p) rainSoon = { time: p.time.slice(11, 16), mm: p.precip, by: ai.name, window: '1시간' };
  } else {
    const p = (outside.next || []).slice(1, 4).find((x) => (x.precip ?? 0) >= 0.2);
    if (p) rainSoon = { time: p.time.slice(11, 16), mm: p.precip, by: '일반 예보', window: '1시간' };
  }
  const bits = [`바깥 ${temp}℃`];
  if (rainNow) bits.push('비 오는 중');
  if (pm25 != null) bits.push(`초미세먼지 ${Math.round(pm25)}㎍/㎥${dust ? ' (나쁨)' : ''}`);
  return { ok: !dust && !rainNow, temp, rainNow, dust, pm25, pm10, rainSoon, ai, text: bits.join(' · ') };
}

// ── 합치기 ──
export function decide(input) {
  const indoor = judgeIndoor(input);
  if (indoor.error) return { error: indoor.error };
  const outside = judgeOutside(input.outside, input.earth2);
  const tin = Number.isFinite(indoor.temp) ? indoor.temp : 20; // 교실 온도를 모르면 20℃로 가정
  const vent = ventMinutes(tin, outside.temp);
  const reasons = [{ who: '교실 안', text: indoor.text }, { who: '바깥', text: outside.text }];
  const ventText = vent.method === 'room'
    ? `${vent.minutes}분 열면 교실이 약 ${vent.drop}℃ 내려가요 (18℃ 아래로는 안 내려가게 계산).`
    : `바깥 ${outside.temp ?? '?'}℃ 기준 기본 규칙으로 ${vent.minutes}분이에요.`;
  if (outside.rainSoon) reasons.push({ who: 'AI 예보', text: `${outside.rainSoon.by}: ${outside.rainSoon.time}쯤 비 소식(${outside.rainSoon.mm}mm/${outside.rainSoon.window}) — 그 전에 환기해 두세요.` });
  else if (outside.ai) reasons.push({ who: 'AI 예보', text: `${outside.ai.name}: 앞으로 비 소식 없어요.` });

  // F-07 사람이 알려 준 상황 (모르는 이름은 버린다 — api/decide.js에서 먼저 400으로 막음)
  const sits = (Array.isArray(input.situations) ? input.situations : []).filter((s) => s in SITUATIONS);
  const has = (s) => sits.includes(s);
  const purifier = has('purifier_red'); //                       공기청정기 빨강 = 교실 공기가 나쁘다는 신호
  const stuffy = has('dirty_smell') || has('stuffy_sleepy'); //  더러움·냄새, 답답·졸림 = 탁해지는 중으로 본다
  const cold = has('heater_broken') || has('too_cold'); //       히터 안 됨·너무 추움 = 짧게만 연다
  if (sits.length) reasons.splice(1, 0, { who: '사람이 알려 줌', text: sits.map((s) => SITUATIONS[s]).join(' · ') });
  // 센서·사람 수 판단이 '괜찮다'여도, 사람이 탁하다고 알려 주면 탁한 것으로 본다
  const stale = indoor.stale === true || purifier || stuffy;

  let d;
  if (indoor.forgotten && !purifier && !stuffy) d = { action: 'close', minutes: 0, title: '이제 닫으세요' };
  else if (stale) {
    if (outside.dust) {
      d = purifier
        ? { action: 'closed', minutes: 0, title: '창문은 닫고 공기청정기를 세게 틀어 주세요', extra: '공기청정기가 빨간색인데 바깥 미세먼지도 나빠요. 창문을 열면 더 나빠져요.' }
        : { action: 'closed', minutes: 0, title: '창문은 닫아 두세요', extra: '바깥 미세먼지가 나빠요. 공기청정기를 켜 주세요.' };
    } else if (outside.rainNow) d = { action: 'short', minutes: 3, title: '3분만 짧게 여세요', extra: '비가 와서 짧게만 여는 게 좋아요.' };
    else {
      d = { action: 'open', minutes: vent.minutes, title: `지금 ${vent.minutes}분 여세요`, extra: ventText };
      if (purifier) d.extra = `공기청정기가 빨간색이에요. 바깥 미세먼지는 괜찮으니 창문으로 환기해요. ${ventText}`;
    }
  } else if (indoor.stale === false) {
    d = { action: 'keep', minutes: 0, title: '지금은 그대로 두세요' };
    if (outside.rainSoon && !outside.dust) d.extra = '비가 오기 전에 한 번 환기해 두면 좋아요.';
  } else d = { action: 'wait', minutes: 0, title: '교실 정보를 알려 주세요' };

  // 히터 안 됨·너무 추움: 열어야 하면 3분만, 그리고 선생님께 알리도록 한다
  if (cold && d.action === 'open' && d.minutes > COLD_VENT_MIN) {
    d = { ...d, minutes: COLD_VENT_MIN, title: `지금 ${COLD_VENT_MIN}분만 여세요`, extra: `교실이 추워서 ${COLD_VENT_MIN}분만 짧게 열어요.` };
  }
  if (d.extra) reasons.push({ who: '그래서', text: d.extra });
  if (cold) reasons.push({ who: '알려 주세요', text: has('heater_broken') ? '히터가 안 된다고 선생님께 알려 주세요.' : '교실이 너무 춥다고 선생님께 알려 주세요.' });
  return { decision: { ...d, reasons }, indoor, outside, vent, situations: sits };
}
