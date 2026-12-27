/**
 * Can every word be read? Tools such as axe compare two colours. Behind glass, or in front of the
 * yard, there is no second colour but a picture. So this takes the picture, without the words, and
 * looks at the dots where each of them stands.
 */

import type { Page } from "@playwright/test";

type Words = {
  text: string;
  color: string;
  opacity: number;
  large: boolean;
  box: [x: number, y: number, width: number, height: number];
};

/** Every line of text that is in the window, not cut off and not behind something else. */
function find(): Words[] {
  const found: Words[] = [];
  const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const [text, element] = [node.textContent?.trim(), node.parentElement];
    if (!text || !element || element.closest(".for-screen-readers, .skip-link")) continue;
    const css = getComputedStyle(element);
    if (css.visibility === "hidden") continue;
    // The digits of a rolling number are drawn by their ::before.
    const { color } = element.matches(".digit") ? getComputedStyle(element, "::before") : css;
    let opacity = 1;
    const seen = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    for (let part: Element | null = element; part; part = part.parentElement) {
      const css = getComputedStyle(part);
      opacity *= Number(css.opacity);
      if (css.overflowX === "visible" && css.overflowY === "visible") continue;
      const box = part.getBoundingClientRect(); // whatever is outside of it is cut off
      seen.left = Math.max(seen.left, box.left);
      seen.top = Math.max(seen.top, box.top);
      seen.right = Math.min(seen.right, box.right);
      seen.bottom = Math.min(seen.bottom, box.bottom);
    }
    const size = Number.parseFloat(css.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(css.fontWeight) >= 700);
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const line of range.getClientRects()) {
      const [x, y] = [Math.max(seen.left, line.left), Math.max(seen.top, line.top)];
      const width = Math.min(seen.right, line.right) - x;
      const height = Math.min(seen.bottom, line.bottom) - y;
      if (width < 3 || height < 6) continue;
      const front = document.elementFromPoint(x + width / 2, y + height / 2);
      if (front && !element.contains(front) && !front.contains(element)) continue;
      found.push({ text, color, opacity, large, box: [x, y, width, height] });
    }
  }
  return found;
}

/** WCAG 2.2 asks for a contrast of 4.5, or 3 for large words. */
async function judge([picture, words]: [string, Words[]]): Promise<string[]> {
  const image = new Image();
  image.src = `data:image/png;base64,${picture}`;
  await image.decode();
  const read = { willReadFrequently: true };
  const page = new OffscreenCanvas(image.width, image.height).getContext("2d", read);
  const dot = new OffscreenCanvas(1, 1).getContext("2d", read);
  if (!page || !dot) throw new Error("this browser cannot look at pictures");
  page.drawImage(image, 0, 0);
  const linear = (part: number) => {
    const c = part / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const light = (r: number, g: number, b: number) =>
    0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

  return words.flatMap(({ text, color, opacity, large, box: [x, y, width, height] }) => {
    dot.clearRect(0, 0, 1, 1);
    dot.fillStyle = color;
    dot.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, alpha = 0] = dot.getImageData(0, 0, 1, 1).data;
    const share = (alpha / 255) * opacity;
    const { data } = page.getImageData(
      ...([Math.floor(x), Math.floor(y), Math.ceil(width), Math.ceil(height)] as const),
    );
    const contrasts: number[] = [];
    for (let i = 0; i < data.length; i += 4) {
      const [R = 0, G = 0, B = 0] = data.subarray(i, i + 3);
      const mix = (ink: number, ground: number) => ink * share + ground * (1 - share);
      const [a, b2] = [light(mix(r, R), mix(g, G), mix(b, B)), light(R, G, B)];
      contrasts.push((Math.max(a, b2) + 0.05) / (Math.min(a, b2) + 0.05));
    }
    // One bright dot does not hide a letter. A few of them in a row do.
    const weakest = contrasts.toSorted((a, b) => a - b)[Math.floor(contrasts.length * 0.02)] ?? 0;
    const enough = weakest >= (large ? 3 : 4.5);
    return enough ? [] : [`${weakest.toFixed(2)}: ${text.slice(0, 60)}`];
  });
}

/** The words in this window that are hard to read, each with its contrast. */
export async function hardToRead(page: Page) {
  const words = await page.evaluate(find);
  await page.evaluate(async () => {
    const sheet = new CSSStyleSheet();
    const hidden = "color: transparent !important; transition: none !important";
    sheet.replaceSync(`*, ::before, ::after, ::placeholder { ${hidden} }`);
    document.adoptedStyleSheets = [sheet];
    // The browser has drawn the page without its words as soon as it asks for a second picture.
    const drawn = () => new Promise(requestAnimationFrame);
    await drawn();
    await drawn();
  });
  const picture = (await page.screenshot()).toString("base64");
  await page.evaluate(() => {
    document.adoptedStyleSheets = [];
  });
  const [, desk = await page.context().newPage()] = page.context().pages();
  const weak = await desk.evaluate(judge, [picture, words] as [string, Words[]]);
  return { weak, seen: words.length };
}
