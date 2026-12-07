import { useEffect, useMemo, useRef, useState } from 'react'
import { duplicateCodes, lanesFor, parseProfileFile, type RawProfile } from './profile.ts'
import { Effects, THEMES, type Theme } from './Effects.tsx'
import './themes.css'
import { fitBeat, judgePress, missesByLane, nextBeat, ringHue, zoneOf, type Judgement, type Note } from './game.ts'

const TAPS = 8 // taps needed for tap tempo
const MIN_APPROACH = 1.2 // seconds a ring is visible before its beat, at fast tempos

// Switched-off buttons are kept in this browser's localStorage only; nothing is sent anywhere.
const storageKey = (p: RawProfile) => `howtokaizen:disabled:${p.id ?? p.name}`
function loadDisabled(p: RawProfile | undefined) {
  try { return new Set<string>(p ? JSON.parse(localStorage.getItem(storageKey(p)) ?? '[]') : []) }
  catch { return new Set<string>() } // storage blocked or corrupt: start with every button on
}
function saveDisabled(p: RawProfile, keys: Set<string>) {
  try { localStorage.setItem(storageKey(p), JSON.stringify([...keys])) } catch { /* storage blocked: choice lasts this session only */ }
}

type Run = { ctx: AudioContext; out: GainNode; approach: number; window: number; notes: Note[]; combo: number; best: number; counts: Record<Judgement, number>; flash?: { lane: number; result: Judgement; text: string; until: number } }

// A setting kept in this browser's localStorage. A missing, corrupt or wrong-typed value falls back to the default.
function useStored<T>(name: string, initial: T) {
  const key = `howtokaizen:${name}`
  const [value, setValue] = useState<T>(() => {
    try { const v = JSON.parse(localStorage.getItem(key) ?? 'null'); return typeof v === typeof initial ? v : initial }
    catch { return initial }
  })
  const set = (v: T) => {
    setValue(v)
    try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* storage blocked: lasts this session only */ }
  }
  return [value, set] as const
}

export default function App() {
  const [profiles, setProfiles] = useState<RawProfile[]>([])
  const [profileIdx, setProfileIdx] = useState(0)
  const [error, setError] = useState('')
  const [bpm, setBpm] = useStored('bpm', 70)
  const [length, setLength] = useStored('notes', 48)
  const [windowMs, setWindowMs] = useStored('window', 130)
  const [U, setUnit] = useStored('size', 72) // px per grid unit
  const [showLabels, setShowLabels] = useStored('labels', true)
  const [muted, setMuted] = useStored('muted', false)
  const [storedTheme, setTheme] = useStored<string>('theme', 'classic')
  const theme = (storedTheme in THEMES ? storedTheme : 'classic') as Theme
  const [pressed, setPressed] = useState<Set<string>>(new Set())
  const [disabled, setDisabled] = useState<Set<string>>(new Set()) // lane keys switched off in edit mode
  const [editing, setEditing] = useState(false)
  const [tapsLeft, setTapsLeft] = useState<number | null>(null) // tap tempo in progress
  const tap = useRef<{ ctx: AudioContext; times: number[] } | null>(null)
  const addTapLatest = useRef(() => {}) // the key listener calls this, so taps always use the current settings
  const [, setFrame] = useState(0)
  const run = useRef<Run | null>(null)
  const help = useRef<HTMLDialogElement>(null)

  const profile = profiles[profileIdx]
  useEffect(() => setDisabled(loadDisabled(profile)), [profile])
  const lanes = useMemo(() => (profile ? lanesFor(profile) : []), [profile])
  const active = useMemo(() => lanes.filter(l => !disabled.has(l.key)), [lanes, disabled])
  const dups = useMemo(() => duplicateCodes(active), [active])
  const r = run.current
  const now = r?.ctx.currentTime ?? 0
  const done = r && r.notes.every(n => n.result)
  const heat = done ? missesByLane(r.notes) : undefined // shown on the keypad once a run ends, until the next Start
  const maxMisses = Math.max(1, ...[...(heat?.values() ?? [])].map(h => h.misses))

  async function loadFile(file: File) {
    try {
      const list = parseProfileFile(await file.text())
      setProfiles(list); setProfileIdx(0); setError(''); stop()
    } catch (e) { setError(String(e instanceof Error ? e.message : e)) }
  }

  function stop() {
    run.current?.ctx.close()
    run.current = null
    tap.current?.ctx.close()
    tap.current = null
    setTapsLeft(null)
  }

  // Tap tempo: the taps and the run share one AudioContext, so notes continue on the tapped beat grid.
  function startTapTempo() {
    stop()
    setEditing(false)
    tap.current = { ctx: new AudioContext(), times: [] }
    setTapsLeft(TAPS)
  }

  function addTap() {
    const tp = tap.current!
    tp.times.push(tp.ctx.currentTime)
    if (tp.times.length < TAPS) return setTapsLeft(TAPS - tp.times.length)
    tap.current = null
    setTapsLeft(null)
    const beat = fitBeat(tp.times)
    const tapped = 60 / beat.period
    if (!(tapped >= 20 && tapped <= 180)) {
      tp.ctx.close()
      return setError(`Tapped ${Math.round(tapped) || '?'} BPM, outside 20–180. Try again, tapping every other beat for fast songs.`)
    }
    start({ ctx: tp.ctx, ...beat })
  }

  function toggleSound() {
    const next = !muted
    setMuted(next)
    if (run.current) run.current.out.gain.value = next ? 0 : 1 // takes effect mid-run
  }

  function toggleLane(key: string) {
    const next = new Set(disabled)
    if (!next.delete(key)) next.add(key)
    setDisabled(next)
    if (profile) saveDisabled(profile, next)
  }

  addTapLatest.current = addTap

  function start(beat?: { ctx: AudioContext; period: number; phase: number }) {
    if (!beat) stop()
    setEditing(false)
    setError('')
    const pool = lanes.flatMap((l, i) => (disabled.has(l.key) ? [] : [i]))
    const ctx = beat?.ctx ?? new AudioContext()
    const period = beat?.period ?? 60 / bpm
    const approach = Math.max(MIN_APPROACH, period) // at slow tempos the next ring appears as the previous beat lands
    const t0 = beat ? nextBeat(beat, ctx.currentTime, approach) : ctx.currentTime + 2
    if (beat) setBpm(Math.round(60 / period))
    const out = ctx.createGain() // master volume: muting zeroes this, never suspends ctx, because ctx is also the game clock
    out.gain.value = muted ? 0 : 1
    out.connect(ctx.destination)
    const latency = ctx.outputLatency || ctx.baseLatency || 0 // speakers play this much after the clock: click early so it is heard on the beat
    const notes: Note[] = []
    for (let i = 0, prev = -1; i < length; i++) {
      let pick = Math.floor(Math.random() * pool.length)
      if (pool[pick] === prev && pool.length > 1) pick = (pick + 1) % pool.length
      const lane = pool[pick]
      notes.push({ lane, t: t0 + i * period })
      prev = lane
      beep(ctx, out, notes[i].t - latency, i % 4 === 0 ? 1320 : 880)
    }
    run.current = { ctx, out, approach, window: windowMs / 1000, notes, combo: 0, best: 0, counts: { perfect: 0, good: 0, miss: 0 } }
  }

  function judge(r: Run, note: Note, result: Judgement, now: number, text: string = result) {
    note.result = result
    note.hitAt = now
    r.counts[result]++
    r.combo = result === 'miss' ? 0 : r.combo + 1
    r.best = Math.max(r.best, r.combo)
    r.flash = { lane: note.lane, result, text, until: now + 0.5 }
  }

  // game loop: advance the clock and mark notes that slipped past the window; redraws only while a run is on screen
  useEffect(() => {
    let id = 0
    const tick = () => {
      const r = run.current
      if (r) {
        const t = r.ctx.currentTime
        for (const n of r.notes) if (!n.result && t > n.t + r.window) judge(r, n, 'miss', t)
        if (t < (r.notes.at(-1)?.t ?? 0) + r.window + 0.6) setFrame(f => f + 1) // + time for the last flash to fade
      }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    // browsers won't let a page block Ctrl+W, so ask before the tab closes mid-run
    const guard = (e: BeforeUnloadEvent) => { if (run.current?.notes.some(n => !n.result)) e.preventDefault() }
    window.addEventListener('beforeunload', guard)
    return () => { cancelAnimationFrame(id); window.removeEventListener('beforeunload', guard) }
  }, [])

  useEffect(() => {
    const codes = new Set(active.map(l => l.code))
    const down = (e: KeyboardEvent) => {
      if (!codes.has(e.code)) return
      e.preventDefault() // Space/Ctrl/Esc etc. must not scroll or trigger browser actions
      setPressed(p => new Set(p).add(e.code))
      const r = run.current
      if (tap.current && !e.repeat) return addTapLatest.current()
      if (e.repeat || !r) return
      const t = r.ctx.currentTime
      const press = judgePress(r.notes, lanes.map(l => l.code), e.code, t, r.window)
      if (press) judge(r, press.note, press.result, t, press.text)
    }
    const up = (e: KeyboardEvent) => setPressed(p => { const n = new Set(p); n.delete(e.code); return n })
    const clear = () => setPressed(new Set())
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear) }
  }, [lanes, active])

  const width = Math.max(...lanes.map(l => l.x + l.size), 9) * U
  const height = Math.max(...lanes.map(l => l.y + l.size), 6) * U
  const total = r ? r.counts.perfect + r.counts.good + r.counts.miss : 0
  const hitRate = total ? Math.round(((r!.counts.perfect + r!.counts.good) / total) * 100) : 100
  const accuracy = total ? Math.round(((r!.counts.perfect + r!.counts.good * 0.5) / total) * 100) : 100

  return (
    <main className={`theme-${theme}`}>
      <header>
        <h1>HowToKaizen</h1>
        <label>Profile file <input type="file" accept=".json,application/json" onChange={e => e.target.files?.[0] && loadFile(e.target.files[0])} /></label>
        {profiles.length > 1 && (
          <select value={profileIdx} onChange={e => { stop(); setEditing(false); setProfileIdx(+e.target.value) }}>
            {profiles.map((p, i) => <option key={i} value={i}>{p.name}</option>)}
          </select>
        )}
        {profiles.length > 0 && <span className="muted">{profile?.name} · {active.length} of {lanes.length} buttons in play</span>}
        {error && <span className="error">{error}</span>}
        <span className="corner">
          <button className="icon-btn" onClick={toggleSound} aria-pressed={!muted} aria-label={muted ? 'Sound off, click to turn on' : 'Sound on, click to turn off'} title={muted ? 'Sound off' : 'Sound on'}>{muted ? '🔇' : '🔊'}</button>
          <button className="icon-btn" onClick={() => help.current?.showModal()} aria-label="Help">?</button>
        </span>
      </header>

      <dialog ref={help} className="help" onClick={e => e.target === help.current && help.current.close()}>
        <h2>How to play</h2>
        <ol>
          <li>Open the Azeron software, export your profile and unzip it.</li>
          <li>Load the <code>.json</code> file with <b>Profile file</b>. Your keypad appears with its bound keys.</li>
          <li>Press <b>Start</b>. A ring closes in on one button per beat. Press that button when the ring lands on it.</li>
        </ol>
        <h3>Ring colours</h3>
        <p>Cyan: too early, the press is ignored. Yellow: Good. Green: Perfect. Red: you are about to miss.
          After each hit the button shows <b>PERFECT</b>, <b>EARLY</b>, <b>LATE</b>, <b>WRONG KEY</b> or <b>MISS</b>.</p>
        <h3>Settings</h3>
        <ul>
          <li><b>Theme</b>: how the game looks. Every theme shows the same timing meter.</li>
          <li><b>BPM</b>: notes per minute.</li>
          <li><b>Tap tempo</b>: playing along to music? Click it, then tap any button 8 times to the beat. The game measures the tempo and starts the run right on the beat of your music.</li>
          <li><b>Hit window</b>: how far from the beat a press still counts. Perfect is always within 50 ms.</li>
          <li><b>Keypad size</b>: how big the keypad is drawn.</li>
          <li><b>Notes</b>: how many notes a run has.</li>
          <li><b>Show key labels</b>: switch off to practise by feel. A label still shows while you hold its key.</li>
          <li><b>Edit buttons</b>: click buttons to take them out of play, for example to learn a few at a time.</li>
        </ul>
        <h3>Timing meter</h3>
        <p>The bar under the keypad shows your last 25 hits. Ticks left of the centre line were early, right of it late. Aim for the green middle.</p>
        <h3>Miss heatmap</h3>
        <p>After a run each button is coloured by how often you missed it: green for no misses, through yellow, to red for your most-missed button. The number on it is misses / notes. It stays until the next Start.</p>
        <h3>Scores</h3>
        <p><b>Hit rate</b>: share of notes you hit at all. <b>Accuracy</b>: Perfect counts 1, Good counts ½, Miss counts 0.</p>
        <h3>Good to know</h3>
        <ul>
          <li>The browser only sees keys, not buttons. If two buttons send the same key, a warning shows: rebind one or switch it off.</li>
          <li>Mouse, macro and layer bindings are not used.</li>
          <li>Unofficial fan project, not affiliated with or endorsed by Azeron.</li>
          <li>Everything stays on your machine. Your profile is never uploaded; switched-off buttons and your settings are saved in this browser only.</li>
        </ul>
        <form method="dialog"><button>Close</button></form>
      </dialog>

      {!profiles.length && <p>Export a profile from the Azeron software (unzip it) and load the JSON above.</p>}
      {dups.size > 0 && (
        <p className="warn">
          Duplicate keys: {[...dups.values()].map(ls => `${ls[0].label} (${ls.length} buttons)`).join(', ')}.
          The game can't tell these buttons apart. Rebind them in the Azeron software, or switch all but one off in edit mode.
        </p>
      )}

      <div className="controls">
        <label>Theme <select value={theme} onChange={e => setTheme(e.target.value)}>
          {Object.entries(THEMES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        <label>BPM <input type="range" min={20} max={180} value={bpm} onChange={e => setBpm(+e.target.value)} /> {bpm}</label>
        <button onClick={tapsLeft === null ? startTapTempo : stop} disabled={!active.length} aria-pressed={tapsLeft !== null}>{tapsLeft === null ? 'Tap tempo' : 'Cancel tapping'}</button>
        <label>Hit window <input type="range" min={50} max={400} step={10} value={windowMs} onChange={e => setWindowMs(+e.target.value)} /> ±{windowMs} ms</label>
        <label>Keypad size <input type="range" min={40} max={140} value={U} onChange={e => setUnit(+e.target.value)} /></label>
        <label>Notes <input type="number" min={8} max={500} defaultValue={length}
          onBlur={e => { const n = Math.min(500, Math.max(8, Math.round(+e.target.value) || 8)); setLength(n); e.target.value = String(n) }} /></label>
        <label><input type="checkbox" checked={showLabels} onChange={e => setShowLabels(e.target.checked)} /> Show key labels</label>
        <button onClick={() => { stop(); setEditing(e => !e) }} disabled={!lanes.length} aria-pressed={editing}>{editing ? 'Done editing' : 'Edit buttons'}</button>
        <button onClick={() => start()} disabled={!active.length}>{r ? 'Restart' : 'Start'}</button>
      </div>

      <div className="stats">
        {editing ? 'Edit mode: click a button to switch it on or off. Switched-off buttons never get notes.'
          : tapsLeft !== null ? `Tap any button to the beat of your music. ${tapsLeft} taps left, then the run starts on the beat.`
          : r ? <>
              <dl className="results">
                {([['Combo', r.combo], ['Best', r.best], ['Perfect', r.counts.perfect], ['Good', r.counts.good], ['Miss', r.counts.miss], ['Hit rate', `${hitRate}%`], ['Accuracy', `${accuracy}%`]] as const)
                  .map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
              </dl>
              {done && <span className="finished">finished!</span>}
            </>
          : lanes.length ? 'Press Start, then hit each button as its ring closes in. Click sounds mark the beat.' : ''}
      </div>

      <div className={`board ${r?.flash?.result === 'miss' && now < r.flash.until ? 'hit-miss' : ''}`} style={{ width, height, fontSize: U * 0.18 }}>
        {lanes.map((l, i) => {
          const flash = r?.flash && r.flash.lane === i && now < r.flash.until ? r.flash : undefined
          const off = disabled.has(l.key)
          const cls = `btn ${off ? 'off' : ''} ${!off && dups.has(l.code) ? 'dup' : ''} ${!off && pressed.has(l.code) ? 'down' : ''} ${flash ? `flash-${flash.result}` : ''}`
          const h = heat?.get(i)
          const heatBg = h && `hsl(${120 * (1 - h.misses / maxMisses)} 65% 32%)` // green (no misses) → yellow → red (most-missed button)
          const style = { left: l.x * U, top: l.y * U, width: l.size * U - 6, height: l.size * U - 6, ...(heatBg && { background: heatBg }) }
          return editing
            ? <button key={l.key} className={cls} style={style} onClick={() => toggleLane(l.key)} aria-pressed={!off} title={off ? 'Off: click to switch on' : 'On: click to switch off'}>{l.label}</button>
            : <div key={l.key} className={cls} style={style}>
                {(showLabels || pressed.has(l.code)) && l.label}
                {flash ? <span className="flash-text">{flash.text}</span> : h && <span className="flash-text">{h.misses}/{h.notes}</span>}
              </div>
        })}
        {r?.notes.filter(n => !n.result && n.t - now < r.approach && n.t - now > -r.window).map(n => {
          const l = lanes[n.lane]
          const p = Math.max(0, (n.t - now) / r.approach) // 1 → 0 as the beat arrives
          const s = (l.size * U - 6) * (1 + 1.5 * p)
          const c = { x: l.x * U + (l.size * U - 6) / 2, y: l.y * U + (l.size * U - 6) / 2 }
          const zone = zoneOf(n.t - now, r.window)
          const color = `hsl(${ringHue(n.t - now, r.window, r.approach)} 85% 60%)`
          return <div key={n.t} className={`ring ${zone}`} style={{ left: c.x - s / 2, top: c.y - s / 2, width: s, height: s, opacity: 1 - p * 0.6, borderColor: color, boxShadow: `0 0 ${zone === 'perfect' ? 18 : 10}px ${color}` }} />
        })}
        {tapsLeft !== null && <div key={tapsLeft} className="tap-countdown">{tapsLeft}</div>}
        {r && <Effects theme={theme} lanes={lanes} U={U} now={now} flash={r.flash} combo={r.combo} notes={r.notes} window={r.window} width={width} />}
      </div>
    </main>
  )
}

function beep(ctx: AudioContext, out: AudioNode, at: number, freq: number) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0.15, at)
  gain.gain.exponentialRampToValueAtTime(0.001, at + 0.06)
  osc.connect(gain).connect(out)
  osc.start(at)
  osc.stop(at + 0.07)
}
