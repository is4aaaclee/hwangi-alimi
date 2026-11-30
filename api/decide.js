// POST /api/decide — 지금 창문을 열까? (교실 안: HAIP 모델 또는 사람 수 / 바깥: 날씨·미세먼지·AI 예보)
// 요청: { rows?: [{time, temp, humid}] (micro:bit 최근 기록), people?: "few"|"some"|"many",
//         lastVentAt?: "YYYY-MM-DD HH:MM", now: "YYYY-MM-DD HH:MM", outside: (/api/outside 응답), earth2?: { points } }
//         situations?: ["purifier_red", …] (F-07 사람이 알려 준 상황, 30분 동안 유지된 것)
import { decide, SITUATIONS } from './_lib/decide.js';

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
  if (b.rows && b.rows.length > 600) return res.status(400).json({ error: '기록은 최근 600줄(10시간)까지만 보내 주세요.' });
  // F-07 situations: 정해 둔 상황 이름만 받는다 (브라우저에서 온 값은 믿지 않는다)
  if (b.situations != null && (!Array.isArray(b.situations) || b.situations.length > 5 || !b.situations.every((s) => s in SITUATIONS))) {
    return res.status(400).json({ error: 'situations 값이 맞지 않아요.' });
  }
  const out = decide(b);
  if (out.error) return res.status(400).json({ error: out.error });
  return res.status(200).json(out);
}
