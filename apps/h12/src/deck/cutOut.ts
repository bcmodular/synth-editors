// Takes a logo's plain background away, so a screenshot or photo of a wordmark works as a logo file: the colour of
// its corners becomes transparent, and the further a pixel is from it the more opaque it stays. A logo darker than
// its background (black on white) turns white, to read on the deck's dark keys; any other is brightened, each pixel
// as bright as its hue allows (a dark green S turns bright green). A logo that already has a transparent background
// is left alone. Works on an image's RGBA pixels in place (an ImageData).

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

type Rgb = readonly [number, number, number];

const rgbAt = ({ data }: Pixels, n: number): Rgb => [data[n * 4]!, data[n * 4 + 1]!, data[n * 4 + 2]!];
const alphaAt = ({ data }: Pixels, n: number) => data[n * 4 + 3]!;
const lum = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const corners = ({ width, height }: Pixels) => [0, width - 1, (height - 1) * width, height * width - 1];

function background(img: Pixels): Rgb {
  const at = corners(img).map((n) => rgbAt(img, n));
  const mean = (c: 0 | 1 | 2) => at.reduce((s, x) => s + x[c], 0) / at.length;
  return [mean(0), mean(1), mean(2)];
}

// How far each pixel's colour is from the background's.
function distances(img: Pixels, bg: Rgb): Float32Array {
  const d = new Float32Array(img.width * img.height);
  d.forEach((_, n) => {
    const c = rgbAt(img, n);
    d[n] = Math.hypot(c[0] - bg[0], c[1] - bg[1], c[2] - bg[2]);
  });
  return d;
}

// Whether the logo (the pixels far from the background) is darker than the background.
function darker(img: Pixels, d: Float32Array, bg: Rgb): boolean {
  const max = d.reduce((m, v) => Math.max(m, v), 0);
  const logo = [...d.keys()].filter((n) => d[n]! >= max * 0.5).map((n) => lum(rgbAt(img, n)));
  return logo.length > 0 && logo.reduce((s, v) => s + v, 0) / logo.length < lum(bg);
}

// Scales a pixel's colour up until its brightest channel is full.
function brighten({ data }: Pixels, n: number) {
  const i = n * 4;
  const top = Math.max(data[i]!, data[i + 1]!, data[i + 2]!);
  if (top === 0) return;
  for (let c = i; c < i + 3; c++) data[c] = Math.round((data[c]! * 255) / top);
}

export function cutOut(img: Pixels): void {
  if (corners(img).some((n) => alphaAt(img, n) < 128)) return; // already transparent
  const bg = background(img);
  const d = distances(img, bg);
  const max = d.reduce((m, v) => Math.max(m, v), 0);
  if (max < 30) return; // nothing stands out
  const white = darker(img, d, bg);
  d.forEach((v, n) => {
    const i = n * 4;
    const a = Math.min(1, Math.max(0, (v / max - 0.15) / 0.6));
    img.data[i + 3] = Math.round(img.data[i + 3]! * a);
    if (white) img.data.fill(255, i, i + 3);
    else brighten(img, n);
  });
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

// Not Math.min(...xs): a large logo has more pixels than a call takes arguments.
const least = (v: number[]) => v.reduce((m, x) => Math.min(m, x), Infinity);
const most = (v: number[]) => v.reduce((m, x) => Math.max(m, x), -Infinity);

// The smallest box around what's left visible, so a logo with wide margins still fills its space on a key.
export function visibleBox(img: Pixels): Box {
  const { width, height } = img;
  const seen = [...Array(width * height).keys()].filter((n) => alphaAt(img, n) > 40);
  if (seen.length === 0) return { x: 0, y: 0, w: width, h: height };
  const xs = seen.map((n) => n % width);
  const ys = seen.map((n) => Math.floor(n / width));
  const [x, y] = [least(xs), least(ys)];
  return { x, y, w: most(xs) - x + 1, h: most(ys) - y + 1 };
}
