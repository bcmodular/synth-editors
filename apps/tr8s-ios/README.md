# Kit Audition

An iPhone companion to the [TR-8S Kit Loader](../tr8s/README.md): swipe through sample kits while a pattern plays, and
sort them into favourites, reviewed and hidden. It never talks to the TR-8S.

Your kits come from the Kit Loader on your Mac, over Wi-Fi. Until the two are connected, the app has ten **made-up kits**, worked out from
sines and noise at the first start.

## What it does

- Lists the kits in their folders, as on the Mac: press one to open or close it. Those you have reviewed or hidden are left out. The filter at the top brings them back, or narrows the list to
  favourites or to tags.
- Shows one kit at a time. Swipe, or use the arrows, for the next one: the pattern goes on from the same place in the bar.
- Plays the Kit Loader's nine patterns. A pattern's button starts it, and stops it when it already plays.
- Lights up each pad as it sounds. Press a pad to hear its sample, also over a pattern.
- Mutes a pad when you hold it, and brings it back when you hold it again: patterns leave it out. That ends when you go to another kit or
  shuffle the pad; it is not saved.
- Shuffles a pad: its arrows bring the next of the kit's samples that suits it and is on no other pad. The kit stays that way, here and in
  the Kit Loader, until **Reset shuffled pads**.
- Shows the tags under the pads, each in its own colour, as on the Mac. The kit's own are filled in and come first; a tap gives or takes one,
  and **+ Tag** makes a new one.
- Marks a kit as favourite, reviewed or hidden. A favourite or hidden kit is also marked as reviewed, so it leaves the list. **Reviewed** and **Hide** go on to the next kit; pressed again, they
  take the mark off. In the list, swipe a kit to the right for Favourite, to the left for the other two.
- Keeps all that in the kit's `tr8s-kit.json`, as the Kit Loader does, and leaves anything else in it alone. The Kit Loader shows
  reviewed kits as before, with a tick.
- Undoes the last favourite, tag, hide, reviewed or shuffle made on the phone, step by step, with the arrow at the top.
- Finds kits by name, folder or tag with the search field.
- Copies all the kits to the phone, so you can listen anywhere.

It stops when you leave the kit, lock the phone or unplug the headphones.

## Running it

It needs Xcode with an iOS simulator, and iOS 18 or later. Open `KitAudition.xcodeproj` and press Run. For your own iPhone, first
add your Apple account to Xcode and put your team's ID in `apps/tr8s-ios/Local.xcconfig`, which is not committed:
`DEVELOPMENT_TEAM = ABCDE12345`. (Xcode shows the ID in the project file once you choose the team under Signing & Capabilities; take it
out there.) With a free Apple account the app stops opening after 7 days, until
you install it again.

To try a debug build in the simulator without a sound (it plays through the Mac), start it with
`xcrun simctl launch booted com.bcmodular.kitaudition -silent YES`.

The tests run on the Mac, without a simulator, from the repo root:

```bash
npm run test:tr8s-ios
```

Those of the sync need the Kit Loader's Python (`apps/tr8s/.venv`: setup in its README).

## Syncing with the Mac

Click **iPhone…** at the top of the Kit Loader. On the phone, on the same Wi-Fi, press the button with the
laptop, and type the code that the Mac shows. You do this once. macOS may ask whether the Kit Loader may accept incoming connections, and
the iPhone whether the app may find devices on the network: both are needed.

From then on it syncs every ten seconds while both apps are open on the same Wi-Fi, and a moment after you mark a kit. The Kit Loader's
button is orange then: **iPhone connected**. (iOS doesn't tell apps the name you gave the phone.) The laptop with a line through it
disconnects, and the arrow next to it syncs at once.

- **The first sync copies all samples** that are on pads, and then those that Shuffle can use. Keep the app open until it is done; you can
  listen meanwhile. If it is cut off, the next sync goes on with it. Later ones copy only what is new. A sample that was replaced under
  the same name is not noticed: disconnect and connect again for that.
- **Marks go both ways.** What you changed on one side only counts, also when you took something off. If you changed the same mark on both,
  the phone's counts. Each tag and each shuffled pad is a mark of its own.
- **Without the Mac**, marks wait on the phone. The top of the list says how many kits have such marks. Those of a kit that was renamed or moved on the
  Mac meanwhile stay on the phone, and the list names it.

The code is never sent; both sides make a key from it, and sign everything with that. Nobody without it can read or change your kits,
but the samples are not encrypted on their way: who can listen in on your Wi-Fi could record them. The Mac gives out only the samples of the
kits in its Build list, and changes only their `tr8s-kit.json`. It opens nothing to the network before you first click **iPhone…**.

To try this in the simulator without the Kit Loader, start its server on any folder of kits, and type the code it prints:

```bash
apps/tr8s/.venv/bin/python -B apps/tr8s-ios/tools/pretend_mac.py <folder> --advertise
```

## Code layout

| Folder | What is in it |
| --- | --- |
| `Core/` | A Swift package without a window: kits, marks, patterns, rendering a loop, handing it to the audio thread; finding and asking the Mac (`MacFinder`, `MacLink`), and the phone's copy of its kits (`Mirror`) |
| `App/` | The SwiftUI app: `Library` (kits, marks and what the list shows), `Player` (the sound), and the views |
| `tools/pretend_mac.py` | The Kit Loader's phone server without its window: the tests of the sync run against it |
| `tools/make_data.py` | Writes the patterns, and what the tests compare the sound with, from the Kit Loader's own code |

A library is a folder of kit folders with a `tr8s-kits.json` that says which sample goes on which pad:

```json
{"kits": [{"folder": "Dusty/Warm Tape", "pads": {"BD": "Kick.wav", "SD": "Snare.wav"}, "spares": {"BD": ["Kick 2.wav"]}}]}
```

`spares` are the samples that Shuffle may put on a pad. The list is there so the Kit Loader's rules for placing samples stay in one place. The Kit Loader makes it (`apps/tr8s/src/kits/phone_list.py`).

## Not built yet

Playing on with the phone locked, and kits of packs (`.t8p`).
