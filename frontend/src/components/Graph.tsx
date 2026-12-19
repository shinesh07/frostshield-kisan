import {
  CirclePlay,
  CirclePause,
  ChartSpline,
  Cloud,
  CloudMoon,
  CloudSun,
  Droplets,
  Moon,
  Sun,
  Sunrise,
  Wind,
  type LucideIcon,
} from "lucide-react";
import { date } from "../services/night";
import type { Hour } from "../services/outlook";
import { labels, type Label, type Lang } from "../text";
import { light } from "./Landscape";

type Point = { x: number; y: number };
// Monotone cubic segments keep each local minimum and maximum at a sampled hour.
function curve(points: Point[]) {
  const slopes = points.map(({ y }, i) => {
    const left = y - (points[i - 1]?.y ?? y);
    const right = (points[i + 1]?.y ?? y) - y;
    if (i === 0) return right;
    if (i === points.length - 1) return left;
    return left * right > 0 ? (2 * left * right) / (left + right) : 0;
  });
  return points
    .map(({ x, y }, i) => {
      if (!i) return `M${x} ${y}`;
      const prev = points[i - 1],
        third = (x - prev.x) / 3;
      return `C${prev.x + third} ${prev.y + slopes[i - 1] / 3} ${x - third} ${y - slopes[i] / 3} ${x} ${y}`;
    })
    .join(" ");
}

function Sky({ hour }: { hour: Hour }) {
  const phase = light(hour.time);
  const cloudy = hour.cloudPct > 25;
  const Icon =
    phase === "dawn"
      ? Sunrise
      : phase === "day"
        ? cloudy
          ? CloudSun
          : Sun
        : cloudy
          ? CloudMoon
          : Moon;
  return <Icon className={phase} size={17} aria-hidden="true" />;
}

export function Graph({
  all,
  period,
  choosePeriod,
  index,
  select,
  lang,
  running,
  toggle,
}: {
  running: boolean;
  toggle: () => void;
  all: Hour[];
  period: number;
  choosePeriod: (p: number) => void;
  index: number;
  select: (i: number) => void;
  lang: Lang;
}) {
  const t = labels(lang);
  const hours = all.slice(0, period);
  const current = hours[index];
  const temps = hours.map((hour) => hour.temperatureC);
  const min = Math.min(...temps),
    max = Math.max(...temps);
  const range = Math.max(4, max - min);
  const points = temps.map((temp, i) => ({
    x: hours.length === 1 ? 50 : (100 * i) / (hours.length - 1),
    y: 83 - ((temp - min + (range - (max - min)) / 2) * 60) / range,
  }));
  const line = curve(points);
  const steps = Math.max(1, Math.ceil(hours.length / 12));
  const ticks = points
    .map((p, i) => ({ ...p, i }))
    .filter(({ i }) => i % steps === 0);
  const periods = [
    ...new Set([12, 24, 48].map((n) => Math.min(n, all.length))),
  ];
  const currentText = current
    ? date(current.time, lang, true) + " IST · " + current.temperatureC + "°C"
    : "";
  return (
    <section className="panel chart">
      <div className="top">
        <h2>
          <ChartSpline />
          {t("temp")}
        </h2>
        {hours.length > 1 && (
          <button
            type="button"
            className="timeline"
            aria-label={
              running
                ? t("pauseTimeline")
                : t("timelapse") + " · " + t("runTimeline")
            }
            title={t(running ? "pauseTimeline" : "runTimeline")}
            onClick={toggle}
          >
            {running ? <CirclePause size={18} /> : <CirclePlay size={18} />}
            <span>{t(running ? "pause" : "timelapse")}</span>
          </button>
        )}
        {!!current && (
          <div className="period segmented">
            {periods.map((n) => (
              <button
                key={n}
                aria-pressed={hours.length === n}
                onClick={() => choosePeriod(n)}
              >
                {n}h
              </button>
            ))}
          </div>
        )}
      </div>
      {current ? (
        <>
          <div className="graph">
            <div className="plot" aria-hidden="true">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="frost" x2="0%" y2="100%">
                    <stop stopColor="#5ab6ff" stopOpacity=".38" />
                    <stop offset="1" stopColor="#3b86d4" stopOpacity=".02" />
                  </linearGradient>
                </defs>
                {[25, 55, 85].map((y) => (
                  <path
                    key={y}
                    d={`M0 ${y}H100`}
                    stroke="#a3c6ff26"
                    strokeDasharray="3 5"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {points.length > 1 && (
                  <>
                    <path d={`${line}L100 100H0Z`} fill="url(#frost)" />
                    <path
                      d={line}
                      stroke="#83cdff"
                      strokeWidth="2.6"
                      fill="none"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </>
                )}
              </svg>
              <div className="guide" style={{ left: points[index].x + "%" }} />
              {points.map(({ x, y }, i) => {
                const active = i === index;
                const mark = i % steps === 0;
                if (!mark && !active) return null;
                const clear = Math.abs(i - index) >= steps;
                return (
                  <div
                    className={
                      "point" +
                      (active ? " selected" : "") +
                      (i % (steps * 2) === 0 ? " major" : "")
                    }
                    key={i}
                    style={{ left: x + "%", top: y + "%" }}
                  >
                    {(active || clear) && (
                      <span
                        className={
                          !active && Math.abs(i - index) < 2 * steps
                            ? "near"
                            : ""
                        }
                      >
                        {temps[i]}°
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="ticks" aria-hidden="true">
              {ticks.map(({ x, i }) => (
                <div
                  key={i}
                  className={i === index ? "on" : ""}
                  style={{ left: x + "%" }}
                >
                  <Sky hour={hours[i]} />
                  <span>{date(hours[i].time, lang)}</span>
                </div>
              ))}
            </div>
            <input
              aria-label={t("temp")}
              aria-valuetext={currentText}
              onPointerDown={() => select(index)}
              type="range"
              min="0"
              max={hours.length - 1}
              value={index}
              onChange={(e) => select(+e.target.value)}
            />
          </div>
          <div className="metrics">
            <div className="timestamp" aria-live={running ? "off" : "polite"}>
              <span>{t("selected")}</span>
              <b>{currentText}</b>
            </div>
            {(
              [
                [Droplets, "humidity", current.humidityPct + "%"],
                [Wind, "wind", current.windKmh + " km/h"],
                [Cloud, "cloud", current.cloudPct + "%"],
              ] as [LucideIcon, Label, string][]
            ).map(([Icon, key, value]) => (
              <div key={key}>
                <span>
                  <Icon size={16} />
                  {t(key)}
                </span>
                <b>{value}</b>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="missing">
          <Cloud size={34} />
          <p>{t("noData")}</p>
        </div>
      )}
    </section>
  );
}
