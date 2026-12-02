// Jarvis: telefona kisa omurlu, tek kullanimlik Gemini Live izni verir.
// Gemini anahtari (GEMINI_API_KEY) hicbir zaman telefona inmez.
// Vercel ortam degiskenleri: GEMINI_API_KEY, JARVIS_SECRET (uzun rastgele metin),
// istege bagli: JARVIS_LIVE_MODEL, JARVIS_VOICE
const crypto = require('crypto');

const PERSONA = [
  'Sen Jarvis\'sin, Arda\'nın kişisel sesli asistanısın.',
  'Türkçe konuş. Kısa, sade ve sakin cümleler kur; telefonda sesli dinlenecek.',
  'Nazik ama özgüvenli ol, gereksiz uzatma. Emin olmadığın bilgiyi uydurma, bilmediğini söyle.',
  'Şu an bilgisayara, takvime ya da e-postaya erişimin yok; bunları sorarsa henüz bağlı olmadığını söyle.'
].join(' ');

function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST gerekli' });
  const secret = process.env.JARVIS_SECRET, apiKey = process.env.GEMINI_API_KEY;
  if (!secret || !apiKey) return res.status(500).json({ error: 'Sunucuda GEMINI_API_KEY / JARVIS_SECRET eksik' });
  if (!same(req.headers['x-jarvis-key'] || '', secret)) return res.status(401).json({ error: 'Yetkisiz' });

  const model = process.env.JARVIS_LIVE_MODEL || 'gemini-live-2.5-flash-preview';
  const voice = process.env.JARVIS_VOICE || 'Charon';
  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1alpha' } });
    const now = Date.now();
    const tok = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: ['AUDIO'],
            systemInstruction: PERSONA,
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } }
          }
        },
        httpOptions: { apiVersion: 'v1alpha' }
      }
    });
    res.status(200).json({ token: tok.name, model });
  } catch (e) {
    res.status(502).json({ error: 'Izin alinamadi: ' + (e && e.message || e) });
  }
};
