import {
  ArrowRight,
  ArrowUpRight,
  BookOpenText,
  Clock3,
  Leaf,
  ShieldCheck,
  Snowflake,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { labels, type Lang } from "../text";
import { bulletin, demo, type View, type Bulletin } from "../services/outlook";
import { date } from "../services/night";
import type { Href } from "../services/links";

export function Notices({
  view,
  lang,
  detailed = false,
}: {
  view: View;
  lang: Lang;
  detailed?: boolean;
}) {
  const t = labels(lang);
  function item(info: Bulletin, Icon: LucideIcon, disease: boolean) {
    const current = info.status === "current";
    const expired = info.status === "expired";
    const times = [
      ["issued", info.issuedAt],
      ["validFrom", info.validFrom],
      ["expires", info.validUntil],
    ] as const;
    return (
      <article className={current ? "current" : ""}>
        <i className={disease ? "leaf" : ""}>
          <Icon size={20} />
        </i>
        <div className="noticeBody">
          <div className="noticeName">
            <strong>{t(disease ? "blight" : "frost")}</strong>
            {detailed && (
              <span>
                {t(
                  current
                    ? demo
                      ? "demo"
                      : "active"
                    : expired
                      ? "expired"
                      : "unverified",
                )}
              </span>
            )}
          </div>
          <p>
            {current
              ? info.text || t(demo ? "testWarning" : "warning")
              : expired
                ? t("expired")
                : t(disease ? "noBlight" : "noFrost")}
          </p>
          {detailed && (current || expired) ? (
            <dl>
              {info.issuer && (
                <div>
                  <dt>{t("issuer")}</dt>
                  <dd>{info.issuer}</dd>
                </div>
              )}
              {times.map(
                ([label, value]) =>
                  value && (
                    <div key={label}>
                      <dt>{t(label)}</dt>
                      <dd>
                        <time dateTime={value}>
                          {date(value, lang, true)} IST
                        </time>
                      </dd>
                    </div>
                  ),
              )}
            </dl>
          ) : (
            current &&
            info.validUntil && (
              <small>
                {info.issuer} · {t("expires")}{" "}
                {date(info.validUntil, lang, true)} IST
              </small>
            )
          )}
          {info.source?.startsWith("https://mausam.imd.gov.in/") && (
            <a href={info.source} target="_blank" rel="noreferrer">
              {t("noticeSource")} <ArrowUpRight size={14} />
            </a>
          )}
        </div>
      </article>
    );
  }
  return (
    <section
      className={detailed ? "panel sources fullNotices" : "panel sources"}
    >
      <h2>
        <ShieldCheck />
        {t("checks")}
      </h2>
      {item(view.notice, Snowflake, false)}
      {(!view.selection || view.selection.crop === "potato") &&
        item(view.disease, Leaf, true)}
      {!detailed && (
        <a className="link" target="_blank" href={bulletin} rel="noreferrer">
          {t("bulletin")}
          <ArrowUpRight size={17} />
        </a>
      )}
    </section>
  );
}

export function Advisories({
  view,
  lang,
  href,
  children,
}: {
  view: View;
  lang: Lang;
  href: Href;
  children: ReactNode;
}) {
  const t = labels(lang);
  const message = {
    watch: "possible",
    normal: "noFrost",
    warning: "testWarning",
    upgrade: "testWarning",
    unavailable: "noData",
    saved: "stale",
  } as const;
  return (
    <>
      <section className="cover advisoryCover">
        <div>
          <div className="kicker">
            <span>
              <Clock3 size={17} />
              {t(view.scenario)}
            </span>
            {view.end && (
              <time dateTime={view.end}>
                {t("expires")} {date(view.end, lang, true)} IST
              </time>
            )}
          </div>
          <h1>{t("statusTitle")}</h1>
          <p>{demo ? t(message[view.scenario]) : view.script}</p>
          <div className="actions">{children}</div>
        </div>
      </section>
      <div className="grid">
        <Notices view={view} lang={lang} detailed />
        <aside className="panel verifyCard">
          <h2>
            <BookOpenText />
            {t("guide")}
          </h2>
          <p>{t("checkNotice")}</p>
          <a className="inlineLink" href={href("guide") + "#watch"}>
            {t("qWatch")}
            <ArrowRight size={16} />
          </a>
          <a className="link" href={bulletin} target="_blank" rel="noreferrer">
            {t("bulletin")}
            <ArrowUpRight size={17} />
          </a>
        </aside>
      </div>
    </>
  );
}
