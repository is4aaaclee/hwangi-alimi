// 바깥 날씨·미세먼지·AI 예보 받기 — Open-Meteo (키 필요 없음, CC BY 4.0, 출처 표시 필요)
// ① 지금 날씨 + 12시간 예보   ② 미세먼지(CAMS 예보 모델 값, 측정소 값 아님)   ③ AI 날씨 모델 ECMWF AIFS 예보

export const SCHOOL = {
  lat: Number(process.env.SCHOOL_LAT || 36.5765),
  lon: Number(process.env.SCHOOL_LON || 128.244),
  name: process.env.SCHOOL_NAME || '학교',
};
// AIFS 모델 이름 — Open-Meteo 문서(ecmwf-api)의 'ECMWF AIFS 0.25° Single' = ecmwf_aifs025_single (2026-11-30 확인)
// API에 직접 넣어 보니 이 이름만 실제 값이 나왔다. ecmwf_aifs025는 오류 없이 빈 값(null)만 와서 뺐다.
// AIFS는 6시간 간격 예보지만 Open-Meteo가 1시간 간격으로 이어 채워서 준다
const AIFS_MODELS = ['ecmwf_aifs025_single'];
const BASE = 'https://api.open-meteo.com/v1/forecast';
const AIR = 'https://air-quality-api.open-meteo.com/v1/air-quality';

async function getJson(url, ms = 5000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.reason || `HTTP ${r.status}`);
    return j;
  } finally {
    clearTimeout(t);
  }
}

const hourlyPoints = (h, n) => h.time.slice(0, n).map((time, i) => ({ time, temp: h.temperature_2m[i], precip: h.precipitation[i] }));

// 지금 시각(한국) 이후만 남긴다
function fromNow(points, nowIso) {
  const key = nowIso.slice(0, 13); // "2026-11-30T15"
  const i = points.findIndex((p) => p.time.slice(0, 13) >= key);
  return i < 0 ? [] : points.slice(i);
}

export async function fetchOutside() {
  // 내 컴퓨터 시험용: OUTSIDE_FIXTURE=tests/fixtures/outside.json 이면 가짜 날씨를 쓴다 (배포에서는 쓰지 않음)
  if (process.env.OUTSIDE_FIXTURE) {
    const fs = await import('node:fs');
    return JSON.parse(fs.readFileSync(process.env.OUTSIDE_FIXTURE, 'utf8'));
  }
  const loc = `latitude=${SCHOOL.lat}&longitude=${SCHOOL.lon}&timezone=Asia%2FSeoul`;
  const errors = [];

  const [wx, air, ai] = await Promise.allSettled([
    getJson(`${BASE}?${loc}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code&hourly=temperature_2m,precipitation&forecast_days=2`),
    getJson(`${AIR}?${loc}&current=pm2_5,pm10&hourly=pm2_5,pm10&forecast_days=2`),
    (async () => {
      for (const m of AIFS_MODELS) {
        try {
          return { model: m, json: await getJson(`${BASE}?${loc}&models=${m}&hourly=temperature_2m,precipitation&forecast_days=2`) };
        } catch (e) {
          errors.push(`AIFS(${m}): ${e.message}`);
        }
      }
      throw new Error('AIFS 예보를 받지 못했어요');
    })(),
  ]);

  if (wx.status !== 'fulfilled') throw new Error(`날씨를 받지 못했어요: ${wx.reason?.message}`);
  const c = wx.value.current;
  const nowIso = c.time; // 한국 시각
  const out = {
    place: SCHOOL,
    fetchedAt: nowIso,
    now: { time: c.time, temp: c.temperature_2m, rh: c.relative_humidity_2m, precip: c.precipitation, code: c.weather_code },
    next: fromNow(hourlyPoints(wx.value.hourly, 48), nowIso).slice(0, 12),
    air: null,
    ai: null,
    errors,
    sources: ['Open-Meteo 날씨 (CC BY 4.0)'],
  };
  if (air.status === 'fulfilled') {
    const a = air.value;
    out.air = { pm25: a.current.pm2_5, pm10: a.current.pm10, model: 'CAMS 예보 모델 값 (측정소 실측 아님)' };
    out.sources.push('Open-Meteo 대기질 · CAMS (CC BY 4.0)');
  } else errors.push(`대기질: ${air.reason?.message}`);
  if (ai.status === 'fulfilled') {
    out.ai = { source: 'aifs', name: 'ECMWF AIFS (AI 날씨 모델)', model: ai.value.model, points: fromNow(hourlyPoints(ai.value.json.hourly, 48), nowIso).slice(0, 24) };
    out.sources.push('ECMWF AIFS via Open-Meteo');
  } else errors.push(ai.reason?.message);
  return out;
}
