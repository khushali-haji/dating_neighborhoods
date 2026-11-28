// Vercel serverless version of the /api/chat proxy in server.py.
// Keeps the Gemini key server-side. Set GEMINI_API_KEY (and optionally GEMINI_MODEL)
// in the Vercel project's Environment Variables.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const key = process.env.GEMINI_API_KEY, model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  if (!key) return res.status(500).json({ error: 'GEMINI_API_KEY is not set in Vercel environment variables.' });

  let payload;
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    payload = {
      system_instruction: { parts: [{ text: String(body.system).slice(0, 12000) }] },
      contents: body.messages.slice(-20).map((m) => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: String(m.text).slice(0, 2000) }] })),
      generationConfig: { temperature: 1.0, maxOutputTokens: 1024 },
    };
  } catch (e) {
    return res.status(400).json({ error: 'Bad request' });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  try {
    let r;
    for (let attempt = 0; attempt < 3; attempt++) {   // Gemini sometimes answers 503/429 under load; a retry usually clears it
      r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(payload) });
      if (r.ok || ![429, 503].includes(r.status) || attempt === 2) break;
      await sleep(1500 * (attempt + 1));
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(502).json({ error: `Gemini error ${r.status}: ${(data.error && data.error.message) || ''}`.slice(0, 300) });
    const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
    const text = parts.map((p) => p.text || '').join('').trim();
    return res.status(200).json({ text: text || '...' });
  } catch (e) {
    return res.status(502).json({ error: `Could not reach Gemini: ${e.message}`.slice(0, 300) });
  }
};
