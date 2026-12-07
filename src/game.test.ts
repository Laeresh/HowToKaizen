import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitBeat, judgePress, missesByLane, nextBeat, ringHue, type Note } from './game.ts'

const codes = ['KeyA', 'KeyB']
const W = 0.13
const press = (notes: Note[], code: string, t: number) => {
  const r = judgePress(notes, codes, code, t, W)
  return r && { lane: r.note.lane, result: r.result, text: r.text }
}

test('judgePress grades timing and direction', () => {
  assert.deepEqual(press([{ lane: 0, t: 10 }], 'KeyA', 10.03), { lane: 0, result: 'perfect', text: 'perfect' })
  assert.deepEqual(press([{ lane: 0, t: 10 }], 'KeyA', 9.9), { lane: 0, result: 'good', text: 'early' })
  assert.deepEqual(press([{ lane: 0, t: 10 }], 'KeyA', 10.1), { lane: 0, result: 'good', text: 'late' })
})

test('judgePress: wrong key misses the due note, presses outside every window are ignored', () => {
  assert.deepEqual(press([{ lane: 0, t: 10 }], 'KeyB', 10), { lane: 0, result: 'miss', text: 'wrong key' })
  assert.equal(press([{ lane: 0, t: 10 }], 'KeyA', 9.8), null)
  assert.equal(press([{ lane: 0, t: 10, result: 'perfect' }], 'KeyA', 10), null) // already scored
})

test('judgePress picks the matching note when two windows overlap', () => {
  assert.deepEqual(press([{ lane: 0, t: 10 }, { lane: 1, t: 10.1 }], 'KeyB', 10.05), { lane: 1, result: 'perfect', text: 'perfect' })
})

test('missesByLane counts notes and misses per lane', () => {
  const stats = missesByLane([{ lane: 0, t: 1, result: 'miss' }, { lane: 0, t: 2, result: 'good' }, { lane: 1, t: 3, result: 'perfect' }])
  assert.deepEqual(stats.get(0), { notes: 2, misses: 1 })
  assert.deepEqual(stats.get(1), { notes: 1, misses: 0 })
  assert.equal(stats.get(2), undefined)
})

test('ringHue: cyan far out, yellow at the window edge, green on the beat, red at the end', () => {
  assert.equal(ringHue(1.2, W, 1.2), 185)
  assert.equal(ringHue(W, W, 1.2), 55)
  assert.equal(ringHue(0, W, 1.2), 130)
  assert.equal(ringHue(-W, W, 1.2), 0)
})

test('fitBeat recovers tempo and phase from slightly sloppy taps', () => {
  const taps = [10, 10.51, 10.99, 11.5, 12.02, 12.5, 12.98, 13.5] // 120 BPM starting at 10s, ±20 ms jitter
  const { period, phase } = fitBeat(taps)
  assert.ok(Math.abs(period - 0.5) < 0.005, `period ${period}`)
  assert.ok(Math.abs(phase - 10) < 0.02, `phase ${phase}`)
})

test('nextBeat lands on the grid with enough lead time', () => {
  const grid = { period: 0.5, phase: 10 }
  assert.equal(nextBeat(grid, 13.6, 1.2), 15) // 13.6 + 1.2 = 14.8 → next beat 15
  assert.equal(nextBeat(grid, 13.8, 1.2), 15)
  assert.equal(nextBeat(grid, 13.9, 1.2), 15.5)
})
