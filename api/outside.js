// GET /api/outside — 학교 위치의 지금 날씨·미세먼지·AI 예보 (10분 동안 Vercel이 저장해 두고 다시 씀)
import { fetchOutside } from './_lib/outside.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'GET 요청만 받아요.' });
  }
  try {
    const out = await fetchOutside();
    res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=600');
    return res.status(200).json(out);
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: '바깥 날씨를 받지 못했어요. 잠시 뒤 다시 시도해 주세요.' });
  }
}
