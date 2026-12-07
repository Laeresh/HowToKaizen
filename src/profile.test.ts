import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { duplicateCodes, lanesFor, parseProfileFile } from './profile.ts'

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
  assert.throws(() => parseProfileFile('{"profiles":[{"name":"x","metaData":{"device":9},"inputs":[null]}]}'))
  assert.throws(() => parseProfileFile('{"profiles":[{"name":"Cyborg","metaData":{"device":3},"inputs":[]}]}'), /another Azeron device/)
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
