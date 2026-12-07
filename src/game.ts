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

// Tap tempo: least-squares line through tap times (tap i at phase + i * period), so one sloppy tap barely moves the beat.
// shortcut: assumes no skipped or doubled taps; an outlier filter would help if users report odd tempos.
export function fitBeat(taps: number[]) {
  const n = taps.length
  const meanI = (n - 1) / 2
  const meanT = taps.reduce((a, b) => a + b, 0) / n
  let num = 0, den = 0
  taps.forEach((t, i) => { num += (i - meanI) * (t - meanT); den += (i - meanI) ** 2 })
  const period = num / den
  return { period, phase: meanT - period * meanI }
}

// First beat on the fitted grid that is at least `lead` seconds after `now`, so its ring has time to appear.
export function nextBeat({ period, phase }: { period: number; phase: number }, now: number, lead: number) {
  return phase + Math.ceil((now + lead - phase) / period) * period
}

export const ROLLS = { standard: 'Standard', equal: 'Equal', memory: 'Memory' }
export type Roll = keyof typeof ROLLS

// Memory weights in note order: every lane starts at 1, a miss adds 1, a hit takes 1 off again (never below 1).
export function missWeights(notes: Note[]) {
  const w = new Map<number, number>()
  for (const n of notes) if (n.result) w.set(n.lane, Math.max(1, (w.get(n.lane) ?? 1) + (n.result === 'miss' ? 1 : -1)))
  return w
}

// Picks the lane for the next note. standard: no repeat of the previous lane; equal: uniform, repeats allowed;
// memory: weighted by missWeights, no repeat.
export function rollLane(pool: number[], notes: Note[], roll: Roll, rand = Math.random) {
  const prev = notes.at(-1)?.lane
  if (roll === 'equal') return pool[Math.floor(rand() * pool.length)]
  if (roll === 'standard') {
    let pick = Math.floor(rand() * pool.length)
    if (pool[pick] === prev && pool.length > 1) pick = (pick + 1) % pool.length
    return pool[pick]
  }
  const w = missWeights(notes)
  const ws = pool.map(l => (l === prev && pool.length > 1 ? 0 : w.get(l) ?? 1))
  let x = rand() * ws.reduce((a, b) => a + b, 0)
  let pick = pool[0]
  for (let i = 0; i < pool.length; i++) if (ws[i] > 0) { pick = pool[i]; if ((x -= ws[i]) < 0) break }
  return pick
}
