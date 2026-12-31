# Kit Audition

An iPhone companion to the [TR-8S Kit Loader](../tr8s/README.md): swipe through sample kits while a pattern plays, and
sort them into favourites, reviewed and hidden. It never talks to the TR-8S.

This is a first version, to find out whether it is pleasant to use. It has ten **made-up kits**, worked out from sines
and noise at the first start, and no way yet to get your own on the phone.

## What it does

- Lists the kits by folder, without those you have reviewed or hidden. The filter at the top brings them back, or narrows the list to
  favourites or to tags.
- Shows one kit at a time. Swipe, or use the arrows, for the next one: the pattern goes on from the same place in the bar.
- Plays the Kit Loader's nine patterns. A pattern's button starts it, and stops it when it already plays.
- Lights up each pad as it sounds. Press a pad to hear its sample, also over a pattern.
- Shuffles a pad: its arrows bring the next of the kit's samples that suits it and is on no other pad. The kit's own files stay as
  they are, and a shuffle is forgotten when the app is closed.
- Marks a kit as favourite, reviewed or hidden, and gives it tags. **Reviewed** and **Hide** go on to the next kit; pressed again, they
  take the mark off. In the list, swipe a kit to the right for Favourite, to the left for the other two.
- Keeps all that in the kit's `tr8s-kit.json`, as the Kit Loader does, and leaves anything else in it alone. The Kit Loader shows
  reviewed kits as before, with a tick.

It stops when you leave the kit, lock the phone or unplug the headphones.

## Running it

It needs Xcode with an iOS simulator, and iOS 18 or later. Open `KitAudition.xcodeproj` and press Run. For your own iPhone, first
choose your team under Signing & Capabilities; with a free Apple account the app stops opening after 7 days, until
you install it again.

To try a debug build in the simulator without a sound (it plays through the Mac), start it with
`xcrun simctl launch booted com.bcmodular.kitaudition -silent YES`.

The tests run on the Mac, without a simulator, from the repo root:

```bash
npm run test:tr8s-ios
```

## Code layout

| Folder | What is in it |
| --- | --- |
| `Core/` | A Swift package without a window: kits, flags, patterns, rendering a loop, handing it to the audio thread |
| `App/` | The SwiftUI app: `Library` (kits, marks and what the list shows), `Player` (the sound), and the views |
| `tools/make_data.py` | Writes the patterns, and what the tests compare the sound with, from the Kit Loader's own code |

A library is a folder of kit folders with a `kits.json` that says which sample goes on which pad:

```json
{"kits": [{"folder": "Dusty/Warm Tape", "pads": {"BD": "Kick.wav", "SD": "Snare.wav"}, "spares": {"BD": ["Kick 2.wav"]}}]}
```

`spares` are the samples that Shuffle may put on a pad. The list is there so the Kit Loader's rules for placing samples stay in one place. The Kit Loader doesn't write it yet.

## Not built yet

Your own kits (over Google Drive, kept on the phone), keeping a shuffle, search, and playing on with the phone locked.
