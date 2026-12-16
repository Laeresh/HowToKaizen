import { decompress } from 'lzma1'

// Azeron software exports (`azeron-profile-v1`) store bindings per input id, not positions.
// Positions below are each device's physical slots, read off the Azeron software layout view.
// shortcut: id 24 (type 4, likely the joystick click) is not placed; add it once we know what it sends.
// Grid units: 1 = one button. Row 0 is the top hat key.

type Slot = [col: number, row: number]

const KEYZEN_SLOTS: Record<number, Slot> = {
  8: [2, 1], 12: [3, 1], 17: [4, 1], 22: [7, 1],
  3: [1, 2], 7: [2, 2], 11: [3, 2], 16: [4, 2], 19: [5, 2],
  4: [0, 3], 2: [1, 3], 6: [2, 3], 10: [3, 3], 15: [4, 3],
  36: [0, 4], 1: [1, 4], 5: [2, 4], 9: [3, 4], 14: [4, 4],
  37: [1, 5], 38: [2, 5], 13: [3, 5], 18: [4, 5],
  28: [7, 0], 29: [6, 1], 31: [8, 1], 30: [7, 2], // hat around id 22: up, left, right, down
  42: [5, 3], 43: [5, 4], 20: [8, 3], 41: [8, 4], 23: [6, 5],
}
// Same input ids as the Keyzen, different places.
// shortcut: id 23 was never bound in a screenshot; it is the one slot left over. Correct it if a Cyborg owner reports otherwise.
const CYBORG_SLOTS: Record<number, Slot> = {
  4: [1, 1], 8: [2, 1], 12: [3, 1], 17: [4, 1], 22: [7, 1],
  3: [1, 2], 7: [2, 2], 11: [3, 2], 16: [4, 2],
  36: [0, 3], 2: [1, 3], 6: [2, 3], 10: [3, 3], 15: [4, 3], 19: [5, 3],
  1: [1, 4], 5: [2, 4], 9: [3, 4], 14: [4, 4],
  37: [1, 5], 38: [2, 5], 13: [3, 5], 18: [4, 5],
  28: [7, 0], 29: [6, 1], 31: [8, 1], 30: [7, 2], // hat around id 22: up, left, right, down
  41: [8, 3], 20: [8, 4], 23: [6, 5],
}
const JOYSTICK_ORIGIN: Slot = [6, 3] // on both devices the keyboard joystick occupies a 2x2 area

export type Lane = { key: string; code: string; label: string; x: number; y: number; size: number }

type RawInput = {
  id: number
  types: string[]
  keyValues: string[]
  metaValues: string[]
  analogSettings?: { analogKeys?: { left?: Record<string, (string | number)[]> } }
}
export type RawProfile = { id?: string; name: string; metaData?: { device?: number }; systemTags?: string[]; inputs: RawInput[] }
type ProfileFile = { profiles: RawProfile[] }

// shortcut: device ids are read off sample exports; other Azeron devices use other ids and need their own slot table.
const CYBORG_DEVICE = 8
const DEVICE_SLOTS: Record<number, Record<number, Slot>> = { [CYBORG_DEVICE]: CYBORG_SLOTS, 9: KEYZEN_SLOTS }

// Some text codes hold one bare profile without a device id. Only the Cyborg's exact set of inputs
// (its buttons, joystick 21 and input 24) is recognised, so another device isn't drawn with the wrong layout.
function isBareCyborg(p: RawProfile) {
  const ids = [...Object.keys(CYBORG_SLOTS), '21', '24']
  return !p.metaData && p.inputs.length === ids.length && ids.every(id => p.inputs.some(i => String(i.id) === id))
}

export function label(code: string) {
  const named: Record<string, string> = {
    Escape: 'Esc', ControlLeft: 'Ctrl', ControlRight: 'RCtrl', ShiftRight: 'RShift', AltRight: 'RAlt',
    Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
    Comma: ',', Period: '.', Slash: '/', Backquote: '`',
  }
  // only modifiers drop "Left" (ShiftLeft → Shift); ArrowLeft must stay "Left"
  return named[code] ?? code.replace(/^(Shift|Alt|Meta)Left$/, '$1').replace(/^(Key|Digit|Arrow)/, '')
}

// Codes sent by more than one lane: the browser can't tell those buttons apart.
export function duplicateCodes(lanes: Lane[]) {
  const seen = new Map<string, Lane[]>()
  for (const l of lanes) seen.set(l.code, [...(seen.get(l.code) ?? []), l])
  return new Map([...seen].filter(([, ls]) => ls.length > 1))
}

const MAX_PROFILE_BYTES = 5_000_000 // real profiles are ~80–250 KB; stops a pasted code that expands to gigabytes

// Azeron's "export as text" code: base64url( LZMA "alone" stream( MessagePack string( profile JSON ) ) ).
export function decodeProfileCode(code: string): string {
  const b64 = code.replace(/[`\s]/g, '') // tolerate code fences and line breaks from chat apps
  if (!/^[A-Za-z0-9_-]+$/.test(b64)) throw new Error('Not an Azeron profile code (expected letters, digits, - and _ only)')
  let data: Uint8Array
  try {
    const bytes = Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
    data = decompress(bytes, { maxOutputLength: MAX_PROFILE_BYTES })
  }
  catch { throw new Error('Could not unpack this profile code. Copy it again from the Azeron software, all of it.') }
  // MessagePack string header: fixstr 0xa0–0xbf, str8 0xd9, str16 0xda, str32 0xdb
  const t = data[0]
  const skip = (t & 0xe0) === 0xa0 ? 1 : t === 0xd9 ? 2 : t === 0xda ? 3 : t === 0xdb ? 5 : 0
  if (!skip) throw new Error('Unexpected content in this profile code')
  return new TextDecoder().decode(data.subarray(skip))
}

// A profile file's JSON, or a pasted profile code.
export function parseProfileText(text: string): RawProfile[] {
  const t = text.trim()
  return parseProfileFile(t.startsWith('{') ? t : decodeProfileCode(t))
}

export function parseProfileFile(text: string): RawProfile[] {
  const json = JSON.parse(text) as ProfileFile | RawProfile
  const data = json && 'inputs' in json ? { profiles: [json] } : json
  if (!Array.isArray(data?.profiles) || !data.profiles.length || !data.profiles.every(p => Array.isArray(p?.inputs) && p.inputs.every(i => i && typeof i === 'object')))
    throw new Error('Not an Azeron profile export (expected { profiles: [{ inputs: [...] }] })')
  const profiles = data.profiles.map(p => (isBareCyborg(p) ? { ...p, metaData: { device: CYBORG_DEVICE } } : p))
  const other = profiles.find(p => !DEVICE_SLOTS[p.metaData?.device ?? -1])
  if (other) throw new Error(`"${other.name}" is for another Azeron device (device ${other.metaData?.device ?? 'unknown'}); only the Keyzen and Cyborg are supported.`)
  return profiles
}

export function lanesFor(profile: RawProfile): Lane[] {
  const slots = DEVICE_SLOTS[profile.metaData?.device ?? -1] ?? {}
  const lanes: Lane[] = []
  let extra = 0
  for (const input of profile.inputs) {
    const type = input.types?.[0]
    if (type === '1') {
      // a plain modifier binding (Shift, Ctrl) lives in metaValues instead of keyValues
      const code = [input.keyValues?.[0], input.metaValues?.[0]].find(v => v && v !== '0')
      if (!code) continue
      const slot = slots[input.id] ?? [extra++, 7] // unknown id: park it in an extra row
      lanes.push({ key: String(input.id), code, label: label(code), x: slot[0], y: slot[1], size: 1 })
    } else if (type === '2' && !profile.systemTags?.includes('XBOX')) { // an Xbox profile's stick sends no keys
      const keys = input.analogSettings?.analogKeys?.left ?? {}
      const [ox, oy] = JOYSTICK_ORIGIN
      const dirs: Record<string, Slot> = { up: [0.7, 0.1], left: [0.1, 0.7], right: [1.3, 0.7], down: [0.7, 1.3] }
      for (const [dir, [dx, dy]] of Object.entries(dirs)) {
        const code = keys[dir]?.[0]
        if (typeof code !== 'string' || code === '0') continue // numeric = untouched default
        lanes.push({ key: `${input.id}:${dir}`, code, label: label(code), x: ox + dx, y: oy + dy, size: 0.6 })
      }
    }
    // shortcut: mouse, macro and layer bindings (other types) are skipped; add them if a profile relies on them.
  }
  return lanes
}
