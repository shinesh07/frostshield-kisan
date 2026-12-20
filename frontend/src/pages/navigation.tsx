import { BookOpen, CloudSun, House, ShieldCheck } from "lucide-react";
import { labels, type Lang } from "../text";
import { paths, readSelection, type Page, type Href } from "../services/links";
const icons = {
  overview: House,
  forecast: CloudSun,
  advisories: ShieldCheck,
  guide: BookOpen,
};
const pages = Object.keys(paths) as Page[];
const path = location.pathname.replace(/(?:\/index\.html|\/)?$/, "/");
export const page = pages.find((id) => paths[id] === path) ?? "overview";
export const initial = readSelection(new URLSearchParams(location.search));

export function Navigation({ lang, href }: { lang: Lang; href: Href }) {
  const t = labels(lang);
  return (
    <nav className="siteNav" aria-label={t("mainMenu")}>
      {pages.map((id) => {
        const Icon = icons[id];
        return (
          <a
            key={id}
            href={href(id)}
            aria-current={page === id ? "page" : undefined}
          >
            <Icon aria-hidden size={20} />
            {t(id)}
          </a>
        );
      })}
    </nav>
  );
}
