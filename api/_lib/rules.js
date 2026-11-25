// 안내 규칙 — AI가 판정한 '상태' 위에 얹는 사람이 정한 규칙
// (AI는 "지금 교실이 무슨 상태인가"를, 규칙은 "그래서 창문을 어떻게 할까"를 맡는다)

export const RULES = {
  OPEN_AFTER_MIN: 20, // '데워지는 중'이 20분 넘게 이어지면 → 창문을 여세요
  CLOSE_AFTER_MIN: 15, // '환기·식는 중'이 15분 넘게 이어지면 → 닫으세요
  COLD_C: 18, //          학교보건법 난방온도 하한 18℃보다 낮으면 → 닫으세요
};

export const STATE_INFO = {
  stable: { ko: '안정', desc: '온도·습도에 큰 변화가 없어요', color: '#c5ccc8', dark: '#56605b' },
  'gentle rise': { ko: '데워지는 중', desc: '온도와 습도가 함께 오르고 있어요 (사람 입실·약한 난방)', color: '#f47230', dark: '#e76624' },
  'sharp rise': { ko: '히터 가동', desc: '20분에 2℃ 가까이 빠르게 오르고 있어요', color: '#00b894', dark: '#00a888' },
  falling: { ko: '환기·식는 중', desc: '온도와 습도가 함께 떨어지고 있어요 (창문 환기·히터 꺼짐)', color: '#257de0', dark: '#338ced' },
};

// state: AI가 낸 상태(없으면 null) / runMin: 같은 상태가 이어진 시간(분) / temp: 지금 온도
export function adviceFor(state, runMin, temp) {
  if (state === null) {
    return { action: 'wait', title: '판정 준비 중', reason: '30분 치 기록이 모이면 판정해요.' };
  }
  if (state === 'gentle rise' && runMin >= RULES.OPEN_AFTER_MIN) {
    return {
      action: 'open',
      title: '창문을 여세요',
      reason: `온도와 습도가 ${runMin}분째 함께 오르고 있어요. 사람 숨으로 공기가 탁해지고 있을 수 있어요.`,
    };
  }
  if (state === 'falling' && (runMin >= RULES.CLOSE_AFTER_MIN || temp < RULES.COLD_C)) {
    return {
      action: 'close',
      title: '창문이 열려 있다면 닫으세요',
      reason:
        temp < RULES.COLD_C
          ? `실내 온도가 ${temp.toFixed(1)}℃로 난방 기준(${RULES.COLD_C}℃)보다 낮아요.`
          : `${runMin}분째 온도와 습도가 함께 떨어지고 있어요. 충분히 환기됐어요.`,
    };
  }
  const keep = {
    stable: '교실 공기에 큰 변화가 없어요.',
    'gentle rise': `온도와 습도가 오르기 시작했어요. ${RULES.OPEN_AFTER_MIN}분 넘게 이어지면 환기를 알려 드릴게요.`,
    'sharp rise': '히터가 세게 도는 것 같아요. 덥다면 히터 온도를 낮추세요.',
    falling: `온도와 습도가 떨어지는 중이에요. 환기 중이라면 ${RULES.CLOSE_AFTER_MIN}분 뒤에 닫아도 돼요.`,
  };
  return { action: 'keep', title: '그대로 두세요', reason: keep[state] };
}
