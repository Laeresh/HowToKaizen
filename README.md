# HowToKaizen

A small browser trainer for learning the layout of an **Azeron Keyzen** keypad, one beat at a time: kaizen for your Keyzen. Load your own Azeron profile and it draws your keypad with your bindings, then sends a ring to one button per beat. Hit the button as the ring lands.

Unofficial fan project, not affiliated with or endorsed by Azeron.

## Play

1. In the Azeron software, export your profile and unzip the export.
2. Open the game and load the `.json` file with **Profile file**.
3. Press **Start**.

The **?** button in the top right explains the ring colours, settings and scores.

## Privacy

Everything runs in the browser. The profile file is read locally and never uploaded. Switched-off buttons (per profile) and the keypad size are saved in the browser's `localStorage`. There is no backend, analytics or cookies.

## Develop

Requires Node 22.18 or newer (the tests run TypeScript directly).

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # profile parsing tests
npm run build    # static site in dist/
```

`dist/` can be served by any static host.

The tests use two exported profiles in `fixtures/`: `fps.json` (a partly bound FPS layout) and `all-buttons.json` (every button bound to its own key).

## How profiles map to the keypad

Azeron exports (`azeron-profile-v1`) list bindings per input `id` but no positions. `src/profile.ts` holds a table from input id to the Keyzen's physical slot, read off the Azeron software's layout view.

- Type `1` inputs are keys. The key is in `keyValues[0]`, or in `metaValues[0]` for a lone modifier such as Shift or Ctrl.
- Type `2` is the keyboard joystick. Its four directions become four targets.
- Other types (mouse, macros, layers, input 24) are skipped: the browser can't see them.

The browser receives keys, not buttons. If two buttons send the same key the game warns, because it can't tell them apart.

## Files

- `src/profile.ts`: profile parsing, slot table, duplicate detection
- `src/App.tsx`: game, UI and settings
- `src/profile.test.ts`: tests against the sample profiles

## License

MIT, see [LICENSE](LICENSE).
