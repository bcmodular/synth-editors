"""A color for each tag, worked out from its name. Kit Audition (TagColors.swift) does the same, so a tag looks alike on the iPhone."""
COLORS = ['#ff6b6b', '#f2d14b', '#a8d94a', '#3fcf7f', '#35cfc4', '#5bb8ff', '#8b97ff', '#b98aff', '#f57fd0', '#d3a27a']


def numbers(tags):
    """{tag: which of the colors}. Two tags share one only when there are more tags than colors."""
    given = {}
    for tag in sorted(tags, key=str.encode):
        n = 0
        for byte in tag.lower().encode():
            n = (n * 31 + byte) % 2 ** 32
        places = [(n + i) % len(COLORS) for i in range(len(COLORS))]
        given[tag] = next((c for c in places if c not in given.values()), places[0])
    return given


def colors(tags):
    return {tag: COLORS[n] for tag, n in numbers(tags).items()}
