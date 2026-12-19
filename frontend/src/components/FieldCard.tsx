import { useEffect, useRef, useState } from "react";
import { Check, Download, Moon } from "lucide-react";
import { labels, type Lang } from "../text";
import { demo, demoTime, type View } from "../services/outlook";
import { date, nightLow } from "../services/night";
import {
  cacheName,
  copyKey,
  saveFieldCard,
  savedCardFor,
} from "../services/field";

export function FieldCard({ view, lang }: { view: View; lang: Lang }) {
  const t = labels(lang);
  const low = nightLow(view.hours, demo ? demoTime : Date.now());
  const [status, set] = useState<
    "saveCard" | "loading" | "noSave" | "savedCard"
  >("saveCard");
  const [audio, setAudio] = useState(false);
  const ctrl = useRef(new AbortController());
  useEffect(() => {
    const request = ctrl.current;
    savedCardFor(view, request.signal)
      .then((hasAudio) => {
        if (hasAudio !== undefined && !request.signal.aborted) {
          setAudio(hasAudio);
          set("savedCard");
        }
      })
      .catch(() => {
        /* Storage may be blocked. Online use remains available. */
      });
    return () => request.abort();
  }, []);
  async function save() {
    set("loading");
    try {
      setAudio(await saveFieldCard(view, lang, ctrl.current.signal));
      set("savedCard");
    } catch {
      set("noSave");
    }
  }
  async function remove() {
    const cache = await caches.open(cacheName);
    await cache.delete(copyKey);
    set("saveCard");
  }
  return (
    <div className="field">
      <div className="low">
        <Moon size={22} aria-hidden="true" />
        <div>
          {low ? (
            <>
              <span>{t("lowest")}</span>
              <strong>
                {low.temperatureC}°C · {date(low.time, lang, true)} IST
              </strong>
            </>
          ) : (
            t("noLow")
          )}
        </div>
      </div>
      <div className="save" role="status">
        {status === "savedCard" ? (
          <>
            <span>
              {t("savedHelp")} {audio ? t("demoAudio") : t("textOnly")}
            </span>
            <a href={copyKey}>
              <Check size={17} />
              {t("savedCard")}
            </a>
            <button onClick={remove}>{t("remove")}</button>
          </>
        ) : (
          <>
            {status === "noSave" && <span>{t("noSave")}</span>}
            <button onClick={save} disabled={status === "loading"}>
              <Download size={17} />
              {t(status === "loading" ? "loading" : "saveCard")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
