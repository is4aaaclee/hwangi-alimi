-- 환기 알리미 저장 구조 — Supabase 대시보드 > SQL Editor에 붙여 넣고 Run

-- 1) sessions: 기록 파일을 판정할 때마다 한 줄 (언제, 몇 줄, 알림 몇 번, 하루 리포트)
create table if not exists public.sessions (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  file_name    text,
  rows_count   int  not null,
  first_time   text,              -- 기록 첫 시각 (예: 2026-11-18 16:05)
  last_time    text,
  open_alerts  int,               -- '창문을 여세요' 안내 횟수
  close_alerts int,               -- '닫으세요' 안내 횟수
  summary      jsonb              -- 날짜별 리포트
);

-- 2) feedback: 판정이 맞았는지(👍/👎)와 메모 — 사용자 테스트 기록 + HAIP 재학습용 실제 정답
create table if not exists public.feedback (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  session_id    uuid references public.sessions(id) on delete set null,
  kind          text not null check (kind in ('segment', 'overall', 'event')),
  -- 사건 이름. situation_… 은 F-07 사람이 알려 준 교실 상황 (note에 '버튼' 또는 'AI 변환')
  event         text constraint feedback_event_check check (event in ('window_open', 'window_close', 'heater_on',
                  'situation_purifier_red', 'situation_heater_broken', 'situation_dirty_smell', 'situation_stuffy_sleepy', 'situation_too_cold')),
  planned_min   int,              -- 안내한 열기 시간(분)
  actual_min    int,              -- 실제로 열어 둔 시간(분)
  segment_start text,             -- 구간 시작, 사건이면 사건 시각 (예: 2026-11-19 09:45)
  segment_end   text,
  state         text,             -- AI가 낸 상태 (stable / gentle rise / sharp rise / falling)
  verdict       text check (verdict in ('up', 'down')),
  note          text check (char_length(note) <= 300)
);

-- 접근 규칙: RLS를 켜고 정책(policy)을 만들지 않는다
-- → 브라우저용(publishable/anon) 키로는 읽기·쓰기 모두 막힘
-- → Vercel 서버 함수만 secret 키로 넣는다 (secret 키는 RLS를 건너뜀)
alter table public.sessions enable row level security;
alter table public.feedback enable row level security;

grant usage on schema public to service_role;
grant select, insert on public.sessions, public.feedback to service_role;
