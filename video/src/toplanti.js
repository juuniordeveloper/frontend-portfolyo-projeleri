/**
 * "Toplantı". 08.55: a message, five minutes to the meeting, and a file with a million rows.
 * The outside world is dark and has a clock in it; everything Döküm does happens on paper.
 */
import rhythm from "./data/rhythm.json";
import { clamp, during, ease, el, marker, mix, paper, randomFrom, signoff, words } from "./kit.js";
import { HOW } from "./settings.js";

const BEAT = 16 / 30;
const at = (beat) => beat * BEAT;
const DURATION = at(50);

// What the app answers for the sample orders: revenue by product, November 2026, in millions.
const PRODUCTS = [["Akıllı saat", 26.5], ["Spor ayakkabı", 21.9], ["Kahve makinesi", 18.2], ["Kulaklık", 17.1], ["Mont", 15.5], ["Parfüm", 10.1]];
const FILE = "siparişler_SON_v3_gerçekSON.xlsx";

const CUT = { file: at(4.5), run: at(7), fold: at(12.5), ask: at(14.5), type: at(16), press: at(18.5), answer: at(19), chat: at(24), again: at(28), press2: at(30), answer2: at(30.5), done: at(35), coffee: at(38.5), feed: at(42) };

export default function toplanti(stage) {
  // ---- The dark side: a clock and messages -------------------------------------------------------
  const night = el(stage, "div", "", "", { inset: 0, background: "#14301f", overflow: "hidden" });
  const clock = el(night, "div", "", "", { left: 0, top: "250px", width: "1080px", height: "330px", fontFamily: "'Doto Variable'", fontWeight: 900, fontSize: "356px", lineHeight: "330px", color: "#ffe04a" });
  const digits = [..."08:55"].map((digit, index) => el(clock, "div", "", digit, { left: `${[26, 238, 432, 626, 838][index]}px`, top: 0, width: "216px", textAlign: "center" }));
  digits[2].textContent = "";
  for (const row of [0, 1]) for (const n of [0, 1, 2, 3]) el(digits[2], "div", "", "", { left: `${86 + (n % 2) * 25}px`, top: `${98 + row * 92 + (n >> 1) * 25}px`, width: "22px", height: "22px", background: "#ffe04a" });
  const next = el(clock, "div", "", "6", { left: "838px", top: 0, width: "216px", textAlign: "center" });

  function bubble(text, mine, top, width) {
    const node = el(night, "div", "", text, {
      top: `${top}px`, [mine ? "right" : "left"]: "60px", maxWidth: "900px", ...(width && { width: `${width}px` }), padding: "34px 44px 38px", fontSize: "80px", lineHeight: 1.08, fontWeight: 650, fontStretch: "104%", letterSpacing: "-0.02em",
      color: mine ? "#fff" : "var(--ink)", background: mine ? "#0b7a4b" : "#fff", borderRadius: mine ? "46px 46px 8px 46px" : "46px 46px 46px 8px", transformOrigin: mine ? "100% 100%" : "0 100%", whiteSpace: "pre-line",
    });
    return node;
  }
  const who = el(night, "div", "", "Müdür", { left: "66px", top: "650px", fontSize: "44px", fontWeight: 600, color: "#a3cdb8" });
  const first = bubble("Geçen ay\nen çok ne satmış?", false, 720);
  const hurry = bubble("Toplantı\n5 dakika sonra.", false, 988);
  const mineA = bubble("Akıllı saat.", true, 988);
  const more = bubble("Peki hangi gün,\nhangi saat?", false, 1170);
  const mineB = bubble("Pazar, 21.00.", true, 988);
  const fine = bubble("Tamam.", false, 1170);
  const typing = el(night, "div", "", "", { left: "60px", top: "1170px", width: "196px", height: "110px", background: "#fff", borderRadius: "46px 46px 46px 8px", transformOrigin: "0 100%" });
  const dots = [0, 1, 2].map((index) => el(typing, "div", "", "", { left: `${44 + index * 42}px`, top: "44px", width: "24px", height: "24px", borderRadius: "50%", background: "#8aa092" }));

  // ---- The file -----------------------------------------------------------------------------------
  const drop = el(night, "div", "", "", { left: "190px", top: "560px", width: "700px", height: "860px", transformOrigin: "50% 50%" });
  const leaf = el(drop, "canvas");
  leaf.width = 700;
  leaf.height = 860;
  {
    const context = leaf.getContext("2d");
    context.fillStyle = "#fff";
    context.beginPath();
    context.roundRect(0, 0, 700, 860, 14);
    context.fill();
    context.fillStyle = "#0b7a4b";
    context.beginPath();
    context.roundRect(0, 0, 700, 96, [14, 14, 0, 0]);
    context.fill();
    const dice = randomFrom(4);
    for (let row = 0; row < 12; row += 1) {
      if (row % 2) continue;
      context.fillStyle = "#dff0e4";
      context.fillRect(0, 96 + row * 64, 700, 64);
    }
    for (let row = 0; row < 7; row += 1) for (let column = 0; column < 4; column += 1) {
      context.fillStyle = "#9dbba8";
      context.fillRect(34 + column * 166, 96 + row * 64 + 24, 60 + dice() * 74, 16);
    }
    context.fillStyle = "#fff";
    context.fillRect(0, 556, 700, 260);
    context.fillStyle = "#c4d9ca";
    context.fillRect(0, 556, 700, 3);
  }
  el(drop, "div", "", "siparişler_SON\n_v3_gerçekSON\n.xlsx", { left: "34px", top: "578px", fontSize: "76px", lineHeight: "84px", fontWeight: 800, fontStretch: "92%", letterSpacing: "-0.02em", whiteSpace: "pre" });

  // ---- A million rows of paper --------------------------------------------------------------------
  const desk = el(stage, "div", "", "", { inset: 0, background: "#0b7a4b", overflow: "hidden", perspective: "2100px", perspectiveOrigin: "50% 45%" });
  const world = el(desk, "div", "", "", { left: "540px", top: "960px", width: 0, height: 0, transformStyle: "preserve-3d" });
  const LENGTH = 720;
  const dice = randomFrom(31);
  const pick = (list) => list[Math.floor(dice() * list.length)];
  const cities = ["İstanbul", "Ankara", "İzmir", "Bursa", "Antalya", "Adana", "Konya", "Samsun", "Trabzon"];
  const goods = [["Akıllı saat", 6630], ["Spor ayakkabı", 3017], ["Kahve makinesi", 4566], ["Kulaklık", 2378], ["Mont", 3239], ["Tişört", 545], ["Klavye", 1858], ["Nevresim", 1445]];
  const textures = Array.from({ length: 8 }, () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = LENGTH;
    const context = canvas.getContext("2d");
    paper(context, { height: LENGTH, band: 60 });
    context.fillStyle = "#14301f";
    context.font = "900 41px 'Doto Variable'";
    for (let row = 0; row < 12; row += 1) {
      const y = row * 60 + 43;
      const [name, price] = pick(goods);
      context.textAlign = "left";
      context.fillText(`${String(1 + Math.floor(dice() * 28)).padStart(2, "0")}.11.26`, 58, y);
      context.fillText(pick(cities), 292, y);
      context.fillText(name, 522, y);
      context.textAlign = "right";
      context.fillText(Math.round(price * (0.8 + dice() * 0.5)).toLocaleString("tr"), 1022, y);
    }
    context.strokeStyle = "#b9cfc0";
    context.lineWidth = 3;
    context.setLineDash([14, 10]);
    context.strokeRect(-5, 1, 1090, LENGTH + 20);
    return canvas.toDataURL("image/png");
  });
  const PANELS = 14;
  const panels = Array.from({ length: PANELS }, () => {
    const panel = el(world, "div", "", "", { left: "-540px", top: 0, width: "1080px", height: `${LENGTH + 1}px`, transformOrigin: "50% 0", backgroundSize: "1080px 720px", willChange: "transform" });
    panel.shade = el(panel, "div", "", "", { inset: 0, background: "#0c2417" });
    return panel;
  });
  const shadow = el(world, "div", "", "", { left: "-520px", top: "-3000px", width: "1160px", height: "7000px", background: "linear-gradient(90deg, transparent, #06301c 8%, #06301c 92%, transparent)", opacity: 0.5, transform: "translateZ(-60px)" });
  const tally = el(stage, "div", "", "", { left: "60px", top: "270px", background: "#ffe04a", padding: "10px 34px 22px 30px", transformOrigin: "0 0" });
  const number = el(tally, "div", "big", "", { position: "relative", fontSize: "184px", fontStretch: "104%", whiteSpace: "nowrap", width: "892px" });
  el(tally, "div", "big", "satır", { position: "relative", fontSize: "110px", fontStretch: "100%", marginTop: "-6px" });

  // ---- On paper: two questions ---------------------------------------------------------------------
  function sheet() {
    const node = el(stage, "div", "", "", { left: 0, top: 0, width: "1080px", height: "1920px", boxShadow: "0 -14px 50px rgb(6 30 18 / 0.35)" });
    const canvas = el(node, "canvas");
    canvas.width = 1080;
    canvas.height = 1920;
    paper(canvas.getContext("2d"), { height: 1920 });
    const chip = el(node, "div", "", "", { left: "60px", top: "250px", width: "960px", height: "96px" });
    const icon = el(chip, "canvas", "", "", { left: 0, top: "4px", width: "72px", height: "88px" });
    icon.width = 144;
    icon.height = 176;
    const context = icon.getContext("2d");
    context.fillStyle = "#14301f";
    context.fillRect(0, 0, 144, 176);
    context.fillStyle = "#fff";
    context.fillRect(6, 6, 132, 164);
    context.fillStyle = "#0b7a4b";
    context.fillRect(6, 6, 132, 34);
    for (let row = 0; row < 4; row += 1) context.fillRect(22, 60 + row * 26, [88, 60, 96, 70][row], 9);
    el(chip, "div", "", FILE, { left: "96px", top: "2px", fontSize: "44px", fontWeight: 700, fontStretch: "88%", whiteSpace: "nowrap" });
    el(chip, "div", "", "1.000.000 satır. Dosyan bilgisayarında kalır.", { left: "96px", top: "54px", fontSize: "36px", fontWeight: 500, fontStretch: "92%", color: "var(--ink-2)", whiteSpace: "nowrap" });
    return node;
  }
  function typed(parent, text) {
    const box = el(parent, "div", "big", "", { left: "60px", top: "432px", width: "1010px", fontSize: "104px", whiteSpace: "pre" });
    const letters = [...text].map((letter) => {
      const node = document.createElement("i");
      node.textContent = letter;
      Object.assign(node.style, { position: "static", fontStyle: "normal" });
      box.append(node);
      return node;
    });
    const spots = letters.map((node) => ({ x: node.offsetLeft + node.offsetWidth, y: node.offsetTop }));
    const pen = el(parent, "div", "", "", { width: "9px", height: "92px", background: "var(--green)" });
    const button = el(parent, "div", "", "Sor", { left: "64px", top: "712px", width: "232px", height: "122px", lineHeight: "118px", textAlign: "center", background: "var(--green)", color: "#fff", fontWeight: 700, fontSize: "62px", borderRadius: "12px" });
    return (time, start, length, press, end) => {
      const count = Math.round(letters.length * during(time, start, length));
      letters.forEach((node, index) => (node.style.visibility = index < count ? "inherit" : "hidden"));
      const spot = count > 0 ? spots[count - 1] : { x: 0, y: 0 };
      Object.assign(pen.style, { left: `${60 + spot.x + 7}px`, top: `${450 + spot.y}px`, visibility: time < end ? "inherit" : "hidden" });
      const push = during(time, press - 0.05, 0.09) - during(time, press + 0.06, 0.1);
      button.style.visibility = time < end + 0.02 ? "inherit" : "hidden";
      button.style.transform = `scale(${1 - push * 0.09})`;
    };
  }

  const one = sheet();
  const askOne = typed(one, "Geçen ay\nen çok ne satmış?");
  const swipeOne = marker(one, { x: 56, y: 816, width: 470, height: 92, seed: 21, angle: -0.8 });
  const leadOne = words(one, "big", "Akıllı saat ilk sırada:\n₺26,5 Mn", { left: "60px", top: "712px", width: "1010px", fontSize: "96px" });
  const bars = PRODUCTS.map(([name, value], index) => {
    const top = 962 + index * 76;
    const best = index === 0;
    const style = { fontWeight: best ? 800 : 500, color: best ? "var(--ink)" : "var(--ink-2)", whiteSpace: "nowrap" };
    const full = (value / PRODUCTS[0][1]) * 470;
    return {
      full,
      label: el(one, "div", "", name, { left: "62px", top: `${top}px`, fontSize: "44px", fontStretch: "84%", ...style }),
      bar: el(one, "div", "", "", { left: "368px", top: `${top + 2}px`, height: "50px", width: `${full}px`, transformOrigin: "0 0", background: best ? "var(--green)" : "#a3cdb8" }),
      number: el(one, "div", "", `₺${value.toLocaleString("tr", { minimumFractionDigits: 1 })} Mn`, { left: `${368 + full + 16}px`, top: `${top}px`, fontSize: "40px", fontStretch: "80%", lineHeight: "54px", ...style }),
    };
  });
  const noteOne = el(one, "div", "", "Kasım 2026, örnek veri", { left: "62px", top: "1424px", fontSize: "34px", color: "var(--ink-2)" });

  const two = sheet();
  const askTwo = typed(two, "Peki hangi gün,\nhangi saat?");
  const swipeTwo = marker(two, { x: 56, y: 712, width: 640, height: 92, seed: 23, angle: -0.7 });
  const leadTwo = words(two, "big", "Pazar, 21.00\nen yüksek: 17.710", { left: "60px", top: "712px", width: "1010px", fontSize: "96px" });
  const heat = el(two, "canvas", "", "", { left: 0, top: "930px" });
  heat.width = 1080;
  heat.height = 540;
  const ink = heat.getContext("2d");
  const most = Math.max(...rhythm.rows.flat());
  const names = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
  function drawHeat(progress, ring) {
    ink.clearRect(0, 0, 1080, 540);
    if (progress <= 0) return;
    ink.font = "500 34px 'Mona Sans Variable'";
    ink.fontStretch = "condensed";
    rhythm.rows.forEach((row, day) => {
      const y = 10 + day * 62;
      ink.textAlign = "left";
      ink.fillStyle = day === 6 ? "#14301f" : "#4a6456";
      ink.fillText(names[day], 62, y + 41);
      row.forEach((value, hour) => {
        if (progress * 26 < hour + (day % 3) * 0.6) return;
        const share = (value / most) ** 0.8;
        ink.fillStyle = `rgb(${[11, 122, 75].map((channel, index) => Math.round(mix([232, 243, 235][index], channel, share))).join(" ")})`;
        ink.fillRect(146 + hour * 36.4, y, 33, 58);
      });
    });
    ink.textAlign = "center";
    ink.fillStyle = "#4a6456";
    if (progress >= 1) for (const hour of [0, 6, 12, 18, 21]) ink.fillText(`${String(hour).padStart(2, "0")}`, 146 + hour * 36.4 + 17, 486);
    if (ring > 0) {
      const grow = mix(60, 7, ease.outExpo(ring));
      ink.strokeStyle = "#14301f";
      ink.lineWidth = 5;
      ink.fillStyle = "#ffe04a";
      ink.fillRect(146 + 21 * 36.4 - grow, 10 + 6 * 62 - grow, 33 + grow * 2, 58 + grow * 2);
      ink.strokeRect(146 + 21 * 36.4 - grow, 10 + 6 * 62 - grow, 33 + grow * 2, 58 + grow * 2);
    }
  }
  const noteTwo = el(two, "div", "", "Saate göre sipariş sayısı, örnek veri", { left: "62px", top: "1436px", fontSize: "34px", color: "var(--ink-2)" });

  // ---- Time for coffee, and the name -----------------------------------------------------------------
  const roll = el(stage, "div", "", "", { left: 0, top: 0, width: "1080px", height: "3840px", boxShadow: "0 -14px 50px rgb(6 30 18 / 0.35)" });
  const table = el(roll, "canvas");
  table.width = 1080;
  table.height = 1920;
  paper(table.getContext("2d"), { height: 1920 });
  const coffee = words(roll, "big", "Kahveye\nvakit kaldı.", { left: "60px", top: "250px", width: "1010px", fontSize: "176px" });
  const stain = el(roll, "canvas", "", "", { left: "290px", top: "760px", mixBlendMode: "multiply" });
  stain.width = 700;
  stain.height = 700;
  {
    const context = stain.getContext("2d");
    const wobble = randomFrom(9);
    for (let turn = 0; turn < 5; turn += 1) {
      context.beginPath();
      const phase = wobble() * 6;
      for (let step = 0; step <= 180; step += 1) {
        const angle = (step / 180) * Math.PI * 2;
        const radius = 262 + turn * 2.4 + Math.sin(angle * 3 + phase) * 2.6 + Math.sin(angle * 7 + phase) * 1.3;
        context.lineTo(350 + Math.cos(angle) * radius, 350 + Math.sin(angle) * radius);
      }
      context.strokeStyle = `rgb(122 72 30 / ${0.16 + turn * 0.03})`;
      context.lineWidth = 5 + (turn % 3) * 5;
      context.setLineDash(turn === 1 ? [520, 60, 300, 24] : turn === 3 ? [900, 130] : []);
      context.stroke();
    }
    context.setLineDash([]);
    for (const [x, y, radius] of [[652, 610, 11], [676, 566, 6], [596, 660, 5]]) {
      context.beginPath();
      context.fillStyle = "rgb(122 72 30 / 0.5)";
      context.arc(x, y, radius, 0, 7);
      context.fill();
    }
  }
  const cup = el(roll, "canvas", "", "", { left: "190px", top: "660px", transformOrigin: "450px 450px" });
  cup.width = 1000;
  cup.height = 900;
  {
    const context = cup.getContext("2d");
    const disc = (radius, paint) => {
      context.beginPath();
      context.arc(450, 450, radius, 0, 7);
      context.fillStyle = paint;
      context.fill();
    };
    context.strokeStyle = "#0b7a4b";
    context.lineWidth = 62;
    context.lineCap = "round";
    context.beginPath();
    context.ellipse(735, 640, 118, 74, 0.72, 0, 7);
    context.stroke();
    disc(300, "#0b7a4b");
    disc(276, "#ffffff");
    disc(252, "#5b3416");
    context.save();
    context.beginPath();
    context.arc(450, 450, 252, 0, 7);
    context.clip();
    context.beginPath();
    context.arc(470, 484, 252, 0, 7);
    context.fillStyle = "#74451f";
    context.fill();
    context.beginPath();
    context.arc(500, 520, 244, 0, 7);
    context.fillStyle = "#85522a";
    context.fill();
    context.restore();
    context.beginPath();
    context.arc(450, 450, 200, 3.5, 4.35);
    context.strokeStyle = "#c99a6b";
    context.lineWidth = 16;
    context.stroke();
  }
  const shade = el(roll, "div", "", "", { left: "340px", top: "810px", width: "600px", height: "600px", borderRadius: "50%", background: "#14301f" });
  roll.insertBefore(shade, cup);
  const last = el(roll, "div", "", "", { left: 0, top: "1920px", width: "1080px", height: "1920px", borderTop: "3px dashed #c4d9ca" });
  const end = signoff(last, HOW);

  // ---- One moment -------------------------------------------------------------------------------------
  const pop = (node, time, from, until = Infinity) => {
    const p = during(time, from, 0.3);
    const on = p > 0 && time < until;
    node.style.visibility = on ? "inherit" : "hidden";
    node.style.transform = on ? `scale(${mix(0.55, 1, ease.outBack(p, 1.8))})` : "";
  };
  const show = (node, on) => (node.style.visibility = on ? "visible" : "hidden");

  /** How far the paper has run: slow enough to read, then far too fast, then hard on the brakes. */
  const PAPER = 21_600;
  const speed = (x) => 0.1 + 0.9 * ease.inOut(clamp(x / 0.42)) - ease.inOut(clamp((x - 0.84) / 0.16));
  function distance(run) {
    const STEPS = 200;
    let sum = 0;
    let all = 0;
    for (let step = 0; step < STEPS; step += 1) {
      const v = Math.max(0, speed((step + 0.5) / STEPS));
      all += v;
      sum += v * clamp(run * STEPS - step);
    }
    return (PAPER * sum) / all;
  }

  function runPaper(time) {
    const run = during(time, CUT.run, CUT.fold - CUT.run);
    const fold = ease.inOut(during(time, CUT.fold, at(1.6)));
    // Speed pulls the paper flat and evens out light and dark pages. Left as they are, they would flash
    // seven times a second across the whole screen, which can set off a seizure.
    const calm = 1 - ease.inOut(clamp((speed(run) - 0.1) / 0.16));
    const theta = mix(mix(1.5, 9 + Math.sin(time * 9) * 1.5, calm), 88.4, fold) * (Math.PI / 180);
    const travelled = distance(run);
    const step = LENGTH * Math.cos(theta);
    const rise = LENGTH * Math.sin(theta);
    const origin = Math.floor(travelled / LENGTH);
    const slip = travelled / LENGTH - origin;
    const lead = mix(6, 1.4, fold);
    panels.forEach((panel, index) => {
      const id = index + origin;
      const up = id % 2 === 0;
      const y = (index - slip - lead) * step;
      panel.style.backgroundImage = `url(${textures[id % textures.length]})`;
      panel.style.transform = `translate3d(0, ${y}px, ${up ? 0 : rise}px) rotateX(${(up ? 1 : -1) * theta}rad)`;
      panel.shade.style.opacity = mix(mix(0.075, up ? 0.02 : 0.13, calm), up ? 0 : 0.2, fold);
      // While it runs, only the pages in front of the camera are worth drawing.
      panel.style.visibility = fold > 0 || (index > 1 && index < 10) ? "inherit" : "hidden";
    });
    const phi = mix(50, -82, fold);
    const shake = time > CUT.fold ? 0 : Math.sin(time * 71) * 3;
    const away = ease.in(during(time, CUT.ask - 0.12, 0.3));
    world.style.transform = `translate3d(${shake}px, ${mix(90, -210, fold) - away * 700}px, ${mix(-160, -330, fold)}px) rotateX(${phi}deg) rotateZ(${mix(-19, 0, fold)}deg) scale(${mix(1.06, 0.82, fold)})`;
    shadow.style.opacity = 0.5 * (1 - fold);
    const count = run >= 1 ? 1_000_000 : Math.floor(1_000_000 * (travelled / PAPER));
    number.textContent = count.toLocaleString("tr");
    const enter = ease.outBack(during(time, CUT.run + 0.12, 0.28));
    const bump = Math.exp(-Math.max(0, time - CUT.fold) * 12) * (time >= CUT.fold ? 0.08 : 0);
    tally.style.transform = `scale(${enter + bump})`;
    tally.style.visibility = time > CUT.run + 0.12 && time < CUT.ask + 0.2 ? "visible" : "hidden";
  }

  /** A page of paper comes up over whatever was there. */
  const rise = (node, time, from, until) => {
    const p = ease.outExpo(during(time, from, 0.5));
    const on = p > 0 && time < until;
    show(node, on);
    node.style.transform = `translateY(${(1 - p) * 1960}px)`;
    return on;
  };

  function seek(time) {
    const chatA = time < CUT.run;
    const chatB = time >= CUT.chat && time < CUT.again + 0.5;
    const chatC = time >= CUT.done && time < CUT.coffee + 0.5;
    show(night, chatA || chatB || chatC);
    // The paper falls away and the clock is still there.
    const uncover = chatB ? during(time, CUT.chat, 0.28) : chatC ? during(time, CUT.done, 0.28) : 1;
    digits[2].style.visibility = time % (BEAT * 2) < BEAT ? "inherit" : "hidden";
    const flip = ease.outExpo(during(time, at(36.5), 0.4));
    digits[4].style.clipPath = `inset(${flip * 100}% -20px 0 -20px)`;
    next.style.clipPath = `inset(0 -20px ${(1 - flip) * 100}% -20px)`;

    first.style.top = "720px";
    who.style.visibility = "inherit";
    const early = time < CUT.run;
    first.style.visibility = early ? "inherit" : "hidden";
    first.style.transform = `scale(${mix(0.94, 1, ease.outBack(during(time, 0, 0.3), 3))})`;
    pop(hurry, time, at(2), CUT.done);
    if (time >= CUT.chat) hurry.style.top = "720px";
    else hurry.style.top = "988px";
    if (time >= CUT.chat && time < CUT.done) hurry.style.transform = "";
    pop(mineA, time, at(24.7), CUT.done);
    pop(typing, time, at(25.6), at(26.5));
    dots.forEach((dot, index) => (dot.style.transform = `translateY(${-Math.max(0, Math.sin(time * 13 - index * 0.9)) * 16}px)`));
    pop(more, time, at(26.5));
    more.style.top = time >= CUT.done ? "720px" : "1170px";
    if (time >= CUT.done) more.style.transform = "";
    pop(mineB, time, at(35.7));
    pop(fine, time, at(37.2));

    const fallen = during(time, CUT.file, 0.3);
    show(drop, false);
    if (time >= CUT.file && early) {
      drop.style.visibility = "inherit";
      const after = Math.max(0, time - CUT.file - 0.3);
      const squash = Math.exp(-after * 14) * Math.sin(after * 34) * 0.05;
      const load = ease.in(during(time, CUT.run - 0.25, 0.25));
      drop.style.transform = `translateY(${-1500 * (1 - ease.in(fallen))}px) rotate(${mix(-14, -4, fallen)}deg) scale(${1 + squash + load * 0.12}, ${1 - squash + load * 0.12})`;
      const thump = fallen >= 1 ? Math.exp(-after * 16) * 18 : 0;
      night.style.transform = `translateY(${thump * Math.cos(after * 60)}px)`;
    } else night.style.transform = "";

    const running = time >= CUT.run && time < CUT.ask + 0.5;
    show(desk, running);
    if (running) runPaper(time);
    else tally.style.visibility = "hidden";

    // First question.
    const onOne = rise(one, time, CUT.ask, CUT.chat + 0.28);
    if (time >= CUT.chat) one.style.transform = `translateY(${ease.in(uncover) * 1980}px)`;
    askOne(time, CUT.type, at(1.9), CUT.press, CUT.answer);
    leadOne.show(time, onOne ? CUT.answer + 0.04 : Infinity, Infinity, { step: 0.045, length: 0.36 });
    swipeOne.draw(onOne ? ease.out(during(time, at(21.5), 0.38)) : 0);
    bars.forEach(({ label, bar, number: value, full }, index) => {
      const start = at(19.7) + index * 0.06;
      const grown = ease.outExpo(during(time, start, 0.65));
      for (const node of [label, bar, value]) node.style.visibility = onOne && time >= start ? "visible" : "hidden";
      bar.style.transform = `scaleX(${grown})`;
      value.style.transform = `translateX(${-(1 - grown) * full}px)`;
    });
    show(noteOne, onOne && time >= at(20.7));

    // Second question.
    const onTwo = rise(two, time, CUT.again, CUT.done + 0.28);
    if (time >= CUT.done) two.style.transform = `translateY(${ease.in(uncover) * 1980}px)`;
    askTwo(time, at(28.6), at(1.3), CUT.press2, CUT.answer2);
    leadTwo.show(time, onTwo ? CUT.answer2 + 0.04 : Infinity, Infinity, { step: 0.045, length: 0.36 });
    swipeTwo.draw(onTwo ? ease.out(during(time, at(33), 0.4)) : 0);
    drawHeat(onTwo ? during(time, at(31), at(1.2)) : 0, onTwo ? during(time, at(32.5), 0.3) : 0);
    show(noteTwo, onTwo && time >= at(32));

    // Coffee.
    const onRoll = rise(roll, time, CUT.coffee, Infinity);
    coffee.show(time, onRoll ? CUT.coffee + 0.18 : Infinity, Infinity, { step: 0.09, length: 0.42 });
    const down = ease.in(during(time, at(39.6), 0.26));
    const lift = ease.in(during(time, at(41.3), 0.3));
    const height = Math.max(1 - down, lift);
    show(cup, onRoll && time >= at(39.6) && lift < 1);
    cup.style.transform = `translate(${-lift * 90}px, ${-lift * 260 - (1 - down) * 90}px) scale(${1 + height * 0.75}) rotate(${lift * -10}deg)`;
    cup.style.opacity = lift > 0.6 ? 1 - (lift - 0.6) / 0.4 : clamp(down * 4 + 0.2);
    show(shade, onRoll && time >= at(39.6) && lift < 1);
    shade.style.transform = `translate(${24 + height * 130}px, ${30 + height * 170}px) scale(${1 + height * 0.2})`;
    shade.style.filter = `blur(${6 + height * 50}px)`;
    shade.style.opacity = 0.34 * (1 - height * 0.75);
    show(stain, onRoll && lift > 0);
    const feed = ease.inOut(during(time, CUT.feed, 0.6));
    if (feed > 0) roll.style.transform = `translateY(${-1920 * feed}px)`;
    show(last, feed > 0);
    end.style.visibility = feed > 0 ? "inherit" : "hidden";
    end.draw(feed > 0 ? time : -1, { print: at(43.3), length: 0.8, tock: at(45), ask: at(45.4), tell: at(46.3) });
  }

  // When a fold goes by: the sound needs to know.
  const folds = [];
  for (let step = 0, page = 0; step <= 1500; step += 1) {
    const now = Math.floor(distance(step / 1500) / LENGTH);
    if (now > page) folds.push(+(CUT.run + (step / 1500) * (CUT.fold - CUT.run)).toFixed(3));
    page = now;
  }
  const cues = [
    { t: 0, type: "message" },
    { t: at(2), type: "message" },
    { t: CUT.file, type: "fall" },
    { t: CUT.file + 0.3, type: "thump" },
    { t: CUT.run, type: "run", length: CUT.fold - CUT.run, folds },
    { t: CUT.fold, type: "fold", length: at(1.6), pages: PANELS },
    { t: CUT.ask, type: "sheet" },
    { t: CUT.type, type: "type", end: CUT.type + at(1.9), count: 26 },
    { t: CUT.press, type: "press" },
    { t: CUT.answer, type: "print", length: 0.5 },
    ...PRODUCTS.map((_, index) => ({ t: at(19.7) + index * 0.06, type: "bar", index })),
    { t: at(21.5), type: "marker", length: 0.38 },
    { t: CUT.chat, type: "away" },
    { t: at(24.7), type: "sent" },
    { t: at(25.6), type: "dots", length: at(0.9) },
    { t: at(26.5), type: "message" },
    { t: CUT.again, type: "sheet" },
    { t: at(28.6), type: "type", end: at(29.9), count: 27 },
    { t: CUT.press2, type: "press" },
    { t: CUT.answer2, type: "print", length: 0.4 },
    { t: at(31), type: "heat", length: at(1.2) },
    { t: at(32.5), type: "tock" },
    { t: at(33), type: "marker", length: 0.4 },
    { t: CUT.done, type: "away" },
    { t: at(35.7), type: "sent" },
    { t: at(36.5), type: "minute" },
    { t: at(37.2), type: "message" },
    { t: CUT.coffee, type: "sheet" },
    { t: at(39.6) + 0.24, type: "cup" },
    { t: at(41.3), type: "lift" },
    { t: CUT.feed, type: "feed", length: 0.6 },
    { t: at(43.3), type: "logo", length: 0.8 },
    { t: at(45), type: "tock" },
  ];
  return { duration: DURATION, seek, cues };
}
