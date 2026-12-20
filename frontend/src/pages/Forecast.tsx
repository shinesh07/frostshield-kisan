import { useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUp,
  CalendarDays,
  Cloud,
  Download,
  Droplets,
  Moon,
  MoonStar,
  Sun,
  Thermometer,
  Wind,
  type LucideIcon,
} from "lucide-react";
import { type Lang, labels } from "../text";
import { date } from "../services/night";
import { demo, type Hour, type View } from "../services/outlook";
import type { Href } from "../services/links";
import { districts, crops, original, place } from "../services/regions";

// An ISO-like wall clock for comparing calendar days and exporting the same IST rows.
const ist = (hour: Hour) =>
  new Date(Date.parse(hour.time) + 330 * 60000).toISOString().slice(0, 16);
const dayOf = (hour: Hour) => ist(hour).slice(0, 10);
const isNight = (hour: Hour) => {
  const h = Number(ist(hour).slice(11, 13));
  return h >= 18 || h < 6;
};

function exportHours(rows: Hour[], view: View) {
  const mode = demo ? "SIMULATION" : "Open-Meteo";
  const field = view.selection ?? original;
  const district = districts[field.district].name[0];
  const crop = crops[field.crop][0];
  const data = [
    [
      "Source",
      "District",
      "Crop",
      "Updated UTC",
      "Time IST",
      "Air temperature C",
      "Humidity %",
      "Wind km/h",
      "Cloud %",
    ],
    ...rows.map((row) => [
      mode,
      district,
      crop,
      view.stamp ? new Date(view.stamp).toISOString() : "",
      ist(row).replace("T", " "),
      row.temperatureC,
      row.humidityPct,
      row.windKmh,
      row.cloudPct,
    ]),
  ];
  const link = document.createElement("a");
  link.download =
    ["FrostShield", mode, district, crop, dayOf(rows[0])].join("-") + ".csv";
  link.href = URL.createObjectURL(
    new Blob([data.map((row) => row.join(",")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const columns: [
  LucideIcon,
  "time" | "airTemp" | "humidity" | "wind" | "cloud",
  string,
][] = [
  [CalendarDays, "time", "IST"],
  [Thermometer, "airTemp", "°C"],
  [Droplets, "humidity", "%"],
  [Wind, "wind", "km/h"],
  [Cloud, "cloud", "%"],
];

export function Forecast({
  view,
  lang,
  href,
}: {
  view: View;
  lang: Lang;
  href: Href;
}) {
  const t = labels(lang);
  const [day, setDay] = useState("");
  const [night, setNight] = useState(false);
  const days = [...new Set(view.hours.map(dayOf))];
  const rows = view.hours.filter(
    (row) => (!day || dayOf(row) === day) && (!night || isNight(row)),
  );
  const min = Math.min(...rows.map((row) => row.temperatureC));
  const max = Math.max(...rows.map((row) => row.temperatureC));
  const shortDay = new Intl.DateTimeFormat(lang, {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
  const longDay = new Intl.DateTimeFormat(lang, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  const dateLabel = (value: string) =>
    shortDay.format(new Date(value + "T00:00:00+05:30"));
  function jump(id: string) {
    const element = document.getElementById(id);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({
      block: "center",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  function extreme(label: "coldest" | "warmest", value: number) {
    const hour = rows.find((row) => row.temperatureC === value);
    if (!hour) return null;
    const time = date(hour.time, lang, true) + " IST";
    return (
      <button
        type="button"
        title={time}
        onClick={() => jump("hour-" + hour.time)}
      >
        <span>
          {t(label)}
          <ArrowDownRight size={14} />
        </span>
        <b>{value}°C</b>
        <span className="sr-only">{time}</span>
      </button>
    );
  }
  return (
    <>
      <section className="cover weatherCover">
        <div>
          <div className="kicker">
            <span>
              <CalendarDays size={17} />
              {rows.length} {t("hours")} · IST
            </span>
          </div>
          <h1>{t("hourly")}</h1>
          {rows.length > 0 && (
            <p className="dateSpan">
              {date(rows[0].time, lang, true)} –{" "}
              {date(rows[rows.length - 1].time, lang, true)}
            </p>
          )}
        </div>
        {rows.length > 0 && (
          <div className="extremes" aria-live="polite">
            {extreme("coldest", min)}
            {extreme("warmest", max)}
          </div>
        )}
      </section>
      {view.notice.status === "current" && (
        <div className="weatherNote">
          <a href={href("advisories")}>
            {t("warning")} <ArrowRight size={16} />
          </a>
        </div>
      )}
      {view.scenario === "saved" && <p className="weatherNote">{t("stale")}</p>}
      {!view.hours.length ? (
        <section className="panel empty subpanel">
          <p>{t("noData")}</p>
          <a className="link" href={href("advisories")}>
            {t("advisories")}
            <ArrowRight size={17} />
          </a>
        </section>
      ) : (
        <section className="panel weatherTable subpanel">
          <div className="filterBar">
            <div className="period" role="group" aria-label={t("dateFilter")}>
              {["", ...days].map((d) => (
                <button
                  type="button"
                  key={d}
                  id={!d ? "all-hours" : undefined}
                  aria-pressed={d === day}
                  onClick={() => setDay(d)}
                >
                  {d ? dateLabel(d) : t("allHours")}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="nightOnly"
              aria-pressed={night}
              onClick={() => setNight(!night)}
            >
              <MoonStar size={17} />
              {t("nightOnly")}
              <i aria-hidden />
            </button>
            <button
              type="button"
              className="csv"
              disabled={!rows.length}
              onClick={() => exportHours(rows, view)}
            >
              <Download size={17} />
              {t("exportCSV")}
            </button>
          </div>
          {night && <p className="nightTime">18:00 – 06:00 IST</p>}
          {rows.length ? (
            <table>
              <caption className="sr-only">
                {place(view.selection ?? original, lang)} · {t("hourly")} ·{" "}
                {demo ? t("demo") : t("source")}
              </caption>
              <thead>
                <tr>
                  {columns.map(([Icon, name, unit]) => (
                    <th scope="col" key={name}>
                      <span>
                        <Icon size={17} />
                        {t(name)} <small>{unit}</small>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              {days.map((d) => {
                const group = rows.filter((row) => dayOf(row) === d);
                if (!group.length) return null;
                return (
                  <tbody key={d}>
                    <tr>
                      <th className="dayTitle" scope="rowgroup" colSpan={5}>
                        {longDay.format(new Date(group[0].time))}
                      </th>
                    </tr>
                    {group.map((row) => {
                      const Icon = isNight(row) ? Moon : Sun;
                      const ratio =
                        max === min
                          ? 0.5
                          : (row.temperatureC - min) / (max - min);
                      return (
                        <tr
                          key={row.time}
                          className="hourRow"
                          id={"hour-" + row.time}
                          tabIndex={-1}
                        >
                          <th scope="row">
                            <span>
                              <Icon
                                aria-hidden
                                size={17}
                                className={
                                  isNight(row) ? "moonIcon" : "sunIcon"
                                }
                              />
                              <time dateTime={row.time}>
                                {date(row.time, lang)}
                              </time>
                            </span>
                          </th>
                          <td>
                            <span>
                              <b>{row.temperatureC}°</b>
                              <i className="tempBar" aria-hidden>
                                <i
                                  style={{
                                    width: 12 + ratio * 88 + "%",
                                    backgroundColor:
                                      "hsl(" +
                                      (207 - ratio * 173) +
                                      " 44% 52%)",
                                  }}
                                />
                              </i>
                            </span>
                          </td>
                          <td>{row.humidityPct}%</td>
                          <td>{row.windKmh}</td>
                          <td>{row.cloudPct}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
          ) : (
            <p className="noHours" role="status">
              {t("noLow")}
            </p>
          )}
          {rows.length > 8 && (
            <button
              className="backToFilters inlineLink"
              onClick={() => jump("all-hours")}
            >
              <ArrowUp size={17} />
              {t("backToFilters")}
            </button>
          )}
        </section>
      )}
    </>
  );
}
