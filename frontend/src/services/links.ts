import { languages, type Lang } from "../text";
import { demo, liveBuild, scenarios, type Scenario } from "./outlook";
import { crops, districts, original, savedSelection } from "./regions";

export const paths = {
  overview: "/",
  forecast: "/forecast/",
  advisories: "/advisories/",
  guide: "/guide/",
} as const;
export type Page = keyof typeof paths;
export type Href = (id: Page) => string;

export function readSelection(params: URLSearchParams) {
  const fallback = demo ? original : savedSelection();
  const district = params.get("district");
  const crop = params.get("crop");
  return {
    lang: languages.find((l) => l === params.get("lang")) ?? "en-IN",
    district:
      district &&
      (demo ? district === "agra" : Object.hasOwn(districts, district))
        ? district
        : fallback.district,
    crop:
      crop && (demo ? crop === "wheat" : Object.hasOwn(crops, crop))
        ? crop
        : fallback.crop,
    scenario:
      (demo && scenarios.find((s) => s === params.get("scenario"))) || "watch",
  };
}

function query(lang: Lang, simulated: boolean) {
  const params = new URLSearchParams();
  if (liveBuild && simulated) params.set("mode", "demo");
  if (lang !== "en-IN") params.set("lang", lang);
  return params;
}

// Reopen the previously saved live field after exploring the simulation.
export function switchMode(page: Page, lang: Lang) {
  const params = query(lang, !demo);
  return paths[page] + (params.size ? "?" + params : "");
}

export function links(
  lang: Lang,
  district: string,
  crop: string,
  scenario: Scenario,
): Href {
  const values = query(lang, demo);
  // A copied live link must select the same field even on another device.
  if (!demo || district !== original.district) values.set("district", district);
  if (!demo || crop !== original.crop) values.set("crop", crop);
  if (demo && scenario !== "watch") values.set("scenario", scenario);
  const suffix = values.size ? "?" + values : "";
  return (id) => paths[id] + suffix;
}
