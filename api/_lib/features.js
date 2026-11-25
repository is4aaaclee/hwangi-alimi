// 특징 3개 계산 — HAIP 노트북 Part 1과 같은 식
// rows: [{ minutes, temp, humid }] 시간순. minutes = 기준 시각부터 지난 분(간격 확인용)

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

// 5분 간격이 끊기지 않았는지: i-5 ~ i 사이 간격이 모두 4~6분이어야 한다
function isContinuous(rows, i) {
  for (let k = i - 5 + 1; k <= i; k++) {
    const gap = rows[k].minutes - rows[k - 1].minutes;
    if (gap < 4 || gap > 6) return false;
  }
  return true;
}

export function computeFeatures(rows) {
  const ah = rows.map((r) => absHumidity(r.temp, r.humid));
  return rows.map((r, i) => {
    // 30분(6칸)이 모여야 판정할 수 있다 → 앞의 5칸은 '준비 중'
    if (i < 5 || !isContinuous(rows, i)) return null;
    return {
      temp_chg20: r.temp - rows[i - 4].temp, // 20분 동안 온도 변화
      ah_chg20: ah[i] - ah[i - 4], //           20분 동안 절대습도 변화
      temp_std30: sampleStd(rows.slice(i - 5, i + 1).map((x) => x.temp)), // 30분 온도 흔들림
    };
  });
}
