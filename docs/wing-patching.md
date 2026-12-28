# Wing Rack: what plugs in where

The sockets come from [apps/wing/rig/studio.json](../apps/wing/rig/studio.json), which the Wing app's Setup tab checks the desk against. If the two disagree, the rig file is right. The cable advice was written 2026-12-19, before the desk was connected. The sockets and channels are as set on the desk on 2026-12-28.

## Inputs

The Rack has 24 inputs in three rows of eight. Each is a combo socket: it takes an XLR or a ¼" TRS plug.

| Socket | Device | Channel |
| :---- | :---- | :---- |
| 1-2 | TR-8S MIX OUT | 9 |
| 3-6 | TR-8S assignable outs 1-4 (out 1 \= kick) | 10, 11, 12, 13 |
| 7-8 | TB-3 | 7 |
| 9-10 | S-1 | 8 |
| 11-12 | SP-404 | 14 |
| 13-14 | iPad (Scarlett 6i6 line outputs) | 15 |
| 15 | TD-3-MO | 3 |
| 16 | Guitar, through the DI box | 17 |
| 17-18 | JV-2080 MIX OUT | 4 |
| 19-20 | JV-2080 DIR1 | 5 |
| 21 | Volca Kick (splitter box) | 1 |
| 22 | Volca Bass (splitter box) | 2 |
| 23 | King Rat return | none: FX slot 16 |
| 24 | Mic (not connected yet) | 18 |

TR-8S assignable outs 5-6 and the JV-2080's DIR2 have no socket.

## Channels

The King Rat has no channel: it is an insert. FX slot 16 (the last one: FX slots 1-14 pair with buses 1-14 for the send effects, and the sampler send is bus 15) holds the desk's External effect, which sends from XLR out 4 and returns on socket 23; insert FX16 on whichever channel or bus should go through the pedal, one at a time.

The desk shows channels in pages of eight. A channel takes its input from any socket, so this order is independent of where things plug in.

| Channel | Source | Socket |
| :---- | :---- | :---- |
| **Page 1: synths** |  |  |
| 1 | Volca Kick | 21 |
| 2 | Volca Bass | 22 |
| 3 | TD-3-MO | 15 |
| 4 | JV-2080 | 17-18 |
| 5 | JV-2080 Dir1 | 19-20 |
| 6 | spare | |
| 7 | TB-3 | 7-8 |
| 8 | S-1 | 9-10 |
| **Page 2: drum machines and samplers** |  |  |
| 9 | TR-8S | 1-2 |
| 10 | TR-8S Kick | 3 |
| 11 | TR-8S Out 2 | 4 |
| 12 | TR-8S Out 3 | 5 |
| 13 | TR-8S Out 4 | 6 |
| 14 | SP-404 | 11-12 |
| 15 | iPad | 13-14 |
| 16 | spare | |
| **Page 3: guitar, mic and DAW returns** |  |  |
| 17 | Guitar | 16 |
| 18 | Mic | 24 |
| 19-24 | DAW 1-2, 3-4, 5-6, 7-8, 9-10, 11-12 (stereo) | USB 1-12 |
| **Page 4: DAW returns** |  |  |
| 25-32 | DAW 13 to DAW 20 (mono) | USB 13-20 |

Channels 33-40 are spare.

## Outputs

| Output | Goes to |
| :---- | :---- |
| XLR out 1-2 | Mackie Big Knob Passive, then the speakers (the main mix, at a fixed level) |
| XLR out 4 | King Rat input (mono), from FX slot 16's send |
| XLR out 5-6 | SP-404 line inputs |
| Rear headphone jack 5/6 | Scarlett inputs, for the iPad (the jack carries the same signal as XLR out 5-6) |
| Front headphone jack | Headphones |
| USB | The Mac |

XLR outs 3 and 7-8 are spare.

## Before powering things on

- A freshly initialised desk may send the main mix to XLR out 5-6. Check that before turning the SP-404 and the Scarlett on, or it comes straight back in on their channels.  
- Keep phantom power off on every input except the mic's (and only there if the mic needs it). The app never sets phantom or preamp gain.  
- Set each line-level synth's preamp gain low by hand.  
- Set each stereo pair of sockets to stereo on the desk.  
- Turn input monitoring off on the SP-404 and in the iPad app.  
- An XLR out is hotter (+4 dBu nominal, \+21 dBu maximum) than the King Rat expects: bring FX slot 16's trim down if it overdrives harder than its knobs suggest.

## Cables

Each row gives the ideal cable, then the others that are valid. "TS" and "TRS" are ¼" unless marked 3.5 mm, and a cable is written device end first. Everything was unplugged on 2026-12-19, so every row is a cable to choose, not one to keep. Cables that went into the X32 and SD16's XLR inputs end in XLR males; those are the "also valid" XLR options, and they need phantom kept off.

### Into the Wing

| Device | Its socket | Ideal cable | Also valid |
| :---- | :---- | :---- | :---- |
| TR-8S MIX OUT (×2) | ¼" TRS phone, probably impedance balanced | TRS to TRS | TRS to XLR male; TS to TS |
| TR-8S assignable outs (×4) | ¼" phone, unbalanced | TS to TS | TS to XLR male |
| TB-3 (×2) | ¼" phone, unbalanced | TS to TS | TS to XLR male |
| S-1 | one 3.5 mm stereo jack (MIX OUT) | 3.5 mm TRS to two TS (a breakout cable) | 3.5 mm TRS to two XLR males; 3.5 mm TRS to ¼" TRS into the splitter box, then two TS |
| SP-404 LINE OUT (×2) | ¼" TRS phone, impedance balanced | TRS to TRS | TRS to XLR male; TS to TS |
| Scarlett line outputs (×2) | ¼" jack, balanced | TRS to TRS | TRS to XLR male; TS to TS |
| TD-3-MO | ¼", unbalanced | TS to TS | TS to XLR male |
| Guitar | ¼" TS at the guitar; the DI box's output is an XLR | TS to the DI box, then XLR to XLR | none for passive pickups |
| JV-2080 MIX OUT, DIR1 (×4) | ¼" jacks; balanced or not isn't confirmed | TS to TS | TS to XLR male; TRS to TRS; TRS to XLR male |
| Volca Kick, Volca Bass | 3.5 mm stereo headphone jack carrying a mono signal | 3.5 mm TRS to two TS, one TS plugged in | 3.5 mm TRS to ¼" TRS into the splitter box, then TS from its SEND socket |
| King Rat output | ¼" jack (Mosky Audio King Rat) | TS to TS | TS to XLR male |
| Mic | XLR | XLR to XLR | none |

At the Wing, a ¼" plug (TS or TRS) goes in the middle of the combo socket: the ideal for all line-level gear, for the reasons under "XLR or TRS at the Wing".

- **Balanced outputs (SP-404, Scarlett):** a TRS-to-TRS or TRS-to-XLR cable keeps the connection balanced. A TS cable works but is unbalanced, so more likely to hum on a long run.  
- **TR-8S MIX OUT:** Roland lists the jacks as TRS but doesn't say they are balanced, where it does for the SP-404. Two owners who put a scope on them (one on Elektronauts, one on Gearspace) found signal on the tip only, none on the ring. That rules out a driven balanced output but is exactly what an impedance-balanced one looks like (the ring carries no signal, only a resistor to ground matching the tip's), which is what the studio's owner has since been told they are; not confirmed from Roland. If so, a TRS (or TRS-to-XLR) cable gives the Wing's balanced input its hum rejection, at the same level as a TS cable. The TR-8S has one of the two longest runs, so use TRS here.  
- **Unbalanced outputs (TB-3, TR-8S assignable outs, TD-3-MO):** a TS plug at the device. A TRS cable also works here but gains nothing.  
- **S-1:** its one jack carries left and right on tip and ring, so it needs a breakout cable (3.5 mm TRS to two TS, or to two XLR males). A 3.5 mm TRS to single ¼" TRS cable is wrong: a balanced input would take left minus right.  
- **Guitar:** the DI box stays. Passive pickups want about 1 MΩ; the Wing lists 1 kΩ / 2 kΩ and no instrument input. Only a guitar with active pickups, or one that always goes through a buffered pedal or modeller first, can go straight in (TS to TS). The DI's XLR must go to the XLR contact; leave phantom off unless it is an active DI that wants it.  
- **JV-2080:** nothing found says whether its outputs are balanced, so the ideal is the cable that is right whichever they are. A TS cable is. A TRS cable would only be better if the outputs are balanced, and is no worse if they are plain unbalanced jacks (its ring just lands on the sleeve).  
- **Volcas:** the headphone jack puts the same signal on tip and ring, even on these mono volcas. A 3.5 mm TRS to single ¼" TRS cable is wrong: a balanced input takes tip minus ring, which cancels. Use a breakout cable (3.5 mm TRS to two TS) and plug in the tip's leg only, leaving the other loose. A plain mono cable (3.5 mm TS to TS) is often suggested and works, but shorts the ring's side of the headphone amp to ground. The splitter box does the same job: take the SEND socket only.  
- **TD-3-MO:** Behringer's quick start guide calls the output "1/4" TS"; its specifications page says "1/4" TRS, unbalanced". Either way a TS cable is right.

### XLR or TRS at the Wing

Where both are valid, use the TRS contact for line-level gear (the synths, the SP-404, the Scarlett, the King Rat return) and XLR for the mic and the DI box.

- A Rack owner on the unofficial Behringer forum found that phantom power, though it can still be switched on, only reaches the XLR pins. On the TRS contact a synth's output is then safe from 48 V turned on by mistake or by a loaded snapshot. An unbalanced source on a TS-to-XLR cable has no such protection.  
- The same owner found that the TRS contact still goes through the preamp, so the two should sound the same and the gain is set the same way.  
- XLR's one advantage is that it latches. A cable that already ends in an XLR male is fine to keep: just leave phantom off on that input.

This is one owner's report, not Behringer's. Its figures (1 kΩ unbalanced, 2 kΩ balanced, \+21 dBu maximum) are given for the mic input without saying which contact they apply to.

### Guitar and mic at the front of the rack

A 1U panel with D-size holes, the sockets on the front and short cables behind it to inputs 16 and 24:

- **Mic:** an XLR feedthrough, female on the front and male behind (Neutrik NA3FDM), then an XLR cable to input 24\. Keep the mic on XLR: a TRS socket would be the wrong connector for it, and phantom is reported not to reach the Wing's TRS contact.  
- **Guitar:** a ¼" jack feedthrough on the front (D-size ones are sold by CHK, SWAMP and BTPA; none was found from Neutrik), a short TS cable to the DI box behind the panel, and the DI's XLR to input 16\. The guitar can't go straight into the Wing: a guitar wants about 1 MΩ, the Wing lists 1 kΩ / 2 kΩ and no instrument input.

### The splitter box

A Neutrik NYS-SSR8: eight channels, each a stereo breakout on ¼" jacks. By the diagram printed on it, the tip of a channel's SEND/RETURN socket goes to its SEND socket and the ring to its RETURN socket; nothing is joined. A TRS cable into SEND/RETURN plus TS cables out of SEND and RETURN is the same as a breakout cable.

- **Volcas:** 3.5 mm TRS to ¼" TRS into SEND/RETURN, then a TS cable from SEND to the Wing. The ring's side stays unconnected.  
- **S-1:** the same cable in, then SEND and RETURN to inputs 9 and 10.  
- **Rear headphone jack 5/6 to the Scarlett:** TRS into SEND/RETURN, then SEND and RETURN to the Scarlett's two inputs.  
- **King Rat from rear headphone jack 3/4 instead of XLR out 4:** TRS into SEND/RETURN, then a TS cable to the King Rat from SEND or RETURN, whichever carries out 4 (not confirmed: try SEND first). The level is the same as the XLR out's, so start the send low. A plain TS cable straight from the jack would short out 3 to ground.

### Out of the Wing

| From | To | Ideal cable | Also valid |
| :---- | :---- | :---- | :---- |
| XLR out 1-2 | Big Knob Passive inputs (¼", balanced / unbalanced) | two XLR female to TRS | two XLR female to TS (unbalanced) |
| XLR out 4 | King Rat input (¼" jack) | XLR female to TS | rear headphone jack 3/4: TRS into the splitter box, then TS |
| XLR out 5-6 | SP-404 LINE IN (¼" phone, unbalanced) | two XLR female to TS | none |
| Rear headphone jack 5/6 | Scarlett inputs (TRS balanced or TS unbalanced) | one stereo TRS to two TS (a breakout) | TRS into the splitter box, then two TS; XLR out 7-8: two XLR female to TRS |
| Front headphone jack | Headphones | the headphones' own stereo plug |  |
| Big Knob Passive outputs | The speakers | TRS at the Big Knob; the speakers' end wasn't looked up |  |

- **Scarlett from XLR out 7-8:** electrically the better feed (balanced, and it doesn't depend on a headphone jack working beside its XLR pair), but the rig file doesn't send bus 15 there yet. Until it does, the jack is the one that matches the desk's setup.  
- **Rear headphone jack to the Scarlett:** the jack is one stereo socket, so this is a stereo breakout or "insert" cable: one TRS to two TS. On the Scarlett's front inputs, keep INST off. Whether the jack can be used while XLR out 5-6 also feeds the SP-404 is the open question below.  
- **XLR to TS (SP-404, King Rat):** the usual cable of this kind joins the XLR's pin 3 to its shield. Behringer gives the XLR outs an unbalanced output impedance (75 Ω, the same as balanced), so driving an unbalanced input is within its figures; the level into the SP-404 may be about 6 dB lower than a balanced connection would give.

### Not confirmed

- **JV-2080:** its owner's manual lists "MIX Output jacks (L, R)" and "DIRECT 1 Output jacks (L, R)" without a jack type. Reviews and forums didn't settle it either: a Renoise forum thread asks the same question and gets no answer.  
- **King Rat:** Mosky Audio publishes no specification. Sellers' listings give ¼" jacks and 9 V centre-negative power, and disagree on impedance (input 500 kΩ or 1 MΩ, output 1 kΩ or 10 kΩ). None says mono in words; it is a RAT-style guitar pedal, so TS at both ends.  
- **Splitter box:** how it is wired is read from the diagram printed on it, not from Neutrik's datasheet.  
- **The guitar's DI box:** the model isn't recorded, so its sockets weren't looked up.  
- **Wing Rack inputs:** Behringer says the combo sockets take XLR or ¼" TRS and gives one input impedance figure (1 kΩ unbalanced, 2 kΩ balanced) and a \+21 dBu maximum. It doesn't say whether the TRS contact goes through the same preamp as the XLR, nor whether phantom power reaches it. A Rack owner on the unofficial Behringer forum reports that line-level sources work on the TRS contact and that the 48 V switch can still be turned on there; their reading was that phantom only reaches the XLR pins. That is one report: keep phantom off.  
- **Rear headphone jacks, and using one beside its XLR pair:** the quick start guide says they follow outputs 1/2, 3/4, 5/6 and 7/8, and owners agree each is wired in parallel with its XLR pair and carries the same signal at the same level. They disagree on whether both can be loaded at once: one Gearspace poster reads it as "either/or", while others use the jack as an unbalanced stereo line out. The rig file relies on both at once (XLR out 5-6 to the SP-404, jack 5/6 to the Scarlett). Try it on the desk; if it doesn't work, feed the Scarlett from spare XLR outs 7-8 instead (two XLR females to two TRS or TS).  
- **Which side of a rear headphone jack is the tip:** not stated. One owner describes the jacks as labelled "2/1", so don't assume the odd output is on the tip: check left and right when it's first connected.  
- **Scarlett 6i6:** the jack types are from the 2nd Gen user guide. Which generation is in the studio isn't recorded.  
- &nbsp;