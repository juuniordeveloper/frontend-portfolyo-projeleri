/**
 * "Formül". The question everybody asks, the formula it takes in a spreadsheet, the errors that
 * come back, a breath, and then the same question again: this time it is all you need to write.
 * The formula is a real one, in the Turkish function names, and would work.
 */
import { during, ease, el, marker, mix, paper, signoff, words } from "./kit.js";
import { HOW } from "./settings.js";

/** The version for the feed is cut to 4:5; there the sideways words have to be shorter. */
const CROPPED = new URL(location.href).searchParams.has("feed");
const at = (beat) => beat * 0.5;
const DURATION = at(40);

const QUESTION = "Geçen ay\nen çok hangi\nşehir satmış?";
const month = `Siparişler!A:A;">="&TARİH(YIL(BUGÜN());AY(BUGÜN())-1;1);Siparişler!A:A;"<"&TARİH(YIL(BUGÜN());AY(BUGÜN());1)`;
const sums = `ÇOKETOPLA(Siparişler!F:F;Siparişler!B:B;Siparişler!B2:B1000001;${month})`;
const FORMULA = `=İNDİS(Siparişler!B2:B1000001;KAÇINCI(MAK(${sums});${sums};0))`;
const REFERENCES = { "Siparişler!B2:B1000001": "#2f6fd0", "Siparişler!F:F": "#c2417c", "Siparişler!B:B": "#6b4bc4", "Siparişler!A:A": "#c76a0c" };

// What the app answers for the sample orders: revenue by city, November 2026, in millions.
const CITIES = [["İstanbul", 43.5], ["Ankara", 20.3], ["İzmir", 17.5], ["Bursa", 13.0], ["Antalya", 11.6], ["Adana", 8.5]];

// Slow enough for everybody's eyes: fewer than three changes a second, each on a whole frame.
const ERRORS = [
  { t: 180, text: "#DEĞER!", paint: "#e8871e", ink: "#14301f", turn: -90 },
  { t: 191, text: "#YOK", paint: "#14301f", ink: "#ffffff", rows: 5 },
  { t: 203, text: "#BAŞV!", paint: "#ffe04a", ink: "#14301f", turn: 90 },
  { t: 214, text: "#AD?", paint: "#c2417c", ink: "#ffffff", rows: 4 },
  { t: 225, text: "#SAYI/0!", paint: "#2f6fd0", ink: "#ffffff", turn: -90 },
].map((error) => ({ ...error, t: error.t / 30 }));
const QUIET = at(16);

export default function formul(stage) {
  // ---- The spreadsheet ---------------------------------------------------------------------------
  const sheet = el(stage, "div", "", "", { inset: 0, background: "#fff" });
  const grid = el(sheet, "canvas");
  grid.width = 1080;
  grid.height = 2120;
  {
    const context = grid.getContext("2d");
    context.fillStyle = "#e4ece6";
    for (let y = 20; y < 2120; y += 100) context.fillRect(0, y, 1080, 2);
    for (const x of [36, 372, 708, 1044]) context.fillRect(x, 0, 2, 2120);
  }
  const block = el(sheet, "div", "", "", { left: 0, top: 0, width: "1080px", height: "100%" });
  const ask = el(block, "div", "big", "", { left: "60px", top: "250px", width: "1000px", fontSize: "142px", whiteSpace: "pre-line" });
  ask.textContent = QUESTION;
  const TOP = 730;
  const cell = el(block, "div", "", "", { left: "40px", top: `${TOP}px`, width: "1000px", background: "#fff", boxShadow: "0 0 0 7px #0b7a4b" });
  el(cell, "div", "", "", { right: "-17px", bottom: "-17px", width: "26px", height: "26px", background: "#0b7a4b", boxShadow: "0 0 0 5px #fff" });
  const code = el(cell, "div", "", "", { left: "28px", top: "10px", width: "950px", fontSize: "84px", lineHeight: "100px", fontWeight: 600, fontStretch: "84%", wordBreak: "break-all" });
  const pieces = FORMULA.split(/(Siparişler![A-Z0-9:]+)/);
  const letters = pieces.flatMap((piece) => [...piece].map((letter) => {
    const node = document.createElement("i");
    node.textContent = letter;
    Object.assign(node.style, { position: "static", fontStyle: "normal", color: REFERENCES[piece] ?? "var(--ink)" });
    code.append(node);
    return node;
  }));
  const places = letters.map((node) => ({ x: node.offsetLeft + node.offsetWidth, line: Math.round((node.offsetTop - letters[0].offsetTop) / 100) }));
  const caret = el(cell, "div", "", "", { width: "7px", height: "84px", background: "var(--ink)" });
  const FROM = at(2);
  const TYPED = at(11);
  const typed = (time) => Math.round(letters.length * during(time, FROM, TYPED - FROM) ** 1.75);

  // ---- The errors --------------------------------------------------------------------------------
  const cards = ERRORS.map(({ text, paint, ink, turn, rows }) => {
    const card = el(stage, "div", "", "", { inset: 0, background: paint, overflow: "hidden", color: ink });
    const inner = el(card, "div", "", "", { left: "540px", top: CROPPED ? "875px" : "960px", width: 0, height: 0 });
    const lines = Array.from({ length: rows ?? 1 }, (_, index) => {
      const line = el(inner, "div", "", text, { fontWeight: 900, fontStretch: "125%", letterSpacing: "-0.04em", lineHeight: 1, whiteSpace: "nowrap", fontSize: "100px" });
      const size = (100 * (turn ? (CROPPED ? 1270 : 1800) : 985)) / line.offsetWidth;
      const capped = turn ? Math.min(size, 1080) : size;
      line.style.fontSize = `${capped}px`;
      const pitch = 1920 / (rows ?? 1);
      Object.assign(line.style, { left: `${-line.offsetWidth / 2}px`, top: `${(index - ((rows ?? 1) - 1) / 2) * pitch - capped / 2}px` });
      if (rows) line.style.transform = `scaleY(${(pitch * 0.94) / (capped * 0.73)})`;
      else line.style.transform = `scaleY(${Math.min(1.9, 790 / (capped * 0.73))})`;
      return line;
    });
    if (text === "#BAŞV!") line0(lines[0], -46);
    return { card, inner, lines, turn: turn ?? 0 };
  });

  /** The tail of the Ş needs room. */
  function line0(line, by) {
    line.style.top = `${parseFloat(line.style.top) + by}px`;
  }

  // ---- The breath and the question ---------------------------------------------------------------
  const calm = el(stage, "div", "", "", { inset: 0, background: "#fff" });
  const blink = el(calm, "div", "", "", { left: "64px", top: "800px", width: "14px", height: "190px", background: "var(--ink)" });
  const or = words(calm, "big", "Ya da\nsadece sor.", { left: "60px", top: "770px", width: "1010px", fontSize: "186px" });

  const reply = el(stage, "div", "", "", { left: 0, top: 0, width: "1080px", height: "3840px" });
  const base = el(reply, "canvas");
  base.width = 1080;
  base.height = 1920;
  paper(base.getContext("2d"), { height: 1920 });
  const again = el(reply, "div", "big", "", { left: "60px", top: "250px", width: "1000px", fontSize: "142px", whiteSpace: "pre-line" });
  const asked = [...QUESTION].map((letter) => {
    const node = document.createElement("i");
    node.textContent = letter;
    Object.assign(node.style, { position: "static", fontStyle: "normal" });
    again.append(node);
    return node;
  });
  const spots = asked.map((node) => ({ x: node.offsetLeft + node.offsetWidth, y: node.offsetTop }));
  const pen = el(reply, "div", "", "", { width: "10px", height: "124px", background: "var(--green)" });
  const button = el(reply, "div", "", "Sor", { left: "64px", top: "742px", width: "232px", height: "122px", lineHeight: "118px", textAlign: "center", background: "var(--green)", color: "#fff", fontWeight: 700, fontSize: "62px", borderRadius: "12px" });

  const lead = words(reply, "big", "İstanbul ilk sırada:\n₺43,5 Mn", { left: "60px", top: "742px", width: "1010px", fontSize: "96px" });
  const swipe = marker(reply, { x: 56, y: 846, width: 470, height: 92, seed: 11, angle: -0.8 });
  reply.insertBefore(swipe, lead);
  const bars = CITIES.map(([name, value], index) => {
    const top = 986 + index * 76;
    const label = el(reply, "div", "", name, { left: "62px", top: `${top}px`, fontSize: "44px", fontWeight: index === 0 ? 800 : 500, fontStretch: "84%", color: index === 0 ? "var(--ink)" : "var(--ink-2)" });
    const full = (value / 43.5) * 580;
    const bar = el(reply, "div", "", "", { left: "262px", top: `${top + 2}px`, height: "50px", width: `${full}px`, transformOrigin: "0 0", background: index === 0 ? "var(--green)" : "#a3cdb8" });
    const number = el(reply, "div", "", `₺${value.toLocaleString("tr", { minimumFractionDigits: 1 })} Mn`, { left: `${262 + full + 16}px`, top: `${top}px`, fontSize: "40px", fontWeight: index === 0 ? 800 : 500, fontStretch: "80%", whiteSpace: "nowrap", lineHeight: "54px", color: index === 0 ? "var(--ink)" : "var(--ink-2)" });
    return { label, bar, number, full };
  });
  const note = el(reply, "div", "", "Kasım 2026, örnek veri", { left: "62px", top: "1448px", fontSize: "34px", color: "var(--ink-2)" });
  const last = el(reply, "div", "", "", { left: 0, top: "1920px", width: "1080px", height: "1920px", borderTop: "3px dashed #c4d9ca" });
  const end = signoff(last, HOW);

  const WRITE = at(22);
  const PRESS = at(24.5);
  const PRINT = at(25);
  const FEED = at(31);

  function seek(time) {
    // The formula grows until it pushes the question off the page.
    const n = typed(time);
    const count = Math.max(n, 0);
    letters.forEach((node, index) => (node.style.visibility = index < count ? "visible" : "hidden"));
    const place = places[count - 1] ?? { x: 0, line: 0 };
    caret.style.left = `${28 + place.x + 3}px`;
    caret.style.top = `${18 + place.line * 100}px`;
    caret.style.visibility = n > 0 || time % 0.5 < 0.28 ? "inherit" : "hidden";
    const lines = place.line + 1;
    cell.style.height = `${lines * 100 + 20}px`;
    // Smooth scrolling: where the bottom of the cell would be if lines were fractions.
    let push = 0;
    for (let back = 0; back < 12; back += 1) {
      const then = places[Math.max(0, typed(time - back * 0.02) - 1)].line + 1;
      push += Math.max(0, TOP + then * 100 + 20 - 1640) / 12;
    }
    const jolt = time > at(11) ? Math.exp(-(time - at(11)) * 26) * 10 : 0;
    block.style.transform = `translateY(${-push + jolt}px)`;
    grid.style.transform = `translateY(${-(push % 100)}px)`;
    cell.style.background = time >= at(11) ? "#dff0e4" : "#fff";
    sheet.style.visibility = time < at(12) ? "visible" : "hidden";

    cards.forEach(({ card, inner, turn }, index) => {
      const from = ERRORS[index].t;
      const until = index + 1 < ERRORS.length ? ERRORS[index + 1].t : QUIET;
      const on = time >= from && time < until;
      card.style.visibility = on ? "visible" : "hidden";
      if (!on) return;
      const hit = ease.outExpo(during(time, from, 0.22));
      const since = time - from;
      const shake = Math.exp(-since * 18) * 16;
      inner.style.transform = `translate(${Math.sin(since * 150) * shake}px, ${Math.cos(since * 130) * shake}px) rotate(${turn}deg) scale(${mix(1.35, 1, hit) + since * 0.04})`;
    });

    calm.style.visibility = time >= QUIET && time < WRITE ? "visible" : "hidden";
    blink.style.visibility = time >= QUIET && time < at(18) && (time - QUIET) % 0.5 < 0.3 ? "visible" : "hidden";
    or.show(time, at(18), at(21.4), { step: 0.12, length: 0.45 });
    if (time >= WRITE) or.style.visibility = "hidden";

    // The same words again, and an answer.
    const here = time >= WRITE;
    reply.style.visibility = here ? "visible" : "hidden";
    if (!here) return hide();
    const letter = Math.round(asked.length * during(time, WRITE + 0.12, at(2)));
    asked.forEach((node, index) => (node.style.visibility = index < letter ? "visible" : "hidden"));
    const spot = letter > 0 ? spots[Math.min(letter, spots.length) - 1] : { x: 0, y: 0 };
    Object.assign(pen.style, { left: `${60 + spot.x + 8}px`, top: `${273 + spot.y}px`, visibility: time < PRINT ? "visible" : "hidden" });
    const press = during(time, PRESS - 0.05, 0.09) - during(time, PRESS + 0.06, 0.1);
    button.style.visibility = time < PRINT + 0.02 ? "visible" : "hidden";
    button.style.transform = `scale(${1 - press * 0.09})`;

    lead.show(time, PRINT + 0.04, Infinity, { step: 0.05, length: 0.38 });
    const swiped = ease.out(during(time, at(28), 0.4));
    swipe.draw(swiped);
    bars.forEach(({ label, bar, number, full }, index) => {
      const start = at(26) + index * 0.0625;
      const grown = ease.outExpo(during(time, start, 0.7));
      label.style.visibility = time >= start ? "visible" : "hidden";
      bar.style.visibility = time >= start ? "visible" : "hidden";
      bar.style.transform = `scaleX(${grown})`;
      number.style.visibility = time >= start + 0.1 ? "visible" : "hidden";
      number.style.transform = `translateX(${-(1 - grown) * full}px)`;
    });
    note.style.visibility = time >= at(27) ? "visible" : "hidden";

    // The printer feeds the next page: a few short steps, then all the way.
    const feed = ease.inOut(during(time, FEED, 0.62));
    reply.style.transform = `translateY(${-1920 * feed}px)`;
    last.style.visibility = feed > 0 ? "visible" : "hidden";
    if (feed > 0) end.draw(time, { print: at(32.4), length: 0.8, tock: at(34), ask: at(34.5), tell: at(35.5) });
    else end.style.visibility = "hidden";
    if (feed > 0) end.style.visibility = "inherit";

    function hide() {
      for (const node of [...asked, button, pen, note, last, ...bars.flatMap(({ label, bar, number }) => [label, bar, number])]) node.style.visibility = "hidden";
      lead.style.visibility = "hidden";
      swipe.draw(0);
      end.draw(0, { print: 9, tock: 9, ask: 9, tell: 9 });
      end.style.visibility = "hidden";
    }
  }

  const keys = [];
  for (let index = 1, time = FROM; index <= letters.length; index += 1) {
    while (typed(time) < index) time += 0.001;
    keys.push([+time.toFixed(3), letters[index - 1].textContent]);
  }
  const cues = [
    { t: 0, type: "open" },
    { t: FROM, type: "keys", end: TYPED, keys },
    { t: at(11), type: "enter" },
    ...ERRORS.map(({ t }, index) => ({ t, type: "error", index })),
    { t: QUIET, type: "silence" },
    { t: at(18), type: "breath" },
    { t: WRITE + 0.12, type: "type", end: WRITE + 0.12 + at(2), count: asked.length },
    { t: PRESS, type: "press" },
    { t: PRINT, type: "print", length: 0.5 },
    ...CITIES.map((_, index) => ({ t: at(26) + index * 0.0625, type: "bar", index })),
    { t: at(28), type: "marker", length: 0.4 },
    { t: FEED, type: "feed", length: 0.62 },
    { t: at(32.4), type: "logo", length: 0.8 },
    { t: at(34), type: "tock" },
  ];
  return { duration: DURATION, seek, cues };
}
