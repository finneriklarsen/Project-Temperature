// What every PowerPoint report shares: colors, font, gauge, the title slide and the frame of the other slides.
import { saveFile } from './platform';
import type { Rag } from './types';

export const C = {
  dark: '12302D', teal: '0F766E', soft: 'A8DAD3', sand: 'E8DCC6', bg: 'F7F3EC', card: 'FFFDF9', ink: '1F2A29', mut: '6E6A60',
  line: 'E6DED0', none: 'EFE8DC', phase: '3D5A6B',
  // Subdued on slides, where they fill large areas: brick, ochre and sage instead of the app's bright red, amber and green.
  R: 'A8564E', A: 'DDB871', G: '557F66',
};
/** The same three for small dots on the slate title slide, and amber dark enough for text. */
export const ON_SLATE: Record<Rag, string> = { R: 'DE978F', A: 'E6CA92', G: '9CC7AB' };
export const AMBER_TEXT = '86621F';
export const TINT: Record<Rag | 'N', string> = { R: 'F3E2DF', A: 'F7EDD7', G: 'E3ECE5', N: 'FFFDF9' };
export const ON: Record<Rag, string> = { R: 'FFFFFF', A: '1F2A29', G: 'FFFFFF' };
export const FONT = 'Comic Sans MS';
// Comic Sans runs wide, so every size is scaled down to keep text inside its box.
export const fs = (n: number) => Math.round(n * 0.85 * 2) / 2;
export const W = 13.333;

/** Seven temperature bars, the brand mark. */
export const BARS: [string, boolean][] = [['398886', true], ['A3DCE9', false], ['50AA32', true], ['50AA32', false], ['50AA32', true], ['91B338', false], ['F66660', true]];
export const SLATE = { bg: '3D5A6B', card: '47667A', line: '5A7A8E', text: 'F4F2EE', mut: 'C9D6DC' };

/** Red-to-green semicircle gauge with a short pointer, as a PNG (base64), shaped like the app's overall-status gauges, in the slides' softer colors. */
export async function gaugePng(value: number | null, needle = '#FFFFFF') {
  const t = value == null ? null : (Math.min(5, Math.max(1, value)) - 1) / 4;
  const ang = t == null ? 0 : Math.PI * (1 - t), cx = 60, cy = 58, r = 44;
  const at = (rad: number, off = 0) => `${(cx + rad * Math.cos(ang + off)).toFixed(2)} ${(cy - rad * Math.sin(ang + off)).toFixed(2)}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 62" width="600" height="310"><defs><linearGradient id="g" x1="0" x2="1">`
    + `<stop offset="0" stop-color="#B8635A"/><stop offset=".3" stop-color="#D39A6A"/><stop offset=".5" stop-color="#E3CB86"/><stop offset=".72" stop-color="#B3BF85"/><stop offset="1" stop-color="#6A9A7C"/></linearGradient></defs>`
    + `<path d="M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="${t == null ? '#5A7A8E' : 'url(#g)'}" stroke-width="14"/>`
    + (t == null ? '' : `<path d="M${at(35)}L${at(22, 0.17)}L${at(22, -0.17)}Z" fill="${needle}"/>`) + `</svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const cv = document.createElement('canvas'); cv.width = 600; cv.height = 310;
  cv.getContext('2d')!.drawImage(img, 0, 0, 600, 310);
  return cv.toDataURL('image/png');
}

export const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Estimated height of paragraphs in points. Comic Sans averages ~0.6 em per character; allows for the bullet indent and ragged word wrap. */
export const textHeight = (paras: string[], wIn: number, size: number) => {
  const chars = Math.floor(((wIn - 0.35) * 72) / (size * 0.6) * 0.85);
  return paras.reduce((h, t) => h + Math.max(1, Math.ceil(t.length / chars)) * size * 1.4 + 4, 0) + 6;
};

/** A new deck in the brand style. `slide` adds a numbered slide with a heading; `save` downloads or shares the file. */
export async function createDeck(name: string) {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.33 × 7.5 in
  pptx.title = `${name} - Project Temperature`;
  pptx.company = 'Project Temperature';
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const date = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
  let page = 0;

  const slide = (kicker: string, title: string) => {
    const s = pptx.addSlide(); page++;
    s.background = { color: C.bg };
    s.addText(kicker.toUpperCase(), { x: 0.6, y: 0.35, w: 9, h: 0.3, fontFace: FONT, fontSize: fs(11), bold: true, color: C.teal, charSpacing: 2 });
    s.addText(title, { x: 0.6, y: 0.62, w: W - 1.2, h: 0.65, fontFace: FONT, fontSize: fs(26), bold: true, color: C.ink });
    s.addText(`Project Temperature · ${name}`, { x: 0.6, y: 7.05, w: 8, h: 0.3, fontFace: FONT, fontSize: fs(9), color: C.mut });
    s.addText(String(page), { x: W - 1.1, y: 7.05, w: 0.5, h: 0.3, fontFace: FONT, fontSize: fs(9), color: C.mut, align: 'right' });
    return s;
  };
  /** Slate title slide with the logo; the caller adds the gauges under the `section` label, from y = 4.15. */
  const titleSlide = (kicker: string, detail: string, section: string) => {
    const s = pptx.addSlide(); page++;
    s.background = { color: SLATE.bg };
    s.addShape(pptx.ShapeType.ellipse, { x: 9.4, y: -1.6, w: 5.6, h: 5.6, fill: { color: SLATE.card, transparency: 40 }, line: { color: SLATE.card, transparency: 100 } });
    BARS.forEach(([c, tall], i) => s.addShape(pptx.ShapeType.rect, { x: 0.8 + i * 0.16, y: tall ? 0.6 : 0.8, w: 0.09, h: tall ? 0.42 : 0.22, fill: { color: c }, line: { color: c } }));
    s.addText('Project Temperature', { x: 1.95, y: 0.58, w: 5, h: 0.46, fontFace: FONT, fontSize: fs(16), bold: true, color: SLATE.text, valign: 'middle', margin: 0 });
    s.addText(kicker, { x: 0.8, y: 1.45, w: 8, h: 0.4, fontFace: FONT, fontSize: fs(14), bold: true, color: 'A3DCE9', charSpacing: 3 });
    s.addText(name, { x: 0.8, y: 1.85, w: 9.5, h: 1.2, fontFace: FONT, fontSize: fs(40), bold: true, color: 'FFFFFF', valign: 'top', fit: 'shrink' });
    s.addText(`Results · ${date} · ${detail}`, { x: 0.8, y: 3.05, w: 10, h: 0.4, fontFace: FONT, fontSize: fs(15), color: SLATE.mut });
    s.addText(section, { x: 0.8, y: 3.75, w: 8, h: 0.3, fontFace: FONT, fontSize: fs(11), bold: true, color: SLATE.mut, charSpacing: 2 });
    return s;
  };
  const save = async () => {
    const data = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer;
    const safe = name.replace(/[\\/:*?"<>|]+/g, '-');
    await saveFile(`${safe} - Project Temperature.pptx`, data, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  };
  return { pptx, slide, titleSlide, save };
}
