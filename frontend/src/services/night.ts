import type { Lang } from "../text";
import type { Hour } from "./outlook";

export const date = (value: string, lang: Lang, withDay = false) =>
  new Intl.DateTimeFormat(lang, {
    timeZone: "Asia/Kolkata",
    ...(withDay ? { day: "numeric", month: "short" } : {}),
    hour: "numeric",
    minute: withDay ? "2-digit" : undefined,
    hour12: true,
  })
    .format(new Date(value))
    .replace("am", "AM")
    .replace("pm", "PM");

// The first minimum among remaining forecast hours in the current or next
// 18:00–06:00 IST window. A display statistic only, never a frost threshold.
export function nightLow(hours: Hour[], reference: number) {
  const hour = 3600000;
  const day = 24 * hour;
  const ist = reference + 5.5 * hour;
  const midnight = Math.floor((ist - 6 * hour) / day) * day;
  const start = midnight + (18 - 5.5) * hour;
  let low: Hour | undefined;
  for (const row of hours) {
    const time = Date.parse(row.time);
    if (time < start || time <= reference || time >= start + 12 * hour)
      continue;
    if (!low || row.temperatureC < low.temperatureC) low = row;
  }
  return low;
}
