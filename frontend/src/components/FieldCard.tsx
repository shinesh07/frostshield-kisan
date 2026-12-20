import { useEffect, useRef, useState } from "react";
import { Check, Download, Trash2, LoaderCircle } from "lucide-react";
import { labels, type Lang } from "../text";
import { type View } from "../services/outlook";
import { Button } from "./ui/Button";
import {
  cacheName,
  copyKey,
  saveFieldCard,
  savedCardFor,
} from "../services/field";

export function FieldCard({ view, lang }: { view: View; lang: Lang }) {
  const t = labels(lang);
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
    <div className="save" role="status">
      {status === "savedCard" ? (
        <>
          <a href={copyKey} title={t("savedHelp")}>
            <Check size={17} />
            {t("savedCard")}
          </a>
          <button
            type="button"
            aria-label={t("remove")}
            title={t("remove")}
            onClick={remove}
          >
            <Trash2 size={16} />
          </button>
          <small>{audio ? t("demoAudio") : t("textOnly")}</small>
        </>
      ) : (
        <>
          <Button
            variant="outline"
            onClick={save}
            disabled={status === "loading"}
          >
            {status === "loading" ? (
              <LoaderCircle className="motion-safe:animate-spin" size={17} />
            ) : (
              <Download size={17} />
            )}
            {t(status === "loading" ? "loading" : "saveCard")}
          </Button>
          {status === "noSave" && <small>{t("noSave")}</small>}
        </>
      )}
    </div>
  );
}
