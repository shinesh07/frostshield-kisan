import { date } from "./services/night";
import { FieldCard } from "./components/FieldCard";
import { useOutlook } from "./hooks/useOutlook";
import { Subscribe } from "./components/Subscribe";
import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Shield,
  Snowflake,
  MapPin,
  Sprout,
  ChevronDown,
  ArrowUpRight,
  AudioLines,
  Pause,
  Bell,
  CloudSun,
  Leaf,
  Mail,
  X,
  Wind,
  Cloud,
  Droplets,
  CircleAlert,
  Play,
  FlaskConical,
  Clock3,
  Info,
  type LucideIcon,
} from "lucide-react";
import { languages, labels, type Lang, type Label } from "./text";
import {
  sample,
  demo,
  bulletin,
  scenarios,
  type View,
  type Scenario,
  type Bulletin,
} from "./services/outlook";
import { Night } from "./components/Night";
import "@fontsource-variable/manrope";
import "@fontsource-variable/dm-sans";
import "./styles/app.css";

const readOnly = !demo && import.meta.env.VITE_READ_ONLY === "true";
type T = ReturnType<typeof labels>;
function Select({
  icon: Icon,
  title,
  value,
  options,
  set,
}: {
  icon: LucideIcon;
  title: string;
  value: string;
  options: Label[];
  set: (s: string) => void;
}) {
  return (
    <label className="picker">
      <Icon size={18} />
      <select
        aria-label={title}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {options.map((x) => (
          <option key={x} value={x}>
            {labels(document.documentElement.lang as Lang)(x)}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </label>
  );
}
function Player({ view, t, lang }: { view: View; t: T; lang: Lang }) {
  const ref = useRef<HTMLAudioElement>(null);
  const ctrl = useRef(new AbortController());
  const [playing, set] = useState(false),
    [error, fail] = useState(false);
  useEffect(() => {
    const a = ref.current;
    const request = ctrl.current;
    return () => {
      request.abort();
      a?.pause();
      a?.removeAttribute("src");
      a?.load();
    };
  }, []);
  return (
    <div className="player">
      {(view.voice || view.cardId) && (
        <>
          <audio
            ref={ref}
            preload="none"
            src={view.voice}
            onPlay={() => set(true)}
            onPause={() => set(false)}
            onError={() => fail(true)}
          />
          <button
            className="listen"
            onClick={async () => {
              const a = ref.current;
              if (!a) return;
              if (playing) a.pause();
              else
                try {
                  fail(false);
                  if (
                    view.cardId &&
                    (!view.voice ||
                      Date.parse(view.expires!) <= Date.now() ||
                      error)
                  ) {
                    const fresh = await (
                      await import("./services/api")
                    ).renew(view.cardId, lang, ctrl.current.signal);
                    if (ctrl.current.signal.aborted) return;
                    a.src = fresh;
                  }
                  await a.play();
                } catch {
                  fail(true);
                }
            }}
          >
            {playing ? (
              <Pause size={16} />
            ) : (
              <Play size={16} fill="currentColor" />
            )}
            {t(playing ? "pause" : "play")}
            <AudioLines size={20} />
          </button>
        </>
      )}
      {error && <span role="alert">{t("audioFail")}</span>}
      {demo && view.script && (
        <details>
          <summary>{t("script")}</summary>
          <p>{view.script}</p>
        </details>
      )}
    </div>
  );
}
function Graph({ view, t, lang }: { view: View; t: T; lang: Lang }) {
  const [period, setPeriod] = useState(12),
    [index, setIndex] = useState(0);
  const hours = view.hours.slice(0, period),
    current = hours[index] ?? hours[0];
  const temps = hours.map((h) => h.temperatureC);
  const min = Math.min(...temps),
    max = Math.max(...temps);
  const points = hours.map((h, i) => [
    24 + (552 * i) / Math.max(1, hours.length - 1),
    110 - (73 * (h.temperatureC - min)) / Math.max(1, max - min),
  ]);
  const line = points.map(([x, y]) => x + "," + y).join(" ");
  const focus = index < hours.length ? index : 0;
  return (
    <section className="panel chart">
      <div className="top">
        <h2>{t("temp")}</h2>
        {view.hours.length > 0 && (
          <div className="period">
            {[
              ...new Set(
                [12, 24, 48].map((n) => Math.min(n, view.hours.length)),
              ),
            ].map((n) => (
              <button
                key={n}
                aria-pressed={Math.min(period, view.hours.length) === n}
                onClick={() => {
                  setIndex(0);
                  setPeriod(n);
                }}
              >
                {Math.min(n, view.hours.length)}h
              </button>
            ))}
          </div>
        )}
      </div>
      {current ? (
        <>
          <div className="graph">
            <svg viewBox="0 0 600 150" aria-hidden="true">
              <defs>
                <linearGradient id="green" x2="0" y2="1">
                  <stop stopColor="#46b79a" stopOpacity=".31" />
                  <stop offset="1" stopColor="#46b79a" stopOpacity=".02" />
                </linearGradient>
              </defs>
              {[42, 82, 122].map((y) => (
                <path
                  key={y}
                  d={"M24 " + y + "h552"}
                  stroke="#dae5e4"
                  strokeDasharray="4 5"
                />
              ))}
              <polygon
                points={"24,128 " + line + " " + points.at(-1)![0] + ",128"}
                fill="url(#green)"
              />
              <polyline
                points={line}
                stroke="#168268"
                strokeWidth="3"
                fill="none"
                strokeLinejoin="round"
              />
              {points.map(([x, y], i) => {
                const show =
                  i % Math.ceil(hours.length / 6) === 0 || i === focus;
                return (
                  <g key={i}>
                    {show && (
                      <>
                        <circle
                          cx={x}
                          cy={y}
                          r={i === focus ? 6 : 4}
                          fill={i === focus ? "#11745d" : "white"}
                          stroke="#168268"
                          strokeWidth="2"
                        />
                        {(i === focus ||
                          Math.abs(focus - i) > hours.length / 18) && (
                          <text x={x} y={y - 13} textAnchor="middle">
                            {temps[i]}°
                          </text>
                        )}
                      </>
                    )}
                    {i % Math.ceil(hours.length / 6) === 0 && (
                      <text x={x} y={146} className="tick" textAnchor="middle">
                        {date(hours[i].time, lang)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
            <input
              aria-label={t("temp")}
              aria-valuetext={
                date(current.time, lang, true) +
                " " +
                current.temperatureC +
                "°C"
              }
              type="range"
              min="0"
              max={hours.length - 1}
              value={focus}
              onChange={(e) => setIndex(+e.target.value)}
            />
          </div>
          <div className="timestamp" aria-live="polite">
            {date(current.time, lang, true)} IST · {current.temperatureC}°C
          </div>
          <div className="metrics">
            {(
              [
                [Droplets, "humidity", current.humidityPct + "%"],
                [Wind, "wind", current.windKmh + " km/h"],
                [Cloud, "cloud", current.cloudPct + "%"],
              ] as [LucideIcon, Label, string][]
            ).map(([Icon, k, v]) => (
              <div key={k}>
                <Icon size={20} />
                <span>{t(k)}</span>
                <b>{v}</b>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p>{t("noData")}</p>
      )}
    </section>
  );
}
function Sources({ view, t, lang }: { view: View; t: T; lang: Lang }) {
  function item(info: Bulletin, disease: boolean) {
    const Icon = disease ? Leaf : Snowflake;
    const current = info.status === "current";
    return (
      <article>
        <i>
          <Icon size={20} />
        </i>
        <div>
          <strong>{t(disease ? "blight" : "frost")}</strong>
          <p>
            {current
              ? info.text || t("testWarning")
              : info.status === "expired"
                ? t("expired")
                : t(disease ? "noBlight" : "noFrost")}
          </p>
          {current && info.validUntil && (
            <small>
              {info.issuer} {date(info.validUntil, lang, true)} IST
            </small>
          )}
          {info.source?.startsWith("https://mausam.imd.gov.in/") && (
            <a href={info.source} target="_blank" rel="noreferrer">
              IMD <ArrowUpRight size={14} />
            </a>
          )}
        </div>
      </article>
    );
  }
  return (
    <section className="panel sources">
      <h2>{t("checks")}</h2>
      {item(view.notice, false)}
      {item(view.disease, true)}
      <a className="link" target="_blank" href={bulletin} rel="noreferrer">
        {t("bulletin")}
        <ArrowUpRight size={17} />
      </a>
    </section>
  );
}
function Dashboard({ view, t, lang }: { view: View; t: T; lang: Lang }) {
  const key = view.scenario,
    warning = key === "warning" || key === "upgrade";
  const Icon = warning
    ? CircleAlert
    : key === "watch"
      ? Snowflake
      : key === "saved"
        ? Clock3
        : CloudSun;
  const description: Label = warning
    ? "testWarning"
    : key === "watch"
      ? "possible"
      : key === "saved"
        ? "stale"
        : key === "unavailable"
          ? "noData"
          : "noFrost";
  return (
    <>
      <section className="hero">
        <Night />
        <div className="heroText">
          <div className="kicker">
            <Icon size={16} />
            {key === "saved"
              ? t("saved")
              : key === "unavailable"
                ? t("unavailable")
                : t("tonight")}
            {view.end &&
              " · " +
                (lang === "en-IN" ? "Until " : "") +
                date(view.end, lang, true) +
                " IST" +
                (lang === "en-IN" ? "" : " " + t("until"))}
          </div>
          <h1>{t(key)}</h1>
          <p>{demo ? t(description) : view.script}</p>
          {!readOnly && <Player view={view} t={t} lang={lang} />}
        </div>
      </section>
      <FieldCard view={view} lang={lang} />
      <div className="grid">
        <Graph view={view} lang={lang} t={t} />
        <Sources view={view} lang={lang} t={t} />
      </div>
      <footer>
        <span>
          <Clock3 size={14} />
          {view.stamp
            ? t("updated") + " " + date(view.stamp, lang, true) + " IST"
            : t("unavailable")}
        </span>
        <span>
          {demo ? t("demo") : t("source")} ·{" "}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Open-Meteo
          </a>
        </span>
      </footer>
    </>
  );
}
function App() {
  const [lang, change] = useState<Lang>("en-IN"),
    [district, location] = useState("ludhiana"),
    [crop, plant] = useState("potato"),
    [scenario, choose] = useState<Scenario>("watch");
  const dialog = useRef<HTMLDialogElement>(null);
  document.documentElement.lang = lang;
  const t = labels(lang),
    supported = district === "ludhiana" && crop === "potato";
  const remote = useOutlook(lang, !demo && supported);
  const view = supported ? (demo ? sample(scenario, lang) : remote.view) : null;
  const [opened, open] = useState(false);
  return (
    <>
      <header>
        <div className="wrap bar">
          <div className="brand">
            <span>
              <Shield />
              <Snowflake />
            </span>
            FrostShield<b>Kisan</b>
          </div>
          <div className="language">
            {languages.map((l, i) => (
              <button
                key={l}
                lang={l}
                aria-pressed={lang === l}
                onClick={() => change(l)}
              >
                {["English", "हिन्दी", "తెలుగు"][i]}
              </button>
            ))}
          </div>
          {!readOnly && (
            <button
              className="alerts"
              disabled={!supported || !view}
              onClick={() => {
                open(true);
                dialog.current?.showModal();
              }}
              aria-label={t("email")}
            >
              <Bell size={17} />
              <span>{t("email")}</span>
            </button>
          )}
        </div>
      </header>
      <main className="wrap">
        <div className="tools">
          <Select
            title={t("location")}
            icon={MapPin}
            value={district}
            set={location}
            options={["ludhiana", "agra"]}
          />
          <Select
            title={t("crop")}
            icon={Sprout}
            value={crop}
            set={plant}
            options={["potato", "wheat"]}
          />
          {demo && (
            <div className="simulation">
              <span>
                <FlaskConical size={15} />
                {t("demo")}
              </span>
              <Select
                title={t("scenario")}
                icon={ChevronDown}
                value={scenario}
                set={(x) => choose(x as Scenario)}
                options={[...scenarios]}
              />
            </div>
          )}
        </div>
        {readOnly && (
          <div className="banner">
            <Info size={14} />
            {t("textOnly")} · {t("source")} · Open-Meteo
          </div>
        )}
        {demo && (
          <div className="banner">
            <Info size={14} />
            {t("banner")}
          </div>
        )}
        {supported ? (
          view ? (
            <Dashboard
              key={lang + scenario + (view.cardId ?? "")}
              view={view}
              t={t}
              lang={lang}
            />
          ) : (
            <section className="panel empty" role="status">
              {remote.failed ? (
                <>
                  <p>{t("failure")}</p>
                  <button className="alerts" onClick={remote.reload}>
                    {t("retry")}
                  </button>
                </>
              ) : (
                t("loading")
              )}
            </section>
          )
        ) : (
          <section className="panel empty">
            <Sprout />
            <h1>{t("unsupported")}</h1>
            <p>{t("only")}</p>
            <button
              className="alerts"
              onClick={() => {
                location("ludhiana");
                plant("potato");
              }}
            >
              {t("reset")}
            </button>
          </section>
        )}
      </main>
      <dialog
        onClose={() => open(false)}
        ref={dialog}
        aria-labelledby="emailTitle"
      >
        <div className="top">
          <Mail />
          <button
            aria-label={t("close")}
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        {demo ? (
          <>
            <h2 id="emailTitle">{t("preview")}</h2>
            <p>{t("previewHelp")}</p>
            <article>{view?.script}</article>
          </>
        ) : opened ? (
          <Subscribe lang={lang} />
        ) : null}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
