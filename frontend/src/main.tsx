import {
  states,
  districts,
  crops,
  forState,
  original,
} from "./services/regions";
import { date, nightLow } from "./services/night";
import { FieldCard } from "./components/FieldCard";
import { useOutlook } from "./hooks/useOutlook";
import { Subscribe } from "./components/Subscribe";
import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpenText,
  Snowflake,
  MapPin,
  Sprout,
  ChevronDown,
  AudioLines,
  Pause,
  Bell,
  CloudSun,
  Mail,
  X,
  CircleAlert,
  Play,
  FlaskConical,
  Clock3,
  type LucideIcon,
} from "lucide-react";
import { languages, labels, type Lang, type Label } from "./text";
import {
  sample,
  demo,
  liveBuild,
  demoTime,
  bulletin,
  scenarios,
  type View,
  type Scenario,
} from "./services/outlook";
import { Landscape, Reading } from "./components/Landscape";
import { Graph } from "./components/Graph";
import { Button } from "./components/ui/Button";
import "@fontsource-variable/manrope";
import "@fontsource-variable/fraunces/standard.css";
import "@fontsource-variable/dm-sans";
import { Advisories, Notices } from "./pages/Advisories";
import { Guide } from "./pages/Guide";
import { Forecast } from "./pages/Forecast";
import { links, switchMode } from "./services/links";
import { initial, Navigation, page } from "./pages/navigation";
import "./styles/app.css";
import "./styles/pages.css";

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
      {Icon !== ChevronDown && <Icon size={18} />}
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
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const busy = useRef(false);
  function stopSpeech() {
    if (utterance.current) {
      utterance.current = null;
      window.speechSynthesis.cancel();
    }
  }
  function speakOnDevice() {
    if (demo || !view.script || !window.speechSynthesis) return fail(true);
    const voice = window.speechSynthesis
      .getVoices()
      .find((v) => v.lang.split(/[-_]/)[0] === lang.split("-")[0]);
    if (!voice) return fail(true);
    const phrase = new SpeechSynthesisUtterance(view.script);
    phrase.lang = lang;
    phrase.voice = voice;
    utterance.current = phrase;
    phrase.onend = phrase.onerror = (event: SpeechSynthesisEvent) => {
      if (utterance.current !== phrase) return;
      utterance.current = null;
      set(false);
      fail(event.type === "error");
    };
    set(true);
    window.speechSynthesis.speak(phrase);
  }
  const ctrl = useRef(new AbortController());
  const [playing, set] = useState(false),
    [error, fail] = useState(false);
  useEffect(() => {
    if (!demo) window.speechSynthesis?.getVoices();
    const a = ref.current;
    const request = ctrl.current;
    return () => {
      request.abort();
      stopSpeech();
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
          <Button
            className="listen"
            data-playing={playing}
            onClick={async () => {
              const a = ref.current;
              if (!a || busy.current) return;
              if (playing) {
                stopSpeech();
                a.pause();
                set(false);
              } else
                try {
                  busy.current = true;
                  fail(false);
                  if (!demo && import.meta.env.VITE_DEVICE_ONLY === "true")
                    return speakOnDevice();
                  if (
                    view.cardId &&
                    (!view.voice ||
                      Date.parse(view.expires!) <= Date.now() ||
                      error)
                  ) {
                    const fresh = await (
                      await import("./services/api")
                    ).renew(
                      view.cardId,
                      lang,
                      ctrl.current.signal,
                      view.selection ?? original,
                    );
                    if (ctrl.current.signal.aborted) return;
                    a.src = fresh;
                  }
                  await a.play();
                } catch {
                  if (!ctrl.current.signal.aborted) speakOnDevice();
                } finally {
                  busy.current = false;
                }
            }}
          >
            {playing ? (
              <Pause size={16} />
            ) : (
              <Play size={16} fill="currentColor" />
            )}
            {t(playing ? "pause" : "play")}
            <AudioLines size={21} />
          </Button>
        </>
      )}
      {error && <span role="alert">{t("audioFail")}</span>}
      {demo && view.script && (
        <details>
          <summary>
            <BookOpenText size={16} />
            {t("script")}
            <ChevronDown size={14} />
          </summary>
          <p>{view.script}</p>
        </details>
      )}
    </div>
  );
}
function Dashboard({ view, t, lang }: { view: View; t: T; lang: Lang }) {
  const low = nightLow(view.hours, demo ? demoTime : Date.now());
  const lowIndex = low ? view.hours.indexOf(low) : 0;
  // Leave room to see the morning after the low, even on a late forecast.
  const [period, setPeriod] = useState(
    lowIndex < 8 ? 12 : lowIndex < 20 ? 24 : 48,
  );
  const [index, select] = useState(lowIndex);
  const [running, play] = useState(false);
  const hero = useRef<HTMLElement>(null);
  const last = Math.min(view.hours.length, period) - 1;
  useEffect(() => {
    if (!running) return;
    if (index === last) {
      play(false);
      return;
    }
    const timer = window.setTimeout(() => select(index + 1), 1050);
    const stop = () => {
      if (document.hidden) play(false);
    };
    document.addEventListener("visibilitychange", stop);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [running, index, last]);
  function toggle() {
    // On short screens keep both the field and time controls in view.
    if (!running && hero.current && innerHeight > 500) {
      const edge = hero.current.getBoundingClientRect().bottom;
      const offset = Math.min(
        innerHeight - 350,
        Math.max(210, innerHeight * 0.48),
      );
      if (edge < 170 || edge > innerHeight - 295)
        window.scrollBy({
          top: edge - offset,
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        });
    }
    if (index === last) select(0);
    play(!running);
  }
  function pick(i: number) {
    play(false);
    select(i);
  }
  function reset() {
    if (lowIndex >= period) setPeriod(24);
    pick(lowIndex);
  }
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
      <section className="hero" ref={hero} data-scenario={key}>
        <Landscape hour={view.hours[index]} />
        <div className="heroText">
          <div className="kicker">
            <span>
              <Icon size={17} />
              {t("tonight")}
            </span>
            {view.end && (
              <time dateTime={view.end}>
                {(lang === "en-IN" ? t("until") + " " : "") +
                  date(view.end, lang, true) +
                  " IST" +
                  (lang === "en-IN" ? "" : " " + t("until"))}
              </time>
            )}
          </div>
          <h1>{t(key)}</h1>
          <p>{demo ? t(description) : view.script}</p>
          <div className="actions">
            {!readOnly && <Player view={view} t={t} lang={lang} />}
            <FieldCard view={view} lang={lang} />
          </div>
        </div>
        <Reading low={low} hour={view.hours[index]} lang={lang} reset={reset} />
      </section>
      <div className="grid">
        <Graph
          all={view.hours}
          period={period}
          index={index}
          select={pick}
          running={running}
          toggle={toggle}
          choosePeriod={(n) => {
            setPeriod(n);
            pick(0);
          }}
          lang={lang}
        />
        <Notices view={view} lang={lang} />
      </div>
    </>
  );
}
function FieldPicker({
  title,
  value,
  options,
  onSelect,
}: {
  title: string;
  value: string;
  options: Record<string, string>;
  onSelect: (v: string) => void;
}) {
  return (
    <label className="field-choice">
      <span>{title}</span>
      <select
        aria-label={title}
        value={value}
        onChange={(e) => onSelect(e.target.value)}
      >
        {Object.entries(options).map(([slug, label]) => (
          <option key={slug} value={slug}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown size={16} />
    </label>
  );
}
function App() {
  const [lang, change] = useState<Lang>(initial.lang),
    [selection, select] = useState({
      district: initial.district,
      crop: initial.crop,
    }),
    [scenario, choose] = useState<Scenario>(initial.scenario);
  const { district, crop } = selection;
  const state = districts[district].state;
  const index = languages.indexOf(lang);
  useEffect(() => {
    if (!demo)
      try {
        localStorage.setItem(
          "frostshield-selection",
          JSON.stringify(selection),
        );
      } catch {
        /* Private browsing. */
      }
  }, [selection]);
  const dialog = useRef<HTMLDialogElement>(null);
  document.documentElement.lang = lang;
  const t = labels(lang),
    supported =
      !demo || (district === original.district && crop === original.crop);
  const href = links(lang, district, crop, scenario);
  const activePath = href(page);
  useEffect(() => {
    document.title = t(page) + " · FrostShield Kisan";
    if (window.location.pathname + window.location.search !== activePath)
      history.replaceState(
        history.state,
        "",
        activePath + window.location.hash,
      );
  }, [lang, activePath]);
  const remote = useOutlook(lang, !demo && page !== "guide", district, crop);
  const view = supported ? (demo ? sample(scenario, lang) : remote.view) : null;
  const [opened, open] = useState(false);
  return (
    <>
      <a className="skip" href="#content">
        {t("skipTo")}
      </a>
      <header>
        <div className="wrap bar">
          <a className="brand" href={href("overview")}>
            <img src="/shield.svg" width="38" height="41" alt="" />
            FrostShield <b>Kisan</b>
          </a>
          <Navigation lang={lang} href={href} />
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
          {!readOnly &&
            (demo || import.meta.env.VITE_DEVICE_ONLY !== "true") && (
              <Button
                variant="outline"
                className="alerts"
                disabled={!supported || (page !== "guide" && !view)}
                onClick={() => {
                  open(true);
                  dialog.current?.showModal();
                }}
                aria-label={t("email")}
              >
                <Bell size={17} />
                <span>{t("email")}</span>
              </Button>
            )}
        </div>
      </header>
      <main className="wrap" id="content" tabIndex={-1}>
        {page === "guide" ? (
          <Guide lang={lang} href={href} />
        ) : (
          <>
            {!demo ? (
              <div className="field-choices">
                <FieldPicker
                  title={t("stateLabel")}
                  value={state}
                  options={Object.fromEntries(
                    Object.entries(states).map(([k, v]) => [k, v[index]]),
                  )}
                  onSelect={(state) =>
                    select({ district: forState(state)[0], crop })
                  }
                />
                <FieldPicker
                  title={t("location")}
                  value={district}
                  options={Object.fromEntries(
                    forState(state).map((k) => [k, districts[k].name[index]]),
                  )}
                  onSelect={(district) => select({ district, crop })}
                />
                <FieldPicker
                  title={t("crop")}
                  value={crop}
                  options={Object.fromEntries(
                    Object.entries(crops).map(([k, v]) => [k, v[index]]),
                  )}
                  onSelect={(crop) => select({ district, crop })}
                />
                <span className="reach">
                  <MapPin size={16} />
                  {t("reach")}
                </span>
              </div>
            ) : (
              <div className="tools">
                <Select
                  title={t("location")}
                  icon={MapPin}
                  value={district}
                  set={(district) => select({ district, crop })}
                  options={["ludhiana", "agra"]}
                />
                <Select
                  title={t("crop")}
                  icon={Sprout}
                  value={crop}
                  set={(crop) => select({ district, crop })}
                  options={["potato", "wheat"]}
                />
                {demo && (
                  <div className="previewTools">
                    <span className="disclaimer">{t("banner")}</span>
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
                  </div>
                )}
              </div>
            )}
            {liveBuild && (
              <div
                className="banner mode-switch"
                data-mode={demo ? "demo" : "live"}
              >
                <strong>
                  {t(demo ? "demo" : "liveMode")}
                  {readOnly && " · " + t("textOnly")}
                </strong>
                {!demo && <span>{t("pilotLimits")}</span>}
                <a href={switchMode(page, lang)}>
                  {t(demo ? "liveMode" : "trySample")}
                </a>
              </div>
            )}
            {supported ? (
              view ? (
                <>
                  {page === "forecast" ? (
                    <Forecast
                      key={scenario}
                      lang={lang}
                      href={href}
                      view={view}
                    />
                  ) : page === "advisories" ? (
                    <Advisories
                      key={lang + scenario + (view.cardId ?? "")}
                      view={view}
                      lang={lang}
                      href={href}
                    >
                      {!readOnly && <Player view={view} t={t} lang={lang} />}
                      <FieldCard view={view} lang={lang} />
                    </Advisories>
                  ) : (
                    <Dashboard
                      key={lang + scenario + (view.cardId ?? "")}
                      view={view}
                      t={t}
                      lang={lang}
                    />
                  )}
                  <footer>
                    {!demo && (
                      <span className="mobileCoverage">
                        <MapPin size={14} />
                        {t("reach")}
                      </span>
                    )}
                    <span>
                      <Clock3 size={14} />
                      {view.stamp
                        ? t("updated") +
                          " " +
                          date(view.stamp, lang, true) +
                          " IST"
                        : t("unavailable")}
                    </span>
                    <span>
                      {demo ? t("demo") : t("source")} ·{" "}
                      <a
                        href="https://open-meteo.com/"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open-Meteo
                      </a>
                    </span>
                  </footer>
                </>
              ) : (
                <section className="panel empty" role="status">
                  {remote.failed ? (
                    <>
                      <p>{t("failure")}</p>
                      <Button onClick={remote.reload}>{t("retry")}</Button>
                      <a
                        className="link"
                        href={bulletin}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t("bulletin")}
                      </a>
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
                <Button
                  variant="outline"
                  className="alerts"
                  onClick={() => {
                    select(original);
                  }}
                >
                  {t("reset")}
                </Button>
              </section>
            )}
          </>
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
          <Subscribe lang={lang} selection={selection} />
        ) : null}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
