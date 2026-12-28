import { loadFonts } from "../dist/fonts.js";

/** A font of 14 pixels high, in which every character is a dot and 5 pixels wide. */
function dotFont() {
  const characters = Array.from({ length: 95 }, (_, i) => 32 + i);
  const data = [0, 0, 0, 0];
  const table = characters.flatMap((codepoint, i) => {
    data.push(1, 1, 0, 0, 5, codepoint === 32 ? 0 : 1);
    const offset = 4 + i * 6;
    return [codepoint, 0, offset & 255, offset >> 8, 0, 0];
  });
  const header = [3, 14, characters.length, 0, 0xaf, 0x25, 2, 2, 10, 0];
  return Uint8Array.from([...header, ...new Array(8).fill(0), ...table, ...data]).buffer;
}

/** Takes the place of all fonts of the watch. */
export async function loadDotFonts() {
  // Two fonts are outline fonts, which only a browser can read.
  globalThis.document = { createElement: () => ({ getContext() {} }), fonts: { add() {} } };
  globalThis.FontFace = class {
    load() {}
  };
  await loadFonts(async () => dotFont());
}
