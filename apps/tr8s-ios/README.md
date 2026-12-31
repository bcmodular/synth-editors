# Kit Audition

An iPhone companion to the [TR-8S Kit Loader](../tr8s/README.md): swipe through sample kits while a pattern plays, and
sort them into favourites, reviewed and hidden. It never talks to the TR-8S.

Your kits come from Google Drive. Without a connection to it, the app has ten **made-up kits**, worked out from sines and noise at the
first start.

## What it does

- Lists the kits by folder, without those you have reviewed or hidden. The filter at the top brings them back, or narrows the list to
  favourites or to tags.
- Shows one kit at a time. Swipe, or use the arrows, for the next one: the pattern goes on from the same place in the bar.
- Plays the Kit Loader's nine patterns. A pattern's button starts it, and stops it when it already plays.
- Lights up each pad as it sounds. Press a pad to hear its sample, also over a pattern.
- Shuffles a pad: its arrows bring the next of the kit's samples that suits it and is on no other pad. The kit stays that way, here and in
  the Kit Loader, until **Undo shuffle**.
- Marks a kit as favourite, reviewed or hidden, and gives it tags. **Reviewed** and **Hide** go on to the next kit; pressed again, they
  take the mark off. In the list, swipe a kit to the right for Favourite, to the left for the other two.
- Keeps all that in the kit's `tr8s-kit.json`, as the Kit Loader does, and leaves anything else in it alone. The Kit Loader shows
  reviewed kits as before, with a tick.

- Finds kits by name, folder or tag with the search field.
- Gets a kit's samples when you open it, and those of the next three, and keeps them on the phone. **Download the kits shown**, in the
  menu with the cloud, gets all that the list shows, to go on without a connection. **Remove downloads** makes room again.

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

## Google Drive

What has to be there:

1. The kit folders are synced with Google Drive by its Mac app. The Kit Loader writes `tr8s-kits.json`, the list of kits, into each
   folder of its Build list that has kits. The phone finds the library by that file. With several, it uses the newest and stays with it.
2. The app needs an ID of its own at Google. For yourself, [Personal mode](https://support.google.com/cloud/answer/15544987) is enough:
   application type iOS, bundle ID `com.bcmodular.kitaudition` (or yours, if you changed it), signed in with the account that has the
   kits. Enable the Google Drive API in that project. Put the client ID in `apps/tr8s-ios/Local.xcconfig`, which is not committed:

   ```
   GOOGLE_CLIENT_ID = 123-abc.apps.googleusercontent.com
   ```
3. Build the app, and choose **Connect Google Drive** in the menu with the cloud.

The app asks for access to the whole Drive: Google's narrower permission is documented only for files the app made or you picked one by
one. It writes, and moves to Drive's trash, only `tr8s-kit.json` in kit folders (`Drive.swift` refuses anything else). The sign-in is
kept in the phone's keychain.

Marks are saved on the phone first and sent a moment later, or when there is a connection again. When a kit was marked on the Mac and on
the phone meanwhile, both changes count; for the same mark, the phone's. The Mac app shows new marks when you come back to its window
after a minute or more.

To try all this without an account, start a debug build in the simulator with `-pretendDrive YES`: a Drive in memory, with the made-up kits.

## Code layout

| Folder | What is in it |
| --- | --- |
| `Core/` | A Swift package without a window: kits, marks, patterns, rendering a loop, handing it to the audio thread; Google Drive (`Drive`, `GoogleAccount`) and the phone's copy of the library (`Mirror`) |
| `App/` | The SwiftUI app: `Library` (kits, marks and what the list shows), `Player` (the sound), and the views |
| `tools/make_data.py` | Writes the patterns, and what the tests compare the sound with, from the Kit Loader's own code |

A library is a folder of kit folders with a `tr8s-kits.json` that says which sample goes on which pad:

```json
{"kits": [{"folder": "Dusty/Warm Tape", "pads": {"BD": "Kick.wav", "SD": "Snare.wav"}, "spares": {"BD": ["Kick 2.wav"]}}]}
```

`spares` are the samples that Shuffle may put on a pad. The list is there so the Kit Loader's rules for placing samples stay in one place. The Kit Loader writes it (`apps/tr8s/src/kits/phone_list.py`).

## Not built yet

Playing on with the phone locked, and kits of packs (`.t8p`).
