// POST /api/classify — 기록을 받아 AI로 교실 상태를 판정하고 하루 리포트를 돌려준다
// 요청: { fileName, rows: [{ time: "2026-11-19 09:55", temp: 18.74, humid: 35.6 }, ...] }
// 응답: { sessionId, model, states, results, segments, alerts, days, warnings }
import { analyze, validateRows, modelInfo, STATE_INFO } from './_lib/analyze.js';
import { supabaseReady, insertRow } from './_lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'POST 요청만 받아요.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { return res.status(400).json({ error: '요청 형식(JSON)이 맞지 않아요.' }); }
  }
  const problem = validateRows(body?.rows);
  if (problem) return res.status(400).json({ error: problem });

  const out = analyze(body.rows); // ← AI 모델이 도는 곳

  // 판정 기록 저장 (실패해도 결과는 보여 준다)
  // live: true = 실시간 모드. 5분마다 같은 기록을 다시 보내므로 sessions에 쌓지 않는다
  let sessionId = null;
  if (supabaseReady() && body.live !== true) {
    try {
      sessionId = await insertRow('sessions', {
        file_name: String(body.fileName || '').slice(0, 120) || null,
        rows_count: out.results.length,
        first_time: out.results[0].time,
        last_time: out.results[out.results.length - 1].time,
        open_alerts: out.alerts.filter((a) => a.action === 'open').length,
        close_alerts: out.alerts.filter((a) => a.action === 'close').length,
        summary: out.days,
      }, true);
    } catch (e) {
      console.error(e);
      out.warnings.push('판정 기록을 저장하지 못했어요 (결과 보기에는 문제 없음).');
    }
  }

  return res.status(200).json({ sessionId, model: modelInfo(), states: STATE_INFO, ...out });
}
