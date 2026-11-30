// 안내 규칙 — AI가 판정한 '상태' 위에 얹는 사람이 정한 규칙
// 원칙: 사람이 몸으로 느끼는 것(덥다·춥다)은 말하지 않는다.
//       사람이 못 느끼는 두 가지만 알려 준다 → ① 공기가 탁해지는 중 ② 이제 닫을 때

export const RULES = {
  STALE_AFTER_MIN: 10, // '데워지는 중'이 10분 넘게 이어지면 → 공기가 탁해지는 중으로 본다
  //                      (모델 특징이 이미 20분 변화를 보므로, 실제로는 30분 가까이 오른 것)
  CLOSE_AFTER_MIN: 15, // '환기·식는 중'이 15분 넘게 이어지면 → 충분히 환기됨
  COLD_C: 18, //          학교보건법 난방온도 하한 18℃ — 이보다 낮아지면 닫는다
};

export const STATE_INFO = {
  stable: { ko: '안정', desc: '온도·습도에 큰 변화가 없어요', color: '#c5ccc8', dark: '#56605b' },
  'gentle rise': { ko: '데워지는 중', desc: '온도와 습도가 함께 오르고 있어요 (사람 숨·약한 난방)', color: '#f47230', dark: '#e76624' },
  'sharp rise': { ko: '히터 가동', desc: '20분에 2℃ 가까이 빠르게 오르고 있어요', color: '#00b894', dark: '#00a888' },
  falling: { ko: '환기·식는 중', desc: '온도와 습도가 함께 떨어지고 있어요 (창문 환기·히터 꺼짐)', color: '#257de0', dark: '#338ced' },
};

// 공기가 탁해지는 중인가? (교실 안 판단의 핵심)
export function isStale(state, runMin) {
  return state === 'gentle rise' && runMin >= RULES.STALE_AFTER_MIN;
}

// 기록 화면(records)용 안내 — state: AI 상태(없으면 null), runMin: 같은 상태가 이어진 분, temp: 교실 온도
export function adviceFor(state, runMin, temp) {
  if (state === null) return { action: 'wait', title: '판정 준비 중', reason: '25분 치 기록이 모이면 판정해요.' };
  if (isStale(state, runMin)) {
    return { action: 'open', title: '창문을 잠깐 여세요', reason: `온도와 습도가 ${runMin}분째 함께 오르고 있어요. 공기가 탁해지고 있을 수 있어요.` };
  }
  if (state === 'falling' && (runMin >= RULES.CLOSE_AFTER_MIN || temp < RULES.COLD_C)) {
    return {
      action: 'close',
      title: '이제 닫으세요',
      reason: temp < RULES.COLD_C ? `교실이 ${temp.toFixed(1)}℃로 난방 기준(${RULES.COLD_C}℃)보다 낮아요.` : `${runMin}분째 온도와 습도가 함께 떨어지고 있어요. 충분히 환기됐어요.`,
    };
  }
  return { action: 'keep', title: '그대로 두세요', reason: STATE_INFO[state].desc + '.' };
}
