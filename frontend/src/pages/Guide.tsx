import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  BookOpenText,
  ChevronDown,
  ClipboardCheck,
  MoonStar,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { labels, type Lang } from "../text";
import { bulletin } from "../services/outlook";
import type { Href } from "../services/links";

const chapters = [
  [MoonStar, "qNight", "aNight", "forecast"],
  [ShieldCheck, "qWatch", "aWatch", "advisories"],
  [AudioLines, "qAudio", "aAudio", "overview"],
  [WifiOff, "qOffline", "aOffline", "advisories"],
] as const;
const steps = ["stepArea", "stepTime", "stepIMD", "stepSave"] as const;

export function Guide({ lang, href }: { lang: Lang; href: Href }) {
  const t = labels(lang);
  // Keep only checkbox IDs for the current IST day in this tab.
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const [checked, setChecked] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(
        sessionStorage.getItem("field-checklist") || "null",
      );
      if (saved?.day === today && Array.isArray(saved.steps))
        return steps.filter((step) => saved.steps.includes(step));
    } catch {
      /* Storage may be blocked. */
    }
    return [];
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(
        "field-checklist",
        JSON.stringify({ day: today, steps: checked }),
      );
    } catch {
      /* The checklist still works in memory. */
    }
  }, [checked, today]);
  const watchTopic = window.location.hash === "#watch";
  useEffect(() => {
    if (watchTopic)
      document.getElementById("watch")?.scrollIntoView({ block: "center" });
  }, [watchTopic]);
  return (
    <div className="guidePage">
      <section className="cover guideCover">
        <div>
          <div className="kicker">
            <span>
              <BookOpenText size={18} />
              FrostShield Kisan
            </span>
          </div>
          <h1>{t("guide")}</h1>
          <p>{t("guideIntro")}</p>
        </div>
      </section>
      <div className="grid">
        <section className="panel chapters">
          <h2>{t("guideTopics")}</h2>
          {chapters.map(([Icon, question, answer, target], i) => (
            <details
              key={question}
              id={question === "qWatch" ? "watch" : undefined}
              open={watchTopic ? question === "qWatch" : i === 0}
            >
              <summary>
                <Icon size={20} />
                {t(question)}
                <ChevronDown size={17} />
              </summary>
              <div>
                <p>{t(answer)}</p>
                <a className="inlineLink" href={href(target)}>
                  {t(target)}
                  <ArrowRight size={16} />
                </a>
              </div>
            </details>
          ))}
        </section>
        <aside className="panel listCard">
          <h2>
            <ClipboardCheck />
            {t("checklist")}
          </h2>
          <div className="completion">
            <progress
              aria-label={t("checklist")}
              value={checked.length}
              max={steps.length}
            />
            <span role="status">
              {checked.length} / {steps.length}
            </span>
          </div>
          {steps.map((step) => (
            <label key={step}>
              <input
                type="checkbox"
                checked={checked.includes(step)}
                onChange={(e) =>
                  setChecked(
                    e.target.checked
                      ? [...checked, step]
                      : checked.filter((s) => s !== step),
                  )
                }
              />
              {t(step)}
            </label>
          ))}
          <button
            className="inlineLink"
            onClick={() => setChecked([])}
            disabled={!checked.length}
          >
            <RefreshCw size={15} />
            {t("restart")}
          </button>
          <a className="link" href={bulletin} target="_blank" rel="noreferrer">
            {t("bulletin")}
            <ArrowUpRight size={17} />
          </a>
        </aside>
      </div>
    </div>
  );
}
