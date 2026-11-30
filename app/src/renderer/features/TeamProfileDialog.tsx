// File > Profil tim: thresholds, default settings, seed and update folder (docs/08, W5.2).
// The engine validates and stores it; an empty field follows the built-in value.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ProfileState, TeamProfile } from "../../shared/rpc-types";
import { AppDialog } from "../components/AppDialog";
import { useStore } from "../store";

const THRESHOLD_GROUPS = {
  pls: [
    "loading_min",
    "rel_min",
    "rel_max",
    "ave_min",
    "htmt_strict",
    "htmt_liberal",
    "vif_ideal",
    "vif_max",
    "srmr_max",
  ],
  cb: ["cb_loading_min", "cfi_good", "cfi_acceptable", "rmsea_good", "rmsea_acceptable", "cb_srmr_max"],
} as const;

const NUMBERS = [
  ["nboot", 5000],
  ["seed", 1234],
  ["folds", 10],
  ["reps", 10],
  ["max_iter", 3000],
  ["cb_nboot", 2000],
] as const;

const CHOICES = [
  ["ci", ["percentile", "bca"]],
  ["tails", [2, 1]],
  ["alpha", [0.05, 0.01, 0.1]],
  ["weighting", ["path", "factor"]],
  ["missing", ["mean_replacement", "casewise"]],
  ["stop", [1e-7, 1e-6, 1e-5]],
] as const;

function Editor({ state, onClose }: { state: ProfileState; onClose: () => void }) {
  const { t } = useTranslation();
  const save = useStore((s) => s.saveProfile);
  const importProfile = useStore((s) => s.importProfile);
  const start = state.profile;
  const text = (values: Record<string, number | string>) =>
    Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value)]));
  const [name, setName] = useState(start.name);
  const [limits, setLimits] = useState<Record<string, string>>(() => text(start.thresholds));
  const [defaults, setDefaults] = useState<Record<string, string>>(() => text(start.defaults));
  const [folder, setFolder] = useState(start.update_dir);
  const [timeout, setTimeoutText] = useState(start.job_timeout_minutes?.toString() ?? "");
  const [problem, setProblem] = useState<string | null>(state.error ?? null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Typed text as a number; what is not a number goes as text, so the engine names the field. */
  const number = (value: string): number | string => {
    const parsed = Number(value.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : value;
  };

  function profile(): TeamProfile {
    const filled = (values: Record<string, string>) =>
      Object.entries(values)
        .map(([key, value]) => [key, value.trim()] as const)
        .filter(([, value]) => value !== "")
        .map(([key, value]) => [key, number(value)] as const);
    return {
      format_version: 1,
      name,
      thresholds: Object.fromEntries(filled(limits)) as Record<string, number>,
      defaults: Object.fromEntries(filled(defaults)),
      update_dir: folder,
      job_timeout_minutes: timeout.trim() === "" ? null : (number(timeout.trim()) as number),
    };
  }

  async function store(): Promise<boolean> {
    setBusy(true);
    const reply = await save(profile());
    setBusy(false);
    setProblem(reply.ok ? null : reply.error.message);
    return reply.ok;
  }

  async function exportZip() {
    setDone(null);
    if (!(await store())) return;
    const path = await window.sematrix.saveProfileFile();
    if (!path) return;
    const reply = await window.sematrix.call("profile.export", { path });
    if (reply.ok) setDone(t("profile.exported"));
    else setProblem(reply.error.message);
  }

  async function importZip() {
    const path = await window.sematrix.openProfileFile();
    if (!path) return;
    const reply = await importProfile(path);
    if (reply.ok) onClose();
    else setProblem(reply.error.message);
  }

  async function chooseFolder() {
    const path = await window.sematrix.pickFolder();
    if (path) setFolder(path);
  }

  function reset() {
    setLimits({});
    setDefaults({});
    setTimeoutText("");
  }

  return (
    <AppDialog
      open
      wide
      onClose={onClose}
      title={t("profile.title")}
      actions={
        <>
          <p className="run-reason" role="status">
            {done}
          </p>
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t("project.cancel")}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={() => void store().then((ok) => ok && onClose())}
          >
            {t("profile.save")}
          </button>
        </>
      }
    >
      <p>{t("profile.body")}</p>
      {problem && (
        <p className="problem" role="alert">
          {t("errors.PROFILE_INVALID")} {problem}
        </p>
      )}
      <div className="profile-form">
        <label className="setting">
          <span>{t("profile.name")}</span>
          <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>

        {(["pls", "cb"] as const).map((group) => (
          <details key={group} className="setting-more">
            <summary>{t(`profile.thresholds_${group}`)}</summary>
            <p className="quiet">{t("profile.thresholds_hint")}</p>
            {THRESHOLD_GROUPS[group].map((key) => (
              <label key={key} className="setting">
                <span>{t(`profile.threshold.${key}`)}</span>
                <input
                  inputMode="decimal"
                  placeholder={String(state.standard[key] ?? "")}
                  value={limits[key] ?? ""}
                  onChange={(e) => setLimits({ ...limits, [key]: e.target.value })}
                />
              </label>
            ))}
          </details>
        ))}

        <details className="setting-more">
          <summary>{t("profile.defaults")}</summary>
          <p className="quiet">{t("profile.defaults_hint")}</p>
          {NUMBERS.map(([key, standard]) => (
            <label key={key} className="setting">
              <span>{t(`profile.default.${key}`)}</span>
              <input
                inputMode="numeric"
                placeholder={String(standard)}
                value={defaults[key] ?? ""}
                onChange={(e) => setDefaults({ ...defaults, [key]: e.target.value })}
              />
            </label>
          ))}
          {CHOICES.map(([key, values]) => (
            <label key={key} className="setting">
              <span>{t(`profile.default.${key}`)}</span>
              <select
                value={defaults[key] ?? ""}
                onChange={(e) => setDefaults({ ...defaults, [key]: e.target.value })}
              >
                <option value="">{t("profile.builtin")}</option>
                {values.map((value) => (
                  <option key={value} value={String(value)}>
                    {t([`profile.choice.${key}_${value}`, "profile.choice.plain"], { value })}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="setting">
            <span>{t("profile.timeout")}</span>
            <input
              inputMode="numeric"
              placeholder="30"
              value={timeout}
              onChange={(e) => setTimeoutText(e.target.value)}
            />
          </label>
        </details>

        <div className="setting">
          <label htmlFor="update-folder">{t("profile.update_dir")}</label>
          <span className="joined">
            <input id="update-folder" value={folder} onChange={(e) => setFolder(e.target.value)} />
            <button type="button" onClick={() => void chooseFolder()}>
              {t("profile.choose_folder")}
            </button>
          </span>
        </div>
        <p className="quiet">{t("profile.update_hint")}</p>

        <div className="profile-tools">
          <button type="button" onClick={() => void importZip()}>
            {t("profile.import")}
          </button>
          <button type="button" onClick={() => void exportZip()}>
            {t("profile.export")}
          </button>
          <button type="button" className="link-button" onClick={reset}>
            {t("profile.reset")}
          </button>
        </div>
      </div>
    </AppDialog>
  );
}

export function TeamProfileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const state = useStore((s) => s.profile);
  // Mounted on open only, so a cancelled edit is not there the next time.
  return open && state ? <Editor state={state} onClose={onClose} /> : null;
}
