// "Hitung": choose one analysis, see only its settings, then calculate (docs/19, audit U3).
// The defaults are SmartPLS 4's and every setting is sent explicitly (CLAUDE.md principle 3).
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { JobKind } from "../../shared/rpc-types";
import { AppDialog } from "../components/AppDialog";
import { IconPlay } from "../components/Icons";
import { useCurrentResults } from "../hooks";
import { KIND_NAME } from "../lib/kinds";
import { variantModel } from "../lib/model";
import {
  type CbForm,
  canChooseOrdered,
  cbSettings,
  effectiveMissing,
  isOrdered,
  lisrelLikelihood,
  missingOptions,
  partialChoices,
  sentStdLv,
} from "../lib/runSettings";
import { useStore } from "../store";
import { ANALYSES, type Field, blocker } from "./run/analyses";
import { type Groups, GroupPicker } from "./run/GroupPicker";
import { blockingIssue } from "../lib/validity";

const DEFAULTS = {
  weighting: "path" as "path" | "factor",
  maxIter: 3000,
  stop: 1e-7,
  missing: "mean_replacement" as "mean_replacement" | "casewise",
  nboot: 5000,
  tails: 2 as 1 | 2,
  alpha: 0.05,
  ci: "percentile" as "percentile" | "bca",
  seed: 1234,
  folds: 10,
  reps: 10,
  cbEstimator: "ML" as CbForm["estimator"],
  cbMissing: "fiml" as CbForm["missing"],
  cbMimic: "lavaan" as CbForm["mimic"],
  cbInformation: "default" as CbForm["information"],
  cbOrdered: false,
  cbPartial: [] as string[],
  cbStdLv: false,
  cbLisrel: false,
  cbBootCiType: "perc" as "perc" | "bca.simple",
  cbBootstrapCi: false,
  cbBollen: false,
  cbNboot: 2000,
};
type Settings = typeof DEFAULTS;

const ALPHAS = [0.01, 0.05, 0.1];
const STOPS = [1e-5, 1e-6, 1e-7];
const GROUP_ORDER = ["main", "more", "cb"] as const;

const DESCRIPTION: Record<string, string> = {
  "pls.run": "run.pls_desc",
  "pls.bootstrap": "run.bootstrap_desc",
  "pls.predict": "run.predict_desc",
  "pls.plsc": "run.plsc_desc",
  "pls.plsc_bootstrap": "run.plsc_bootstrap_desc",
  "pls.mga": "run.mga_desc",
  "pls.redundancy": "run.redundancy_desc",
  "pls.cvpat": "run.cvpat_desc",
  "cb.run": "run.cb_desc",
  "cb.invariance": "run.cb_invariance_desc",
  "cb.compare": "run.cb_compare_desc",
};

/** The built-in settings with the team profile's on top (the engine validated them). */
function teamDefaults(saved: Record<string, number | string> | undefined): Settings {
  const { cb_nboot: cbNboot, max_iter: maxIter, ...rest } = saved ?? {};
  return {
    ...DEFAULTS,
    ...(rest as Partial<Settings>),
    ...(typeof cbNboot === "number" ? { cbNboot } : {}),
    ...(typeof maxIter === "number" ? { maxIter } : {}),
  };
}

const within = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

/** `prominent`: filled on the screens where calculating is the next step, outlined elsewhere. */
export function RunMenu({
  prominent = true,
  open: controlledOpen,
  onOpenChange,
}: {
  prominent?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const dataset = useStore((s) => s.dataset);
  const constructs = useStore((s) => s.constructs);
  const moderations = useStore((s) => s.moderations);
  const validation = useStore((s) => s.validation);
  const variants = useStore((s) => s.variants);
  const activeVariant = useStore((s) => s.activeVariant);
  const busy = useStore((s) => s.job !== null);
  const engineReady = useStore((s) => s.engine === "ready");
  const hasResults = useStore((s) => s.results.length > 0);
  const run = useStore((s) => s.run);
  const current = useCurrentResults();

  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const [kind, setKind] = useState<JobKind>("pls.run");
  const team = useStore((s) => s.profile?.profile.defaults);
  const columnRoles = useStore((s) => s.columnRoles);
  // Until something is changed here, the dialog follows the team profile, and a saved profile
  // replaces what was changed under the previous one.
  const [edit, setEdited] = useState<{ team: typeof team; value: Settings } | null>(null);
  const v = edit && edit.team === team ? edit.value : teamDefaults(team);
  const [groups, setGroups] = useState<Groups>({ variable: "", levels: [] });
  const [redConstruct, setRedConstruct] = useState("");
  const [redItem, setRedItem] = useState("");
  const [otherVariant, setOtherVariant] = useState("");
  const change = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setEdited((now) => ({
      team,
      value: { ...(now && now.team === team ? now.value : teamDefaults(team)), [key]: value },
    }));

  const context = {
    hasData: dataset !== null,
    busy,
    engineReady,
    constructs,
    moderations,
    valid: validation?.valid === true,
    cbValid: (validation?.cb_valid ?? validation?.valid) === true,
    variantCount: variants.length,
  };
  const fields = ANALYSES.find((a) => a.kind === kind)?.fields ?? [];
  const has = (field: Field) => fields.includes(field);
  const formative = constructs.filter((c) => c.mode === "formative" && !c.higher_order);
  const redTarget = formative.find((c) => c.id === redConstruct);
  const others = variants.filter((x) => x.id !== activeVariant);
  const other = others.find((x) => x.id === otherVariant);
  const columns = new Set(dataset?.columns.map((c) => c.name));
  // Invariance needs two or more groups; the MGA test also works on every pair.
  const groupsReady = groups.levels.length >= 2 && columns.has(groups.variable);

  const cbForm: CbForm = {
    estimator: v.cbEstimator,
    missing: v.cbMissing,
    mimic: v.cbMimic,
    information: v.cbInformation,
    stdLv: v.cbStdLv,
    lisrel: v.cbLisrel,
    ordered: v.cbOrdered,
    bootstrapCi: v.cbBootstrapCi,
    bollen: v.cbBollen,
    bootCiType: v.cbBootCiType,
    nboot: v.cbNboot,
    seed: v.seed,
  };
  const ordinal = isOrdered(cbForm);
  const freeable = partialChoices(constructs, sentStdLv(cbForm), ordinal);
  const wishart = lisrelLikelihood(cbForm);
  const freed = v.cbPartial.filter((entry) => freeable.includes(entry));
  const items = constructs.flatMap((c) => c.indicators);
  const suggestOrdinal =
    !ordinal && items.length > 0 && items.every((name) => columnRoles[name]?.kind === "ordinal");

  const blockKey = blocker(kind, context);
  const issue = blockingIssue(validation, kind.startsWith("cb."));
  const blockText = blockKey
    ? blockKey === "run.need_model" && issue
      ? t(`errors.${issue.code}`, { defaultValue: issue.message })
      : t(blockKey)
    : null;

  let incomplete: string | null = null;
  if (has("groups") && !groupsReady) incomplete = "run.need_groups";
  else if (has("redundancy") && (!redTarget || !columns.has(redItem))) incomplete = "run.need_pair";
  else if (has("compareModel") && !other) incomplete = "run.need_other_model";
  else if (has("bootstrap") && !within(v.nboot, 100, 50000)) incomplete = "run.bad_nboot";
  else if (has("cbBootstrap") && (v.cbBootstrapCi || v.cbBollen) && !within(v.cbNboot, 100, 50000))
    incomplete = "run.bad_nboot";
  else if (has("predict") && (!within(v.folds, 2, 100) || !within(v.reps, 1, 100)))
    incomplete = "run.bad_folds";
  else if (
    (has("seed") || (has("cbBootstrap") && (v.cbBootstrapCi || v.cbBollen))) &&
    !within(v.seed, 0, 2000000000)
  )
    incomplete = "run.bad_seed";
  else if (has("algorithm") && !within(v.maxIter, 1, 100000)) incomplete = "run.bad_iterations";

  function settings(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    if (has("algorithm"))
      Object.assign(out, { weighting: v.weighting, max_iter: v.maxIter, stop: v.stop, missing: v.missing });
    if (has("bootstrap")) Object.assign(out, { nboot: v.nboot, tails: v.tails, alpha: v.alpha });
    if (has("ci")) out.ci = v.ci;
    if (has("seed")) out.seed = v.seed;
    if (has("predict")) Object.assign(out, { folds: v.folds, reps: v.reps });
    if (has("groups")) out.groups = groups;
    if (has("redundancy") && redTarget)
      out.pairs = [{ construct: redTarget.id, indicators: redTarget.indicators, global_item: redItem }];
    if (has("compareModel") && other) out.model2 = variantModel(other);
    if (has("cb")) {
      Object.assign(out, cbSettings(cbForm, has("cbBootstrap")));
      if (has("partial")) out.group_partial = freed;
    }
    return out;
  }

  function start() {
    if (blockKey || incomplete) return;
    setOpen(false);
    void run(kind, settings());
  }

  const outdated = hasResults && current.length === 0;

  return (
    <>
      <button
        className={prominent ? "primary btn-icon" : "btn-icon"}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <IconPlay />
        <span>{t(outdated ? "run.title_again" : "run.title")}</span>
      </button>
      <AppDialog
        open={open}
        onClose={() => setOpen(false)}
        wide
        title={t("run.dialog_title")}
        actions={
          <>
            <p className="run-reason" role="status">
              {blockText ?? (incomplete ? t(incomplete) : "")}
            </p>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              {t("project.cancel")}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={blockKey !== null || incomplete !== null}
              onClick={start}
            >
              {t("run.start", { kind: KIND_NAME[kind] })}
            </button>
          </>
        }
      >
        {open && (
          <div className="run-dialog">
            <div className="run-list">
              {GROUP_ORDER.map((group) => (
                <fieldset key={group}>
                  <legend>{t(`run.group_${group}`)}</legend>
                  {ANALYSES.filter((a) => a.group === group).map((a) => (
                    <label key={a.kind} className={a.kind === kind ? "run-option on" : "run-option"}>
                      <input
                        type="radio"
                        name="analysis"
                        checked={a.kind === kind}
                        onChange={() => setKind(a.kind)}
                      />
                      <span>{KIND_NAME[a.kind]}</span>
                      {blocker(a.kind, context) && <span className="quiet">{t("run.not_ready")}</span>}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>

            <div className="run-settings">
              <h3>{KIND_NAME[kind]}</h3>
              <p className="quiet">{t(DESCRIPTION[kind] ?? "")}</p>

              {has("groups") && <GroupPicker value={groups} onChange={setGroups} />}

              {has("redundancy") && (
                <fieldset className="setting-set">
                  <legend>{t("run.redundancy_heading")}</legend>
                  <label className="setting">
                    <span>{t("run.formative_construct")}</span>
                    <select value={redConstruct} onChange={(e) => setRedConstruct(e.target.value)}>
                      <option value="">{t("run.choose_construct")}</option>
                      {formative.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="setting">
                    <span>{t("run.global_item")}</span>
                    <select value={redItem} onChange={(e) => setRedItem(e.target.value)}>
                      <option value="">{t("run.choose_column")}</option>
                      {(dataset?.columns ?? [])
                        .filter((c) => c.type === "numeric" && !redTarget?.indicators.includes(c.name))
                        .map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </fieldset>
              )}

              {has("compareModel") && (
                <fieldset className="setting-set">
                  <legend>{t("run.compare_heading")}</legend>
                  <label className="setting">
                    <span>{t("run.other_model")}</span>
                    <select value={otherVariant} onChange={(e) => setOtherVariant(e.target.value)}>
                      <option value="">{t("run.choose_model")}</option>
                      {others.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </fieldset>
              )}

              {has("bootstrap") && (
                <fieldset className="setting-set">
                  <legend>{t("run.bootstrap_heading")}</legend>
                  <label className="setting">
                    <span>{t("run.subsamples")}</span>
                    <input
                      type="number"
                      min={100}
                      max={50000}
                      step={500}
                      value={v.nboot}
                      onChange={(e) => change("nboot", Number(e.target.value))}
                    />
                  </label>
                  <label className="setting">
                    <span>{t("run.tails")}</span>
                    <select value={v.tails} onChange={(e) => change("tails", e.target.value === "1" ? 1 : 2)}>
                      <option value={2}>{t("run.two_tailed")}</option>
                      <option value={1}>{t("run.one_tailed")}</option>
                    </select>
                  </label>
                  {v.tails === 1 && <p className="quiet">{t("run.one_tailed_hint")}</p>}
                  <label className="setting">
                    <span>{t("run.alpha")}</span>
                    <select value={v.alpha} onChange={(e) => change("alpha", Number(e.target.value))}>
                      {ALPHAS.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </label>
                  {has("ci") && (
                    <label className="setting" title={t("run.ci_bca_hint")}>
                      <span>{t("run.ci")}</span>
                      <select
                        value={v.ci}
                        onChange={(e) => change("ci", e.target.value === "bca" ? "bca" : "percentile")}
                      >
                        <option value="percentile">Percentile</option>
                        <option value="bca">BCa ({t("run.ci_bca_slower")})</option>
                      </select>
                    </label>
                  )}
                </fieldset>
              )}

              {has("predict") && (
                <fieldset className="setting-set">
                  <legend>{t("run.predict_heading")}</legend>
                  <label className="setting">
                    <span>{t("run.folds")}</span>
                    <input
                      type="number"
                      min={2}
                      value={v.folds}
                      onChange={(e) => change("folds", Number(e.target.value))}
                    />
                  </label>
                  {kind === "pls.predict" && (
                    <label className="setting">
                      <span>{t("run.reps")}</span>
                      <input
                        type="number"
                        min={1}
                        value={v.reps}
                        onChange={(e) => change("reps", Number(e.target.value))}
                      />
                    </label>
                  )}
                </fieldset>
              )}

              {has("cb") && (
                <fieldset className="setting-set">
                  <legend>{t("run.cb_heading")}</legend>
                  <label className="setting">
                    <span>{t("run.cb_estimator")}</span>
                    <select
                      value={v.cbEstimator}
                      onChange={(e) => change("cbEstimator", e.target.value as Settings["cbEstimator"])}
                    >
                      <option value="ML">ML</option>
                      <option value="MLR">MLR (robust)</option>
                      <option value="MLM">MLM (Satorra-Bentler)</option>
                      <option value="GLS">GLS</option>
                      <option value="ULS">ULS</option>
                      <option value="WLS">WLS</option>
                      <option value="DWLS">DWLS</option>
                      <option value="WLSMV">WLSMV (ordinal)</option>
                    </select>
                  </label>
                  {canChooseOrdered(v.cbEstimator) && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={v.cbOrdered}
                        onChange={(e) => change("cbOrdered", e.target.checked)}
                      />
                      <span>{t("run.cb_ordered")}</span>
                    </label>
                  )}
                  {suggestOrdinal && <p className="quiet">{t("run.cb_ordinal_hint")}</p>}
                  {kind === "cb.run" && moderations.length > 0 && (
                    <p className="quiet">{t("run.cb_interaction_hint")}</p>
                  )}
                  <label className="setting">
                    <span>{t("run.missing")}</span>
                    <select
                      disabled={wishart}
                      value={wishart ? "listwise" : effectiveMissing(v.cbEstimator, v.cbMissing)}
                      onChange={(e) => change("cbMissing", e.target.value as Settings["cbMissing"])}
                    >
                      {missingOptions(v.cbEstimator).map((option) => (
                        <option key={option} value={option}>
                          {t(`run.missing_${option}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="setting">
                    <span>{t("run.cb_mimic")}</span>
                    <select
                      value={v.cbMimic}
                      onChange={(e) => change("cbMimic", e.target.value as Settings["cbMimic"])}
                    >
                      <option value="lavaan">lavaan</option>
                      <option value="Mplus">Mplus</option>
                      <option value="EQS">EQS</option>
                    </select>
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={v.cbLisrel}
                      onChange={(e) => change("cbLisrel", e.target.checked)}
                    />
                    <span>{t("run.cb_lisrel")}</span>
                  </label>
                  {v.cbLisrel && <p className="quiet">{t("run.cb_lisrel_hint")}</p>}
                  <label className="check">
                    <input
                      type="checkbox"
                      disabled={v.cbLisrel}
                      checked={sentStdLv(cbForm)}
                      onChange={(e) => change("cbStdLv", e.target.checked)}
                    />
                    <span>{t("run.cb_std_lv")}</span>
                  </label>
                  <label className="setting">
                    <span>{t("run.cb_information")}</span>
                    <select
                      value={v.cbInformation}
                      onChange={(e) => change("cbInformation", e.target.value as Settings["cbInformation"])}
                    >
                      {(["default", "expected", "observed"] as const).map((option) => (
                        <option key={option} value={option}>
                          {t(`run.information_${option}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {has("partial") && freeable.length > 0 && (
                    <details className="setting-more">
                      <summary>{t("run.partial_heading", { count: freed.length })}</summary>
                      <p className="quiet">{t("run.partial_hint")}</p>
                      <ul className="level-list" aria-label={t("run.partial_list")}>
                        {freeable.map((entry) => (
                          <li key={entry}>
                            <label className="check">
                              <input
                                type="checkbox"
                                checked={freed.includes(entry)}
                                onChange={(e) =>
                                  change(
                                    "cbPartial",
                                    e.target.checked ? [...freed, entry] : freed.filter((x) => x !== entry),
                                  )
                                }
                              />
                              <span>
                                {entry.endsWith(" ~ 1")
                                  ? t("run.partial_intercept", { item: entry.slice(0, -4) })
                                  : t("run.partial_loading", {
                                      construct: entry.split(" =~ ")[0],
                                      item: entry.split(" =~ ")[1],
                                    })}
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {has("cbBootstrap") && v.cbEstimator === "ML" && (
                    <>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={v.cbBootstrapCi}
                          onChange={(e) => change("cbBootstrapCi", e.target.checked)}
                        />
                        <span>{t("run.cb_bootstrap_ci")}</span>
                      </label>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={v.cbBollen}
                          onChange={(e) => change("cbBollen", e.target.checked)}
                        />
                        <span>{t("run.cb_bollen")}</span>
                      </label>
                      {(v.cbBootstrapCi || v.cbBollen) && (
                        <>
                          {v.cbBootstrapCi && (
                            <label className="setting">
                              <span>{t("run.ci_method")}</span>
                              <select
                                value={v.cbBootCiType}
                                onChange={(e) =>
                                  change("cbBootCiType", e.target.value as Settings["cbBootCiType"])
                                }
                              >
                                <option value="perc">{t("run.ci_percentile")}</option>
                                <option value="bca.simple">{t("run.ci_bca")}</option>
                              </select>
                            </label>
                          )}
                          <label className="setting">
                            <span>{t("run.subsamples")}</span>
                            <input
                              type="number"
                              min={100}
                              step={500}
                              value={v.cbNboot}
                              onChange={(e) => change("cbNboot", Number(e.target.value))}
                            />
                          </label>
                          <label className="setting">
                            <span>{t("run.seed")}</span>
                            <input
                              type="number"
                              value={v.seed}
                              onChange={(e) => change("seed", Number(e.target.value))}
                            />
                          </label>
                        </>
                      )}
                    </>
                  )}
                </fieldset>
              )}

              {has("seed") && (
                <label className="setting" title={t("run.seed_hint")}>
                  <span>{t("run.seed")}</span>
                  <input
                    type="number"
                    value={v.seed}
                    onChange={(e) => change("seed", Number(e.target.value))}
                  />
                </label>
              )}

              {has("algorithm") && (
                <details className="setting-more">
                  <summary>{t("run.algorithm_heading")}</summary>
                  <label className="setting">
                    <span>{t("run.missing")}</span>
                    <select
                      value={v.missing}
                      onChange={(e) => change("missing", e.target.value as Settings["missing"])}
                    >
                      <option value="mean_replacement">{t("run.missing_mean")}</option>
                      <option value="casewise">{t("run.missing_casewise")}</option>
                    </select>
                  </label>
                  <label className="setting">
                    <span>{t("run.weighting")}</span>
                    <select
                      value={v.weighting}
                      onChange={(e) => change("weighting", e.target.value === "factor" ? "factor" : "path")}
                    >
                      <option value="path">Path</option>
                      <option value="factor">Factor</option>
                    </select>
                  </label>
                  <label className="setting">
                    <span>{t("run.max_iter")}</span>
                    <input
                      type="number"
                      min={1}
                      value={v.maxIter}
                      onChange={(e) => change("maxIter", Number(e.target.value))}
                    />
                  </label>
                  <label className="setting">
                    <span>{t("run.stop")}</span>
                    <select value={v.stop} onChange={(e) => change("stop", Number(e.target.value))}>
                      {STOPS.map((stop) => (
                        <option key={stop} value={stop}>
                          {stop.toExponential()}
                        </option>
                      ))}
                    </select>
                  </label>
                </details>
              )}

              <button type="button" className="link-button" onClick={() => setEdited(null)}>
                {t("run.reset_defaults")}
              </button>
            </div>
          </div>
        )}
      </AppDialog>
    </>
  );
}
