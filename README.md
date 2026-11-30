# 환기 알리미

**지금 창문을 열지 말지 추천**만 하는 교실용 웹 화면.
교실에 사람이 얼마나 있는지, 교실이 어떤지(답답함·냄새·공기청정기 등), 바깥 미세먼지·비·AI 날씨 예보를 함께 보고
"지금 여세요 / 짧게 3분만 / 닫아 두세요 / 그대로 두세요" 중 하나와 그 이유를 보여 준다.

- **배포 주소:** https://hwangi-alimi.vercel.app
- **시험 (2026-11-30):** `verify_port` 587/587 · 균형 정확도 0.978 / `decide_cases` 18개 통과 / `api_smoke` 7개 통과 (진짜 날씨, AI 예보 `ecmwf_aifs025_single` 24칸)

## 기능

| 번호 | 기능 | 완성 확인 기준 |
|---|---|---|
| F-01 | 추천 칠판 **[AI]** | 추천 한 문장과 이유 2~3줄([교실 안] [바깥] [AI 예보])이 보인다. 아래 질문의 답을 바꾸면 바로 바뀐다 |
| F-02 | 교실 안: 질문 두 개 + (선택) 센서 **[AI]** | ① 사람 수(적음·보통·많음), ② 교실 상태(여러 개)를 고른다. 센서가 있으면 '센서가 있으면' 메뉴에서 micro:bit를 연결해 8분대 HAIP 모델의 '탁해지는 중'도 판단에 넣는다 (AI는 센서가 있을 때) |
| F-03 | 바깥: 날씨·미세먼지·AI 예보 **[AI]** | 기온·비·초미세먼지와 ECMWF AIFS(AI 날씨 모델) 예보 6칸이 뜬다 |
| F-04 | 화면 모드 (자동·밝게·어둡게) | 고른 값이 새로고침해도 남고, '자동'은 컴퓨터 설정을 따른다. 처음 그릴 때 깜빡이지 않는다 |

아무것도 저장하지 않는다 (화면 모드만 이 브라우저에 남는다). 서버에도 기록을 남기지 않는다.

## 추천 규칙 (`api/_lib/decide.js`)

**열어야 함** = 다음 중 하나라도 있으면
- ① 사람 '많음'
- ② '답답하고 졸려요' · '냄새나요' · '공기청정기가 빨간색이에요'
- (센서가 있으면) HAIP 모델이 '데워지는 중'을 10분 넘게 냄 = 탁해지는 중 (`api/_lib/rules.js`)

| | 추천 |
|---|---|
| 열 이유가 없음 | **그대로 두세요** |
| 열어야 함 + 바깥 미세먼지 나쁨 (PM2.5 ≥ 36 또는 PM10 ≥ 81) | **닫아 두세요** (공기청정기를 켜세요) |
| 열어야 함 + 비 오는 중 | **짧게 3분만** |
| 열어야 함 + '추워요' 또는 '히터가 안 돼요' | **짧게 3분만** |
| 열어야 함 (그 밖) | **지금 여세요** |
| 사람 수도 교실 상태도 아직 안 고름 | 사람 수를 골라 주세요 |

- '괜찮아요'는 다른 상태와 같이 고를 수 없다 (누르면 나머지가 꺼진다)
- AI 예보(ECMWF AIFS)는 앞으로 3시간 안에 비 소식이 있으면 이유 줄에 알려 준다

## 구조

```
[교실 컴퓨터 브라우저] index.html · main.js · theme.js · style.css
   │ ① 사람 수 · ② 교실 상태 (화면에만, 저장 안 함)
   ├─ GET  /api/outside ─▶ Open-Meteo 날씨·대기질·ECMWF AIFS (10분 캐시)
   ├─ POST /api/decide  ─▶ ★ 추천 규칙 + (센서가 있으면) HAIP 모델(model.json)
   └─ (선택) USB(Web Serial) ── [micro:bit: 1분마다 "온도,습도"]
```

## API

| 요청 | 보내는 것 | 받는 것 |
|---|---|---|
| `GET /api/outside` | – | `{ now{temp,precip,rh}, next[], air{pm25,pm10}, ai{name,model,points[]}, sources, errors }` · 실패 `502` |
| `POST /api/decide` | `{ people?: "few"\|"some"\|"many", feelings?: ["stuffy","smell","purifier_red","cold","heater_broken"], rows?: [{time,temp,humid}] (센서 최근 2시간), outside? }` | `{ decision{action,title,sub?,reasons[]}, indoor, outside }` · 잘못된 값 `400` · GET `405` |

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
크롬·엣지에서 '센서가 있으면' → 'micro:bit 연결'. 모델 특징은 '시각 기준'(지금·5·10·15·20·25분 전, ±1분)으로 계산하므로 1분 간격이어도 학습 때(5분 간격)와 같은 뜻이다. 첫 HAIP 판정까지 25분. 센서 없이 보여 줄 때는 '시연 입력'(DS 기록 11/19 아침을 2초에 5분씩).

## 명령어

```bash
node dev-server.mjs                     # 진짜 날씨로 로컬 실행 → http://localhost:3000
OUTSIDE_FIXTURE=tests/fixtures/outside.json node dev-server.mjs   # 가짜 날씨로 (인터넷 없이)
node tests/verify_port.mjs              # T-01·T-02 model.json == Python 587/587, 11/20 균형 정확도 0.978
node tests/decide_cases.mjs             # T-06~T-10 추천 규칙 18개
node tests/api_smoke.mjs [주소]          # T-03~T-05 서버 함수 7개
python tools/export_model.py --joblib state_classifier.joblib   # HAIP 원본으로 model.json 교체
```

## 배포

`main`에 push하면 Vercel이 자동으로 배포한다 (또는 `vercel deploy --prod`). 환경 변수는 필요 없다 (선택: `SCHOOL_LAT`, `SCHOOL_LON` — 기본값 36.5765, 128.2440).

## 한계

- HAIP 상태 정답은 K-means로 만든 라벨이고 49시간·교실 1곳 기록이다. "탁해지는 중"은 CO₂를 잰 것이 아니라 온도·절대습도 상승으로 어림한 것
- 추천 규칙(사람 많음·교실 상태·미세먼지 등급·3분)은 사람이 정한 것이다. AI는 HAIP 모델(센서가 있을 때)과 ECMWF AIFS 예보에 쓰인다
- 미세먼지는 CAMS 예보 모델 값이라 측정소 실측과 다를 수 있음. AIFS는 6시간 간격 예보를 Open-Meteo가 1시간 간격으로 이어 채운 값

## 출처

- 8분대 HAIP 교실 상태 분류 모델, 8분대 DS 측정 기록
- Open-Meteo 날씨·대기질 API (CC BY 4.0), CAMS 대기질 예보, ECMWF AIFS (`ecmwf_aifs025_single`)
- 환경부 미세먼지 예보 등급
- 다른 분대 서비스 '창문 타이밍'의 흐름(사람 수 선택 → 추천)을 참고함 (선생님 허락, 코드는 새로 작성)
- Pretendard (SIL OFL 1.1)
