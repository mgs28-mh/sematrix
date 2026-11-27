// Right rail of the model view: what is selected on the canvas, or the model as a whole.
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ConstructMode, ModerationMethod } from "../../shared/rpc-types";
import { AppDialog } from "../components/AppDialog";
import { IconTrash, IconX } from "../components/Icons";
import { formatNumber } from "../lib/format";
import { interactionTerm } from "../lib/model";
import { AddPathForm } from "./AddPathForm";
import { HypothesesEditor } from "./HypothesesEditor";
import { SyntaxButton } from "./SyntaxDialog";
import { buildOverlay, isSignificant, pathKey } from "../lib/overlay";
import { useCurrentResults } from "../hooks";
import { useStore } from "../store";
import { verdict } from "../lib/validity";

const MODES: ConstructMode[] = ["reflective", "formative", "single_item"];
const MODERATION_METHODS: ModerationMethod[] = ["two_stage", "product_indicator", "orthogonal"];

/** Moderators of the path from -> to: list, remove, add (ModelSpec moderations). */
function Moderators({ from, to }: { from: string; to: string }) {
  const { t } = useTranslation();
  const constructs = useStore((s) => s.constructs);
  const moderations = useStore((s) => s.moderations);
  const addModeration = useStore((s) => s.addModeration);
  const removeModeration = useStore((s) => s.removeModeration);
  const results = useCurrentResults();
  const overlay = useMemo(() => buildOverlay(results, () => true, constructs), [results, constructs]);
  const here = moderations.filter((m) => m.path[0] === from && m.path[1] === to);
  const candidates = constructs.filter(
    (c) => c.id !== from && c.id !== to && !here.some((m) => m.moderator === c.id),
  );
  const [moderator, setModerator] = useState("");
  const [method, setMethod] = useState<ModerationMethod>("two_stage");
  const chosen = candidates.some((c) => c.id === moderator) ? moderator : (candidates[0]?.id ?? "");
  return (
    <div className="moderators">
      <h3>{t("inspector.moderators")}</h3>
      {here.length === 0 && <p className="quiet">{t("inspector.no_moderators")}</p>}
      <ul className="moderator-list">
        {here.map((m) => {
          const effect = overlay.paths.get(pathKey(interactionTerm(m), to));
          return (
            <li key={m.id}>
              <span>
                {interactionTerm(m)}{" "}
                <span className="quiet">({t(`inspector.method.${m.method ?? "two_stage"}`)})</span>
                {effect && <strong> {formatNumber(effect.value)}</strong>}
              </span>
              <button
                className="bare"
                aria-label={t("inspector.remove_moderator")}
                onClick={() => void removeModeration(m.id)}
              >
                <IconX />
              </button>
            </li>
          );
        })}
      </ul>
      {candidates.length > 0 && (
        <div className="moderator-add">
          <select
            value={chosen}
            onChange={(e) => setModerator(e.target.value)}
            aria-label={t("inspector.moderator")}
          >
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id}
              </option>
            ))}
          </select>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as ModerationMethod)}
            aria-label={t("inspector.moderation_method")}
          >
            {MODERATION_METHODS.map((value) => (
              <option key={value} value={value}>
                {t(`inspector.method.${value}`)}
              </option>
            ))}
          </select>
          <button onClick={() => void addModeration(chosen, from, to, method)}>
            {t("inspector.add_moderator")}
          </button>
        </div>
      )}
    </div>
  );
}

/** Two-stage higher-order construct: its dimensions are other constructs (docs/04). */
function HigherOrderEditor({ id }: { id: string }) {
  const { t } = useTranslation();
  const constructs = useStore((s) => s.constructs);
  const setHigherOrder = useStore((s) => s.setHigherOrder);
  const construct = constructs.find((c) => c.id === id);
  if (!construct) return null;
  const isHoc = Boolean(construct.higher_order);
  if (!isHoc && construct.indicators.length > 0) return null;
  const options = constructs.filter((c) => c.id !== id && !c.higher_order);
  const chosen = construct.higher_order?.children ?? [];
  return (
    <div className="field">
      <label className="check">
        <input
          type="checkbox"
          checked={isHoc}
          onChange={(e) => void setHigherOrder(id, e.target.checked ? [] : null)}
        />
        <span>{t("inspector.hoc")}</span>
      </label>
      {isHoc && (
        <>
          <select
            multiple
            size={Math.min(6, Math.max(3, options.length))}
            aria-label={t("inspector.hoc_dimensions")}
            value={chosen}
            onChange={(e) =>
              void setHigherOrder(
                id,
                [...e.currentTarget.selectedOptions].map((o) => o.value),
              )
            }
          >
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id}
              </option>
            ))}
          </select>
          <p className="quiet">{t("inspector.hoc_hint")}</p>
        </>
      )}
    </div>
  );
}

function ConstructEditor({ id }: { id: string }) {
  const { t } = useTranslation();
  const construct = useStore((s) => s.constructs.find((c) => c.id === id));
  const endogenous = useStore((s) => s.paths.some((p) => p.to === id));
  const actions = useStore((s) => s);
  const [draft, setDraft] = useState<{ id: string; value: string }>({ id, value: id });
  const name = draft.id === id ? draft.value : id;
  const setName = (value: string) => setDraft({ id, value });
  const savedLabel = construct?.label ?? "";
  const [labelDraft, setLabelDraft] = useState<{ id: string; saved: string; value: string }>({
    id,
    saved: savedLabel,
    value: savedLabel,
  });
  // A rename, undo or another construct resets the field to what the model holds.
  const label = labelDraft.id === id && labelDraft.saved === savedLabel ? labelDraft.value : savedLabel;
  const setLabel = (value: string) => setLabelDraft({ id, saved: savedLabel, value });

  if (!construct) return null;

  return (
    <section className="rail-block">
      <div className="rail-head">
        <h2>{t("inspector.construct")}</h2>
        <span className={"badge muted"}>
          {endogenous ? t("inspector.role_endogenous") : t("inspector.role_exogenous")}
        </span>
      </div>
      <label className="field">
        <span>{t("inspector.name")}</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void actions.renameConstruct(id, name)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      </label>
      <label className="field">
        <span>{t("inspector.label")}</span>
        <input
          value={label}
          placeholder={t("inspector.label_placeholder")}
          onChange={(e) => setLabel(e.target.value)}
          onBlur={() => void actions.setConstructLabel(id, label)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        <small className="quiet">{t("inspector.label_hint")}</small>
      </label>
      <fieldset className="field">
        <legend>{t("inspector.mode")}</legend>
        <div className="radio-group">
          {MODES.map((mode) => {
            const checked = construct.mode === mode;
            const disabled = mode === "single_item" && construct.indicators.length !== 1;
            return (
              <label key={mode} className={`radio ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}`}>
                <input
                  type="radio"
                  name="mode"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => void actions.setMode(id, mode)}
                />
                <span>
                  {t(`model.mode.${mode}`)}
                  <small>{t(`model.mode_help.${mode}`)}</small>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <HigherOrderEditor id={id} />
      {!construct.higher_order && (
        <div className="field">
          <span>
            {t("inspector.indicators")} <span className="count">{construct.indicators.length}</span>
          </span>
          {construct.indicators.length === 0 ? (
            <p className="problem">{t("inspector.no_indicators")}</p>
          ) : (
            <ul className="rows">
              {construct.indicators.map((indicator) => (
                <li key={indicator}>
                  <span className="mono-item">{indicator}</span>
                  <button
                    className="bare"
                    aria-label={`${t("inspector.remove")} ${indicator}`}
                    title={t("inspector.remove")}
                    onClick={() => void actions.removeIndicator(id, indicator)}
                  >
                    <IconX />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <button className="danger btn-icon" onClick={() => void actions.removeConstruct(id)}>
        <IconTrash />
        <span>{t("inspector.delete_construct")}</span>
      </button>
    </section>
  );
}

function PathInfo({ from, to }: { from: string; to: string }) {
  const { t } = useTranslation();
  const results = useCurrentResults();
  const constructs = useStore((s) => s.constructs);
  const removePath = useStore((s) => s.removePath);
  const overlay = useMemo(() => buildOverlay(results, () => true, constructs), [results, constructs]);
  const found = overlay.paths.get(pathKey(from, to));
  const significant = isSignificant(found?.p, overlay);
  return (
    <section className="rail-block">
      <h2>{t("inspector.path")}</h2>
      <p className="path-name">
        {from} <span aria-hidden="true">⟶</span> {to}
      </p>
      {found ? (
        <dl className="facts">
          <dt>{t("inspector.coefficient")}</dt>
          <dd>{formatNumber(found.value)}</dd>
          {found.p !== null && (
            <>
              <dt>P values</dt>
              <dd>{formatNumber(found.p)}</dd>
              <dt>{t("inspector.significance")}</dt>
              <dd>
                <span className={significant ? "badge pen" : "badge muted"}>
                  {significant
                    ? t("inspector.sig_yes", { alpha: overlay.alpha })
                    : t("inspector.sig_no", { alpha: overlay.alpha })}
                </span>
              </dd>
            </>
          )}
        </dl>
      ) : (
        <p className="quiet">{t("inspector.no_numbers")}</p>
      )}
      <Moderators from={from} to={to} />
      <button className="danger btn-icon" onClick={() => void removePath(from, to)}>
        <IconTrash />
        <span>{t("inspector.delete_path")}</span>
      </button>
    </section>
  );
}

function ErrorCovariances() {
  const { t } = useTranslation();
  const constructs = useStore((s) => s.constructs);
  const covariances = useStore((s) => s.covariances);
  const addCovariance = useStore((s) => s.addCovariance);
  const removeCovariance = useStore((s) => s.removeCovariance);
  const indicators = constructs.flatMap((c) => c.indicators);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  if (indicators.length < 2) return null;
  const first = a && indicators.includes(a) ? a : (indicators[0] ?? "");
  const secondCandidates = indicators.filter((x) => x !== first);
  const second = b && secondCandidates.includes(b) ? b : (secondCandidates[0] ?? "");
  const exists = covariances.some(
    (c) => (c.a === first && c.b === second) || (c.a === second && c.b === first),
  );
  return (
    <div className="add-path covariances">
      <h3>{t("inspector.covariances")}</h3>
      {covariances.length > 0 && (
        <ul className="rows">
          {covariances.map((cov) => (
            <li key={`${cov.a}~~${cov.b}`}>
              <span>
                {cov.a} ↔ {cov.b}
              </span>
              <button
                type="button"
                className="bare"
                aria-label={`${t("inspector.remove")} ${cov.a} ${cov.b}`}
                onClick={() => void removeCovariance(cov.a, cov.b)}
              >
                <IconX />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="inline-form">
        <select aria-label={t("inspector.covariance_a")} value={first} onChange={(e) => setA(e.target.value)}>
          {indicators.map((ind) => (
            <option key={ind} value={ind}>
              {ind}
            </option>
          ))}
        </select>
        <select
          aria-label={t("inspector.covariance_b")}
          value={second}
          onChange={(e) => setB(e.target.value)}
        >
          {secondCandidates.map((ind) => (
            <option key={ind} value={ind}>
              {ind}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!first || !second || exists}
          onClick={() => void addCovariance(first, second)}
        >
          {t("inspector.covariance_add")}
        </button>
      </div>
    </div>
  );
}

function ModelSummary() {
  const { t } = useTranslation();
  const constructs = useStore((s) => s.constructs);
  const paths = useStore((s) => s.paths);
  const validation = useStore((s) => s.validation);
  const select = useStore((s) => s.selectConstruct);
  const clear = useStore((s) => s.clearModel);
  const check = verdict(validation);
  const issue = check?.issue ?? null;
  const pls = issue ? t(`errors.${issue.code}`, { defaultValue: issue.message }) : "";

  if (constructs.length === 0) {
    return (
      <section className="rail-block">
        <h2>{t("inspector.model")}</h2>
        <p className="quiet">{t("inspector.empty")}</p>
        <SyntaxButton />
      </section>
    );
  }
  return (
    <section className="rail-block">
      <h2>{t("inspector.model")}</h2>
      {check && (
        <p className={check.cbOnly ? "verdict" : check.usable ? "verdict good" : "verdict problem"}>
          {check.cbOnly ? t("model.valid_cb_only", { reason: pls }) : issue ? pls : t("model.valid")}
        </p>
      )}
      <ul className="rows clickable">
        {constructs.map((construct) => (
          <li key={construct.id}>
            <button className="bare row-button" onClick={() => select(construct.id)}>
              <strong>{construct.id}</strong>
              <span className="quiet">
                {t(`model.mode.${construct.mode}`)}, {construct.indicators.length}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="quiet">{t("inspector.paths_count", { count: paths.length })}</p>
      <AddPathForm />
      <ErrorCovariances />
      <SyntaxButton />
      <HypothesesEditor />
      <button onClick={() => void clear()}>{t("inspector.clear")}</button>
    </section>
  );
}

/**
 * Model variants: alternative models in one project (e.g. with and without a path), each with
 * its own results. Duplicate the current one, then edit the copy on the canvas.
 */
function VariantPanel() {
  const { t } = useTranslation();
  const variants = useStore((s) => s.variants);
  const active = useStore((s) => s.activeVariant);
  const busy = useStore((s) => s.job !== null);
  const duplicate = useStore((s) => s.duplicateVariant);
  const switchVariant = useStore((s) => s.switchVariant);
  const rename = useStore((s) => s.renameVariant);
  const remove = useStore((s) => s.removeVariant);
  const [draft, setDraft] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const current = variants.find((v) => v.id === active);

  function commit() {
    if (draft !== null) rename(active, draft);
    setDraft(null);
  }

  return (
    <section className="rail-block">
      <div className="rail-head">
        <h2>{t("variants.heading")}</h2>
      </div>
      {variants.length > 1 && (
        <label className="field">
          <span>{t("variants.active")}</span>
          <select value={active} disabled={busy} onChange={(e) => void switchVariant(e.target.value)}>
            {variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>{t("variants.name")}</span>
        <input
          type="text"
          value={draft ?? current?.name ?? ""}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            else if (e.key === "Escape") setDraft(null);
          }}
        />
      </label>
      <div className="variant-actions">
        <button
          type="button"
          className="btn-secondary"
          disabled={busy}
          onClick={() => void duplicate(t("variants.copy_name", { name: current?.name ?? "" }))}
        >
          {t("variants.duplicate")}
        </button>
        {variants.length > 1 && (
          <button type="button" className="danger" disabled={busy} onClick={() => setConfirmRemove(true)}>
            {t("variants.remove")}
          </button>
        )}
      </div>
      {variants.length === 1 && <p className="quiet">{t("variants.hint")}</p>}
      <AppDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={t("variants.remove_title", { name: current?.name ?? "" })}
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmRemove(false)}>
              {t("project.cancel")}
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setConfirmRemove(false);
                void remove(active);
              }}
            >
              {t("variants.remove")}
            </button>
          </>
        }
      >
        <p>{t("variants.remove_body")}</p>
      </AppDialog>
    </section>
  );
}

export function Inspector() {
  const selected = useStore((s) => s.selectedConstruct);
  const path = useStore((s) => s.selectedPath);
  const hasData = useStore((s) => s.dataset !== null);
  if (!hasData) return <aside className="rail right" />;
  return (
    <aside className="rail right">
      {selected ? (
        <ConstructEditor id={selected} />
      ) : path ? (
        <PathInfo from={path.from} to={path.to} />
      ) : (
        <>
          <ModelSummary />
          <VariantPanel />
        </>
      )}
    </aside>
  );
}
