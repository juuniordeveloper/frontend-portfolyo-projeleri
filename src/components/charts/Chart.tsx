"use client";

import { BarChart } from "./BarChart";
import { ColumnChart } from "./ColumnChart";
import { Heatmap } from "./Heatmap";
import { LineChart } from "./LineChart";
import { ResultTable } from "./ResultTable";
import type { ChartProps } from "./shared";

/** Draws an answer in the form its plan settled on. A single number needs no chart; the headline is it. */
export function Chart(props: ChartProps) {
  if (props.answer.points.every((point) => point.n === 0)) return null;
  switch (props.answer.chart) {
    case "number":
      return null;
    case "bar":
      return <BarChart {...props} />;
    case "column":
      return <ColumnChart {...props} />;
    case "line":
      return <LineChart {...props} />;
    case "heatmap":
      return <Heatmap {...props} />;
    case "table":
      return <ResultTable answer={props.answer} t={props.t} />;
  }
}
