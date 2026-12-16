# HowToKaizen

A small browser trainer for learning the layout of an **Azeron Keyzen** or **Cyborg** keypad, one beat at a time: kaizen for your Keyzen. Load your own Azeron profile and it draws your keypad with your bindings, then sends a ring to one button per beat. Hit the button as the ring lands.

Unofficial fan project, not affiliated with or endorsed by Azeron.

## Play

Online: https://laeresh.github.io/HowToKaizen/

1. In the Azeron software, export your profile and unzip the export.
2. Open the game and load the `.json` file with **Profile file**. Or use the Azeron software's text export and paste the code into the code box.
3. Press **Start**.

After a run, a heatmap colours each button by its misses: green for none, through yellow, to red for the most-missed button, with misses / notes on each. A timing meter under the keypad shows whether your hits land early or late.

Playing along to music? Press **Tap tempo** and tap any button 8 times to the beat: the run starts on your music's beat at the tapped tempo. Tick **Endless** for songs of any length and press **Stop** when the music ends; your results and heatmap stay on screen. When the next song starts, press **Resync tempo** and tap 8 times: the run carries on at the new tempo.

**Roll** picks how the next button is chosen: **Standard** never repeats the previous button, **Equal** gives every button the same chance (repeats allowed), **Memory** makes buttons you miss come up more often until you hit them again.

The **?** button in the top right explains the ring colours, settings and scores.

## Privacy

Everything runs in the browser. The profile file is read locally and never uploaded. Switched-off buttons (per profile) and the settings (theme, roll, BPM, hit window, notes, endless, keypad size, labels, sound) are saved in the browser's `localStorage`. There is no backend, analytics or cookies.

## Develop

Requires Node 22.18 or newer (the tests run TypeScript directly).

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # profile parsing and scoring tests
npm run build    # static site in dist/
```

`dist/` can be served by any static host. Every push to `main` is tested, built and published to GitHub Pages by `.github/workflows/deploy.yml`.

The tests use exported profiles in `fixtures/`. Keyzen: `fps.json` (a partly bound FPS layout) and `all-buttons.json` (every button bound to its own key), plus `all-buttons.code.txt`, the same profile as a pasted text code. Cyborg: `cyborg-fps.json` and `cyborg.code.txt` (a text code with every button bound).

## How profiles map to the keypad

Azeron exports (`azeron-profile-v1`) list bindings per input `id` but no positions. `src/profile.ts` holds one table per device from input id to physical slot, read off the Azeron software's layout view.

- Type `1` inputs are keys. The key is in `keyValues[0]`, or in `metaValues[0]` for a lone modifier such as Shift or Ctrl.
- Type `2` is the keyboard joystick. Its four directions become four targets, except in profiles tagged `XBOX`, where it is a gamepad stick and sends no keys.
- Other types (mouse, macros, layers, input 24) are skipped: the browser can't see them.
- The Azeron software's text export is the same JSON, packed as base64url → LZMA → MessagePack string. `decodeProfileCode` in `src/profile.ts` unpacks it in the browser (via `lzma1`), capped at 5 MB of output.
- Only Keyzen (`metaData.device` 9) and Cyborg (8) profiles load. Some text codes hold a single bare profile without a device id; it loads only if its inputs are exactly the Cyborg's. Other Azeron devices number their inputs differently and would need their own slot table.

The browser receives keys, not buttons. If two buttons send the same key the game warns, because it can't tell them apart.

## Files

- `src/profile.ts`: profile parsing, slot table, duplicate detection
- `src/game.ts`: timing, scoring and ring colour rules
- `src/App.tsx`: game loop, UI and settings
- `src/profile.test.ts`, `src/game.test.ts`: tests

## AI disclaimer

Most of this code was written with an AI coding assistant ([Claude Code](https://claude.com/claude-code)), directed and tested by the maintainer on real hardware. Expect rough edges, and please open an issue if something behaves wrong.

## License

MIT, see [LICENSE](LICENSE).

Third-party notices ship with the site and are linked from the help window:

- `THIRD-PARTY-LICENSES.txt`: the bundled JavaScript libraries (React, MIT). Vite writes it on every build (`build.license` in `vite.config.ts`).
- `public/FONT-LICENSES.txt`: the theme fonts Orbitron, Cormorant Garamond, Share Tech Mono and Antonio (SIL Open Font License 1.1), bundled via [Fontsource](https://fontsource.org) so no font is loaded from a third-party server. Update it if the fonts change.
