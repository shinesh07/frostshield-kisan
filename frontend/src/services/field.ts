import { original, place } from "./regions";
import { labels, languages, type Lang } from "../text";
import { date, nightLow } from "./night";
import { demo, demoTime, sample, type View } from "./outlook";
import template from "./field.html?raw";
import { links } from "./links";

export const cacheName = "frostshield-field-v1";
export const copyKey = "/saved-card";

export async function savedCardFor(view: View, signal: AbortSignal) {
  if (!("caches" in window) || !(await caches.has(cacheName))) return;
  const cache = await caches.open(cacheName);
  const copy = await cache.match(copyKey);
  if (!copy || signal.aborted) return;
  const h = copy.headers;
  // Browsing sample alerts must not erase a saved live field. An explicit
  // save still replaces the single copy, and its own expiry remains in force.
  if (demo && h.get("X-Field-Mode") === "live") return;
  const sameCard = h.get("X-Field-ID") === (view.cardId || view.scenario);
  // Live data changes invalidate an older snapshot, even before its timer.
  if (
    h.get("X-Field-Mode") !== (demo ? "demo" : "live") ||
    (!demo && (!sameCard || Number(h.get("X-Field-Expiry")) <= Date.now()))
  ) {
    await cache.delete(copyKey);
    return;
  }
  if (sameCard) return h.get("X-Field-Audio") === "true";
}

async function inlineAsset(path: string, type: string, signal: AbortSignal) {
  const response = await fetch(path, { signal });
  const blob = await response.blob();
  if (!response.ok || blob.type !== type || !blob.size)
    throw Error("Missing offline asset");
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// Only copy display fields. Never persist a live playback URL, token or inbox.
export async function saveFieldCard(
  view: View,
  lang: Lang,
  signal: AbortSignal,
) {
  const at = Date.now();
  const low = nightLow(view.hours, demo ? demoTime : at);
  const expiry = demo ? null : view.refresh;
  if (!demo && (!expiry || expiry <= at)) throw Error("Expired card");
  const tabs = demo ? languages : [lang];
  // The illustration is optional. A slow media request must not hold up the copy.
  const scene = inlineAsset(
    "/landscape/night-sm.webp",
    "image/webp",
    AbortSignal.any([signal, AbortSignal.timeout(1200)]),
  ).catch(() => null);
  const pages = await Promise.all(
    tabs.map(async (language) => {
      const t = labels(language);
      const card = demo ? sample(view.scenario, language) : view;
      const format = (time: string) => date(time, language, true) + " IST";
      const voice =
        demo && view.scenario === "watch"
          ? await inlineAsset(
              "/audio/" + language + ".mp3",
              "audio/mpeg",
              signal,
            ).catch(() => null)
          : null;
      return {
        lang: language,
        badge: demo ? t("banner") : t("savedWarning"),
        savedLabel: t("offline"),
        offline: t("disconnected"),
        place: card.selection
          ? place(card.selection, language)
          : t("ludhiana") + " · " + t("potato"),
        title: t(card.scenario),
        low: low
          ? t("lowest") + " · " + low.temperatureC + "°C · " + format(low.time)
          : t("noLow"),
        text: card.script,
        source: card.stamp
          ? "Open-Meteo · " + t("updated") + " " + format(card.stamp)
          : t("unavailable"),
        notices: [card.notice, card.disease]
          .filter((b) => b.status === "current")
          .map(
            (b) => b.issuer + " · " + t("until") + " " + format(b.validUntil!),
          ),
        saved: t("savedAt") + " " + format(new Date(at).toISOString()),
        deadline: expiry
          ? t("recheck") + " " + format(new Date(expiry).toISOString())
          : "",
        expired: t("expiredCopy"),
        refresh: t("refresh"),
        refreshUrl: links(
          language,
          (card.selection ?? original).district,
          (card.selection ?? original).crop,
          view.scenario,
        )("overview"),
        remove: t("remove"),
        removed: t("removed"),
        play: t("play"),
        voice,
      };
    }),
  );
  const payload = JSON.stringify({
    lang,
    pages,
    scene: await scene,
    at,
    expiry,
    cacheName,
    copyKey,
  }).replaceAll("<", "\\u003c");
  const html = template.replace("FIELD_DATA", () => payload);
  signal.throwIfAborted();
  await navigator.serviceWorker.register("/field-worker.js");
  await navigator.serviceWorker.ready;
  const cache = await caches.open(cacheName);
  signal.throwIfAborted();
  if (expiry && expiry <= Date.now()) throw Error("Expired while saving");
  const hasAudio = pages.every((p) => p.voice);
  await cache.put(
    copyKey,
    new Response(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Field-Mode": demo ? "demo" : "live",
        "X-Field-ID": view.cardId || view.scenario,
        "X-Field-At": String(at),
        "X-Field-Expiry": String(expiry),
        "X-Field-Audio": String(hasAudio),
      },
    }),
  );
  return hasAudio;
}
