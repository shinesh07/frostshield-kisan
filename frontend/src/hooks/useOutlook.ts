import { useEffect, useState } from "react";
import type { Lang } from "../text";
import type { View } from "../services/outlook";
export function useOutlook(language: Lang, enabled: boolean) {
  const [view, set] = useState<View | null>(null);
  const [failed, fail] = useState(false);
  const [revision, retry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    let timer: number | undefined;
    fail(false);
    set(null);
    import("../services/api")
      .then((a) => a.outlook(language, ctrl.signal))
      .then((data) => {
        if (ctrl.signal.aborted) return;
        set(data);
        timer = window.setTimeout(
          () => retry((n) => n + 1),
          Math.max(1000, data.refresh! - Date.now()),
        );
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail(true);
      });
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [language, enabled, revision]);
  return {
    view: view?.refresh && view.refresh > Date.now() ? view : null,
    failed,
    reload: () => retry((n) => n + 1),
  };
}
