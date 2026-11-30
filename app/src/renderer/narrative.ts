// Chapter IV draft: what it was written from, and the rule that edited text is never replaced
// without asking.
import type { StoreApi } from "zustand";
import type { NarrativeResult, NarrativeSpan } from "../shared/rpc-types";
import { currentResults } from "./lib/currency";
import { shiftSpans } from "./lib/spans";
import type { Ask, Call, State } from "./store";

export interface Draft {
  narrativeText: string;
  narrativeLang: "id" | "en";
  narrativeSpans: NarrativeSpan[] | null;
  narrativeEdited: boolean;
  narrativeApa: boolean;
  /** Ids of the results the draft was written from. */
  narrativeSources: string[];
  /** The team thresholds the text was written with; empty = the built-in ones. */
  narrativeProfile: string;
  /** The APA tables printed after the text, as the engine listed them. */
  narrativeTables: { result_id: string; table: string }[];
}

export function emptyDraft(): Draft {
  return {
    narrativeProfile: "",
    narrativeTables: [],
    narrativeText: "",
    narrativeLang: "id",
    narrativeSpans: null,
    narrativeEdited: false,
    narrativeApa: true,
    narrativeSources: [],
  };
}

export function draftOf(s: Draft): Draft {
  return {
    narrativeText: s.narrativeText,
    narrativeLang: s.narrativeLang,
    narrativeSpans: s.narrativeSpans,
    narrativeEdited: s.narrativeEdited,
    narrativeApa: s.narrativeApa,
    narrativeSources: s.narrativeSources,
    narrativeTables: s.narrativeTables,
    narrativeProfile: s.narrativeProfile,
  };
}

/** As stored in the project (docs/10). */
export function storedDraft(s: Draft): NarrativeResult | null {
  if (!s.narrativeText) return null;
  return {
    language: s.narrativeLang,
    text: s.narrativeText,
    ...(s.narrativeSpans ? { spans: s.narrativeSpans } : {}),
    edited: s.narrativeEdited,
    apa_strict: s.narrativeApa,
    source_ids: s.narrativeSources,
    ...(s.narrativeTables.length > 0 ? { tables: s.narrativeTables } : {}),
    ...(s.narrativeProfile ? { profile_key: s.narrativeProfile } : {}),
  };
}

export function loadedDraft(saved: NarrativeResult | null | undefined): Draft {
  if (!saved?.text) return emptyDraft();
  return {
    narrativeText: saved.text,
    narrativeLang: saved.language === "en" ? "en" : "id",
    narrativeSpans: saved.spans ?? null,
    // Older files have no flag; text without spans may have been edited, so it is protected.
    narrativeEdited: saved.edited ?? !saved.spans,
    narrativeApa: saved.apa_strict ?? true,
    narrativeSources: saved.source_ids ?? [],
    narrativeTables: saved.tables ?? [],
    narrativeProfile: saved.profile_key ?? "",
  };
}

/** The draft no longer matches the results or thresholds it would be written with now. */
export function draftIsStale(s: Draft & { profile?: { key: string } | null }, currentIds: string[]): boolean {
  if (!s.narrativeText) return false;
  if (s.profile && s.profile.key !== s.narrativeProfile) return true;
  return [...s.narrativeSources].sort().join() !== [...currentIds].sort().join();
}

type NarrativeActions = Pick<
  State,
  "setNarrativeText" | "generateNarrative" | "restoreNarrative" | "exportDocx" | "exportPdf"
>;

export function narrativeActions(
  set: StoreApi<State>["setState"],
  get: StoreApi<State>["getState"],
  { call, ask }: { call: Call; ask: Ask },
): NarrativeActions {
  return {
    setNarrativeText: (text) => {
      if (text === get().narrativeText) return;
      // Numbers outside the edit stay traceable; their offsets move with the text.
      const spans = shiftSpans(get().narrativeText, text, get().narrativeSpans);
      set({ narrativeText: text, narrativeSpans: spans, narrativeEdited: true });
    },

    generateNarrative: async (language, apaStrict = get().narrativeApa) => {
      if (currentResults(get()).length === 0) return;
      const replacesEdit = get().narrativeEdited && get().narrativeText !== "";
      if (replacesEdit && (await ask({ kind: "discard_edit" })) === "cancel") return;
      const before = draftOf(get());
      const variant = get().activeVariant;
      const ids = currentResults(get()).map((r) => r.result_id);
      const out = await call<NarrativeResult>("narrative.generate", {
        result_ids: ids,
        language,
        apa_strict: apaStrict,
      });
      if (!out || get().activeVariant !== variant) return;
      // Typed while the engine was writing: that text wins.
      if (get().narrativeText !== before.narrativeText) return;
      set({
        narrativeText: out.text,
        narrativeSpans: out.spans ?? null,
        narrativeLang: language,
        narrativeEdited: false,
        narrativeApa: apaStrict,
        narrativeSources: ids,
        narrativeTables: out.tables ?? [],
        narrativeProfile: out.profile_key ?? "",
        ...(replacesEdit ? { narrativePrevious: before } : {}),
      });
    },

    restoreNarrative: () => {
      const previous = get().narrativePrevious;
      if (previous) set({ ...previous, narrativePrevious: null });
    },

    exportDocx: async (title) => {
      const results = currentResults(get());
      const ids = results.map((r) => r.result_id);
      if (ids.length === 0 || draftIsStale(get(), ids)) {
        if ((await ask({ kind: "stale_export" })) === "cancel") return;
      }
      const path = await window.sematrix.saveDocxFile();
      if (!path) return;
      const { narrativeText, narrativeLang, narrativeApa } = get();
      const res = await call<{ path: string }>("export.docx", {
        path,
        title,
        narrative_text: narrativeText,
        language: narrativeLang,
        apa_strict: narrativeApa,
        result_ids: ids,
      });
      if (res) set({ notice: "narrative.exported" });
    },

    exportPdf: async () => {
      const ids = currentResults(get()).map((r) => r.result_id);
      if (ids.length === 0 || draftIsStale(get(), ids)) {
        if ((await ask({ kind: "stale_export" })) === "cancel") return;
      }
      // The page on screen is printed; print rules in styles.css leave only the manuscript.
      const saved = await window.sematrix.savePdfFile("bab4-sematrix.pdf");
      if (saved === "failed") set({ error: { code: "PDF_FAILED", message: "" } });
      else if (saved) set({ notice: "narrative.exported_pdf" });
    },
  };
}
