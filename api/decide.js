// POST /api/decide — 지금 창문 열까 말까? 추천 한 문장 + 이유
// 요청: { people?: "few"|"some"|"many", feelings?: ["stuffy", …] (② 교실 상태, 여러 개),
//         rows?: [{time, temp, humid}] (센서가 있으면 micro:bit 최근 기록), outside?: (/api/outside 응답) }
// 응답: { decision: { action, title, sub?, reasons[] }, indoor, outside }
import { decide, FEELINGS } from './_lib/decide.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'POST 요청만 받아요.' });
  }
  let b = req.body;
  if (typeof b === 'string') {
    try { b = JSON.parse(b); } catch { return res.status(400).json({ error: '요청 형식(JSON)이 맞지 않아요.' }); }
  }
  if (!b || typeof b !== 'object') return res.status(400).json({ error: '요청이 비어 있어요.' });
  // 브라우저에서 온 값은 믿지 않고 한 번 더 검사한다
  if (b.people != null && !['few', 'some', 'many'].includes(b.people)) return res.status(400).json({ error: 'people 값이 맞지 않아요.' });
  if (b.feelings != null && (!Array.isArray(b.feelings) || b.feelings.length > 5 || !b.feelings.every((f) => f in FEELINGS))) {
    return res.status(400).json({ error: 'feelings 값이 맞지 않아요.' });
  }
  if (b.rows && b.rows.length > 600) return res.status(400).json({ error: '기록은 최근 600줄(10시간)까지만 보내 주세요.' });
  const out = decide(b);
  if (out.error) return res.status(400).json({ error: out.error });
  return res.status(200).json(out);
}
