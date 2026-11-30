// POST /api/feedback — 판정이 맞았는지(👍/👎)와 메모를 저장한다
// 요청: { sessionId, kind: "segment"|"overall", segmentStart, segmentEnd, state, verdict: "up"|"down", note }
//   또는 { kind: "event", event: "window_open"|"window_close"|"heater_on"|"situation_…", at: "YYYY-MM-DD HH:MM", plannedMin, actualMin, state, source }
//   source(F-07): "button" 버튼으로 고름 / "ai" AI가 문장을 바꿈 — 원래 문장은 받지도 저장하지도 않는다
import { supabaseReady, insertRow } from './_lib/supabase.js';
import { STATE_INFO } from './_lib/rules.js';
import { SITUATIONS } from './_lib/decide.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
// 사건 이름 — supabase/schema.sql·migrate_v2.sql의 event check 조건과 똑같이 맞춘다
// F-07 상황은 'situation_' + 상황 이름 (예: situation_purifier_red)
const EVENTS = ['window_open', 'window_close', 'heater_on', ...Object.keys(SITUATIONS).map((s) => `situation_${s}`)];
const SOURCE_KO = { button: '버튼', ai: 'AI 변환' }; // note 칸에 남길 글
const smallInt = (v) => v == null || (Number.isInteger(v) && v >= 0 && v <= 240);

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
  if (b.kind === 'event') {
    // 사건 기록: 창문 열었어요/닫았어요/히터 켰어요 — HAIP 재학습용 실제 정답이 된다
    if (!EVENTS.includes(b.event) || !TIME.test(b.at || '') || !smallInt(b.plannedMin) || !smallInt(b.actualMin)) {
      return res.status(400).json({ error: '사건 정보가 맞지 않아요.' });
    }
    if (b.state != null && !(b.state in STATE_INFO)) return res.status(400).json({ error: 'state 값이 맞지 않아요.' });
    if (b.source != null && !(b.source in SOURCE_KO)) return res.status(400).json({ error: 'source 값이 맞지 않아요.' });
    if (!supabaseReady()) return res.status(503).json({ error: '저장 설정이 아직 안 되어 있어요 (Supabase 환경 변수 없음).' });
    try {
      await insertRow('feedback', { kind: 'event', event: b.event, segment_start: b.at, planned_min: b.plannedMin ?? null, actual_min: b.actualMin ?? null, state: b.state ?? null, note: SOURCE_KO[b.source] ?? null });
      return res.status(201).json({ ok: true });
    } catch (e) {
      console.error(e);
      return res.status(502).json({ error: '저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.' });
    }
  }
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
