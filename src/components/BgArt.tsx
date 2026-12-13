import { CHAR_LINES, CHAR_VIEWBOX } from '../charLines'

/**
 * The character as line art, large and faint behind everything. On open the lines draw themselves,
 * then soft light keeps flowing along them while the drawing drifts and the hair sways a little.
 */
export function BgArt() {
  const lines = (cls: string) => (
    <>
      <g className="ba-hair">{CHAR_LINES.filter((l) => l.part === 'hair').map((l, i) => <path key={i} className={cls} d={l.d} pathLength={1} style={{ ['--i' as string]: i }} />)}</g>
      <g>{CHAR_LINES.filter((l) => l.part !== 'hair').map((l, i) => <path key={i} className={cls} d={l.d} pathLength={1} style={{ ['--i' as string]: i + 1 }} />)}</g>
    </>
  )
  return (
    <div className="bg-art" aria-hidden="true">
      <svg className="bg-art-svg" viewBox={CHAR_VIEWBOX} fill="none" preserveAspectRatio="xMidYMax meet">
        <defs>
          <filter id="ba-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6" /></filter>
        </defs>
        <g className="ba-float">
          <g className="ba-base">{lines('ba-line')}</g>
          <g className="ba-flow" filter="url(#ba-glow)">{lines('ba-pulse')}</g>
          <g className="ba-flow-core">{lines('ba-pulse')}</g>
        </g>
      </svg>
    </div>
  )
}
