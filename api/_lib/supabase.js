// Supabase 저장 — 키는 Vercel 환경 변수에만 있고, 브라우저로는 절대 보내지 않는다
// 새 secret 키(sb_secret_...)와 예전 service_role 키 모두 'apikey' 헤더에만 넣는다

const URL_ = () => (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export function supabaseReady() {
  return Boolean(URL_() && KEY());
}

// table에 한 줄 넣기. returnId=true면 새로 만든 줄의 id를 돌려준다
export async function insertRow(table, row, returnId = false) {
  const res = await fetch(`${URL_()}/rest/v1/${table}${returnId ? '?select=id' : ''}`, {
    method: 'POST',
    headers: {
      apikey: KEY(),
      'Content-Type': 'application/json',
      Prefer: returnId ? 'return=representation' : 'return=minimal',
    },
    body: JSON.stringify(row),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${(await res.text()).slice(0, 200)}`);
  if (!returnId) return null;
  const data = await res.json();
  return data[0]?.id ?? null;
}
