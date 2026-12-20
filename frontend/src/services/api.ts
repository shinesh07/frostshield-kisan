import { point, type Selection } from "./regions";
import Ajv from "ajv/dist/2020";
import formats from "ajv-formats";
import cardSchema from "../../../contracts/schemas/card.json";
import audioSchema from "../../../contracts/schemas/audio.json";
import forecastSchema from "../../../contracts/schemas/forecast.json";
import type { Lang } from "../text";
import type { View, Hour, Bulletin } from "./outlook";

const origin = import.meta.env.VITE_API_BASE_URL;
const base =
  origin === "/" ? window.location.origin : origin?.replace(/\/$/, "");
const validator = formats(new Ajv({ strict: false }));
validator.addSchema(audioSchema, "audio.json");
validator.addSchema(forecastSchema, "forecast.json");
const validCard = validator.compile(cardSchema);
const validAudio = validator.getSchema("audio.json")!;
type Audio = { status: string; url: string | null; expiresAt: string | null };
type Card = {
  mode: string;
  coverage: string;
  district: string;
  crop: string;
  language: Lang;
  cardId: string;
  displayText: string;
  forecast: {
    status: string;
    point: string | null;
    hours: Hour[];
    fetchedAt: string | null;
  };
  audio: Audio;
  officialWarning: Bulletin;
  lateBlightAdvisory: Bulletin;
  watch: { validFrom: string; validUntil: string } | null;
};

async function request(path: string, signal: AbortSignal, body?: object) {
  if (
    !base ||
    !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:|\/|$))/.test(base)
  )
    throw Error("API not configured");
  const response = await fetch(base + "/api/" + path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!response.ok) throw Error("API request failed");
  return response.json();
}
export async function subscribe(
  email: string,
  language: Lang,
  signal: AbortSignal,
  selection: Selection,
) {
  const receipt = await request("subscribe", signal, {
    email,
    language,
    ...selection,
  });
  if (receipt.status !== "confirmation_requested")
    throw Error("Confirmation failed");
}
export async function outlook(
  lang: Lang,
  signal: AbortSignal,
  selection: Selection,
): Promise<View> {
  const raw = await request(
    "advisory?" +
      new URLSearchParams({
        ...selection,
        language: lang,
      }),
    signal,
  );
  if (!validCard(raw)) throw Error("Invalid card");
  const card = raw as Card;
  if (
    card.mode !== "live" ||
    card.district !== selection.district ||
    card.crop !== selection.crop ||
    card.language !== lang ||
    card.coverage !== "supported"
  )
    throw Error("Mismatched card");
  const {
    forecast,
    officialWarning: notice,
    lateBlightAdvisory: disease,
    watch,
  } = card;
  const now = Date.now();
  const expires = [now + 15 * 60 * 1000];
  if (
    forecast.status !== "unavailable" &&
    (forecast.point !== point(selection.district) ||
      Date.parse(forecast.fetchedAt!) > now ||
      forecast.hours.some(
        (h, i) =>
          Date.parse(h.time) !==
          Date.parse(forecast.hours[0].time) + i * 3600000,
      ))
  )
    throw Error("Mismatched weather");
  for (const item of [notice, disease]) {
    if (item.status === "current") {
      if (
        !item.issuedAt ||
        Date.parse(item.issuedAt) > now ||
        !item.validFrom ||
        Date.parse(item.validFrom) > now ||
        !item.validUntil ||
        Date.parse(item.validUntil) <= now
      )
        throw Error("Outside validity");
      expires.push(Date.parse(item.validUntil));
    }
  }
  if (watch) {
    if (
      Date.parse(watch.validFrom) >= Date.parse(watch.validUntil) ||
      Date.parse(watch.validUntil) <= now
    )
      throw Error("Expired watch");
    expires.push(Date.parse(watch.validUntil));
  }
  if (forecast.hours.length) expires.push(Date.parse(forecast.hours[0].time));
  if (forecast.status === "fresh")
    expires.push(Date.parse(forecast.fetchedAt!) + 15 * 60 * 1000);
  if (Math.min(...expires) <= now) throw Error("Stale card");
  const warning = notice.status === "current";
  const audio = card.audio;
  const voice =
    audio.status === "ready" && Date.parse(audio.expiresAt!) > now
      ? audio.url!
      : undefined;
  return {
    selection,
    language: lang,
    scenario: warning
      ? watch
        ? "upgrade"
        : "warning"
      : watch
        ? "watch"
        : forecast.status === "saved"
          ? "saved"
          : forecast.status === "unavailable"
            ? "unavailable"
            : "normal",
    notice,
    disease,
    hours: forecast.hours,
    stamp: forecast.fetchedAt ?? undefined,
    end: warning ? notice.validUntil! : watch?.validUntil,
    script: card.displayText,
    voice,
    expires: audio.expiresAt ?? undefined,
    cardId: card.cardId,
    refresh: Math.min(...expires),
  };
}
export async function renew(
  cardId: string,
  language: Lang,
  signal: AbortSignal,
  selection: Selection,
) {
  const a = await request(
    "audio?" + new URLSearchParams({ cardId, language, ...selection }),
    signal,
  );
  if (!validAudio(a)) throw Error("Invalid audio");
  const audio = a as Audio;
  if (audio.status !== "ready" || Date.parse(audio.expiresAt!) <= Date.now())
    throw Error("Audio unavailable");
  return audio.url!;
}
