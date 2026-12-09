// Latest real observation (METAR from airport weather stations, via NOAA Aviation Weather Center)
// near a point. Public, read-only, no secrets. GET ?lat=..&lon=..
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type' }
const R = 6371
const km = (a: number, b: number, c: number, d: number) => {
  const p = Math.PI / 180, x = Math.sin((c - a) * p / 2) ** 2 + Math.cos(a * p) * Math.cos(c * p) * Math.sin((d - b) * p / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const u = new URL(req.url)
  const lat = Number(u.searchParams.get('lat')), lon = Number(u.searchParams.get('lon'))
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return new Response('bad', { status: 400, headers: CORS })
  const d = 1.0
  const bbox = [lat - d, lon - d, lat + d, lon + d].map((x) => x.toFixed(2)).join(',')
  try {
    const r = await fetch(`https://aviationweather.gov/api/data/metar?bbox=${bbox}&format=json&hours=3`, { headers: { 'User-Agent': 'personal-weather-app' } })
    if (!r.ok) return Response.json({ obs: null, why: `upstream ${r.status}` }, { headers: CORS })
    const list = await r.json() as Record<string, unknown>[]
    const now = Date.now() / 1000
    const best = list
      .map((m) => ({ m, dist: km(lat, lon, Number(m.lat), Number(m.lon)), age: (now - Number(m.obsTime)) / 60 }))
      .filter((x) => x.dist <= 60 && x.age <= 100)
      .sort((a, b) => (a.age > 75 ? 1 : 0) - (b.age > 75 ? 1 : 0) || a.dist - b.dist || a.age - b.age)[0]
    if (!best) return Response.json({ obs: null }, { headers: { ...CORS, 'Cache-Control': 'max-age=300' } })
    const m = best.m
    return Response.json({ obs: {
      station: m.name ?? m.icaoId, icao: m.icaoId, distKm: Math.round(best.dist), ageMin: Math.round(best.age),
      temp: m.temp ?? null, wx: m.wxString ?? '', clouds: m.clouds ?? [], wspd: m.wspd ?? null, raw: m.rawOb ?? ''
    } }, { headers: { ...CORS, 'Cache-Control': 'max-age=300' } })
  } catch (e) {
    return Response.json({ obs: null, why: String(e) }, { headers: CORS })
  }
})
