import { useEffect, useState, type ReactElement } from "react";
import { widths } from "./layout";

export function Panels({
  children,
  labels,
}: {
  labels: { sidebar: string; results: string };
  children: [ReactElement, ReactElement, ReactElement];
}) {
  const [size, resize] = useState(innerWidth);
  const [prefs, update] = useState(() =>
    ["sidebar", "results"].map((k) => Number(localStorage.getItem(k)) || 0),
  );
  useEffect(() => {
    const measure = () => resize(innerWidth);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const [left, middle] = widths(
    size,
    prefs[0] || 244,
    prefs[1] || Math.round(size * 0.28),
  );
  function divider(first: boolean) {
    const key = first ? "sidebar" : "results";
    const value = first ? left : middle;
    const min = first ? 230 : 220;
    const max = size - 340 - (first ? middle : left);
    function change(n: number) {
      const next = n ? Math.min(max, Math.max(min, n)) : 0;
      localStorage.setItem(key, String(next));
      update(first ? [next, prefs[1]] : [prefs[0], next]);
    }
    return (
      <div
        className="divider"
        tabIndex={0}
        role="separator"
        aria-orientation="vertical"
        aria-label={first ? labels.sidebar : labels.results}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            change(Math.round(e.clientX) - (first ? 0 : left));
        }}
        onDoubleClick={() => change(0)}
        onKeyDown={(e) => {
          const targets: Record<string, number> = {
            ArrowLeft: value - 12,
            ArrowRight: value + 12,
            Home: min,
            End: max,
            Enter: 0,
          };
          if (Object.hasOwn(targets, e.key)) {
            e.preventDefault();
            change(targets[e.key]);
          }
        }}
      />
    );
  }
  return (
    <main style={{ gridTemplateColumns: left + "px 0 " + middle + "px 0 1fr" }}>
      {children[0]}
      {divider(true)}
      {children[1]}
      {divider(false)}
      {children[2]}
    </main>
  );
}
