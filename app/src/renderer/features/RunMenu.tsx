// The "Hitung" menu: the three analyses, each with a line saying what it gives you.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { JobKind } from "../../shared/rpc-types";
import { IconChevronDown, IconPlay } from "../components/Icons";
import { useStore } from "../store";

/** `prominent`: filled on the screens where calculating is the next step, outlined elsewhere. */
export function RunMenu({ prominent = true }: { prominent?: boolean }) {
  const { t } = useTranslation();
  const dataset = useStore((s) => s.dataset);
  const constructs = useStore((s) => s.constructs);
  const hasData = dataset !== null;
  const valid = useStore((s) => s.validation?.valid === true);
  const busy = useStore((s) => s.job !== null);
  const issue = useStore((s) => s.validation?.errors[0]);
  const run = useStore((s) => s.run);
  const [open, setOpen] = useState(false);
  const [nboot, setNboot] = useState(5000);
  const [seed, setSeed] = useState(1234);
  const [ci, setCi] = useState<"percentile" | "bca">("percentile");
  const [groupVar, setGroupVar] = useState("");
  const [groupLevels, setGroupLevels] = useState("");
  const [redConstruct, setRedConstruct] = useState("");
  const [redGlobal, setRedGlobal] = useState("");
  const [cbEst, setCbEst] = useState<"ML" | "MLR" | "WLSMV">("ML");
  const [cbBollen, setCbBollen] = useState(false);
  const formativeConstructs = constructs.filter((c) => c.mode === "formative");
  const canRunCb = hasData && constructs.length > 0 && !busy;
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as globalThis.Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const canRun = hasData && valid && !busy;
  const reason = !hasData
    ? t("run.need_data")
    : busy
      ? t("run.busy")
      : !valid
        ? issue
          ? t(`errors.${issue.code}`, { defaultValue: issue.message })
          : t("run.need_model")
        : null;

  function start(kind: JobKind, settings?: Record<string, unknown>) {
    setOpen(false);
    void run(kind, settings);
  }

  return (
    <div className="menu-wrap" ref={wrap}>
      <button
        className={prominent ? "primary btn-icon" : "btn-icon"}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <IconPlay />
        <span>{t("run.title")}</span>
        <IconChevronDown />
      </button>
      {open && (
        <div className="menu" role="menu">
          {reason && <p className="menu-note">{reason}</p>}
          <button role="menuitem" className="menu-item" disabled={!canRun} onClick={() => start("pls.run")}>
            <strong>PLS Algorithm</strong>
            <span>{t("run.pls_desc")}</span>
          </button>
          <div className="menu-group">
            <button
              role="menuitem"
              className="menu-item"
              disabled={!canRun}
              onClick={() => start("pls.bootstrap", { nboot, seed, ci })}
            >
              <strong>Bootstrapping</strong>
              <span>{t("run.bootstrap_desc")}</span>
            </button>
            <div className="menu-fields">
              <label>
                {t("run.subsamples")}
                <input
                  type="number"
                  min={100}
                  step={500}
                  value={nboot}
                  onChange={(e) => setNboot(Number(e.target.value))}
                />
              </label>
              <label>
                {t("run.seed")}
                <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))} />
              </label>
              <label title={t("run.ci_bca_hint")}>
                {t("run.ci")}
                <select value={ci} onChange={(e) => setCi(e.target.value === "bca" ? "bca" : "percentile")}>
                  <option value="percentile">Percentile</option>
                  <option value="bca">BCa ({t("run.ci_bca_slower")})</option>
                </select>
              </label>
            </div>
          </div>
          <button
            role="menuitem"
            className="menu-item"
            disabled={!canRun}
            onClick={() => start("pls.predict", { seed })}
          >
            <strong>PLSpredict</strong>
            <span>{t("run.predict_desc")}</span>
          </button>
          <button role="menuitem" className="menu-item" disabled={!canRun} onClick={() => start("pls.plsc")}>
            <strong>PLSc Algorithm</strong>
            <span>{t("run.plsc_desc")}</span>
          </button>
          <button
            role="menuitem"
            className="menu-item"
            disabled={!canRun}
            onClick={() => start("pls.plsc_bootstrap", { nboot, seed })}
          >
            <strong>PLSc Bootstrapping</strong>
            <span>{t("run.plsc_bootstrap_desc")}</span>
          </button>
          <div className="menu-group">
            <button
              role="menuitem"
              className="menu-item"
              disabled={!canRun}
              onClick={() =>
                start("pls.mga", {
                  nboot,
                  seed,
                  groups: {
                    variable: groupVar.trim(),
                    levels: groupLevels
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  },
                })
              }
            >
              <strong>MGA &amp; MICOM</strong>
              <span>{t("run.mga_desc")}</span>
            </button>
            <div className="menu-fields">
              <label>
                {t("run.group_var")}
                <select value={groupVar} onChange={(e) => setGroupVar(e.target.value)}>
                  <option value="">--</option>
                  {(dataset?.columns ?? []).map((col) => (
                    <option key={col.name} value={col.name}>
                      {col.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("run.group_levels")}
                <input
                  type="text"
                  placeholder={t("run.group_levels_placeholder")}
                  value={groupLevels}
                  onChange={(e) => setGroupLevels(e.target.value)}
                />
              </label>
            </div>
          </div>
          {formativeConstructs.length > 0 && (
            <div className="menu-group">
              <button
                role="menuitem"
                className="menu-item"
                disabled={!hasData || busy || !redConstruct || !redGlobal}
                onClick={() => {
                  const target = formativeConstructs.find((c) => c.id === redConstruct);
                  if (!target || !redGlobal) return;
                  void start("pls.redundancy", {
                    pairs: [
                      {
                        construct: target.id,
                        indicators: target.indicators,
                        global_item: redGlobal,
                      },
                    ],
                  });
                }}
              >
                <strong>Redundancy Analysis</strong>
                <span>{t("run.redundancy_desc")}</span>
              </button>
              <div className="menu-fields">
                <label>
                  {t("run.formative_construct")}
                  <select value={redConstruct} onChange={(e) => setRedConstruct(e.target.value)}>
                    <option value="">--</option>
                    {formativeConstructs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label || c.id}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("run.global_item")}
                  <select value={redGlobal} onChange={(e) => setRedGlobal(e.target.value)}>
                    <option value="">--</option>
                    {(dataset?.columns ?? []).map((col) => (
                      <option key={col.name} value={col.name}>
                        {col.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}
          <div className="menu-group">
            <button
              role="menuitem"
              className="menu-item"
              disabled={!canRunCb}
              onClick={() =>
                start("cb.run", {
                  estimator: cbEst,
                  ordered: cbEst === "WLSMV",
                  bollen_stine: cbBollen,
                  se: cbBollen ? "bootstrap" : cbEst === "MLR" ? "robust" : "standard",
                  bootstrap: nboot,
                  seed,
                })
              }
            >
              <strong>CB-SEM (lavaan)</strong>
              <span>{t("run.cb_desc")}</span>
            </button>
            <div className="menu-fields">
              <label>
                {t("run.cb_estimator")}
                <select value={cbEst} onChange={(e) => setCbEst(e.target.value as "ML" | "MLR" | "WLSMV")}>
                  <option value="ML">ML</option>
                  <option value="MLR">MLR (Robust)</option>
                  <option value="WLSMV">WLSMV (Ordinal)</option>
                </select>
              </label>
              <label>
                <input type="checkbox" checked={cbBollen} onChange={(e) => setCbBollen(e.target.checked)} />{" "}
                Bollen-Stine
              </label>
            </div>
            <button
              role="menuitem"
              className="menu-item"
              disabled={!canRunCb || !groupVar.trim() || !groupLevels.trim()}
              onClick={() =>
                start("cb.invariance", {
                  estimator: cbEst,
                  ordered: cbEst === "WLSMV",
                  groups: {
                    variable: groupVar.trim(),
                    levels: groupLevels
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  },
                })
              }
            >
              <strong>CB Invariance</strong>
              <span>{t("run.cb_invariance_desc")}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
