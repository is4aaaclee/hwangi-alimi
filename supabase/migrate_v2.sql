-- v2 변경: feedback 테이블에 '사건 기록'(창문 열었어요/닫았어요/히터 켰어요)을 넣을 수 있게 한다
-- Supabase 대시보드 > SQL Editor에 붙여 넣고 Run (schema.sql을 이미 실행한 프로젝트에서 한 번만)
alter table public.feedback drop constraint if exists feedback_kind_check;
alter table public.feedback add constraint feedback_kind_check check (kind in ('segment', 'overall', 'event'));
alter table public.feedback add column if not exists event text check (event in ('window_open', 'window_close', 'heater_on'));
alter table public.feedback add column if not exists planned_min int;   -- 안내한 열기 시간(분)
alter table public.feedback add column if not exists actual_min int;    -- 실제로 열어 둔 시간(분)
-- 사건 시각은 segment_start 칸에 넣는다 (예: 2026-12-01 10:50)

-- F-07 교실 상황 사건 이름을 더한다 (위 줄을 이미 실행했어도 다시 실행해도 된다)
alter table public.feedback drop constraint if exists feedback_event_check;
alter table public.feedback add constraint feedback_event_check check (event in ('window_open', 'window_close', 'heater_on',
  'situation_purifier_red', 'situation_heater_broken', 'situation_dirty_smell', 'situation_stuffy_sleepy', 'situation_too_cold'));
