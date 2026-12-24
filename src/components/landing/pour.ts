/**
 * The cells of a printed table fall into the shape of an answer. Every answer reuses the same
 * two thousand orders, which is the point: a chart is the table, arranged by a question.
 */
export const ORDERS = 2000;
const CITY_WEIGHTS = [30, 15, 12, 10, 8, 6, 5, 4];
const MONTH_WEIGHTS = [6, 5.6, 6.4, 6.8, 7.4, 7, 6.2, 6.8, 8.2, 9.2, 13.4, 11.2];
const DAY_WEIGHTS = [10, 9.4, 10, 11, 13, 17, 15];
const HOUR_WEIGHTS = [2, 1, 1, 0.5, 0.5, 1, 2, 3, 5, 7, 8, 8, 9, 8, 7, 7, 7, 8, 10, 14, 18, 19, 14, 6];

export interface Order {
  city: number;
  month: number;
  day: number;
  hour: number;
  /** Repeatable random numbers for the width of the printed cell and the timing of its fall. */
  width: number;
  delay: number;
}

/** Small repeatable generator, so the chart on the page is the same on every visit. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function makeOrders(): Order[] {
  const random = randomFrom(1926);
  const pick = (weights: readonly number[]) => {
    let left = random() * weights.reduce((sum, weight) => sum + weight, 0);
    const index = weights.findIndex((weight) => (left -= weight) < 0);
    return index < 0 ? weights.length - 1 : index;
  };
  return Array.from({ length: ORDERS }, () => ({
    city: pick(CITY_WEIGHTS),
    month: pick(MONTH_WEIGHTS),
    day: pick(DAY_WEIGHTS),
    hour: pick(HOUR_WEIGHTS),
    width: random(),
    delay: random(),
  }));
}

export type Question = "city" | "month" | "rhythm";

export interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
  alpha: number;
}

export interface Label {
  /** Position in the list of names for this axis. */
  index: number;
  axis: "bottom" | "left";
  x: number;
  y: number;
  winner: boolean;
}

export interface Arrangement {
  cells: Cell[];
  labels: Label[];
}

export interface Size {
  width: number;
  height: number;
}

const FAINT = 0.42;
const LABEL_SPACE = 30;

/** The starting point: lines of a printout, seen from too far away to read. */
export function printout(orders: readonly Order[], { width, height }: Size): Cell[] {
  const columns = Math.max(12, Math.round(width / 17));
  const lines = Math.ceil(orders.length / columns);
  const cw = width / columns;
  const lh = height / lines;
  return orders.map((order, index) => ({
    x: (index % columns) * cw,
    y: Math.floor(index / columns) * lh + lh * 0.25,
    w: cw * (0.3 + 0.5 * order.width),
    h: Math.max(2, lh * 0.42),
    alpha: 0.55,
  }));
}

export function countBy(orders: readonly Order[], key: "city" | "month"): number[] {
  const counts: number[] = Array.from({ length: key === "city" ? CITY_WEIGHTS.length : MONTH_WEIGHTS.length }, () => 0);
  for (const order of orders) counts[order[key]] = (counts[order[key]] ?? 0) + 1;
  return counts;
}

const largest = (counts: readonly number[]) => counts.indexOf(Math.max(...counts));

/** The biggest square that lets the fullest group fit, on a half-pixel grid. */
function pitchFor(most: number, width: number, height: number): number {
  for (let pitch = 12; pitch > 2; pitch -= 0.5) {
    if (Math.floor(width / pitch) * Math.floor(height / pitch) >= most) return pitch;
  }
  return 2;
}

function columnsOf(orders: readonly Order[], key: "city" | "month", { width, height }: Size): Arrangement {
  const counts = countBy(orders, key);
  const winner = largest(counts);
  const band = width / counts.length;
  const inner = band * 0.76;
  const floor = height - LABEL_SPACE;
  const pitch = pitchFor(Math.max(...counts), inner, floor);
  const across = Math.max(1, Math.floor(inner / pitch));
  const filled = counts.map(() => 0);
  const cells = orders.map((order) => {
    const group = order[key];
    const at = filled[group] ?? 0;
    filled[group] = at + 1;
    return {
      x: band * group + (band - across * pitch) / 2 + (at % across) * pitch,
      y: floor - (Math.floor(at / across) + 1) * pitch,
      w: pitch - 1,
      h: pitch - 1,
      alpha: group === winner ? 1 : FAINT,
    };
  });
  return { cells, labels: counts.map((_, index) => ({ index, axis: "bottom", x: band * (index + 0.5), y: height, winner: index === winner })) };
}

function rhythmOf(orders: readonly Order[], { width, height }: Size): Arrangement {
  const left = 42;
  const cw = (width - left) / 24;
  const ch = (height - LABEL_SPACE) / 7;
  const slot = (order: Order) => order.day * 24 + order.hour;
  const counts: number[] = Array.from({ length: 168 }, () => 0);
  for (const order of orders) counts[slot(order)] = (counts[slot(order)] ?? 0) + 1;
  const most = Math.max(...counts);
  const winner = largest(counts);
  const pitch = pitchFor(most, cw - 4, ch - 6);
  const across = Math.max(1, Math.floor((cw - 4) / pitch));
  const down = Math.max(1, Math.floor((ch - 6) / pitch));
  // Filled from the middle outwards, so a busier hour is a bigger blot.
  const spots = Array.from({ length: across * down }, (_, index) => ({ x: (index % across) - (across - 1) / 2, y: Math.floor(index / across) - (down - 1) / 2 })).sort(
    (a, b) => a.x ** 2 + a.y ** 2 - (b.x ** 2 + b.y ** 2),
  );
  const filled = counts.map(() => 0);
  const cells = orders.map((order) => {
    const group = slot(order);
    const at = filled[group] ?? 0;
    filled[group] = at + 1;
    const spot = spots[at % spots.length] ?? { x: 0, y: 0 };
    return {
      x: left + cw * (order.hour + 0.5) + (spot.x - 0.5) * pitch,
      y: ch * (order.day + 0.5) + (spot.y - 0.5) * pitch,
      w: pitch - 0.75,
      h: pitch - 0.75,
      alpha: group === winner ? 1 : FAINT + 0.4 * ((counts[group] ?? 0) / most),
    };
  });
  const days = Array.from({ length: 7 }, (_, index): Label => ({ index, axis: "left", x: 0, y: ch * (index + 0.5), winner: index === Math.floor(winner / 24) }));
  const hours = [0, 6, 12, 18].map((index): Label => ({ index, axis: "bottom", x: left + cw * (index + 0.5), y: height, winner: false }));
  const peak: Label = { index: winner % 24, axis: "bottom", x: left + cw * ((winner % 24) + 0.5), y: height, winner: true };
  return { cells, labels: [...days, ...hours.filter((hour) => Math.abs(hour.index - peak.index) > 2), peak] };
}

export function arrange(orders: readonly Order[], question: Question, size: Size): Arrangement {
  return question === "rhythm" ? rhythmOf(orders, size) : columnsOf(orders, question, size);
}

/** What the arrangement shows, for the sentence above it. */
export function answerTo(orders: readonly Order[], question: Question): { index: number; second: number; count: number } {
  if (question === "rhythm") {
    const counts = new Map<number, number>();
    for (const order of orders) counts.set(order.day * 24 + order.hour, (counts.get(order.day * 24 + order.hour) ?? 0) + 1);
    const [slot, count] = [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best));
    return { index: Math.floor(slot / 24), second: slot % 24, count };
  }
  const counts = countBy(orders, question);
  const index = largest(counts);
  return { index, second: 0, count: counts[index] ?? 0 };
}

const FALL = 760;
const SPREAD = 520;
export const POUR_MS = FALL + SPREAD;

/** Position of one cell on its way. Sideways it glides; downwards it falls and lands with a small bounce. */
export function between(from: Cell, to: Cell, order: Order, height: number, elapsed: number): Cell {
  // Lower lines let go first, as if the paper were tipped.
  const wait = SPREAD * (0.65 * (1 - Math.min(1, Math.max(0, from.y / height))) + 0.35 * order.delay);
  const time = Math.min(1, Math.max(0, (elapsed - wait) / FALL));
  if (time === 0) return from;
  if (time === 1) return to;
  const glide = time * time * (3 - 2 * time);
  const landing = 0.72;
  const drop = time < landing ? (time / landing) ** 2 : 1 - 0.045 * Math.sin(((time - landing) / (1 - landing)) * Math.PI);
  const mix = (a: number, b: number, share: number) => a + (b - a) * share;
  return { x: mix(from.x, to.x, glide), y: mix(from.y, to.y, drop), w: mix(from.w, to.w, glide), h: mix(from.h, to.h, glide), alpha: mix(from.alpha, to.alpha, glide) };
}
