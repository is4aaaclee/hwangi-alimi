# 환기 알리미 (v2)

교실 안 공기(micro:bit + 8분대 HAIP 모델)와 바깥 날씨·미세먼지·AI 날씨 예보를 함께 보고
**지금 창문을 열지, 몇 분 열지, 언제 닫을지** 알려 주는 웹 서비스.

사람이 몸으로 느끼는 덥다·춥다는 말하지 않는다. 사람이 못 느끼는 두 가지만 알려 준다:
① 교실 공기가 탁해지는 중(온도·절대습도가 함께 계속 오름) ② 이제 닫을 때.

## 기능

| 번호 | 기능 | 구분 | 완성 확인 기준 |
|---|---|---|---|
| F-01 | 지금 창문 열까? (교실 안 × 바깥 판단) **[AI]** | 꼭 필요 | 칠판에 "지금 N분 여세요 / 3분만 / 그대로 / 닫아 두세요 / 이제 닫으세요"와 이유가 1분마다 새로 뜬다 |
| F-02 | 교실 안: micro:bit 연결 + HAIP 상태 판정 **[AI]** | 꼭 필요 | 크롬에서 연결하면 1분마다 값을 받고, 25분 뒤부터 상태(안정·데워지는 중·히터 가동·환기·식는 중)가 뜬다. 센서가 없으면 사람 수로 어림 |
| F-03 | 바깥: 날씨·미세먼지·AI 예보 **[AI]** | 꼭 필요 | 기온·비·초미세먼지와 AI 예보 6칸이 뜬다. Earth-2 서버가 꺼져 있으면 ECMWF AIFS로 대신 |
| F-04 | 창문 열었어요 → N분 뒤 "이제 닫으세요" | 꼭 필요 | 누르면 카운트다운, 0이 되면 소리와 함께 "이제 닫으세요" |
| F-05 | 기록 보기 (기록 CSV 올려 되짚기) **[AI]** | 있으면 좋음 | records.html에서 DS 기록을 올리면 5분마다 상태와 안내가 나온다 (v1의 첫 화면) |
| F-06 | 사건 기록 (창문 열기·닫기·히터) | 꼭 필요 | 누른 기록이 이 기기와 Supabase `feedback`에 남는다 (HAIP 재학습용 실제 정답) |

## 판단 방법 (F-01)

| | 바깥 괜찮음 | 비 오는 중 | 미세먼지 나쁨 (PM2.5 ≥ 36 또는 PM10 ≥ 81) |
|---|---|---|---|
| 교실 공기 탁해지는 중 | 지금 N분 여세요 | 3분만 짧게 | 닫아 두세요 (공기청정기) |
| 교실 괜찮음 | 그대로 두세요 | 그대로 | 그대로 |
| 교실이 15분 넘게 식는 중 | 이제 닫으세요 (열어 둔 걸 잊은 경우) | | |

- **교실 공기 탁해지는 중**: HAIP 모델이 '데워지는 중'을 10분 넘게 내면 (`api/_lib/rules.js`). 센서가 없거나 25분 치가 모이기 전에는 사람 수(많음 20분·보통 40분·적음 60분)와 마지막 환기 시각으로 어림
- **N분**: 1분에 떨어지는 온도 = k × (교실 온도 − 바깥 온도). k는 DS 기록의 환기 3번으로 맞춘 값(`tools/fit_cooling.py` → `api/_lib/cooling.json`). 교실이 18℃ 아래로 안 떨어지는 최대 시간(3~10분). k를 아직 안 맞췄으면 바깥 기온 규칙(10℃ 이상 10분, 0~10℃ 5분, 0℃ 미만 3분)
- **AI 예보**: Earth-2(Colab 서버, 켜져 있을 때) → ECMWF AIFS(Open-Meteo) → 일반 예보 순서. 앞으로 비 소식이 있으면 "그 전에 환기해 두세요"

## 구조

```
[교실 노트북 크롬] ── USB(Web Serial) ── [micro:bit: 1분마다 "온도,습도"]
   │ index.html · main.js
   ├─ GET  /api/outside  ─▶ Open-Meteo 날씨·대기질·ECMWF AIFS (10분 캐시)
   ├─ (선택) GET {Earth-2 Colab 주소}/forecast ─▶ NVIDIA Earth-2 FourCastNet
   ├─ POST /api/decide   ─▶ ★ HAIP 모델(model.json) + 판단 규칙 + 열 시간 계산
   └─ POST /api/feedback ─▶ Supabase feedback (사건 기록)
[records.html · records.js] ── POST /api/classify ─▶ HAIP 모델로 기록 되짚기 + Supabase sessions
```

## API

| 요청 | 보내는 것 | 받는 것 |
|---|---|---|
| `GET /api/outside` | – | `{ now{temp,precip,rh}, next[], air{pm25,pm10}, ai{name,points[]}, sources, errors }` · 실패 `502` |
| `POST /api/decide` | `{ rows?[{time,temp,humid}] (최근 2시간), people?, lastVentAt?, now, outside?, earth2? }` | `{ decision{action,minutes,title,reasons[]}, indoor, outside, vent }` · 잘못된 기록 `400` |
| `POST /api/classify` | `{ fileName, rows[] }` (최대 5000줄) | 상태·안내·하루 리포트 · `400` · `405` |
| `POST /api/feedback` | 구간 피드백 / 전체 의견 / `{kind:"event", event, at, plannedMin, actualMin, state}` | `201` · `400` · 저장 설정 없음 `503` |

## micro:bit 프로그램 (MakeCode → JavaScript)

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
node tests/decide_cases.mjs             # T-07~T-12 판단 (센서·미세먼지·비·닫기·1분 간격·사람 수·Earth-2)
node tests/api_smoke.mjs [주소]          # T-03~T-06, T-13 서버 함수
python tools/fit_cooling.py             # 열 시간 계수 k 맞추기 (인터넷 필요) → api/_lib/cooling.json
python tools/export_model.py --joblib state_classifier.joblib   # HAIP 원본으로 model.json 교체
```

## 배포

1. Supabase: 처음이면 `supabase/schema.sql`, v1을 이미 만들었으면 `supabase/migrate_v2.sql`을 SQL Editor에서 Run
2. Vercel 환경 변수: `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (선택: `SCHOOL_LAT`, `SCHOOL_LON` — 기본값 36.5765, 128.2440)
3. `python tools/fit_cooling.py`로 k를 맞춘 뒤 커밋·배포 → 배포 주소로 `node tests/api_smoke.mjs <주소>`

secret 키는 코드·GitHub·포스터 어디에도 넣지 않는다.

## 한계

- HAIP 상태 정답은 K-means로 만든 라벨이고 49시간·교실 1곳 기록이다. "탁해지는 중"은 CO₂를 잰 것이 아니라 온도·절대습도 상승으로 어림한 것
- 열 시간 k는 환기 3번으로 맞춘 어림값 (12:20 구간은 히터가 꺼진 영향이 섞였을 수 있음)
- 사람 수 규칙(20·40·60분), 판단 기준(10분·15분·18℃)은 사람이 정한 값
- 미세먼지는 CAMS 예보 모델 값이라 측정소 실측과 다를 수 있음. AIFS 모델 이름은 `ecmwf_aifs025_single` → `ecmwf_aifs025` 순서로 시도 (Open-Meteo 문서에서 확인 필요)
- Earth-2는 Colab 서버가 켜져 있을 때만 쓰인다

## 출처

- 8분대 HAIP 교실 상태 분류 모델, 8분대 DS 측정 기록
- Open-Meteo 날씨·대기질 API (CC BY 4.0), CAMS 대기질 예보, ECMWF AIFS
- NVIDIA Earth-2 FourCastNet (Earth2Studio, Apache 2.0) — Colab 예보 서버
- 학교보건법 시행규칙 (실내온도 18~28℃), 환경부 미세먼지 예보 등급
- 다른 분대 서비스 '창문 타이밍'의 흐름(사람 수 선택, 열기→닫기)을 참고함 (선생님 허락)
- Pretendard (SIL OFL 1.1)
