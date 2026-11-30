# 환기 알리미

micro:bit 센서를 연결하면 8분대 HAIP의 교실 상태 분류 모델이 5분마다 **지금** 교실 상태를 판정해 칠판 모양 화면에
"창문을 여세요/닫으세요"를 보여 주는 웹 서비스. 저장해 둔 기록(CSV)을 올려 "언제 창문을 열었어야 했는지" 다시 보는 시연용 화면도 있다.

- 데이터: 8분대 DS `ds_squad08_sungheun_dataset.csv` (2026-11-18 16:05 ~ 11-20 17:20, 5분 간격 592줄)
- AI 모델: 8분대 HAIP `state_classifier` (랜덤포레스트 200그루, 깊이 4) → `api/_lib/model.json`으로 옮김
- 배포: Vercel (정적 화면 + 서버 함수), 저장: Supabase

## 기능

| 번호 | 기능 | 구분 | 완성 확인 기준 |
|---|---|---|---|
| F-01 | 기록 올리고 상태 판정 **[AI]** | 꼭 필요 | 예시 기록을 누르면 3초 안에 592줄 중 587줄이 판정되고 날짜 탭이 나온다 |
| F-02 | 재생 모드(칠판) **[AI]** | 꼭 필요 | ▶를 누르면 5분씩 넘어가며 안내가 바뀌고, 11/19 09:25에 "창문을 여세요"가 뜬다 |
| F-03 | 하루 환기 리포트 | 꼭 필요 | 날짜를 바꾸면 창문 열기 안내 횟수·시각, 상태별 시간이 그 날짜로 바뀐다 |
| F-04 | 판정 피드백(👍/👎·메모) | 꼭 필요 | 저장을 누르면 Supabase `feedback` 테이블에 한 줄이 생긴다 |
| F-05 | 실시간 상태 판정 **[AI]** | 꼭 필요 | '센서 연결'로 micro:bit에 연결하면 값이 올 때마다 칠판의 온도·습도가 바뀌고, 5분 칸 6개가 모이기 전에는 '판정 준비 중 (n/6)', 그 뒤로는 5분마다 AI 판정과 안내가 나온다. '시연 입력'을 누르면 약 20초 뒤 "창문을 여세요"가 뜬다 |
| F-06 | 사건 기록 | 꼭 필요 | '창문 열었어요·창문 닫았어요·히터 켰어요'를 누르면 `feedback` 테이블에 `kind='event'`, `event_type`, 시각(`segment_start`)이 담긴 한 줄이 생긴다 |

만들지 않은 기능: 휴대폰 알림, 여러 교실 동시 보기(기록은 그 브라우저에만 저장), 미세먼지 예측(센서 값 98.8%가 0).

## 실시간 모드 (F-05·F-06)

```
[micro:bit + 온습도 센서] ── USB 시리얼 115200, "23.5,40.2
" ──▶ [브라우저 live.js (Web Serial, 크롬·엣지)]
   값이 올 때마다: 칠판의 온도·습도를 바꾸고, 지금 5분 칸(09:25, 09:30 …)의 평균에 더한다 → localStorage (최근 3일)
   5분 칸이 하나 끝날 때마다: 이어진 칸이 6개 미만이면 '판정 준비 중 (n/6)'
                              6개 이상이면 최근 2시간(24칸)을 POST /api/classify { live: true } ──▶ 마지막 줄의 상태·안내를 칠판에
   사건 버튼: POST /api/feedback { kind: 'event', eventType, eventTime }
```

- **왜 5분 칸으로 묶나:** 모델은 5분 간격 기록으로 배웠고, 서버는 간격이 4~6분이 아니면 판정하지 않는다 (`features.js`). micro:bit이 몇 초마다 보내도 5분 평균 한 줄로 만든다. 그래서 첫 판정까지 약 30분이 걸린다.
- **live: true:** 5분마다 같은 기록을 다시 보내므로 `sessions` 테이블에 쌓지 않는다.
- **시연 입력:** DS 기록을 11/19 08:00부터 1초에 한 줄(5분)씩 흘려보낸다. DS 원래 시각을 쓰고, 실제 센서 기록(localStorage)과 섞지 않는다. 시연 중에 누른 사건 버튼은 메모에 '시연 입력 중에 누름'이 붙는다.
- **연결이 끊기면:** "연결이 끊겼어요"와 '다시 연결' 버튼이 나온다. 모은 기록은 남아 있다. Web Serial이 없는 브라우저(사파리·파이어폭스·휴대폰)에서는 "크롬이나 엣지로 열어 주세요"가 나온다.
- 기록이 10분 넘게 끊겼다가 다시 이어지면 6칸을 처음부터 다시 모은다 (어제 기록으로 '지금 상태'를 보여 주지 않게).

**micro:bit 쪽 (MakeCode 파이썬 예시)** — 한 줄에 `온도,습도`만 보내면 된다. micro:bit 자체에는 습도 센서가 없으므로 DS가 쓴 온습도 센서 확장의 읽기 블록으로 바꿔 넣는다.

```python
serial.redirect_to_usb()          # USB 시리얼은 115200으로 열린다

def on_forever():
    t = read_temperature()        # ← 쓰는 센서 확장의 온도 읽기 블록
    h = read_humidity()           # ← 쓰는 센서 확장의 습도 읽기 블록
    serial.write_line(str(t) + "," + str(h))
    basic.pause(10000)            # 10초마다 (5분 칸 안에서 평균을 낸다)
basic.forever(on_forever)
```

MakeCode 편집기의 '장치 연결(WebUSB)'이 켜져 있으면 브라우저가 micro:bit을 열지 못한다. 그 창을 닫고 '센서 연결'을 누른다.

## 구조

```
[사용자 브라우저]  index.html · app.js
   │  CSV를 읽어 {time, temp, humid} 목록으로
   │  POST /api/classify ───────────────▶ [Vercel 서버 함수 api/classify.js]
   │                                         특징 3개 계산 (features.js)
   │                                         ★ AI 판정: model.json 나무 200그루 (forest.js)
   │                                         안내 규칙 (rules.js) + 하루 리포트
   │  ◀─────────── 상태·안내·리포트 JSON      │ sessions 한 줄 저장
   │                                         ▼
   │  POST /api/feedback ───────────────▶ [api/feedback.js] ──▶ [Supabase: sessions, feedback]
                                            (secret 키는 Vercel 환경 변수에만)
```

## API

| 요청 | 보내는 것 | 받는 것 |
|---|---|---|
| `POST /api/classify` | `{ fileName, rows: [{ time: "2026-11-19 09:55", temp: 18.74, humid: 35.6 }], live }` (최대 5000줄, `live: true`면 sessions에 저장 안 함) | `200 { sessionId, results[{time, temp, humid, absHumid, state, confidence, advice}], segments, alerts, days, model, states, warnings }` · 잘못된 값 `400` · GET `405` |
| `POST /api/feedback` | `{ sessionId, kind: "segment"\|"overall", segmentStart, segmentEnd, state, verdict: "up"\|"down", note }` 또는 사건 `{ kind: "event", eventType: "window_open"\|"window_close"\|"heater_on", eventTime: "2026-11-30 09:25", note }` | `201 { ok: true }` · 잘못된 값 `400` · 저장 설정 없음 `503` · 저장 실패 `502` |

**모델 입출력 명세**

- 넣는 것 (5분 간격 기록으로 계산): `temp_chg20` 20분 온도 변화, `ah_chg20` 20분 절대습도 변화, `temp_std30` 30분 온도 표본표준편차
- 나오는 것: `stable` 안정 / `gentle rise` 데워지는 중 / `sharp rise` 히터 가동 / `falling` 환기·식는 중 + 확률
- 안내 규칙(사람이 정함, `api/_lib/rules.js`): 데워지는 중 20분 이상 → "창문을 여세요" · 환기·식는 중 15분 이상 또는 18℃ 미만 → "닫으세요" · 그 외 → "그대로 두세요"

## 폴더

```
index.html  style.css               화면
live.js                              F-05·F-06 실시간 모드 (Web Serial, 5분 칸, localStorage, 시연 입력)
app.js                               F-01~F-04 지난 기록 다시 보기
api/classify.js  api/feedback.js     서버 함수
api/_lib/model.json                  HAIP 모델(나무 200그루 규칙)
api/_lib/features.js forest.js rules.js analyze.js supabase.js
data/                                DS 측정 기록 (예시 데이터)
supabase/schema.sql                  테이블 2개 + 접근 규칙
tools/export_model.py                joblib → model.json 변환기
tests/                               시험 코드 (T-01 ~ T-08)
dev-server.mjs                       내 컴퓨터에서 실행
fonts/pretendard/                    글꼴 (SIL OFL 1.1)
```

## 내 컴퓨터에서 실행 (Node.js 20 이상)

```bash
node dev-server.mjs          # → http://localhost:3000
node tests/verify_port.mjs   # T-01·T-02: model.json이 Python 원본과 같은가
node tests/api_smoke.mjs     # T-03~T-08: 서버 함수 (dev-server를 켠 상태에서)
```

Supabase를 로컬에서도 쓰려면: `SUPABASE_URL=... SUPABASE_SECRET_KEY=... node dev-server.mjs`

## 배포 순서

1. **GitHub**: 새 저장소를 만들고 이 폴더를 올린다.
2. **Supabase**: 새 프로젝트 → SQL Editor에 `supabase/schema.sql`을 붙여 넣고 Run (예전 schema.sql로 이미 만들었다면 파일 속 `alter` 세 줄만 Run) → Project Settings > API Keys에서 Project URL과 **secret 키**(`sb_secret_...`, 예전 프로젝트는 `service_role`)를 복사한다.
3. **Vercel**: Add New → Project → GitHub 저장소 Import → Framework Preset은 **Other**, Build Command 없음 → Environment Variables에 `SUPABASE_URL`, `SUPABASE_SECRET_KEY` 추가 → Deploy.
4. 배포 주소에서 "8분대 측정 기록으로 보기" → 구간 하나에 👍 저장 → Supabase Table Editor의 `feedback`에 줄이 생겼는지 확인.
5. `git tag v1.0 && git push --tags` — 사용자 피드백으로 고친 뒤 `v1.1`.

secret 키는 코드·GitHub·포스터 어디에도 넣지 않는다. 키를 바꾸면 Vercel 환경 변수만 바꾸고 다시 배포한다.

## HAIP 원본 모델 파일로 바꾸기

지금 `model.json`은 HAIP 노트북과 같은 코드·같은 `random_state`로 다시 학습해 만든 것이다
(상태 개수 474/73/12/28, 11/20 균형 정확도 0.978로 노트북과 같음). HAIP에게 `state_classifier.joblib`을 받으면:

```bash
pip install scikit-learn pandas joblib
python tools/export_model.py --joblib state_classifier.joblib
node tests/verify_port.mjs   # T-01이 다시 587/587이면 교체 끝
```

HAIP가 다시 학습하면 같은 방법으로 `model.json`만 바꿔 배포한다.

## 한계

- 상태 정답은 실제 사건이 아니라 K-means로 만든 라벨이다. 모델은 "K-means의 묶는 방식"을 배운 것이고, 히터·입실·환기 해석은 추정이다.
- 49시간·교실 1곳의 기록뿐이다. 다른 교실·계절에서는 성능을 다시 확인해야 한다.
- 피드백 저장에 로그인·횟수 제한이 없다 (수업 기간용 서비스).
- 실시간 기록은 그 컴퓨터의 브라우저에만 남는다 (localStorage). 다른 컴퓨터에서 열면 처음부터 모은다.
- 시각은 그 컴퓨터의 시계를 따른다.

## 출처

- 학교보건법 시행규칙 별표 — 실내온도 18~28℃(난방 18~20℃), 비교습도 30~80%
- 8분대 HAIP 노트북·포스터 (교실 상태 분류 모델), 8분대 DS 측정 기록
- Pretendard — Kil Hyung-jin, SIL Open Font License 1.1
