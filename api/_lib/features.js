// 특징 3개 계산 — HAIP 노트북 Part 1과 같은 식
// rows: [{ minutes, temp, humid }] 시간순. minutes = 기준 시각부터 지난 분
// v2: 줄 번호가 아니라 '시각 기준'으로 계산한다 → 5분 간격(DS 기록)이든 1분 간격(micro:bit)이든 같은 뜻이 된다
//     지금, 5·10·15·20·25분 전 값 6개 (각 시각에서 ±1분 안의 가장 가까운 값)

// 절대습도 (g/m³): 상대습도는 히터만 켜도 떨어지므로, 공기 속 수증기 양 자체를 계산한다
export function absHumidity(tempC, rh) {
  const es = 6.112 * Math.exp((17.67 * tempC) / (tempC + 243.5)); // 포화수증기압 (hPa)
  return (es * rh * 2.1674) / (273.15 + tempC);
}

// 표본표준편차 (pandas rolling().std()와 같은 n−1 나누기)
function sampleStd(values) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const sq = values.reduce((a, v) => a + (v - mean) ** 2, 0);
  return Math.sqrt(sq / (values.length - 1));
}

export const LOOKBACK_MIN = 25; // 가장 오래된 값: 25분 전 → 첫 판정까지 25분
const STEPS = [5, 10, 15, 20, 25]; // 몇 분 전 값을 쓰는가
const TOLERANCE = 1; //               ±1분 안에 값이 있어야 쓴다

// mins(오름차순)에서 target에 가장 가까운 줄 번호 (0 ~ hi 사이), ±1분 안에 없으면 -1
function nearestIndex(mins, target, hi) {
  let lo = 0, h = hi;
  while (lo < h) {
    const mid = (lo + h) >> 1;
    if (mins[mid] < target) lo = mid + 1;
    else h = mid;
  }
  let best = -1, bestGap = Infinity;
  for (const j of [lo - 1, lo]) {
    if (j < 0 || j > hi) continue;
    const gap = Math.abs(mins[j] - target);
    if (gap < bestGap) { best = j; bestGap = gap; }
  }
  return bestGap <= TOLERANCE ? best : -1;
}

export function computeFeatures(rows) {
  const ah = rows.map((r) => absHumidity(r.temp, r.humid));
  const mins = rows.map((r) => r.minutes);
  return rows.map((r, i) => {
    const past = STEPS.map((d) => nearestIndex(mins, r.minutes - d, i));
    if (past.includes(-1)) return null; // 25분 치가 아직 없거나 기록이 끊김 → 판정하지 않음
    const j20 = past[3]; // 20분 전
    return {
      temp_chg20: r.temp - rows[j20].temp, //                         20분 동안 온도 변화
      ah_chg20: ah[i] - ah[j20], //                                    20분 동안 절대습도 변화
      temp_std30: sampleStd([r.temp, ...past.map((j) => rows[j].temp)]), // 지금~25분 전 6개 값의 흔들림
    };
  });
}
