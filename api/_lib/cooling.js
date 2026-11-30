// 몇 분 열까? — 우리 교실 DS 기록으로 맞춘 '환기하면 교실이 식는 빠르기'
// 식: 1분에 떨어지는 온도 = k × (교실 온도 − 바깥 온도)     (뉴턴 냉각을 단순하게 쓴 것)
// k는 tools/fit_cooling.py가 DS 기록의 환기 구간과 그때 바깥 기온으로 맞춰 cooling.json에 적는다.
// k가 아직 없으면(null) 바깥 기온 구간 규칙으로 대신한다.
import { createRequire } from 'node:module';
import { RULES } from './rules.js';

const require = createRequire(import.meta.url);
export const cooling = require('./cooling.json');

const MIN_OPEN = 3, MAX_OPEN = 10; // 3분보다 짧으면 환기가 안 되고, 10분이면 쉬는 시간이 끝난다

export function ventMinutes(tin, tout) {
  const k = cooling.k_vent;
  if (Number.isFinite(k) && k > 0 && Number.isFinite(tin) && Number.isFinite(tout) && tin > tout) {
    const perMin = k * (tin - tout); //            1분에 몇 ℃ 떨어지나
    const room = tin - RULES.COLD_C; //            18℃까지 남은 여유
    const m = Math.min(MAX_OPEN, Math.max(MIN_OPEN, Math.floor(room / perMin)));
    return { minutes: m, method: 'room', drop: +(perMin * m).toFixed(1), k };
  }
  const m = !Number.isFinite(tout) ? 5 : tout >= 10 ? 10 : tout >= 0 ? 5 : MIN_OPEN;
  return { minutes: m, method: 'rule' };
}
