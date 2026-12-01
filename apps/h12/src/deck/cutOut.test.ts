import { describe, expect, it } from "vitest";
import { cutOut, visibleBox, type Pixels } from "./cutOut";

// An image of one colour, `bg`, with `logo` painted on the pixels listed in `at`.
function image(o: { w: number; h: number; bg: number[]; logo: number[]; at: number[] }): Pixels {
  const data = new Uint8ClampedArray(o.w * o.h * 4);
  for (let n = 0; n < o.w * o.h; n++) data.set([...(o.at.includes(n) ? o.logo : o.bg), 255], n * 4);
  return { data, width: o.w, height: o.h };
}

const pixel = (img: Pixels, n: number) => [...img.data.subarray(n * 4, n * 4 + 4)];
const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];

describe("cutOut", () => {
  it("makes a white logo's black background transparent and keeps the logo", () => {
    const img = image({ w: 3, h: 3, bg: BLACK, logo: WHITE, at: [4] });
    cutOut(img);
    expect(pixel(img, 0)[3]).toBe(0);
    expect(pixel(img, 4)).toEqual([255, 255, 255, 255]);
  });

  it("turns a black logo on white into white on transparent", () => {
    const img = image({ w: 3, h: 3, bg: WHITE, logo: BLACK, at: [4] });
    cutOut(img);
    expect(pixel(img, 0)[3]).toBe(0);
    expect(pixel(img, 4)).toEqual([255, 255, 255, 255]);
  });

  it("keeps a coloured part of a light logo in its colour, brightened (TR-8S's green S)", () => {
    const img = image({ w: 3, h: 3, bg: BLACK, logo: [20, 110, 30], at: [4] });
    cutOut(img);
    expect(pixel(img, 4)).toEqual([46, 255, 70, 255]);
  });

  it("leaves a logo with a transparent background alone", () => {
    const img = image({ w: 3, h: 3, bg: BLACK, logo: WHITE, at: [4] });
    img.data[3] = 0;
    const before = [...img.data];
    cutOut(img);
    expect([...img.data]).toEqual(before);
  });
});

describe("visibleBox", () => {
  it("finds the box around what's visible, or the whole image if nothing is", () => {
    const img = image({ w: 4, h: 3, bg: BLACK, logo: WHITE, at: [5, 6] });
    cutOut(img);
    expect(visibleBox(img)).toEqual({ x: 1, y: 1, w: 2, h: 1 });
    expect(visibleBox({ data: new Uint8ClampedArray(4 * 3 * 4), width: 4, height: 3 })).toEqual({ x: 0, y: 0, w: 4, h: 3 });
  });
});
