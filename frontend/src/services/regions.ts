import catalog from "../../../content/coverage.json";
import { languages, type Lang } from "../text";

export const districts: Record<string, { name: string[]; state: string }> =
  catalog.districts;
export const states: Record<string, string[]> = catalog.states;
export const crops: Record<string, string[]> = catalog.crops;
export const forState = (state: string) =>
  Object.keys(districts).filter((k) => districts[k].state === state);
export const point = (district: string) =>
  districts[district].name[0] + ", " + states[districts[district].state][0];
export type Selection = { district: string; crop: string };
export function place({ district, crop }: Selection, lang: Lang) {
  const i = languages.indexOf(lang);
  return districts[district].name[i] + " · " + crops[crop][i];
}
export const original = { district: "ludhiana", crop: "potato" };
export function savedSelection(): Selection {
  try {
    const { district, crop } = JSON.parse(
      localStorage.getItem("frostshield-selection") || "null",
    );
    if (
      typeof district === "string" &&
      typeof crop === "string" &&
      Object.hasOwn(districts, district) &&
      Object.hasOwn(crops, crop)
    )
      return { district, crop };
  } catch {
    /* Storage is optional. */
  }
  return original;
}
