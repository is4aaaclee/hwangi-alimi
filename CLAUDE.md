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

## 서비스 (2026-11-30 정리: '지금 창문 열까 말까 추천'만)
한 화면: 추천 칠판 → 교실 안(① 사람 수, ② 교실 상태 여러 개, 접는 메뉴 '센서가 있으면') → 바깥(날씨·미세먼지·AI 예보).
추천 문장은 "지금 여세요 / 짧게 3분만 / 닫아 두세요 / 그대로 두세요" + 이유 [교실 안] [바깥] [AI 예보]. 답을 바꾸면 바로 /api/decide를 다시 부른다.
**아무것도 저장하지 않는다** (화면 모드만 localStorage). 서버 기록·Supabase·로그인 없음.
**넣지 않는 것 (사용자 결정):** 몇 분 열지 계산(N분·열 시간 k), 카운트다운, 창문 열었어요/닫았어요·사건 기록, 마지막 환기 규칙, 상황 자동 꺼짐(30분 등), Gemini 자유 입력, Earth-2 주소 입력, 기록 보기 화면.
micro:bit는 '센서가 있으면' 메뉴 안의 선택 기능이다 — 소개·화면에서 앞세우지 않는다.

| 번호 | 기능 | 파일 |
|---|---|---|
| F-01 [AI] | 추천 칠판 | `main.js` refresh/renderBoard → `api/decide.js` → `api/_lib/decide.js` decide |
| F-02 [AI] | 교실 안: ① 사람 수 ② 교실 상태 + (선택) micro:bit + HAIP 모델 | `index.html`, `main.js`, `api/_lib/decide.js` judgeIndoor, `analyze.js`·`features.js`·`forest.js`·`rules.js` |
| F-03 [AI] | 바깥: 날씨·미세먼지·ECMWF AIFS 예보 | `api/outside.js` → `api/_lib/outside.js` (AIFS_MODELS = `ecmwf_aifs025_single`), `main.js` renderOutside |
| F-04 | 화면 모드 (자동·밝게·어둡게) | 두 줄짜리 `<head>` 스크립트(깜빡임 방지) + `theme.js`, `style.css` `:root[data-theme="dark"]` |

- 교실 상태 이름(`stuffy`·`smell`·`purifier_red`·`cold`·`heater_broken`)은 `decide.js` FEELINGS = `index.html` data-feel 이 같아야 한다 ('ok' = 괜찮아요, 서버로 보내지 않음)
- 추천 규칙·API: `README.md`
- **배포:** https://hwangi-alimi.vercel.app — `main`에 push하면 자동 배포. 환경 변수 필요 없음 (Supabase 연동은 2026-11-30에 프로젝트에서 끊음, 데이터베이스는 남아 있음)
- **시험 (2026-11-30):** verify_port 587/587·0.978 / decide_cases 18개 / api_smoke 7개 통과

## 명령어
```bash
node dev-server.mjs                     # 진짜 날씨로 로컬 실행
OUTSIDE_FIXTURE=tests/fixtures/outside.json node dev-server.mjs   # 가짜 날씨로
node tests/verify_port.mjs      # 587/587 + 0.978 (시각 기준 특징으로도 그대로)
node tests/decide_cases.mjs     # 추천 규칙 18개 (T-06~T-10)
node tests/api_smoke.mjs [주소]  # 서버 함수 7개 (T-03~T-05)
```

## 다음 할 일 (12/5까지)
1. DS에게 받은 센서 블록으로 micro:bit 프로그램 완성(README) → 교실에서 크롬으로 연결 확인
2. 결과보고서 → 포스터. 바뀐 점: `_handover/HISTORY.md` 6번 + 위 '넣지 않는 것'

## 주의
- 상태 라벨은 K-means로 만든 것(실제 사건 아님) — 결과를 과장하지 말 것
- 추천 규칙(사람 많음·교실 상태·미세먼지 36·81·짧게 3분, HAIP '데워지는 중' 10분)은 사람이 정한 값 — AI 성능과 구분해서 설명
- DS 데이터 시각: `Time (seconds)` + 시작 2026-11-18 16:00:00 (KST, 시간대 변환 없이 처리)
