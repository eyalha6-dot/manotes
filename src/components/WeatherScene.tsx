import { useEffect, useRef } from 'react'
import type { Kind } from '../weather'

// Full-screen living background for the weather screen, driven by the current conditions.
export type Mood = 'hot' | 'sunny' | 'partly' | 'cloudy' | 'night' | 'night-cloud' | 'fog' | 'rain' | 'storm' | 'snow'

export function moodOf(kind: Kind, isDay: boolean, temp: number): Mood {
  if (kind === 'storm') return 'storm'
  if (kind === 'rain' || kind === 'drizzle') return 'rain'
  if (kind === 'snow') return 'snow'
  if (kind === 'fog') return 'fog'
  if (!isDay) return kind === 'sun' ? 'night' : 'night-cloud'
  if (kind === 'cloud') return 'cloudy'
  if (kind === 'partly') return 'partly'
  return temp >= 26 ? 'hot' : 'sunny'
}

type Particle = { x: number; y: number; z: number; s: number; a: number; w: number }

export function WeatherScene({ mood, intensity = 1 }: { mood: Mood; intensity?: number }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const flash = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.documentElement.classList.add('wx-scene-on')
    document.documentElement.dataset.wxMood = mood
    return () => { document.documentElement.classList.remove('wx-scene-on'); delete document.documentElement.dataset.wxMood }
  }, [mood])

  // particles: rain streaks, snowflakes, twinkling stars
  useEffect(() => {
    const c = cv.current; if (!c) return
    const kind = mood === 'rain' || mood === 'storm' ? 'rain' : mood === 'snow' ? 'snow' : mood === 'night' || mood === 'night-cloud' ? 'stars' : null
    if (!kind) { c.getContext('2d')?.clearRect(0, 0, c.width, c.height); return }
    const ctx = c.getContext('2d')!
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    let W = 0, H = 0, raf = 0, last = performance.now()
    let ps: Particle[] = []
    const make = (fresh: boolean): Particle => ({
      x: Math.random() * W, y: fresh ? Math.random() * H : -20 - Math.random() * 60,
      z: 0.35 + Math.random() * 0.65, s: Math.random(), a: Math.random() * Math.PI * 2, w: Math.random()
    })
    const fit = () => {
      W = window.innerWidth; H = window.innerHeight
      c.width = W * dpr; c.height = H * dpr; c.style.width = `${W}px`; c.style.height = `${H}px`
      const area = W * H / (390 * 844)
      const n = kind === 'rain' ? (mood === 'storm' ? 230 : 160) * intensity : kind === 'snow' ? 110 : (mood === 'night' ? 90 : 40)
      ps = Array.from({ length: Math.round(n * area) }, () => make(true))
    }
    fit()
    window.addEventListener('resize', fit)
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(50, now - last) / 16.7; last = now
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      if (kind === 'rain') {
        const wind = mood === 'storm' ? 3.2 : 1.4
        ctx.lineCap = 'round'
        for (const p of ps) {
          const v = (13 + p.z * 15) * dt
          p.y += v; p.x += wind * p.z * dt
          if (p.y > H + 20) { Object.assign(p, make(false)); p.x = Math.random() * (W + 80) - 40 }
          const len = 10 + p.z * 18
          ctx.strokeStyle = `rgba(200,215,240,${0.12 + p.z * 0.33})`
          ctx.lineWidth = 0.6 + p.z * 0.9
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - wind * p.z * len / 14, p.y - len); ctx.stroke()
        }
      } else if (kind === 'snow') {
        for (const p of ps) {
          p.a += 0.02 * dt
          p.y += (0.5 + p.z * 1.3) * dt
          p.x += Math.sin(p.a + p.w * 6) * 0.5 * p.z * dt
          if (p.y > H + 10) Object.assign(p, make(false))
          const r = 1 + p.z * 2.6
          ctx.fillStyle = `rgba(255,255,255,${0.35 + p.z * 0.55})`
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill()
        }
      } else {
        const t = now / 1000
        for (const p of ps) {
          if (p.y > H * 0.62) continue
          const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (0.6 + p.w * 1.6) + p.a))
          ctx.fillStyle = `rgba(255,255,255,${tw * (0.35 + p.z * 0.6)})`
          ctx.beginPath(); ctx.arc(p.x, p.y, 0.5 + p.z * 1.1, 0, Math.PI * 2); ctx.fill()
        }
      }
    }
    raf = requestAnimationFrame(tick)
    const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick) } }
    document.addEventListener('visibilitychange', vis)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', fit); document.removeEventListener('visibilitychange', vis) }
  }, [mood, intensity])

  // lightning: irregular double flashes
  useEffect(() => {
    if (mood !== 'storm') return
    let id = 0
    const strike = () => {
      const el = flash.current
      if (el) { el.classList.remove('on'); void el.offsetWidth; el.classList.add('on') }
      id = window.setTimeout(strike, 4500 + Math.random() * 7000)
    }
    id = window.setTimeout(strike, 1800)
    return () => clearTimeout(id)
  }, [mood])

  return (
    <div className={`wx-scene m-${mood}`} aria-hidden="true">
      <div className="wx-sky" />
      {(mood === 'sunny' || mood === 'hot' || mood === 'partly') && <div className="wx-sun-glow" />}
      {mood === 'night' || mood === 'night-cloud' ? <div className="wx-moon-glow" /> : null}
      {(mood !== 'sunny' && mood !== 'hot' && mood !== 'night') && (
        <div className="wx-clouds"><i /><i /><i /><i /></div>
      )}
      {mood === 'fog' && <div className="wx-fog"><i /><i /></div>}
      {mood === 'hot' && <div className="wx-heat" />}
      <canvas ref={cv} className="wx-particles" />
      <div ref={flash} className="wx-flash" />
      <div className="wx-scene-fade" />
    </div>
  )
}
