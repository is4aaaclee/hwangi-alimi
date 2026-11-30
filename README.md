# 환기 알리미 (v2)

교실에 사람이 얼마나 있는지, 지금 교실 상황, 바깥 날씨·미세먼지·AI 날씨 예보를 함께 보고
**지금 창문을 열지** 알려 주는 웹 서비스.

한 화면을 위에서 아래로 따라가면 된다: ① 지금 사람은? → ② 교실 상황은?(있으면) → **[지금 열까?]** → 바로 아래에 답과 이유.
센서(micro:bit)가 있는 교실은 '센서가 있으면' 메뉴에서 연결해 8분대 HAIP 모델로 더 정확하게 볼 수 있다 (선택).

사람이 몸으로 느끼는 덥다·춥다는 말하지 않는다. 사람이 못 느끼는 것만 알려 준다:
교실 공기가 탁해지는 중인지, 바깥 공기가 열어도 괜찮은지(미세먼지·비), 이제 닫아도 되는지.

- **배포 주소:** https://hwangi-alimi.vercel.app (태그 `v2.0`, 2026-11-30)
- **시험 결과 (2026-11-30):** `verify_port` 587/587 · 균형 정확도 0.978 / `decide_cases` 18개 통과 / `api_smoke` 15개 통과 (로컬·배포 주소 모두, 배포 주소에서 피드백 저장 201)

## 기능

| 번호 | 기능 | 구분 | 완성 확인 기준 |
|---|---|---|---|
| F-01 | 지금 창문 열까? (교실 안 × 바깥 판단) **[AI]** | 꼭 필요 | ①·②를 고르고 [지금 열까?]를 누르면 바로 아래에 "지금 창문을 여세요 / 잠깐만 여세요 / 그대로 두세요 / 닫아 두세요 / 이제 닫으세요"와 이유가 뜬다. 그 뒤로는 고른 값이 바뀌면 답도 바로 바뀐다 |
| F-02 | 교실 안: 사람 수 + 마지막 환기 시각 **[AI]** | 꼭 필요 | ① 적음·보통·많음을 고르면 마지막 환기 뒤 지난 시간으로 판단한다. (선택) 센서가 있으면 micro:bit를 연결해 HAIP 모델로 더 정확하게 — AI(HAIP)는 센서가 있을 때 쓰인다 |
| F-03 | 바깥: 날씨·미세먼지·AI 예보 **[AI]** | 꼭 필요 | 기온·비·초미세먼지와 AI 예보 6칸이 뜬다. Earth-2 서버가 꺼져 있으면 ECMWF AIFS로 대신 |
| F-04 | 창문 상태 (열었어요·닫았어요) | 꼭 필요 | 머리말의 창문 버튼이나 답 안의 버튼을 누르면 "창문 열려 있어요 ↔ 닫혀 있어요"가 바뀌고, 닫은 시각이 '마지막 환기'가 된다. 열려 있는 동안 답은 "지금 환기 중이에요 / 이제 닫아도 돼요" |
| F-05 | 기록 보기 (기록 CSV 올려 되짚기) **[AI]** | 있으면 좋음 | records.html에서 DS 기록을 올리면 5분마다 상태와 안내가 나온다 (v1의 첫 화면) |
| F-06 | 사건 기록 (창문 열기·닫기·히터) | 꼭 필요 | 누른 기록이 이 기기와 Supabase `feedback`에 남는다 (HAIP 재학습용 실제 정답) |
| F-07 | 교실 상황 알려 주기 **[AI]** | 꼭 필요 | ② 상황 버튼(공기청정기 빨강·히터 안 됨·더러움·냄새·답답·졸림·너무 추움)을 누르면 판단에 들어가고(다시 누르면 꺼짐) 이유에 [사람이 알려 줌] 줄이 뜬다. 자유 입력 문장은 Gemini가 상황 하나로 바꾸거나 되묻는다. 실패하면 "버튼으로 골라 주세요" |
| F-08 | 화면 모드 (자동·밝게·어둡게) | 있으면 좋음 | 머리말 버튼으로 고르면 첫 화면·기록 보기 모두에 적용되고 새로고침해도 남는다. '자동'은 컴퓨터 설정을 따르고, 처음 그릴 때 깜빡이지 않는다 |

## 판단 방법 (F-01)

| | 바깥 괜찮음 | 비 오는 중 | 미세먼지 나쁨 (PM2.5 ≥ 36 또는 PM10 ≥ 81) |
|---|---|---|---|
| 교실 공기 탁해지는 중 | 지금 창문을 여세요 | 비가 와서 잠깐만 여세요 | 닫아 두세요 (공기청정기) |
| 교실 괜찮음 | 그대로 두세요 | 그대로 | 그대로 |
| 교실이 15분 넘게 식는 중 | 이제 닫으세요 (열어 둔 걸 잊은 경우) | | |

- **교실 공기 탁해지는 중**: 사람 수(많음 20분·보통 40분·적음 60분)보다 마지막 환기가 오래됐거나, ② 상황에서 '답답·졸림/냄새/공기청정기 빨강'을 골랐을 때. (선택) 센서가 있으면 HAIP 모델이 '데워지는 중'을 10분 넘게 낼 때 (`api/_lib/rules.js`)
- **몇 분 열지는 정하지 않는다.** 열지·말지·닫을지만 알려 준다 (2026-11-30: '지금 N분 여세요'와 카운트다운을 뺌)
- **AI 예보**: Earth-2(Colab 서버, 켜져 있을 때) → ECMWF AIFS(Open-Meteo `ecmwf_aifs025_single`) → 일반 예보 순서. 앞으로 비 소식이 있으면 "그 전에 환기해 두세요"

## 교실 상황 (F-07)

| 사람이 알려 준 상황 | 판단 (`api/_lib/decide.js`) |
|---|---|
| 공기청정기가 빨간색이에요 | 바깥 미세먼지 괜찮으면 "지금 창문을 여세요"(비 오면 잠깐만), 바깥도 나쁘면 "창문은 닫고 공기청정기를 세게 틀어 주세요" |
| 교실이 더러워요·냄새나요 / 답답하고 졸려요 | 교실 공기 '탁해지는 중'으로 보고 위 표를 따른다 |
| 히터가 안 돼요 / 너무 추워요 | 열어야 하면 "잠깐만 여세요" + "선생님께 알려 주세요" |

- 버튼으로 고른 상황은 사람이 다시 눌러 끌 때까지 켜져 있다 (이 기기 브라우저에 저장). 프로그램이 시간이나 창문 상태를 보고 알아서 끄지 않는다
- 자유 입력: `api/situation.js`가 Gemini에게 JSON(`situation`, `question`)으로만 답하게 한다. 모델은 `gemini-3.5-flash-lite` → `gemini-3.6-flash` → `gemini-flash-lite-latest` 순서로 시도 (한도 초과·붐빔·4초 넘음이면 다음). 9초 안에 답이 없으면 "버튼으로 골라 주세요"
- 저장: 상황을 켤 때마다 `feedback`에 `kind='event'`, `event='situation_…'`, `note='버튼'|'AI 변환'`. **쓴 문장은 서버로 보내 분류만 하고 저장하지 않는다**

## 구조

```
[교실 컴퓨터 브라우저] index.html · main.js · theme.js
   │ ① 사람 수 · ② 교실 상황 · 창문 상태 (이 기기 localStorage)
   ├─ GET  /api/outside  ─▶ Open-Meteo 날씨·대기질·ECMWF AIFS (10분 캐시)
   ├─ (선택) GET {Earth-2 Colab 주소}/forecast ─▶ NVIDIA Earth-2 FourCastNet
   ├─ (선택) USB(Web Serial) ── [micro:bit: 1분마다 "온도,습도"]
   ├─ POST /api/decide   ─▶ ★ 판단 규칙 + (센서가 있으면) HAIP 모델(model.json)
   ├─ POST /api/situation ─▶ Gemini (문장 → 교실 상황, F-07)
   └─ POST /api/feedback ─▶ Supabase feedback (사건 기록)
[records.html · records.js] ── POST /api/classify ─▶ HAIP 모델로 기록 되짚기 + Supabase sessions
```

## API

| 요청 | 보내는 것 | 받는 것 |
|---|---|---|
| `GET /api/outside` | – | `{ now{temp,precip,rh}, next[], air{pm25,pm10}, ai{name,points[]}, sources, errors }` · 실패 `502` |
| `POST /api/decide` | `{ rows?[{time,temp,humid}] (최근 2시간), people?, lastVentAt?, now, outside?, earth2?, situations?[] }` | `{ decision{action,title,reasons[]}, indoor, outside, situations }` · 잘못된 기록·모르는 상황 `400` |
| `POST /api/situation` | `{ text (200자까지), question? (AI가 되물은 질문) }` | `200 { situation \| null, question \| null, model }` · 빈 문장 `400` · 키 없음·실패·한도 초과 `503` "버튼으로 골라 주세요" |
| `POST /api/classify` | `{ fileName, rows[] }` (최대 5000줄) | 상태·안내·하루 리포트 · `400` · `405` |
| `POST /api/feedback` | 구간 피드백 / 전체 의견 / `{kind:"event", event, at, state, source?: "button"\|"ai"}` (event: `window_open`·`window_close`·`heater_on`·`situation_…` 5개) | `201` · `400` · 저장 설정 없음 `503` |

## (선택) 센서를 쓸 때: micro:bit 프로그램 (MakeCode → JavaScript)

```typescript
serial.redirectToUSB()   // 115200
basic.forever(function () {
    let t = 0   // ← DS 프로그램의 온도 읽기 블록 (micro:bit 내장 온도는 칩 온도라 쓰지 않는다)
    let h = 0   // ← DS 프로그램의 습도 읽기 블록
    serial.writeLine("" + t + "," + h)
    basic.showIcon(IconNames.SmallDiamond)
    basic.pause(60000)   // 1분
})
```
모델 특징은 '시각 기준'(지금·5·10·15·20·25분 전, ±1분)으로 계산하므로 1분 간격이어도 학습 때(5분 간격)와 같은 뜻이다. 첫 AI 판정까지 25분.

## 명령어

```bash
OUTSIDE_FIXTURE=tests/fixtures/outside.json node dev-server.mjs   # 가짜 날씨로 로컬 실행 (인터넷 없이)
node dev-server.mjs                     # 진짜 날씨로 로컬 실행 → http://localhost:3000
node tests/verify_port.mjs              # T-01·T-02 model.json == Python 587/587, 11/20 균형 정확도 0.978
node tests/decide_cases.mjs             # T-07~T-12, T-14 판단 18개 (센서·미세먼지·비·닫기·1분 간격·사람 수·Earth-2·교실 상황)
node tests/api_smoke.mjs [주소]          # T-03~T-06, T-13, T-15 서버 함수 15개
python tools/export_model.py --joblib state_classifier.joblib   # HAIP 원본으로 model.json 교체
```

## 배포

1. Supabase: Vercel Marketplace로 만들었다 (`vercel integration add supabase`) → `SUPABASE_URL`·`SUPABASE_SECRET_KEY`가 Vercel 환경 변수에 자동으로 들어감. 테이블은 `supabase/schema.sql`(처음) 또는 `supabase/migrate_v2.sql`(v1 테이블이 있을 때)
2. Vercel 환경 변수: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY` (선택: `GEMINI_MODEL`, `SCHOOL_LAT`, `SCHOOL_LON` — 기본값 36.5765, 128.2440)
3. `main`에 push하면 Vercel이 자동으로 배포한다 (GitHub 연결: 2026-11-30). 환경 변수만 바꿨을 때는 `vercel deploy --prod`로 다시 배포
4. 배포 주소로 `node tests/api_smoke.mjs https://hwangi-alimi.vercel.app`

secret 키·Gemini 키는 코드·GitHub·포스터 어디에도 넣지 않는다.

## 한계

- HAIP 상태 정답은 K-means로 만든 라벨이고 49시간·교실 1곳 기록이다. "탁해지는 중"은 CO₂를 잰 것이 아니라 온도·절대습도 상승으로 어림한 것
- 사람 수 규칙(20·40·60분), 판단 기준(10분·15분·18℃)은 사람이 정한 값
- '창문 열려 있어요' 상태와 '마지막 환기'는 누른 사람이 기록한 것이라, 누르지 않으면 모른다 (센서가 있으면 교실이 식는 것으로 '이제 닫으세요'를 따로 알려 준다)
- 미세먼지는 CAMS 예보 모델 값이라 측정소 실측과 다를 수 있음. AIFS는 6시간 간격 예보를 Open-Meteo가 1시간 간격으로 이어 채운 값
- Earth-2는 Colab 서버가 켜져 있을 때만 쓰인다
- F-07 AI 변환은 Gemini 무료 키라 1분에 보낼 수 있는 횟수가 적다. 여러 명이 연달아 쓰면 "버튼으로 골라 주세요"가 뜬다 (버튼은 항상 동작)

## 출처

- 8분대 HAIP 교실 상태 분류 모델, 8분대 DS 측정 기록
- Open-Meteo 날씨·대기질 API (CC BY 4.0), CAMS 대기질 예보, ECMWF AIFS
- Google Gemini API (F-07 문장 → 교실 상황)
- NVIDIA Earth-2 FourCastNet (Earth2Studio, Apache 2.0) — Colab 예보 서버
- 학교보건법 시행규칙 (실내온도 18~28℃), 환경부 미세먼지 예보 등급
- 다른 분대 서비스 '창문 타이밍'의 흐름(한 줄 화면, 사람 수 선택 → 지금 열까? → 답)을 참고함 (선생님 허락, 코드는 새로 작성)
- Pretendard (SIL OFL 1.1)
