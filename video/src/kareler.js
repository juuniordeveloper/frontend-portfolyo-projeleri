/**
 * "2.000 sipariş". One take: a single order fills the screen, the camera pulls back to two thousand
 * of them, and three questions pour the same squares into three answers. One yellow square can be
 * followed from beginning to end. The last frame is the first one, so it loops.
 */
import { answerTo, countBy, makeOrders } from "@/components/landing/pour.ts";
import { clamp, during, ease, el, marker, mix, randomFrom, wordmark, words } from "./kit.js";
import { HOW } from "./settings.js";

const BEAT = 2 / 3;
const at = (beat) => beat * BEAT;
const DURATION = at(32);

const CITIES = ["İstanbul", "Ankara", "İzmir", "Bursa", "Antalya", "Adana", "Konya", "Samsun"];
const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const GREEN = [11, 122, 75];
const FLOOR = 1430;

export default function kareler(stage) {
  const orders = makeOrders();
  const N = orders.length;
  const rhythm = answerTo(orders, "rhythm");
  const heroIndex = orders.findIndex((order) => order.city === 0 && order.month === 10 && order.day === rhythm.index && order.hour === rhythm.second);

  // ---- The arrangements -------------------------------------------------------------------------
  const grid = orders.map((_, index) => ({ x: 60 + (index % 40) * 24 + 2, y: 590 + Math.floor(index / 40) * 24 + 2, s: 20, a: 1 }));
  // The yellow one stands near the middle, where the camera starts.
  const middle = 15 * 40 + 19;
  [grid[heroIndex], grid[middle]] = [grid[middle], grid[heroIndex]];

  function columns(key, left, width, tall) {
    const counts = countBy(orders, key);
    const winner = counts.indexOf(Math.max(...counts));
    const band = width / counts.length;
    const inner = band * 0.84;
    let pitch = 30;
    while (Math.floor(inner / pitch) * Math.floor(tall / pitch) < counts[winner]) pitch -= 0.25;
    const across = Math.floor(inner / pitch);
    const filled = counts.map(() => 0);
    const place = (order) => {
      const group = order[key];
      const n = filled[group]++;
      return { x: left + band * group + (band - across * pitch) / 2 + (n % across) * pitch, y: FLOOR - (Math.floor(n / across) + 1) * pitch, s: pitch - 1.5, a: group === winner ? 1 : 0.36, rank: Math.floor(n / across) / (tall / pitch) };
    };
    const spots = [];
    // The yellow square goes in halfway up, never hidden at the bottom.
    const order = orders.map((_, index) => index).filter((index) => index !== heroIndex);
    const half = order.filter((index) => orders[index][key] === orders[heroIndex][key])[Math.floor(counts[orders[heroIndex][key]] * 0.62)];
    order.splice(order.indexOf(half), 0, heroIndex);
    for (const index of order) spots[index] = place(orders[index]);
    const top = FLOOR - Math.ceil(counts[winner] / across) * pitch;
    return { spots, counts, winner, band, left, top };
  }
  const city = columns("city", 60, 960, 740);
  const month = columns("month", 60, 960, 740);

  const HOURS = { left: 158, top: 640, width: 862, tall: 816 };
  function calendar() {
    const cw = HOURS.width / 7;
    const ch = HOURS.tall / 24;
    const pitch = 8.4;
    const across = 12;
    const spread = Array.from({ length: across * 4 }, (_, index) => ({ x: (index % across) - (across - 1) / 2, y: Math.floor(index / across) - 1.5 })).sort((a, b) => (a.x / 2.2) ** 2 + a.y ** 2 - ((b.x / 2.2) ** 2 + b.y ** 2));
    const filled = new Map();
    const most = rhythm.count;
    const tally = new Map();
    for (const order of orders) tally.set(order.day * 24 + order.hour, (tally.get(order.day * 24 + order.hour) ?? 0) + 1);
    const queue = [heroIndex, ...orders.map((_, index) => index).filter((index) => index !== heroIndex)];
    const spots = [];
    for (const index of queue) {
      const { day, hour } = orders[index];
      const slot = day * 24 + hour;
      const n = filled.get(slot) ?? 0;
      filled.set(slot, n + 1);
      const spot = spread[n];
      const best = day === rhythm.index && hour === rhythm.second;
      spots[index] = { x: HOURS.left + cw * (day + 0.5) + (spot.x - 0.5) * pitch, y: HOURS.top + ch * (hour + 0.5) + (spot.y - 0.5) * pitch, s: pitch - 1.2, a: best ? 1 : 0.3 + (0.45 * tally.get(slot)) / most, rank: 1 - hour / 24 };
    }
    return { spots, cw, ch };
  }
  const week = calendar();

  /** The name, spelled with exactly as many squares as there are orders. */
  function name() {
    const { pitch, cells, dot } = wordmark(N);
    const order = orders.map((_, index) => index).sort((a, b) => week.spots[a].x - week.spots[b].x);
    const spots = [];
    order.forEach((index, n) => {
      spots[index] = { x: cells[n].x, y: 640 + cells[n].y, s: pitch - 1, a: 1, rank: 1 - cells[n].y / 420 };
    });
    // The yellow square ends up in the middle of the second dot over the ü.
    const target = { x: dot.x, y: 640 + dot.y };
    const swap = spots.reduce((best, spot, index) => (Math.hypot(spot.x - target.x, spot.y - target.y) < Math.hypot(spots[best].x - target.x, spots[best].y - target.y) ? index : best), 0);
    [spots[heroIndex], spots[swap]] = [spots[swap], spots[heroIndex]];
    return { spots };
  }
  const word = name();

  // ---- The moves ---------------------------------------------------------------------------------
  const random = randomFrom(77);
  const noise = orders.map(() => ({ a: random(), b: random(), c: random() }));
  function move(from, to, start, spread, fall) {
    const flights = from.map((_, index) => {
      const goal = to[index];
      const dice = noise[index];
      const wait = spread * (0.78 * goal.rank + 0.22 * dice.a);
      const length = fall * (0.85 + 0.3 * dice.b);
      return { begin: start + wait, length, arc: 60 + 190 * dice.c, spin: dice.a > 0.5 ? 1 : -1 };
    });
    return { from, to, start, flights, end: Math.max(...flights.map((flight) => flight.begin + flight.length)) };
  }
  const moves = [
    move(grid, city.spots, at(8), 0.62, 0.62),
    move(city.spots, month.spots, at(12.5), 0.5, 0.6),
    move(month.spots, week.spots, at(17), 0.55, 0.62),
    move(week.spots, word.spots, at(23.5), 0.45, 0.7),
  ];

  const LANDING = 0.86;
  function spot(index, time) {
    let current = moves[0];
    for (const candidate of moves) if (time >= candidate.start) current = candidate;
    const from = current.from[index];
    const to = current.to[index];
    const flight = current.flights[index];
    const p = clamp((time - flight.begin) / flight.length);
    if (p <= 0) {
      // Just before they let go the squares shiver.
      const nerves = during(time, current.start - 0.18, 0.18) * (time < current.start + 0.2 ? 1 : 0);
      return { x: from.x + nerves * 2.4 * Math.sin(time * 190 + index), y: from.y, s: from.s, a: from.a, r: 0 };
    }
    if (p >= 1) return { ...to, r: 0 };
    const fly = clamp(p / LANDING);
    const across = ease.inOut(fly);
    const lift = 4 * fly * (1 - fly) * flight.arc;
    const settle = p > LANDING ? Math.sin(((p - LANDING) / (1 - LANDING)) * Math.PI) * 9 : 0;
    return {
      x: mix(from.x, to.x, across),
      y: mix(from.y, to.y, fly * fly * 0.75 + fly * 0.25) - lift - settle,
      s: mix(from.s, to.s, across),
      a: mix(from.a, to.a, across),
      r: flight.spin * Math.sin(fly * Math.PI) * 0.9,
    };
  }

  // ---- The camera: begins on the yellow square and ends on it --------------------------------------
  const CLOSE = 42;
  const start = grid[heroIndex];
  const goal = word.spots[heroIndex];
  const closeUp = (spotAt) => ({ x: spotAt.x + spotAt.s / 2, y: spotAt.y + spotAt.s / 2, zoom: (CLOSE * 20) / spotAt.s });
  const wide = { x: 540, y: 960, zoom: 1 };
  function camera(time) {
    const out = ease.inOutExpo(during(time, at(3.1), at(2)));
    const back = ease.inOutExpo(during(time, at(29.9), at(2.1)));
    const near = back > 0 ? closeUp(goal) : closeUp(start);
    const share = back > 0 ? 1 - back : out;
    const zoom = Math.exp(mix(Math.log(near.zoom), 0, share));
    // The point the camera looks at moves with the zoom, so the square never leaves the middle.
    const pull = near.zoom === 1 ? 1 : (near.zoom / zoom - 1) / (near.zoom - 1);
    return { x: mix(near.x, wide.x, pull), y: mix(near.y, wide.y, pull), zoom };
  }

  // ---- What is on screen -------------------------------------------------------------------------
  const canvas = el(stage, "canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const context = canvas.getContext("2d");

  const question = (text) => words(stage, "big", text, { left: "60px", top: "250px", width: "980px", fontSize: "138px" });
  const many = question("Bu 2.000\nsipariş.");
  const which = [question("En çok\nhangi şehir?"), question("Hangi ay?"), question("Hangi gün,\nhangi saat?")];
  const same = words(stage, "big", "Kareler aynı.", { left: "60px", top: "250px", fontSize: "138px" });
  const changed = words(stage, "big", "Soru değişti.", { left: "60px", top: "385px", fontSize: "138px" });
  const invite = words(stage, "big", "Tablona soru sor.", { left: "0", top: "1060px", width: "1080px", textAlign: "center", fontSize: "100px" });
  const how = words(stage, "", HOW, { left: "0", top: "1196px", width: "1080px", textAlign: "center", fontSize: "46px", fontWeight: 500, color: "var(--ink-2)" });

  const label = (text, x, y, best, style = {}) => {
    const node = el(stage, "div", "", text, { left: `${x}px`, top: `${y}px`, transform: "translateX(-50%)", fontSize: best ? "38px" : "33px", fontStretch: "75%", fontWeight: best ? 800 : 500, color: best ? "var(--ink)" : "var(--ink-2)", whiteSpace: "nowrap", ...style });
    return node;
  };
  const cityLabels = CITIES.map((text, index) => label(text, city.left + city.band * (index + 0.5), FLOOR + 22, index === city.winner));
  const monthLabels = MONTHS.map((text, index) => label(text, month.left + month.band * (index + 0.5), FLOOR + 22, index === month.winner));
  const dayLabels = DAYS.map((text, index) => label(text, HOURS.left + week.cw * (index + 0.5), HOURS.top - 55, index === rhythm.index));
  const hourLabels = [0, 3, 6, 9, 12, 15, 18, rhythm.second].map((hour) => label(`${String(hour).padStart(2, "0")}.00`, 104, HOURS.top + week.ch * (hour + 0.5) - 22, hour === rhythm.second));

  const strokes = [
    marker(stage, { x: city.left + city.band * (city.winner + 0.5) - 66, y: FLOOR + 20, width: 136, height: 50, seed: 3 }),
    marker(stage, { x: month.left + month.band * (month.winner + 0.5) - 38, y: FLOOR + 20, width: 80, height: 50, seed: 4 }),
    marker(stage, { x: HOURS.left + week.cw * (rhythm.index + 0.5) - 42, y: HOURS.top - 57, width: 88, height: 50, seed: 6 }),
    marker(stage, { x: 48, y: HOURS.top + week.ch * (rhythm.second + 0.5) - 25, width: 112, height: 50, seed: 7 }),
  ];
  const count = (value, x, y) => el(stage, "div", "big", value.toLocaleString("tr"), { left: `${x}px`, top: `${y}px`, fontSize: "84px", transformOrigin: "0 100%" });
  const counts = [
    count(city.counts[city.winner], city.left + 2, city.top - 96),
    count(month.counts[month.winner], month.left + month.band * month.winner - 66, month.top - 96),
  ];

  const ticket = el(stage, "div", "", "", { left: "0", top: "0", width: "840px", height: "840px", transformOrigin: "0 0" });
  const ticketLines = [
    el(ticket, "div", "big", "Bu bir", { left: "56px", top: "60px", fontSize: "176px" }),
    el(ticket, "div", "big", "sipariş.", { left: "56px", top: "228px", fontSize: "176px" }),
    el(ticket, "div", "", "İstanbul", { left: "62px", top: "520px" }),
    el(ticket, "div", "", "Kasım", { left: "62px", top: "598px" }),
    el(ticket, "div", "", "Cumartesi, 21.00", { left: "62px", top: "676px" }),
  ];
  for (const line of ticketLines.slice(2)) Object.assign(line.style, { fontFamily: "'Doto Variable'", fontWeight: 900, fontSize: "68px", whiteSpace: "nowrap", letterSpacing: "-0.02em" });

  // ---- One moment --------------------------------------------------------------------------------
  const wash = GREEN.map((channel) => channel);
  const tint = (share) => `rgb(${wash.map((channel) => Math.round(mix(255, channel, share))).join(" ")})`;

  function drawPaper({ x, y, zoom }) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 1080, 1920);
    context.setTransform(zoom, 0, 0, zoom, 540 - x * zoom, 960 - y * zoom);
    // Right up close the page is plain white, so the last frame can meet the first.
    context.globalAlpha = clamp((24 - zoom) / 14);
    context.fillStyle = "#edf6ef";
    for (let band = -6; band < 30; band += 2) context.fillRect(-400, band * 80, 1880, 80);
    context.fillStyle = "#d3e4d8";
    for (let hole = -4; hole < 40; hole += 1) {
      for (const side of [22, 1058]) {
        context.beginPath();
        context.arc(side, hole * 60 + 30, 9, 0, 7);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  function seek(time) {
    const view = camera(time);
    drawPaper(view);
    const loop = during(time, at(29.4), at(1.4));
    for (let index = 0; index < N; index += 1) {
      if (index === heroIndex) continue;
      const { x, y, s, a, r } = spot(index, time);
      // At the very end everything but the yellow square lets go of the page.
      const drop = ease.in(clamp(loop * 1.5 - noise[index].a * 0.5)) * 1500;
      if (drop > 1400) continue;
      context.fillStyle = tint(a);
      if (r === 0) context.fillRect(x, y + drop, s, s);
      else {
        context.save();
        context.translate(x + s / 2, y + s / 2 + drop);
        context.rotate(r);
        context.fillRect(-s / 2, -s / 2, s, s);
        context.restore();
      }
    }
    const hero = spot(heroIndex, time);
    const meet = ease.out(during(time, at(31.1), at(0.85)));
    if (meet > 0) {
      const step = hero.s * 1.2;
      context.fillStyle = "#0b7a4b";
      for (let column = -1; column <= 1; column += 1) for (const row of [-1, 0, 1]) if (column || row) context.fillRect(hero.x + column * step * (2 - meet), hero.y + row * step * (2 - meet), hero.s, hero.s);
    }
    const far = clamp(1 - Math.log(view.zoom) / Math.log(6));
    const grow = mix(0, Math.max(0, 19 - hero.s) / 2 + 2, far);
    context.save();
    context.translate(hero.x + hero.s / 2, hero.y + hero.s / 2);
    context.rotate(hero.r);
    const size = hero.s + grow * 2;
    context.fillStyle = "#ffe04a";
    context.fillRect(-size / 2, -size / 2, size, size);
    if (far > 0) {
      context.lineWidth = 3 * far;
      context.strokeStyle = "#14301f";
      context.strokeRect(-size / 2, -size / 2, size, size);
    }
    context.restore();

    // The writing on the first square shrinks with it.
    const ink = clamp((view.zoom - 3) / 5);
    ticket.style.visibility = ink > 0 ? "visible" : "hidden";
    if (ink > 0) {
      const scale = (view.zoom * hero.s) / 840;
      ticket.style.opacity = ink;
      ticket.style.transform = `translate(${540 + (hero.x - view.x) * view.zoom}px, ${960 + (hero.y - view.y) * view.zoom}px) scale(${scale})`;
      const ending = time > at(20);
      ticketLines.slice(2).forEach((line, index) => (line.style.visibility = !ending && time >= at(1 + index * 0.5) ? "inherit" : "hidden"));
    }

    many.show(time, at(4.4), at(6.85));
    which[0].show(time, at(7.3), at(11.55));
    which[1].show(time, at(12), at(16));
    which[2].show(time, at(16.45), at(20.7));
    same.show(time, at(21.2), at(24.2));
    changed.show(time, at(22.2), at(24.2));
    invite.show(time, at(25.5), at(29.5));
    how.show(time, at(26.2), at(29.5), { step: 0.03 });

    const names = (labels, from, to) =>
      labels.forEach((node, index) => {
        const on = ease.out(during(time, from + index * 0.02, 0.3)) * (1 - during(time, to, 0.15));
        node.style.opacity = on;
        node.style.translate = `0 ${(1 - on) * 14}px`;
      });
    names(cityLabels, at(9.2), at(12.4));
    names(monthLabels, at(13.5), at(16.9));
    names(dayLabels, at(18), at(23.3));
    names(hourLabels, at(18), at(23.3));

    const stroke = (index, from, to) => {
      strokes[index].draw(ease.out(during(time, from, 0.28)));
      strokes[index].style.opacity = 1 - during(time, to, 0.15);
    };
    stroke(0, at(10), at(12.4));
    stroke(1, at(14.5), at(16.9));
    stroke(2, at(19), at(23.3));
    stroke(3, at(19.5), at(23.3));
    const pop = (node, from, to) => {
      const p = during(time, from, 0.32);
      node.style.visibility = p > 0 && time < to ? "visible" : "hidden";
      node.style.transform = `scale(${p > 0 ? ease.outBack(p) : 0})`;
    };
    pop(counts[0], at(10), at(12.4));
    pop(counts[1], at(14.5), at(16.9));
  }

  const cues = [
    { t: 0, type: "open" },
    ...[1, 1.5, 2].map((beat) => ({ t: at(beat), type: "print", length: 0.2 })),
    { t: at(3.1), type: "pullback", length: at(2) },
    { t: at(4.4), type: "word" },
    ...[7.3, 12, 16.45, 21.2, 22.2, 25.5].map((beat) => ({ t: at(beat), type: "word" })),
    ...moves.map((entry, index) => ({ t: entry.start, type: "pour", index, end: entry.end, landings: entry.flights.map((flight, n) => [+(flight.begin + flight.length * LANDING).toFixed(4), +(entry.to[n].x / 1080).toFixed(3), +entry.to[n].rank.toFixed(3)]) })),
    ...[10, 14.5, 19, 19.5].map((beat) => ({ t: at(beat), type: "marker", length: 0.28 })),
    { t: at(29.4), type: "drop" },
    { t: at(29.9), type: "zoomin", length: at(2.1) },
  ];
  return { duration: DURATION, seek, cues };
}
