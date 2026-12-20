import { place, type Selection } from "../services/regions";
import { Button } from "./ui/Button";
import { useState, useEffect, useRef } from "react";
import { type Lang, labels } from "../text";
export function Subscribe({
  lang,
  selection,
}: {
  lang: Lang;
  selection: Selection;
}) {
  const [status, set] = useState<"send" | "loading" | "confirm" | "failure">(
    "send",
  );
  const ctrl = useRef(new AbortController());
  useEffect(() => {
    const c = ctrl.current;
    return () => c.abort();
  }, []);
  const t = labels(lang);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (status === "loading") return;
        const email = String(new FormData(e.currentTarget).get("email")).trim();
        set("loading");
        try {
          await (
            await import("../services/api")
          ).subscribe(email, lang, ctrl.current.signal, selection);
          set("confirm");
        } catch {
          set("failure");
        }
      }}
    >
      <h2 id="emailTitle">{t("email")}</h2>
      <strong>{place(selection, lang)}</strong>
      {status === "confirm" ? (
        <p role="status">{t("confirm")}</p>
      ) : (
        <>
          <p>{t("help")}</p>
          <label>
            {t("email")}
            <input
              type="email"
              name="email"
              required
              autoComplete="email"
              maxLength={254}
            />
          </label>
          {status === "failure" && <p role="alert">{t("failure")}</p>}
          <Button
            type="submit"
            disabled={status === "loading"}
            className="alerts"
          >
            {t(status === "loading" ? "loading" : "send")}
          </Button>
        </>
      )}
    </form>
  );
}
