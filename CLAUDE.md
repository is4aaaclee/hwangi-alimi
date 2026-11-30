# 환기 알리미 — Claude 작업 안내

교실 온도·습도로 8분대 HAIP 교실 상태 분류 모델(랜덤포레스트)을 돌려 창문 안내를 보여 주는 웹 서비스.
정적 화면(`index.html`·`style.css`·`app.js`·`live.js`) + Vercel 서버 함수(`api/`) + Supabase 저장. 빌드 단계 없음, 외부 패키지 없음.
자세한 구조·API·배포 순서는 `README.md`.

## 기능

| 번호 | 기능 | 파일 |
|---|---|---|
| F-01 | 기록 올리고 상태 판정 **[AI]** | `app.js` → `api/classify.js` |
| F-02 | 재생 모드(칠판) **[AI]** | `app.js` |
| F-03 | 하루 환기 리포트 | `app.js`, `api/_lib/analyze.js` |
| F-04 | 판정 피드백(👍/👎·메모) | `app.js` → `api/feedback.js` |
| F-05 | 실시간 상태 판정 **[AI]** — micro:bit(Web Serial 115200, "온도,습도") → 5분 칸 → localStorage → `/api/classify { live: true }` | `live.js` |
| F-06 | 사건 기록 — '창문 열었어요·닫았어요·히터 켰어요' → `/api/feedback { kind: 'event' }` | `live.js` → `api/feedback.js` |

F-01~F-04는 '지난 기록 다시 보기(시연용)', F-05·F-06이 첫 화면의 실시간 모드다.

## 꼭 지킬 것

- **키를 어디에도 넣지 않는다.** Supabase secret 키는 Vercel 환경 변수(`SUPABASE_URL`, `SUPABASE_SECRET_KEY`)에만 있다. 코드·커밋·채팅·README에 키나 Supabase 주소를 쓰지 않는다. 키가 필요하면 사용자가 `! vercel env add ...`로 직접 넣는다.
- **공개 저장소다.** 커밋 작성자는 GitHub noreply 이메일. 학교 계정 이메일·실명을 파일이나 커밋에 넣지 않는다. `_handover/`, `클라우드_세션_메모_*.md`, `VSCode_첫_메시지.txt`, `.env*`, `.vercel/`은 git에 올리지 않는다.
- **코드 주석은 한국어로**, 학생이 발표 때 설명할 수 있게 "무엇을·왜"를 쓴다. 화면 문구도 쉬운 한국어(해요체).
- **큰 변경은 계획을 먼저 보여 주고 확인을 받은 뒤** 고친다.
- 데이터는 화면에 넣을 때 `textContent`로만 넣는다 (`innerHTML` 금지).

## 서로 맞춰야 하는 것

- 사건 종류 `window_open` / `window_close` / `heater_on`: `api/feedback.js`의 `EVENTS` = `supabase/schema.sql`의 `event_type` check = `live.js`의 `EVENT_KO`.
- `feedback.kind` 값: `feedback.js` 검사 = `schema.sql` check (`segment`, `overall`, `event`).
- 5분 간격·6칸(30분) 기준: `api/_lib/features.js`(간격 4~6분, 앞 5칸 준비 중) = `live.js`의 `STEP_MIN`·`NEED`·`readyCount`.
- 온도·습도 범위(-20~60℃, 0~100%): `analyze.js`의 `validateRows` = `live.js`의 `handleLine`.
- `schema.sql`을 바꾸면 이미 만든 DB용 `alter` 문도 같은 파일에 주석으로 남긴다.

## 모델

- `api/_lib/model.json` = HAIP 노트북과 같은 코드·`random_state`로 다시 학습한 나무 200그루. 손으로 고치지 않는다.
- 바꿀 때: `python tools/export_model.py --joblib state_classifier.joblib` → `node tests/verify_port.mjs`가 587/587이어야 한다.
- 안내 규칙(사람이 정한 것)은 `api/_lib/rules.js` — 모델과 따로 고칠 수 있다.

## 실행·시험

```bash
node dev-server.mjs                        # http://localhost:3000 (Vercel과 같은 req/res)
node tests/verify_port.mjs                 # T-01·T-02 모델 이식 확인
node tests/api_smoke.mjs [주소]             # T-03~T-08 서버 함수 (dev-server 켠 상태에서, 주소를 주면 배포본 시험)
```

Supabase 환경 변수가 없으면 피드백·사건 저장은 503이 정상이다 (시험은 201 또는 503을 통과로 본다).

## 배포

- Vercel 프로젝트 `hwangi-alimi` (Framework Preset: Other, 빌드 없음). 주소 https://hwangi-alimi.vercel.app
- `vercel deploy` (프리뷰) → 확인 → `vercel deploy --prod`. 배포 뒤 `node tests/api_smoke.mjs https://hwangi-alimi.vercel.app`.
- 버전 태그: `v1.0` (F-01~F-04), 실시간 모드가 들어간 뒤 `v1.1`.
