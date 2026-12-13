// Animation layers drawn inside the board: hit effects per theme, and the early/late meter in every theme.
import type { CSSProperties } from 'react'
import { PERFECT, type Judgement, type Note } from './game.ts'
import type { Lane } from './profile.ts'

export const THEMES = { neon: 'Neon arcade', zen: 'Zen garden', hud: 'Cockpit HUD', lcars: 'LCARS' }
export type Theme = keyof typeof THEMES

type Flash = { lane: number; result: Judgement; text: string; until: number }
type Props = { theme: Theme; lanes: Lane[]; U: number; now: number; flash?: Flash; combo: number; notes: Note[]; window: number; width: number }

export function Effects({ theme, lanes, U, now, flash, combo, notes, window, width }: Props) {
  const live = flash && now < flash.until ? flash : undefined
  const at = (lane: number) => {
    const l = lanes[lane]
    return { left: l.x * U + (l.size * U - 6) / 2, top: l.y * U + (l.size * U - 6) / 2 }
  }
  return (
    <>
      {theme === 'neon' && combo > 1 && <div key={combo} className={`fx-combo ${combo % 10 === 0 ? 'milestone' : ''}`}>{combo}<small>combo</small></div>}
      {theme === 'neon' && live && (
        <div key={live.until} className={`fx-burst ${live.result}`} style={at(live.lane)}>
          <i className="shock" />
          {Array.from({ length: 12 }, (_, i) => <i key={i} className="spark" style={{ '--a': `${i * 30}deg` } as CSSProperties} />)}
        </div>
      )}
      {theme === 'zen' && live && <div key={live.until} className={`fx-ripple ${live.result}`} style={at(live.lane)}><i /><i /><i /></div>}
      {(theme === 'hud' || theme === 'lcars') && <div className="fx-combo-bar" style={{ '--fill': Math.min(combo, 50) / 50 } as CSSProperties}><span>{combo}</span></div>}
      {theme === 'hud' && live && <div key={live.until} className={`fx-float ${live.result}`} style={at(live.lane)}>{live.text}</div>}
      <TimingMeter notes={notes} window={window} width={width} />
    </>
  )
}

// Last 25 hits as ticks around the beat: left of centre = early, right = late.
function TimingMeter({ notes, window, width }: { notes: Note[]; window: number; width: number }) {
  const hits = notes.filter(n => n.hitAt !== undefined && n.result !== 'miss').slice(-25)
  return (
    <div className="fx-meter" style={{ width }} aria-hidden>
      <i className="perfect-zone" style={{ width: `${(PERFECT / window) * 100}%` }} /><i className="center" />
      {hits.map((n, i) => (
        <i key={n.t} className={`tick ${n.result}`} style={{ left: `${50 + ((n.hitAt! - n.t) / window) * 50}%`, opacity: (i + 1) / hits.length }} />
      ))}
      <span className="early">early</span><span className="late">late</span>
    </div>
  )
}
