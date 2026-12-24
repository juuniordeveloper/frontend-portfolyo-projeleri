/** Small tools the films share. Everything is a function of time, so any frame can be drawn on its own. */

export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
export const mix = (a, b, share) => a + (b - a) * share;
/** Progress from `start` over `length` seconds, 0 to 1. */
export const during = (time, start, length) => clamp((time - start) / length);

export const ease = {
  out: (x) => 1 - (1 - x) ** 3,
  outExpo: (x) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x)),
  in: (x) => x ** 3,
  inOut: (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
  inOutExpo: (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 2 ** (20 * x - 10) / 2 : (2 - 2 ** (-20 * x + 10)) / 2),
  /** Goes a little too far and settles. */
  outBack: (x, s = 1.6) => 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2,
};

export function randomFrom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Makes an element: el(parent, "div", "big title", "Text", { left: "10px" }). */
export function el(parent, tag, className = "", text = "", style = {}) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  Object.assign(node.style, style);
  parent.append(node);
  return node;
}

/** Each word in its own mask, so lines can roll in like paper through a printer. */
export function words(parent, className, text, style = {}) {
  const box = el(parent, "div", className, "", style);
  const parts = text.split("\n").flatMap((line, index) => {
    if (index > 0) box.append(document.createElement("br"));
    return line.split(" ").map((word, at) => {
      if (at > 0) box.append(" ");
      const mask = el(box, "span", "", "", { overflow: "hidden", padding: "0.16em 0.06em 0.2em", margin: "-0.16em -0.06em -0.2em", verticalAlign: "top" });
      return el(mask, "b", "", word, { fontWeight: "inherit" });
    });
  });
  box.show = (time, start, end = Infinity, { step = 0.045, length = 0.5 } = {}) => {
    const visible = time >= start && time < end + 0.4 + parts.length * 0.02;
    box.style.visibility = visible ? "visible" : "hidden";
    if (!visible) return;
    parts.forEach((part, index) => {
      const enter = ease.outExpo(during(time, start + index * step, length));
      const leave = ease.in(during(time, end + index * 0.02, 0.26));
      part.style.transform = `translateY(${(1 - enter) * 125 - leave * 125}%)`;
    });
  };
  return box;
}

/** A felt-tip stroke: not quite straight, not quite even, drawn from left to right. */
export function marker(parent, { x, y, width, height, color = "#ffe04a", seed = 1, angle = -0.6, blend = "multiply" }) {
  const random = randomFrom(seed);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", width + 40);
  svg.setAttribute("height", height + 24);
  Object.assign(svg.style, { left: `${x - 20}px`, top: `${y - 12}px`, transform: `rotate(${angle}deg)`, mixBlendMode: blend, overflow: "visible" });
  const steps = Math.max(8, Math.round(width / 38));
  const edge = (base, sway) => Array.from({ length: steps + 1 }, (_, index) => [20 + (width * index) / steps, base + (random() - 0.5) * sway]);
  const top = edge(12, height * 0.07);
  const bottom = edge(12 + height, height * 0.09).reverse();
  bottom[0][0] -= height * 0.12;
  top[0][0] += height * 0.1;
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", `M${top.map((p) => p.map((v) => v.toFixed(1)).join(",")).join("L")}L${bottom.map((p) => p.map((v) => v.toFixed(1)).join(",")).join("L")}Z`);
  path.setAttribute("fill", color);
  path.setAttribute("stroke", color);
  path.setAttribute("stroke-width", 5);
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  parent.append(svg);
  svg.draw = (progress) => {
    svg.style.visibility = progress <= 0 ? "hidden" : "visible";
    svg.style.clipPath = `polygon(0 -10%, ${progress * 104}% -10%, ${progress * 104 - 2.5}% 110%, 0 110%)`;
  };
  svg.draw(0);
  return svg;
}

/**
 * The name, spelled in exactly `count` squares, the way a dot-matrix printer would.
 * `bold` is the font size in a canvas of 1080 by 420; cells come back from left to right.
 */
export function wordmark(count, size = 292) {
  const canvas = new OffscreenCanvas(1080, 420);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.font = `900 ${size}px 'Mona Sans Variable'`;
  context.fontStretch = "expanded";
  context.letterSpacing = "-6px";
  context.textAlign = "center";
  context.fillText("Döküm", 537, 330, 984);
  const pixels = context.getImageData(0, 0, 1080, 420).data;
  const inside = (x, y) => pixels[(Math.round(y) * 1080 + Math.round(x)) * 4 + 3] > 127;
  const cells = (pitch) => {
    const found = [];
    for (let row = 0; (row + 0.5) * pitch < 420; row += 1) for (let column = 0; (column + 0.5) * pitch < 1080; column += 1) if (inside((column + 0.5) * pitch, (row + 0.5) * pitch)) found.push({ column, row, x: column * pitch, y: row * pitch });
    return found;
  };
  let pitch = 16;
  while (cells(pitch).length < count) pitch -= 0.01;
  const found = cells(pitch);
  // A handful too many: corners go first, so no holes appear inside a letter.
  while (found.length > count) {
    const taken = new Set(found.map((cell) => `${cell.column},${cell.row}`));
    const friends = (cell) => [-1, 0, 1].reduce((sum, dx) => sum + [-1, 0, 1].filter((dy) => (dx || dy) && taken.has(`${cell.column + dx},${cell.row + dy}`)).length, 0);
    let loneliest = 0;
    let least = 9;
    found.forEach((cell, index) => {
      const near = friends(cell);
      if (near < least) [least, loneliest] = [near, index];
    });
    found.splice(loneliest, 1);
  }
  // The right-hand dot of the ü: in every film one square of it stays yellow.
  const dots = found.filter((cell) => cell.x > 590 && cell.x < 780 && cell.y < 128).map((cell) => cell.column);
  const columns = [...new Set(dots)].sort((a, b) => a - b);
  const right = columns.slice(columns.findIndex((column, index) => index > 0 && column - columns[index - 1] > 1));
  const inDot = found.filter((cell) => cell.y < 128 && right.includes(cell.column));
  const middle = (key) => (Math.min(...inDot.map((cell) => cell[key])) + Math.max(...inDot.map((cell) => cell[key]))) / 2;
  return { pitch, cells: found.sort((a, b) => a.column - b.column || a.row - b.row), dot: { x: middle("x"), y: middle("y") } };
}

/** Continuous printer paper: pale green bands and a row of holes down each side. */
export function paper(context, { x = 0, y = 0, width = 1080, height, holes = true, band = 80, offset = 0 }) {
  context.fillStyle = "#fff";
  context.fillRect(x, y, width, height);
  context.fillStyle = "#edf6ef";
  const first = Math.floor(offset / (band * 2)) * band * 2 - offset;
  for (let top = first; top < height; top += band * 2) {
    const from = Math.max(0, top);
    context.fillRect(x, y + from, width, Math.min(height, top + band) - from);
  }
  if (!holes) return;
  context.fillStyle = "#d3e4d8";
  for (let hole = Math.floor(offset / 60) * 60 + 30 - offset; hole < height; hole += 60) {
    for (const side of [22, width - 22]) {
      context.beginPath();
      context.arc(x + side, y + hole, 9, 0, 7);
      context.fill();
    }
  }
}

/** The last page of a film: the name printed line by line, one yellow square, and what to do. */
export function signoff(parent, how) {
  const page = el(parent, "div", "", "", { left: 0, top: 0, width: "1080px", height: "1920px" });
  const canvas = el(page, "canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const context = canvas.getContext("2d");
  const { cells, pitch, dot } = wordmark(2000);
  const rows = Math.max(...cells.map((cell) => cell.row)) + 1;
  const PASSES = 6;
  const yellow = cells.reduce((best, cell) => (Math.hypot(cell.x - dot.x, cell.y - dot.y) < Math.hypot(best.x - dot.x, best.y - dot.y) ? cell : best));
  const invite = words(page, "big", "Tablona soru sor.", { left: 0, top: "1060px", width: "1080px", textAlign: "center", fontSize: "100px" });
  const line = words(page, "", how, { left: 0, top: "1196px", width: "1080px", textAlign: "center", fontSize: "46px", fontWeight: 500, color: "var(--ink-2)" });
  /** `print` is when the print head starts, `tock` when the yellow square lands. */
  page.draw = (time, { print, length = 0.75, tock, ask, tell }) => {
    context.clearRect(0, 0, 1080, 1920);
    paper(context, { height: 1920 });
    const progress = during(time, print, length) * PASSES;
    context.fillStyle = "#0b7a4b";
    for (const cell of cells) {
      const pass = Math.floor((cell.row / rows) * PASSES);
      const along = pass % 2 === 0 ? cell.x / 1080 : 1 - cell.x / 1080;
      if (cell === yellow || progress < pass + along) continue;
      context.fillRect(cell.x, 640 + cell.y, pitch - 1, pitch - 1);
    }
    if (progress > 0 && progress < PASSES) {
      const pass = Math.floor(progress);
      const along = progress - pass;
      const x = (pass % 2 === 0 ? along : 1 - along) * 1080;
      context.fillStyle = "#14301f";
      context.fillRect(x - 17, 640 + (rows * pitch * pass) / PASSES - 14, 34, (rows * pitch) / PASSES + 28);
    }
    const land = during(time, tock, 0.28);
    if (land > 0) {
      const size = 19 * mix(7, 1, ease.outBack(land, 1.1));
      context.fillStyle = "#ffe04a";
      context.strokeStyle = "#14301f";
      context.lineWidth = 3;
      context.fillRect(yellow.x + pitch / 2 - size / 2, 640 + yellow.y + pitch / 2 - size / 2, size, size);
      context.strokeRect(yellow.x + pitch / 2 - size / 2, 640 + yellow.y + pitch / 2 - size / 2, size, size);
    }
    invite.show(time, ask);
    line.show(time, tell, Infinity, { step: 0.03 });
  };
  return page;
}
