// A path without the mouse: pick the two constructs (audit U15).
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "../store";

export function AddPathForm() {
  const { t } = useTranslation();
  const constructs = useStore((s) => s.constructs);
  const paths = useStore((s) => s.paths);
  const addPath = useStore((s) => s.addPath);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  if (constructs.length < 2) return null;

  const known = (id: string) => constructs.some((c) => c.id === id);
  const exists = paths.some((p) => p.from === from && p.to === to);
  const ready = known(from) && known(to) && from !== to && !exists;

  return (
    <form
      className="add-path"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        void addPath(from, to);
        setTo("");
      }}
    >
      <h3>{t("inspector.add_path")}</h3>
      <label className="setting">
        <span>{t("inspector.path_from")}</span>
        <select value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="">{t("run.choose_construct")}</option>
          {constructs.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id}
            </option>
          ))}
        </select>
      </label>
      <label className="setting">
        <span>{t("inspector.path_to")}</span>
        <select value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">{t("run.choose_construct")}</option>
          {constructs
            .filter((c) => c.id !== from)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.id}
              </option>
            ))}
        </select>
      </label>
      {exists && <p className="quiet">{t("inspector.path_exists")}</p>}
      <button type="submit" disabled={!ready}>
        {t("inspector.add_path")}
      </button>
    </form>
  );
}
