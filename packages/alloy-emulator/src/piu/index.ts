/** The globals of Piu. */
import { Application } from "./application.js";
import { blendColors, hsl, hsla, rgb, rgba } from "./colors.js";
import { Column, Container, Layout, Row, Scroller } from "./container.js";
import { Content, typeNames } from "./content.js";
import { Label } from "./label.js";
import { Port } from "./port.js";
import { Inverter, RoundRect, ScreenBuffer } from "./shapes.js";
import { Skin } from "./skin.js";
import { Style } from "./style.js";
import { type Factory, Template, contentFactory, template } from "./template.js";
import { Link, Text } from "./text.js";
import { Texture } from "./texture.js";
import { Transition } from "./transition.js";

const kinds = {
  Application,
  Column,
  Container,
  Content,
  Inverter,
  Label,
  Layout,
  Port,
  RoundRect,
  Row,
  ScreenBuffer,
  Scroller,
  Text,
};
for (const [name, kind] of Object.entries(kinds)) typeNames.set(kind.prototype, name);

/** What the watch has and the preview does not. */
function missing(name: string, instead: string): Factory {
  const fail = function (): never {
    throw new Error(`${name} is not in the preview yet. ${instead}`);
  };
  fail.template = fail;
  return fail as unknown as Factory;
}

class Behavior {}

export const piu = {
  Application: contentFactory(Application),
  Behavior,
  Column: contentFactory(Column),
  Container: contentFactory(Container),
  Content: contentFactory(Content),
  Inverter: contentFactory(Inverter),
  Label: contentFactory(Label),
  Layout: contentFactory(Layout),
  Link: contentFactory(Link),
  Locals: missing("Locals", "It does work on the watch"),
  Port: contentFactory(Port),
  QRCode: missing("QRCode", "It does work on the watch"),
  RoundRect: Object.assign(contentFactory(RoundRect), { topLeft: 1, topRight: 2, bottomLeft: 4, bottomRight: 8 }),
  Row: contentFactory(Row),
  SVGImage: missing("SVGImage", "It does work on the watch. A PNG image works in both"),
  ScreenBuffer: contentFactory(ScreenBuffer),
  Scroller: contentFactory(Scroller),
  Skin,
  Style,
  Template,
  Text: contentFactory(Text),
  Texture,
  Transition,
  blendColors,
  hsl,
  hsla,
  rgb,
  rgba,
  template,
};
