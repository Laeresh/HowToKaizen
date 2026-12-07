// Timing and scoring rules, kept free of React so they can be tested directly.

export const PERFECT = 0.05 // seconds either side of the beat; the hit window setting can't go below this

export type Judgement = 'perfect' | 'good' | 'miss'
export type Note = { lane: number; t: number; result?: Judgement; hitAt?: number }

// What a press right now would score, for a note dt seconds away (positive = still ahead).
export function zoneOf(dt: number, window: number) {
  return Math.abs(dt) <= PERFECT ? 'perfect' : Math.abs(dt) <= window ? 'good' : 'early'
}

// Scores a key press at time t. laneCodes[i] is the key code of lane i. null = no note was due, the press is ignored.
export function judgePress(notes: Note[], laneCodes: string[], code: string, t: number, window: number) {
  const open = notes.filter(n => !n.result && Math.abs(n.t - t) <= window)
  const hit = open.find(n => laneCodes[n.lane] === code)
  if (hit) {
    const result = zoneOf(hit.t - t, window) as Judgement
    return { note: hit, result, text: result === 'perfect' ? 'perfect' : hit.t > t ? 'early' : 'late' }
  }
  if (open.length) return { note: open[0], result: 'miss' as const, text: 'wrong key' }
  return null
}

// Per lane: how many notes it got and how many of those were missed (wrong-key misses count against the lane that was due).
export function missesByLane(notes: Note[]) {
  const stats = new Map<number, { notes: number; misses: number }>()
  for (const n of notes) {
    const s = stats.get(n.lane) ?? { notes: 0, misses: 0 }
    s.notes++
    if (n.result === 'miss') s.misses++
    stats.set(n.lane, s)
  }
  return stats
}

// Ring hue glides cyan (far) → yellow (window opens) → green (beat), then back to yellow → red as it runs late.
export function ringHue(dt: number, window: number, approach: number) {
  const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))
  if (dt > window) return lerp(55, 185, (dt - window) / Math.max(approach - window, 0.001))
  if (dt > PERFECT) return lerp(130, 55, (dt - PERFECT) / (window - PERFECT || 1))
  if (dt >= -PERFECT) return 130
  return lerp(55, 0, (-dt - PERFECT) / (window - PERFECT || 1))
}
