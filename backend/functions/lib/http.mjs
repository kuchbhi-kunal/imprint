export const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const fail = (status, message) => json(status, { error: message });

export async function readJson(req) {
  try { return await req.json(); } catch { return null; }
}
