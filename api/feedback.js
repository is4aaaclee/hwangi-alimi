// POST /api/feedback — 판정이 맞았는지(👍/👎)와 메모를 저장한다
// 요청: { sessionId, kind: "segment"|"overall", segmentStart, segmentEnd, state, verdict: "up"|"down", note }
import { supabaseReady, insertRow } from './_lib/supabase.js';
import { STATE_INFO } from './_lib/rules.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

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
  if (!['segment', 'overall'].includes(b.kind)) return res.status(400).json({ error: 'kind 값이 맞지 않아요.' });
  if (b.verdict != null && !['up', 'down'].includes(b.verdict)) return res.status(400).json({ error: 'verdict 값이 맞지 않아요.' });
  if (b.sessionId != null && !UUID.test(b.sessionId)) return res.status(400).json({ error: 'sessionId 값이 맞지 않아요.' });
  if (b.kind === 'segment' && (!TIME.test(b.segmentStart || '') || !TIME.test(b.segmentEnd || '') || !(b.state in STATE_INFO))) {
    return res.status(400).json({ error: '구간 정보가 맞지 않아요.' });
  }
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 300) : '';
  if (b.verdict == null && !note) return res.status(400).json({ error: '👍/👎를 고르거나 메모를 써 주세요.' });

  if (!supabaseReady()) return res.status(503).json({ error: '저장 설정이 아직 안 되어 있어요 (Supabase 환경 변수 없음).' });

  try {
    await insertRow('feedback', {
      session_id: b.sessionId ?? null,
      kind: b.kind,
      segment_start: b.kind === 'segment' ? b.segmentStart : null,
      segment_end: b.kind === 'segment' ? b.segmentEnd : null,
      state: b.kind === 'segment' ? b.state : null,
      verdict: b.verdict ?? null,
      note: note || null,
    });
    return res.status(201).json({ ok: true });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: '저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.' });
  }
}
