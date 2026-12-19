import { useEffect, useState } from "react";
import { Clock3, MoonStar, RotateCcw } from "lucide-react";
import { date } from "../services/night";
import { type Hour } from "../services/outlook";
import { labels, type Lang } from "../text";
import { BlurFade } from "./ui/BlurFade";

// Illustrative light bands only. Forecast values never depend on the artwork.
export function light(time: string) {
  const hour = new Date(Date.parse(time) + 5.5 * 3600000).getUTCHours();
  if (hour >= 8 && hour < 17) return "day";
  if (hour >= 6 && hour < 19) return "dawn";
  return "night";
}

export function Landscape({ hour }: { hour?: Hour }) {
  const target = hour ? light(hour.time) : "night";
  const compact = matchMedia("(max-width: 760px)").matches;
  const image = `/landscape/${target}${compact ? "-sm" : ""}.webp`;
  const [[shown, previous], change] = useState<[string, string?]>([image]);
  useEffect(() => {
    if (shown === image) return;
    const incoming = new Image();
    incoming.onload = () => change([image, shown]);
    incoming.src = image;
    return () => {
      incoming.onload = null;
    };
  }, [image, shown]);

  return (
    <div className="landscape" data-light={target} aria-hidden="true">
      {previous && <img src={previous} alt="" key={previous} />}
      <img
        src={shown}
        alt=""
        key={shown}
        className={previous ? "arriving" : ""}
        fetchPriority="high"
      />
    </div>
  );
}

export function Reading({
  low,
  hour,
  lang,
  reset,
}: {
  low?: Hour;
  hour?: Hour;
  lang: Lang;
  reset: () => void;
}) {
  const t = labels(lang);
  if (!hour)
    return (
      <div className="low no-low">
        <MoonStar size={20} />
        {t("noLow")}
      </div>
    );
  const atLow = hour.time === low?.time;
  const Icon = atLow ? MoonStar : Clock3;
  return (
    <div className="low">
      <BlurFade key={hour.time}>
        <strong>
          {hour.temperatureC}
          <span>°C</span>
        </strong>
        <div>
          <span>
            <Icon size={16} />
            {t(atLow ? "lowLabel" : "forecast")}
          </span>
          <time dateTime={hour.time}>{date(hour.time, lang, true)} IST</time>
        </div>
      </BlurFade>
      {low && !atLow && (
        <button
          type="button"
          title={t("backToLow")}
          aria-label={t("backToLow")}
          onClick={reset}
        >
          <RotateCcw size={16} />
        </button>
      )}
    </div>
  );
}
