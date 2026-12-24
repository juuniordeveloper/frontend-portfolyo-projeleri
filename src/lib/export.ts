import type { Answer } from "./answer";
import { toCsv } from "./data/delimited";
import { dimensionLabel, keyLabel, metricLabel } from "./describe";
import type { Messages } from "./i18n";
import { isoDay } from "./plan/dates";

/**
 * Spreadsheets run cells that start with these as formulas. Group names come from someone's file,
 * so they are marked as text.
 */
export function safeCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Excel in Turkish and most of Europe expects semicolons and decimal commas; a BOM keeps the letters right. */
export function answerCsv(answer: Answer, t: Messages): string {
  const { plan, points, axis, seriesAxis } = answer;
  const comma = t.locale.startsWith("tr");
  const number = (value: number | null) => (value === null ? "" : comma ? String(value).replace(".", ",") : String(value));
  const name = (key: Answer["points"][number]["k"], keyAxis: Answer["axis"]) =>
    keyAxis?.kind === "time" && typeof key === "number" ? isoDay(key) : safeCell(keyLabel(key, keyAxis, t));
  const header = [
    ...(plan.dimension ? [safeCell(dimensionLabel(plan.dimension, t))] : []),
    ...(plan.series ? [safeCell(dimensionLabel(plan.series, t))] : []),
    safeCell(metricLabel(plan.metric, plan.transform, t)),
  ];
  const rows = points.map((point) => [...(plan.dimension ? [name(point.k, axis)] : []), ...(plan.series ? [name(point.s, seriesAxis)] : []), number(point.v)]);
  return `\uFEFF${toCsv([header, ...rows], comma ? ";" : ",")}`;
}

/** A file name people will recognise, without characters that file systems refuse. */
export function fileName(title: string, extension: string): string {
  const base = title
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "")
    .slice(0, 80);
  return `${base || "dokum"}.${extension}`;
}

export function download(content: Blob, name: string) {
  const url = URL.createObjectURL(content);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const PADDING = 28;
const SCALE = 2;

function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (line && context.measureText(longer).width > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  return [...lines, line];
}

/** Repeats the chart's shapes on a canvas with the colours and fonts they have on screen. */
function drawSvg(context: CanvasRenderingContext2D, svg: SVGSVGElement) {
  const attribute = (element: Element, name: string) => Number(element.getAttribute(name) ?? 0);
  for (const element of svg.querySelectorAll("rect, path, line, circle, text")) {
    const style = getComputedStyle(element);
    let opacity = Number(style.opacity);
    for (let parent = element.parentElement; parent && parent !== (svg as Element); parent = parent.parentElement) opacity *= Number(getComputedStyle(parent).opacity);

    if (element instanceof SVGTextElement) {
      context.globalAlpha = opacity;
      context.fillStyle = style.fill;
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const anchor = element.getAttribute("text-anchor");
      context.textAlign = anchor === "end" ? "right" : anchor === "middle" ? "center" : "left";
      context.textBaseline = element.getAttribute("dominant-baseline") === "central" ? "middle" : "alphabetic";
      context.fillText(element.textContent ?? "", attribute(element, "x"), attribute(element, "y"));
      continue;
    }

    const shape = new Path2D(element instanceof SVGPathElement ? (element.getAttribute("d") ?? "") : undefined);
    if (element instanceof SVGRectElement) shape.roundRect(attribute(element, "x"), attribute(element, "y"), attribute(element, "width"), attribute(element, "height"), attribute(element, "rx"));
    if (element instanceof SVGCircleElement) shape.arc(attribute(element, "cx"), attribute(element, "cy"), attribute(element, "r"), 0, 2 * Math.PI);
    if (element instanceof SVGLineElement) {
      shape.moveTo(attribute(element, "x1"), attribute(element, "y1"));
      shape.lineTo(attribute(element, "x2"), attribute(element, "y2"));
    }
    if (style.fill !== "none" && !(element instanceof SVGLineElement)) {
      context.globalAlpha = opacity * Number(style.fillOpacity);
      context.fillStyle = style.fill;
      context.fill(shape);
    }
    if (style.stroke !== "none") {
      context.globalAlpha = opacity * Number(style.strokeOpacity);
      context.strokeStyle = style.stroke;
      context.lineWidth = Number.parseFloat(style.strokeWidth);
      context.lineJoin = "round";
      context.stroke(shape);
    }
  }
  context.globalAlpha = 1;
}

/** A picture of the card for a slide or a message: question, answer, chart and where it came from. */
export async function answerImage(svg: SVGSVGElement | null, texts: { question: string; lead: string; rest: string; source: string }, answer: Answer, t: Messages): Promise<Blob> {
  const page = getComputedStyle(document.documentElement);
  const color = (name: string) => page.getPropertyValue(name).trim();
  const family = getComputedStyle(document.body).fontFamily;
  const chart = svg ? { width: svg.width.baseVal.value, height: svg.height.baseVal.value } : { width: 420, height: 0 };
  const width = Math.max(480, chart.width) + 2 * PADDING;

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  const fonts = { question: `500 16px ${family}`, lead: `700 26px ${family}`, rest: `400 15px ${family}`, small: `400 12px ${family}` };
  const lines = (text: string, font: string) => {
    if (!text) return [];
    context.font = font;
    return wrap(context, text, width - 2 * PADDING);
  };
  const question = lines(texts.question, fonts.question);
  const lead = lines(texts.lead, fonts.lead);
  const rest = lines(texts.rest, fonts.rest);
  const names = answer.chart === "line" ? [...new Set(answer.points.map((point) => point.s))] : [];
  const legend = names.length > 1;

  const band = question.length * 22 + 26;
  const body = lead.length * 34 + rest.length * 22 + 26;
  const chartTop = band + body + (legend ? 30 : 0);
  const height = chartTop + chart.height + 52;
  canvas.width = width * SCALE;
  canvas.height = height * SCALE;
  context.scale(SCALE, SCALE);

  context.fillStyle = color("--sheet");
  context.fillRect(0, 0, width, height);
  context.fillStyle = color("--band");
  context.fillRect(0, 0, width, band);
  context.fillStyle = color("--ink");
  context.font = fonts.question;
  question.forEach((line, index) => context.fillText(line, PADDING, 30 + index * 22));
  context.font = fonts.lead;
  lead.forEach((line, index) => context.fillText(line, PADDING, band + 38 + index * 34));
  context.font = fonts.rest;
  context.fillStyle = color("--ink-2");
  rest.forEach((line, index) => context.fillText(line, PADDING, band + 30 + lead.length * 34 + index * 22));

  if (legend) {
    let x = PADDING;
    context.font = fonts.small;
    names.forEach((entry, index) => {
      const label = keyLabel(entry, answer.seriesAxis, t);
      context.fillStyle = color(`--series-${(index % 6) + 1}`);
      context.fillRect(x, chartTop - 21, 14, 3);
      context.fillStyle = color("--ink-2");
      context.fillText(label, x + 20, chartTop - 15);
      x += 36 + context.measureText(label).width;
    });
  }
  if (svg) {
    context.save();
    context.translate(PADDING, chartTop);
    drawSvg(context, svg);
    context.restore();
  }
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.font = fonts.small;
  context.fillStyle = color("--ink-2");
  context.fillText(texts.source, PADDING, height - 18);

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No image"))), "image/png"));
}

