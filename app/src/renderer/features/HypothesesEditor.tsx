// Stated hypotheses H1..Hn (ModelSpec hypotheses, docs/08). Tested by bootstrapping; the engine
// decides "supported" (p < alpha and the hypothesised sign). The UI only edits the list.
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { HypothesisSpec } from "../../shared/rpc-types";
import { IconX } from "../components/Icons";
import { hypothesesFromModel, interactionTerm, mediationRoutes } from "../lib/model";
import { useStore } from "../store";

type Direction = NonNullable<HypothesisSpec["direction"]>;
const DIRECTIONS: Direction[] = ["positive", "negative", "none"];

function relation(
  h: HypothesisSpec,
  moderations: ReturnType<typeof useStore.getState>["moderations"],
): string {
  if (h.type === "moderation") {
    const m = moderations.find((x) => x.id === h.moderation);
    return m ? `${interactionTerm(m)} -> ${m.path[1]}` : (h.moderation ?? "");
  }
  return (h.path ?? []).join(" -> ");
}

export function HypothesesEditor() {
  const { t } = useTranslation();
  const paths = useStore((s) => s.paths);
  const moderations = useStore((s) => s.moderations);
  const hypotheses = useStore((s) => s.hypotheses);
  const setHypotheses = useStore((s) => s.setHypotheses);
  const routes = useMemo(() => mediationRoutes(paths), [paths]);
  const unused = routes.filter(
    (r) => !hypotheses.some((h) => h.type === "indirect" && (h.path ?? []).join("|") === r.join("|")),
  );
  const [route, setRoute] = useState("");
  const chosen = unused.find((r) => r.join("|") === route) ?? unused[0];

  const nextId = () => {
    const taken = new Set(hypotheses.map((h) => h.id));
    let n = hypotheses.length + 1;
    while (taken.has(`H${n}`)) n += 1;
    return `H${n}`;
  };
  const update = (id: string, change: Partial<HypothesisSpec>) =>
    void setHypotheses(hypotheses.map((h) => (h.id === id ? { ...h, ...change } : h)));

  return (
    <div className="hypotheses">
      <h3>{t("hypotheses.title")}</h3>
      {hypotheses.length === 0 ? (
        <>
          <p className="quiet">{t("hypotheses.empty")}</p>
          <button
            disabled={paths.length === 0}
            onClick={() => void setHypotheses(hypothesesFromModel(paths, moderations))}
          >
            {t("hypotheses.from_model")}
          </button>
        </>
      ) : (
        <ul className="hypothesis-list">
          {hypotheses.map((h) => (
            <li key={h.id}>
              <strong>{h.id}</strong>
              <span className="hyp-relation" title={t(`hypotheses.type.${h.type}`)}>
                {relation(h, moderations)}
              </span>
              <select
                value={h.direction ?? "positive"}
                aria-label={t("hypotheses.direction")}
                onChange={(e) => update(h.id, { direction: e.target.value as Direction })}
              >
                {DIRECTIONS.map((d) => (
                  <option key={d} value={d}>
                    {t(`hypotheses.dir.${d}`)}
                  </option>
                ))}
              </select>
              <button
                className="bare"
                aria-label={t("hypotheses.remove")}
                onClick={() => void setHypotheses(hypotheses.filter((x) => x.id !== h.id))}
              >
                <IconX />
              </button>
            </li>
          ))}
        </ul>
      )}
      {hypotheses.length > 0 && chosen && (
        <div className="hypothesis-add">
          <select
            value={chosen.join("|")}
            aria-label={t("hypotheses.route")}
            onChange={(e) => setRoute(e.target.value)}
          >
            {unused.map((r) => (
              <option key={r.join("|")} value={r.join("|")}>
                {r.join(" -> ")}
              </option>
            ))}
          </select>
          <button
            onClick={() =>
              void setHypotheses([
                ...hypotheses,
                { id: nextId(), type: "indirect", path: chosen, direction: "positive" },
              ])
            }
          >
            {t("hypotheses.add_indirect")}
          </button>
        </div>
      )}
      <p className="quiet">{t("hypotheses.hint")}</p>
    </div>
  );
}
