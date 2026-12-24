"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { monthName, weekdayName, hourName } from "@/lib/describe";
import { formatCount } from "@/lib/format";
import { usePreferences } from "../Preferences";
import { answerTo, arrange, between, makeOrders, ORDERS, POUR_MS, printout, type Cell, type Question, type Size } from "./pour";
import styles from "./Pour.module.css";

const QUESTIONS: readonly Question[] = ["city", "month", "rhythm"];
const CITIES = ["İstanbul", "Ankara", "İzmir", "Bursa", "Antalya", "Adana", "Konya", "Samsun"];
/** Long enough to recognise a table before it falls apart. */
const READ_MS = 900;

export function Pour() {
  const { t, theme } = usePreferences();
  const [question, setQuestion] = useState<Question>("city");
  const [size, setSize] = useState<Size | null>(null);
  const [poured, setPoured] = useState(false);
  const orders = useMemo(() => makeOrders(), []);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  /** Where every cell is right now, so a new question can pick them up mid-fall. */
  const current = useRef<Cell[] | null>(null);
  const drawnSize = useRef<Size | null>(null);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // On a phone the paper starts below the fold; it waits there until it can be seen.
  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    let timer = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        timer = window.setTimeout(() => setPoured(true), READ_MS);
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const node = canvas.current;
    const context = node?.getContext("2d");
    if (!node || !context || !size || size.width === 0) return;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    node.width = size.width * ratio;
    node.height = size.height * ratio;
    context.scale(ratio, ratio);
    context.fillStyle = getComputedStyle(node).color;

    const draw = (cells: readonly Cell[]) => {
      context.clearRect(0, 0, size.width, size.height);
      for (const cell of cells) {
        context.globalAlpha = cell.alpha;
        context.fillRect(cell.x, cell.y, cell.w, cell.h);
      }
    };

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const resized = drawnSize.current !== null && (drawnSize.current.width !== size.width || drawnSize.current.height !== size.height);
    drawnSize.current = size;
    if (!poured && !still) {
      current.current = printout(orders, size);
      draw(current.current);
      return;
    }
    const target = arrange(orders, question, size).cells;
    const from = current.current;
    if (still || resized || !from) {
      current.current = target;
      draw(target);
      return;
    }

    let frame = 0;
    const started = performance.now();
    const step = (now: number) => {
      const elapsed = now - started;
      const cells = orders.map((order, index) => between(from[index] as Cell, target[index] as Cell, order, size.height, elapsed));
      current.current = cells;
      draw(cells);
      if (elapsed < POUR_MS) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // The theme changes the ink, so it has to redraw as well.
  }, [orders, question, size, poured, theme]);

  const labels = useMemo(() => (size ? arrange(orders, question, size).labels : []), [orders, question, size]);
  const narrow = size !== null && size.width < 480;
  const name = (index: number, axis: "bottom" | "left") => {
    if (question === "city") return CITIES[index];
    if (question === "month") return monthName(index + 1, t).slice(0, 3);
    return axis === "left" ? weekdayName(index + 1, t, "short") : hourName(index, t);
  };

  const answer = answerTo(orders, question);
  const count = t.landing.pour.count(formatCount(answer.count, t.locale));
  const sentence =
    question === "city"
      ? t.headline.first(CITIES[answer.index] ?? "", count)
      : question === "month"
        ? t.headline.highest(monthName(answer.index + 1, t), count)
        : t.headline.busiest(weekdayName(answer.index + 1, t), hourName(answer.second, t), count);

  return (
    <figure className={styles.paper}>
      <div className={styles.questions} role="group" aria-label={t.landing.pour.label}>
        {QUESTIONS.map((option, index) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === question}
            onClick={() => {
              setPoured(true);
              setQuestion(option);
            }}
          >
            {t.landing.pour.questions[index]}
          </button>
        ))}
      </div>
      <p className={styles.answer} aria-live="polite">
        {poured ? sentence : t.landing.pour.count(formatCount(ORDERS, t.locale))}
      </p>
      <div ref={stage} className={styles.stage} role="img" aria-label={`${t.landing.pour.aria}. ${sentence}`}>
        <canvas ref={canvas} />
        <div className={styles.labels} data-ready={poured} key={question} aria-hidden="true">
          {labels.map((label) => (
            <span
              key={`${label.axis}${label.index}`}
              data-axis={label.axis}
              data-winner={label.winner}
              data-slanted={narrow && question === "city"}
              style={{ left: label.x, top: label.y }}
            >
              {name(label.index, label.axis)}
            </span>
          ))}
        </div>
      </div>
      <figcaption>{t.landing.pour.note}</figcaption>
    </figure>
  );
}
