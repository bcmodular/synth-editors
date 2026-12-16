// A strip's memberships (`/…/tags`), from "WING Remote Protocols" (V3.0.5).

// `/…/tags`: DCA and mute group memberships, "#D1,#M3". (The mute group tag is to check on the desk.)
const tagged = (tags: string, letter: string): number[] =>
  [...tags.matchAll(new RegExp(`#${letter}(\\d+)`, "gi"))].map((m) => Number(m[1]));
export const dcasOf = (tags: string): number[] => tagged(tags, "D");
export const muteGroupsOf = (tags: string): number[] => tagged(tags, "M");
