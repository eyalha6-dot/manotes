// "What is happening right now, exactly here": RainViewer radar echo at the exact point (≈1 km).
// Public, read-only, no secrets (verify_jwt off: the app's publishable key is not a JWT). GET ?lat=..&lon=..
import { decode } from 'https://deno.land/x/imagescript@1.3.0/mod.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type' }
const json = (b: unknown, maxAge = 120) => Response.json(b, { headers: { ...CORS, 'Cache-Control': `max-age=${maxAge}` } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const u = new URL(req.url)
  const lat = Number(u.searchParams.get('lat')), lon = Number(u.searchParams.get('lon'))
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return new Response('bad', { status: 400, headers: CORS })
  try {
    const maps = await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json()
    const frame = maps.radar?.past?.at(-1)
    if (!frame) return json({ radar: null })
    const url = `${maps.host}${frame.path}/256/7/${lat.toFixed(4)}/${lon.toFixed(4)}/2/0_0.png`
    const img = await decode(new Uint8Array(await (await fetch(url)).arrayBuffer()))
    const cx = Math.floor(img.width / 2), cy = Math.floor(img.height / 2)
    let hits = 0, level = 0
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const [r, g, b, a] = (img as unknown as { getRGBAAt(x: number, y: number): number[] }).getRGBAAt(cx + dx + 1, cy + dy + 1)
      if (a < 40) continue
      hits++
      // Universal Blue: light cyan -> blue -> dark blue -> yellow -> orange/red
      const l = r > 190 && b < 120 ? 3 : (b > 110 && r < 60 && g < 130) ? 2 : 1
      level = Math.max(level, l)
    }
    const ageMin = Math.round((Date.now() / 1000 - frame.time) / 60)
    return json({ radar: { rain: hits >= 3, level: hits >= 3 ? level : 0, ageMin } })
  } catch (e) {
    return json({ radar: null, why: String(e) }, 30)
  }
})
