import type { Selection } from "./regions";
import { labels, type Lang } from "../text";
import transcripts from "../transcripts.json";
export const scenarios = [
  "watch",
  "warning",
  "upgrade",
  "normal",
  "saved",
  "unavailable",
] as const;
export type Scenario = (typeof scenarios)[number];
export type Hour = {
  time: string;
  temperatureC: number;
  humidityPct: number;
  windKmh: number;
  cloudPct: number;
};
export type Bulletin = {
  status: string;
  issuedAt?: string | null;
  validFrom?: string | null;
  source?: string | null;
  text?: string | null;
  validUntil?: string | null;
  issuer?: string | null;
};
export type View = {
  selection?: Selection;
  language?: Lang;
  hours: Hour[];
  stamp?: string;
  scenario: Scenario;
  end?: string;
  notice: Bulletin;
  disease: Bulletin;
  voice?: string;
  script?: string;
  cardId?: string;
  expires?: string;
  refresh?: number;
};
export const liveBuild = import.meta.env.VITE_MODE === "live";
export const demo =
  !liveBuild || new URLSearchParams(location.search).get("mode") === "demo";
export const bulletin =
  "https://mausam.imd.gov.in/responsive/agromet_adv_ser_district_current_lo.php";
export const demoTime = Date.parse("2026-12-18T21:00:00+05:30");
export function sample(scenario: Scenario, lang: Lang): View {
  const base = demoTime;
  const t = labels(lang);
  const outage = scenario === "warning" || scenario === "unavailable";
  const time = (n: number) => new Date(base + n * 3600000).toISOString();
  const degrees = [
    4, 3, 2, 1, 1, 2, 2, 3, 4, 6, 8, 10, 12, 13, 14, 15, 15, 14, 12, 10, 8, 7,
    6, 5,
  ];
  const hours = Array.from(
    { length: outage ? 0 : scenario === "saved" ? 44 : 48 },
    (_, i) => {
      const temperatureC =
        degrees[i % 24] + (i >= 24 ? 2 : 0) + (scenario === "normal" ? 5 : 0);
      return {
        time: time(i + 1),
        temperatureC,
        humidityPct: i < 4 ? 70 : 86 - 2 * temperatureC,
        windKmh: i < 4 ? 4 : 3 + (i % 6),
        cloudPct: i < 4 ? 20 : 10 + ((i * 7) % 32),
      };
    },
  );
  const warning = ["warning", "upgrade"].includes(scenario);
  const notice = warning
    ? { status: "current", validUntil: time(4), issuer: t("testIssuer") }
    : { status: "unverified" };
  return {
    scenario,
    stamp: outage ? undefined : time(scenario === "saved" ? -4 : 0),
    hours,
    notice,
    disease: { status: "unverified" },
    end: warning || scenario === "watch" ? time(4) : undefined,
    voice: scenario === "watch" ? "/audio/" + lang + ".mp3" : undefined,
    script:
      scenario === "watch"
        ? transcripts[lang]
        : [
            t("banner"),
            t("ludhiana"),
            t("potato"),
            t(scenario),
            warning ? t("testWarning") : t("noFrost"),
            warning ? t("testIssuer") + " · 19/12/2026 01:00 IST." : "",
            outage ? t("noData") : scenario === "saved" ? t("stale") : "",
            t("noBlight"),
          ]
            .filter(Boolean)
            .join(" "),
  };
}
