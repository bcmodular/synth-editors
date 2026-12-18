// Which of the two AJAZZ decks is the left one (the synths) and which the right (the chosen synth). The page can't
// tell them apart: WebHID shows no serial numbers. The main process sees them, so the page says which role it wants
// (want), then calls navigator.hid.requestDevice(), and select-hid-device hands over that deck (pick), or none. The
// left deck's serial is kept in deck-roles.json in the app's settings folder: the lower serial, the first time both
// are plugged in; Swap decks makes the other one the left. One deck alone is the left if it's that one, or if no
// left is known yet; else it's the right.
const fs = require("node:fs");

const USAGE_PAGE = 0xffa0; // the collection that takes the deck's commands (src/core/deckProtocol.ts)

const keyOf = (d) => d.serialNumber || d.deviceId;

function load(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

// One entry per deck (macOS may list a deck once per interface), the command collection first, in serial order.
function decksIn(list) {
  const byKey = new Map();
  for (const d of list) {
    const commands = d.collections?.some((c) => c.usagePage === USAGE_PAGE);
    if (!byKey.has(keyOf(d)) || commands) byKey.set(keyOf(d), d);
  }
  return [...byKey.values()].sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
}

function deckRoles(file) {
  let left = load(file).left;
  let wanted = "left";
  let seen = {}; // the serials handed over as left and right last time

  function keep(serial) {
    left = serial;
    fs.writeFileSync(file, JSON.stringify({ left }));
  }

  // The decks in `list` as [left, right]; either may be missing.
  function sides(list) {
    const decks = decksIn(list);
    const l = decks.find((d) => keyOf(d) === left) ?? (left && decks.length < 2 ? undefined : decks[0]);
    return [l, decks.find((d) => d !== l)];
  }

  return {
    want(role) {
      wanted = role;
    },
    // The deviceId to hand over for the role wanted, from the known decks in `list` ("" for none).
    pick(list) {
      const [l, r] = sides(list);
      seen = { left: l && keyOf(l), right: r && keyOf(r) };
      if (l && r && left !== seen.left) keep(seen.left); // so each keeps its side when the other is unplugged
      return (wanted === "left" ? l : r)?.deviceId ?? "";
    },
    swap() {
      if (seen.left && seen.right) keep(seen.right);
    },
  };
}

module.exports = { deckRoles, decksIn };
