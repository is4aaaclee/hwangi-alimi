// POST /api/feedback — 판정이 맞았는지(👍/👎)와 메모, 그리고 교실에서 일어난 사건을 저장한다
// 요청(판정 피드백): { sessionId, kind: "segment"|"overall", segmentStart, segmentEnd, state, verdict: "up"|"down", note }
// 요청(F-06 사건):   { kind: "event", eventType: "window_open"|"window_close"|"heater_on", eventTime: "2026-11-30 09:25", note }
import { supabaseReady, insertRow } from './_lib/supabase.js';
import { STATE_INFO } from './_lib/rules.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
// 사건 종류 — supabase/schema.sql의 event_type check 조건과 똑같이 맞춘다
const EVENTS = ['window_open', 'window_close', 'heater_on'];

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'POST 요청만 받아요.' });
  }
  let b = req.body;
  if (typeof b === 'string') {
    try { b = JSON.parse(b); } catch { return res.status(400).json({ error: '요청 형식(JSON)이 맞지 않아요.' }); }
  }
  b = b || {};

  // 서버에서 한 번 더 검사 — 브라우저에서 온 값은 믿지 않는다
  if (!['segment', 'overall', 'event'].includes(b.kind)) return res.status(400).json({ error: 'kind 값이 맞지 않아요.' });
  // 사건(event)은 종류와 시각이 꼭 있어야 한다. 👍/👎·메모는 없어도 된다 (버튼 한 번으로 저장)
  if (b.kind === 'event' && (!EVENTS.includes(b.eventType) || !TIME.test(b.eventTime || ''))) {
    return res.status(400).json({ error: '사건 정보가 맞지 않아요.' });
  }
  if (b.verdict != null && !['up', 'down'].includes(b.verdict)) return res.status(400).json({ error: 'verdict 값이 맞지 않아요.' });
  if (b.sessionId != null && !UUID.test(b.sessionId)) return res.status(400).json({ error: 'sessionId 값이 맞지 않아요.' });
  if (b.kind === 'segment' && (!TIME.test(b.segmentStart || '') || !TIME.test(b.segmentEnd || '') || !(b.state in STATE_INFO))) {
    return res.status(400).json({ error: '구간 정보가 맞지 않아요.' });
  }
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 300) : '';
  if (b.kind !== 'event' && b.verdict == null && !note) return res.status(400).json({ error: '👍/👎를 고르거나 메모를 써 주세요.' });

  if (!supabaseReady()) return res.status(503).json({ error: '저장 설정이 아직 안 되어 있어요 (Supabase 환경 변수 없음).' });

  try {
    await insertRow('feedback', {
      session_id: b.sessionId ?? null,
      kind: b.kind,
      // 사건은 '일어난 시각'을 segment_start 열에 넣는다 (열을 새로 만들지 않고 같이 쓴다)
      segment_start: b.kind === 'segment' ? b.segmentStart : b.kind === 'event' ? b.eventTime : null,
      segment_end: b.kind === 'segment' ? b.segmentEnd : null,
      state: b.kind === 'segment' ? b.state : null,
      // event_type은 사건일 때만 넣는다 → 예전 테이블(열 없음)에서도 판정 피드백 저장은 그대로 된다
      ...(b.kind === 'event' ? { event_type: b.eventType } : {}),
      verdict: b.kind === 'event' ? null : (b.verdict ?? null),
      note: note || null,
    });
    return res.status(201).json({ ok: true });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: '저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.' });
  }
}
