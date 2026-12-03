# Song Manager spec

Song Manager tracks each song from jam to mix across the H12, the X32 and Reaper. The plan is for the H12 app
(`apps/h12`) to grow into it, bringing in the Reaper bridge from `apps/song-manager` (see its README).

This spec is a start: so far it holds the ideas for the two AJAZZ decks. Nothing here is built yet.

## Two decks

Two AJAZZ AKP153E decks (rev 2, USB ID 0300:3010), each with 15 keys in 3 rows of 5 and a strip of 3 tiles.

- **Deck 1, the chooser:** picks the instrument, a hardware synth or a plugin in Reaper.
- **Deck 2, the instrument:** settings and controls for the instrument chosen on deck 1.

With only one deck connected, the app falls back to today's single-deck layout (docs/h12-deck.md), so taking a
deck away breaks nothing.

### Telling the decks apart

The two decks report the same name and USB ID. Their serial numbers differ, but WebHID doesn't expose them to the
page. Electron's main process sees the serial (`select-hid-device`, `setDevicePermissionHandler`), so it hands
each deck to the page with its role. The Deck tab has a **Swap decks** button; the app remembers which serial is
which. Serials stay out of the repo (local settings only).

### Deck 1: chooser

| | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Row 1 | Volca Kick | Volca Bass | TD-3-MO | JV-2080 | TB-3 |
| Row 2 | S-1 | TR-8S | SP-404 | iPad | OXI |
| Row 3 | Plugin | Plugin | Plugin | Plugin | DAW |

- **Rows 1–2:** the ten hardware synths, as now (in the X32's order).
- **Plugin keys:** filled from the open Reaper project, one per track with an instrument plugin, in track order,
  named after the track. More than four: the fourth key becomes **More ▸** and pages through the rest. Fewer:
  the rest are blank. They light in a Reaper colour.
- **DAW:** the keys to the Mac, no track chosen (as now).
- **Strip:** H12 status, and later the song.
- **Open question:** whether pressing a key also routes the Launchkey there (*select and route*, one press to play
  something else: the suggestion) or only selects it for deck 2 (*select only*, so another synth's settings can be
  changed while playing). The deck reports releases, so holding a key could select without routing.

### Deck 2: the chosen instrument

Explicit keys: each does one thing, and lit means it's on.

| | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Row 1 | ▼ | channel / mode | ▲ | Pedal CC | Copy to Mac |
| Row 2 | Own seq | External | Free | Keys → here | Pedal → here |
| Row 3 | Arm | Monitor | Mute | Solo | Record (later) |

- **Row 1:** the JV-2080's channel and the SP-404's mode, stepped with ▼ ▲ (dead on a synth with one channel).
  **Pedal CC** opens the number pad on deck 2 only. **Copy to Mac** is the MIDI monitor's Enable.
- **Row 2:** the sync mode, all three shown (no more pressing the lit synth again to flip row 3). For a plugin:
  **◀ Preset ▶**. **Keys → here** and **Pedal → here** route the Launchkey and the pedal separately, so the keys
  can play one synth while the pedal goes to another.
- **Row 3:** the Reaper track this instrument records to: arm, monitoring, mute and solo, as Reaper has them
  (changes made in Reaper light here too).
- **Strip:** the instrument (logo or name, in its brand colour), its channel or preset, and what's routed and
  armed there.

### What the Reaper bridge needs

- Each track's instrument plugin (name and current preset) in the published state.
- A command to step a track's instrument preset (next and previous).

### Build order

1. Tell the decks apart by serial, with Swap decks.
2. Deck 2's layout as pure logic beside today's (`core/`), with tests, and the one-deck fallback.
3. The Deck tab shows both decks.
4. The Reaper bridge in the H12 app: plugin keys, Arm/Monitor/Mute/Solo, presets.
