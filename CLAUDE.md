# CLAUDE.md — 환기 알리미 (JOINT 연합프로젝트 8분대 · PPSD)

이 파일은 claude.ai 대화에서 이어받은 작업 메모다. 새 세션은 먼저 이 파일과 `_handover/HISTORY.md`를 읽는다.

## 나(사용자)와 과제
- 고등학생, 분대의 **PPSD 자리** (HAIP는 다른 분대원). 과목: PPSD (Principles and Practice of SW Development), 2026-2학기
- JOINT 연합프로젝트: DS(데이터 진단) → HAIP(AI 처방) → **PPSD(소프트웨어로 치료)**. PPSD는 HAIP 모델을 웹 서비스로 감싸 배포하고, 실제 사용자 피드백으로 고친다
- 기간: 2026-11-09 ~ 12-05 (제출 기한은 별도 안내). 제출물: **결과보고서 PDF**(먼저) → **결과포스터 PDF**(보고서 요약)
- 과제 원문: `_handover/docs/과제자료/` (과제 안내 2개, 작성 가이드 2개, 보고서 템플릿, 포스터 구조 예시 2개). 처음 기획서: `_handover/docs/분대자료/처음_기획서.pdf`

## 반드시 지킬 과제 규칙
- 같은 분대 HAIP 모델을 먼저 쓴다 (지금 그렇게 하고 있음). 바꾸면 같은 테스트 자료로 비교한 결과와 이유를 쓴다
- 배포는 Vercel 기본. 분대원이 아닌 **실제 사용자 5명 이상** 테스트, 피드백으로 고친 **v1.1** 배포, GitHub 태그 v1.0·v1.1
- 숫자는 실제로 잰 값만. 사람 이름 금지(역할로). **API 키·비밀번호는 코드·커밋·캡처·문서 어디에도 넣지 않는다**
- 기능 번호(F-01…)를 보고서·포스터 전체에서 똑같이 쓴다
- 보고서: A4 8~12쪽, 11pt, Google Docs 템플릿, 부록 없음, 핵심 코드 한 곳 30줄 이하 + 줄마다 내 말로 설명. **"내가 설명할 수 있는 것만 쓴다"** → 코드를 바꿀 때는 내가 이해할 수 있게 한국어 주석과 설명을 함께 줄 것
- 포스터: A2 세로, 영어+한국어 병기, 제목 72pt·칸 제목 36pt·본문 20pt·표/코드/캡션 16pt 이상, 배포 주소 넣지 않음, 구조는 예시와 같게 디자인은 새로
- 보고서 8장: Claude Code에 맡긴 것 / 직접 한 것 표 + 대표 프롬프트 2~3개 → 중요한 프롬프트는 기록해 둘 것

## 서비스 (v2, 2026-11-30 방향 전환 — 코드 완성 · 배포 전)
v1(11/18~20 기록 되짚기)은 "매일 쓸 수 없다"는 이유로 첫 화면에서 내리고 records.html로 옮겼다.
v2 첫 화면: **지금 창문 열까?** — 가운데 한 줄 흐름: ① 지금 사람은? → ② 교실 상황은?(있으면) → [지금 열까?] → 바로 아래에 답과 이유. 판단 = 교실 안(사람 수·마지막 환기, 선택: micro:bit + 8분대 HAIP 모델) × 교실 상황 × 바깥(Open-Meteo 날씨·미세먼지 + AI 예보: Earth-2 Colab 서버 → 없으면 ECMWF AIFS) → "지금 창문을 여세요 / 잠깐만 여세요 / 그대로 두세요 / 닫아 두세요 / 이제 닫으세요". 머리말의 창문 버튼으로 열림·닫힘을 기록한다.
**몇 분 열지는 말하지 않는다** (2026-11-30 사용자 결정: 'N분 여세요'·카운트다운·열 시간 계수 k를 뺌). micro:bit는 '센서가 있으면' 접는 메뉴 안의 선택 기능이다 — 소개·화면에서 앞세우지 않는다.
원칙: 덥다·춥다(사람이 느끼는 것)는 말하지 않는다. 못 느끼는 것(탁해지는 공기, 닫을 때)만 알려 준다.
다른 분대 '창문 타이밍'(Earth-2 바깥 판단, 사람 수 선택, 열기→닫기)의 흐름을 참고함 — 선생님 허락. 플러스 알파 = 교실 안 HAIP 판단, 우리 교실 기록으로 계산한 열 시간, Colab이 꺼져도 AIFS로 AI 예보 유지.

| 번호 | 기능 | 파일 |
|---|---|---|
| F-01 [AI] | 지금 창문 열까? | `main.js` refresh/renderBoard → `api/decide.js` → `api/_lib/decide.js` |
| F-02 [AI] | 교실 안: 사람 수 + 마지막 환기 (선택: 센서가 있으면 micro:bit + HAIP 모델로 더 정확하게) | `main.js`, `api/_lib/decide.js` judgeIndoor, `features.js`(시각 기준), `forest.js`, `rules.js` |
| F-03 [AI] | 바깥 (날씨·미세먼지·AI 예보) | `api/outside.js` → `api/_lib/outside.js`, `main.js` loadEarth2 |
| F-04 | 창문 상태 (열었어요·닫았어요) | `main.js` setWindow / renderWindow |
| F-05 [AI] | 기록 보기 (v1 화면) | `records.html`, `records.js` → `api/classify.js` |
| F-06 | 사건 기록 | `main.js` logEvent → `api/feedback.js` (kind 'event') |
| F-07 [AI] | 교실 상황 알려 주기 (버튼 5개: 사람이 켜고 끈다, 자동으로 꺼지지 않음 + 자유 입력 → Gemini) | `main.js` setSituation → `api/decide.js` situations → `api/_lib/decide.js` SITUATIONS / `api/situation.js` |
| F-08 | 화면 모드 (자동·밝게·어둡게) | 두 HTML `<head>`의 짧은 스크립트(깜빡임 방지) + `theme.js`, `style.css` `:root[data-theme="dark"]` |

- 저장: `supabase/schema.sql`(새 프로젝트) / `supabase/migrate_v2.sql`(v1 테이블이 이미 있으면)
- 환경 변수: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, (선택) `GEMINI_MODEL`, `SCHOOL_LAT`, `SCHOOL_LON`
- 상황 이름 5개(`purifier_red` 등)는 `decide.js` SITUATIONS = `feedback.js` EVENTS(`situation_…`) = `schema.sql`·`migrate_v2.sql` event check = `main.js` SIT_KO·`index.html` data-sit 가 같아야 한다
- F-07 자유 입력 문장은 저장하지 않는다 (개인정보). 저장하는 것은 상황 이름과 `note`('버튼'/'AI 변환')뿐
- **배포:** https://hwangi-alimi.vercel.app · 태그 `v2.0` (2026-11-30) · `main`에 push하면 자동 배포 (환경 변수만 바꾸면 `vercel deploy --prod`)
- **시험 결과 (2026-11-30):** verify_port 587/587·0.978 / decide_cases 18개 / api_smoke 15개 통과 (배포 주소에서 피드백 저장 201)
- 판단 규칙·근거·API: `README.md`

## 명령어
```bash
OUTSIDE_FIXTURE=tests/fixtures/outside.json node dev-server.mjs   # 가짜 날씨로 로컬 실행
node tests/verify_port.mjs      # 587/587 + 0.978 (시각 기준 특징으로도 그대로)
node tests/decide_cases.mjs     # 판단 시험 18개 (T-07~T-12, T-14 교실 상황)
node tests/api_smoke.mjs [주소]  # 서버 시험 15개 (T-03~T-06, T-13, T-15)
```

## 다음 할 일 (12/5까지)
1. ~~열 시간 k~~ → 2026-11-30 '몇 분 열지' 기능을 빼면서 cooling.js·cooling.json·fit_cooling 도구도 지움
2. ~~AIFS models 값~~ → `ecmwf_aifs025_single` (2026-11-30 확인)
3. ~~Supabase·배포·태그 v2.0~~ (2026-11-30). 시험용 줄은 2026-11-30에 지워 feedback·sessions 0줄에서 사용자 테스트 시작
   ※ `node tests/api_smoke.mjs <배포 주소>`를 돌리면 시험용 feedback 2줄·sessions 1줄이 다시 생긴다 (note '이때 창문 열었음', event 'situation_stuffy_sleepy' 09:00, file_name 'ds_squad08_sungheun_dataset.csv') — 사용자 테스트 중에는 배포 주소로 돌리지 말 것
4. DS에게 받은 센서 블록으로 micro:bit 프로그램 완성(README) → 교실에서 크롬으로 연결 확인
5. 사용자 5명 이상 테스트 (교실에서 켜 두거나 '시연 입력') → 피드백 반영 v1.1
6. 결과보고서 → 포스터. 바뀐 점: `_handover/HISTORY.md` 6번

## 주의
- 상태 라벨은 K-means로 만든 것(실제 사건 아님) — 결과를 과장하지 말 것
- 판단 기준 10분/15분/18℃, 사람 수 20·40·60분, 미세먼지 36·81은 사람이 정한 값 — AI 성능과 구분해서 설명
- DS 데이터 시각: `Time (seconds)` + 시작 2026-11-18 16:00:00 (KST, 시간대 변환 없이 처리)
