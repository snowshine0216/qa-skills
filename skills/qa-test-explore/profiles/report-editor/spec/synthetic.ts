// In-page fallback for the chip "x" and the burst actions, through Bombadil 0.8.0's registerCustomAction (the only
// way to run several input steps inside one action). The handler dispatches synthetic pointer and mouse events:
// hover the control (pointerover, mouseover, mouseenter, mousemove), let the page react, then press it `times`
// times, `gapMs` apart. Synthetic events are not trusted (isTrusted false) and skip hit-testing, so they bypass the
// curtain a real press can land on. Whether the editor acts on them is UNVERIFIED (React handlers usually do); the
// tracker counts xSynthetic apart from xTrusted so a run shows which path removed anything.
import { actions, registerCustomAction } from "@antithesishq/bombadil/browser";
import { ABLE_TO_FAIL } from "./config.ts";
import { CHIP, namedButton, textOf, type Pt } from "./page.ts";
import { featureTargets } from "./targets.ts";

const HOVER_SETTLE_MS = 150;

const sleep = (w: Window, ms: number) => new Promise<void>((done) => w.setTimeout(done, ms));
const centre = (e: Element): Pt => {
  const r = e.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};
const fire = (w: Window, e: Element, type: string) => {
  const g = w as unknown as typeof globalThis;
  const Ctor = type.startsWith("pointer") ? g.PointerEvent : g.MouseEvent;
  const p = centre(e);
  const bubbles = !type.endsWith("enter");
  e.dispatchEvent(new Ctor(type, { bubbles, cancelable: bubbles, composed: true, view: w, clientX: p.x, clientY: p.y, button: 0, buttons: type.endsWith("down") ? 1 : 0 }));
};
const hover = (w: Window, e: Element) => ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"].forEach((t) => fire(w, e, t));
const press = (w: Window, e: Element) => ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach((t) => fire(w, e, t));

// "x": hover the chip named `name`, then press its span.clear-icon, looked up after the hover (it may render only
// then); "button": a JUSTIFIED button by name, hovered and pressed.
const hoverTarget = (d: Document, kind: string, name: string): Element | null =>
  kind === "button" ? namedButton(d, name) : Array.from(d.querySelectorAll(CHIP)).find((c) => textOf(c) === name) || null;
const pressTarget = (kind: string, hovered: Element): Element | null =>
  kind === "button" ? hovered : hovered.querySelector(".clear-icon");

// times = 0 only hovers (the hover step for a chip with no laid-out "x"). Presses hit the same element every time,
// on purpose: a burst aims at clicks that arrive while the first one's template update is still pending
// (BCIN-10935). A missing control is a no-op; a throw would end the run, so nothing is thrown.
export const syntheticClicks = registerCustomAction<[string, string, number, number]>(
  "t32SyntheticClicks",
  async (document, window, kind, name, times, gapMs) => {
    try {
      const hovered = hoverTarget(document, kind, name);
      if (!hovered) return;
      hover(window, hovered);
      await sleep(window, HOVER_SETTLE_MS);
      const pressed = times > 0 ? pressTarget(kind, hovered) : null;
      if (!pressed) return;
      for (const _ of Array.from({ length: times })) {
        press(window, pressed);
        await sleep(window, gapMs);
      }
    } catch {
      return;
    }
  },
);

const targetsOf = (kinds: string[]) => featureTargets.current.filter((t) => kinds.includes(t.kind));
// Hover only, for a chip whose "x" is not laid out; a later state may then offer the "x" ready for a real click.
export const syntheticHover = actions(() => targetsOf(["chip"]).map((t) => syntheticClicks("x", t.name, 0, 0)));
// One synthetic hover-then-click on a chip "x".
export const syntheticX = actions(() => targetsOf(["x", "chip"]).map((t) => syntheticClicks("x", t.name, 1, 0)));
// Bursts of 3 to 5 presses on one control. ABLE_TO_FAIL keeps only "x" (a burst on Undo/Redo resets the tracker).
export const syntheticBursts = actions(() => targetsOf(ABLE_TO_FAIL ? ["x", "chip"] : ["x", "chip", "button"])
  .map((t, i) => syntheticClicks(t.kind === "button" ? "button" : "x", t.name, 3 + (i % 3), t.kind === "button" ? 60 : 40)));
