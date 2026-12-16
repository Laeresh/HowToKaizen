import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { duplicateCodes, label, lanesFor, parseProfileFile, parseProfileText } from './profile.ts'

const profiles = join(import.meta.dirname, '../fixtures')

test('sample FPS profile maps to the expected buttons', () => {
  const [p] = parseProfileFile(readFileSync(join(profiles, 'fps.json'), 'utf8'))
  const lanes = lanesFor(p)
  const at = (code: string) => lanes.filter(l => l.code === code).map(l => [l.x, l.y])
  assert.equal(lanes.length, 27) // 23 keys (Shift/Ctrl come from metaValues) + WASD joystick
  assert.deepEqual(at('ShiftLeft'), [[2, 4]])
  assert.deepEqual(at('Escape'), [[7, 1]])
  assert.deepEqual(at('KeyK'), [[0, 3]])
  assert.deepEqual(at('KeyW').length, 1) // joystick direction
  assert.ok(lanes.every(l => l.y < 7), 'no bound key fell into the unknown-slot row')
})

test('duplicateCodes finds keys bound to more than one button', () => {
  const lane = (key: string, code: string) => ({ key, code, label: code, x: 0, y: 0, size: 1 })
  const dups = duplicateCodes([lane('1', 'KeyZ'), lane('2', 'KeyX'), lane('3', 'KeyZ')])
  assert.deepEqual([...dups.keys()], ['KeyZ'])
  assert.deepEqual(dups.get('KeyZ')!.map(l => l.key), ['1', '3'])
})

test('rejects non-profile JSON, broken inputs and other devices', () => {
  assert.throws(() => parseProfileFile('{"foo":1}'))
  assert.throws(() => parseProfileFile('{"profiles":[]}'))
  assert.throws(() => parseProfileFile('{"profiles":[{"name":"x","metaData":{"device":9},"inputs":[null]}]}'))
  assert.throws(() => parseProfileFile('{"profiles":[{"name":"Classic","metaData":{"device":3},"inputs":[]}]}'), /another Azeron device/)
})

test('all-buttons profile puts every key where the Azeron software shows it', () => {
  const file = join(profiles, 'all-buttons.json')
  const [p] = parseProfileFile(readFileSync(file, 'utf8'))
  const at = Object.fromEntries(lanesFor(p).map(l => [l.key, [l.x, l.y]]))
  assert.deepEqual(at['28'], [7, 0]) // Up
  assert.deepEqual(at['29'], [6, 1]) // Left
  assert.deepEqual(at['31'], [8, 1]) // Right
  assert.deepEqual(at['30'], [7, 2]) // Down
  assert.deepEqual(at['42'], [5, 3]) // R
  assert.deepEqual(at['43'], [5, 4]) // F
  assert.deepEqual(at['20'], [8, 3]) // F21
  assert.deepEqual(at['41'], [8, 4]) // F22
  assert.deepEqual(at['23'], [6, 5]) // =
  assert.equal(Object.keys(at).length, 36) // 32 keys + WASD
  assert.ok(Object.values(at).every(([, y]) => y < 7), 'no key fell into the unknown-slot row')
})

test('a pasted Azeron profile code loads the same bindings as the file export', () => {
  const fromCode = parseProfileText(readFileSync(join(profiles, 'all-buttons.code.txt'), 'utf8'))
  const fromFile = parseProfileFile(readFileSync(join(profiles, 'all-buttons.json'), 'utf8'))
  assert.deepEqual(lanesFor(fromCode[0]), lanesFor(fromFile[0]))
  assert.equal(fromCode[0].name, 'Copy of Profile #1')
})

test('Cyborg FPS profile puts every key where the Azeron software shows it', () => {
  const [p] = parseProfileFile(readFileSync(join(profiles, 'cyborg-fps.json'), 'utf8'))
  const lanes = lanesFor(p)
  const rows = [1, 2, 3, 4, 5].map(y => lanes.filter(l => l.size === 1 && l.y === y).sort((a, b) => a.x - b.x).map(l => `${l.x}${l.label}`).join(' '))
  assert.deepEqual(rows, ['1K 2Z 3X 4C 7Esc', '1Y 2U 3G 4Q', '01 12 23 34 45 56', '1R 2Shift 3Space 4Ctrl', '1B 2M 3F 4E'])
  assert.equal(lanes.length, 27) // 23 keys + WASD joystick
  // an Xbox profile's joystick is a gamepad stick: no WASD targets
  assert.equal(lanesFor({ ...p, systemTags: ['XBOX'] }).length, 23)
})

test('a bare Cyborg text code (no device id) loads with every button placed', () => {
  const [p] = parseProfileText(readFileSync(join(profiles, 'cyborg.code.txt'), 'utf8'))
  const lanes = lanesFor(p)
  assert.equal(p.name, 'Profile #4')
  assert.equal(lanes.length, 34) // 30 buttons + WASD
  assert.equal(new Set(lanes.map(l => `${l.x},${l.y}`)).size, 34, 'two buttons share a slot')
  assert.ok(lanes.every(l => l.y < 7), 'no key fell into the unknown-slot row')
  const at = Object.fromEntries(lanes.map(l => [l.key, [l.x, l.y]]))
  assert.deepEqual(at['41'], [8, 3]) // Alt in the MOBA screenshot; the Keyzen has 20 and 41 the other way round
  assert.deepEqual(at['20'], [8, 4]) // Ctrl
  // a bare profile with any other set of inputs could be any device
  assert.throws(() => parseProfileFile(JSON.stringify({ ...p, metaData: undefined, inputs: p.inputs.slice(1) })), /another Azeron device/)
})

test('profile codes: garbage and oversized codes are rejected', () => {
  assert.throws(() => parseProfileText('not a code!'), /Not an Azeron profile code/)
  assert.throws(() => parseProfileText('XQAAAAKyOQEAAAAAAABtf'), /Could not unpack/) // cut short
  // a header announcing 1 GB of output must be refused before decoding
  const bomb = Buffer.from([0x5d, 0, 0, 0, 2, 0, 0, 0, 0x40, 0, 0, 0, 0, 0, 0, 0, 0]).toString('base64url')
  assert.throws(() => parseProfileText(bomb), /Could not unpack/)
})

test('key labels', () => {
  const cases = { ArrowLeft: 'Left', ArrowUp: 'Up', ShiftLeft: 'Shift', AltLeft: 'Alt', ControlLeft: 'Ctrl', KeyQ: 'Q', Digit5: '5', Equal: '=', BracketLeft: '[', Backslash: '\\', F21: 'F21', Tab: 'Tab' }
  for (const [code, want] of Object.entries(cases)) assert.equal(label(code), want, code)
})
