// The libraries' search: a name matches when it contains every word of the query, ignoring case, and spaces and dots
// inside words ("ac piano" finds "Ac Piano1 A"; "rhodes" finds "SA Rhodes 2B"; "e piano" finds "E.Piano 1").

const squash = (s: string) => s.toLowerCase().replace(/[\s.]/g, "");

export function matchesQuery(query: string): (name: string) => boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).map(squash);
  return (name) => words.every((word) => squash(name).includes(word));
}
