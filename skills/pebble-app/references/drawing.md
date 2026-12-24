# Drawing with Poco

Coordinates count from the top left, in whole pixels; fractions are cut off. The typings of `commodetto/Poco` list every call.

## Fonts

`new render.Font(name, size)` accepts these pairs and no others:

| Name | Sizes | Characters |
| --- | --- | --- |
| `Gothic-Regular` | 9, 14, 18, 24, 28, 36 | text |
| `Gothic-Bold` | 14, 18, 24, 28, 36 | text |
| `Bitham-Black` | 30 | text |
| `Bitham-Bold` | 42 | text |
| `Bitham-Light` | 42 | text |
| `Bitham-Light` | 18, 34 | only a few letters for units, such as `km`; no digits |
| `Bitham-Medium` | 34, 42 | digits, colon and minus |
| `Roboto-Condensed` | 21 | text |
| `Roboto-Bold` | 49 | digits and colon |
| `DroidSerif-Bold` | 28 | text |
| `Leco-Bold` | 20, 26, 32, 36, 38, 60 | digits, signs and capitals; small letters come out as capitals |
| `Leco-Light` | 28 | as `Leco-Bold` |
| `Leco-Regular` | 42, 60 | as `Leco-Bold` |

Characters that a font lacks come out in tiny Gothic letters or as boxes, so look at the result. Pebble's documentation leaves out the sizes 36 of Gothic and 60 of Leco. Both 60s load with SDK 4.44 in the preview, and `Leco-Bold` 60 was seen in the emulator.

On the watch a wrong pair gives a white screen, and `font not found` in the log. The preview names the sizes that do exist.

Your own fonts and vector images work on the watch but not in the preview. See the Poco guide: https://developer.repebble.com/guides/alloy/poco-guide.md.

## Colours

The screen has 64 colours, four levels per channel: 0, 85, 170 and 255. `makeColor(r, g, b)` keeps the top two bits of each value, so 0 to 63 all become 0, and 64 to 127 become 85. Pass one of the four levels, or a name: `render.makeColor("cobalt blue")`. The names are in `packages/alloy-emulator/src/color.ts`.

## Shapes

- `drawCircle` fills, and with angles it draws a pie slice. Angles are in degrees, clockwise from 12 o'clock.
- There is no ring or arc outline. Draw the shape, then a smaller one over it in the background colour.
- `drawRoundRect` fills. `frameRoundRect` draws an outline of one pixel.
- `begin(x, y, width, height)` limits drawing to one part. That is faster than a full frame for small changes.

## Images

List them in `package.json` under `pebble.resources.media`, with the files in `resources/`:

```json
{ "type": "bitmap", "name": "SUN", "file": "sun.png" }
```

`new Poco.PebbleBitmap(1)` is the first entry in that list. Adding an entry in the middle renumbers the ones after it, so add new ones at the end and keep the numbers in one module.

## Both screens

- The timeline peek covers the bottom of a watchface. Fill the whole screen, place content inside `render.unobstructed`, and redraw on `resize`.
- On the round watch, `screen.round` is true and the corners are not there. Keep text near the middle of the height, and centre it.
