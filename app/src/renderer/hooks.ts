// Derived views of the store that several screens share.
import { useMemo } from "react";
import type { AnalysisResult } from "../shared/rpc-types";
import { currentResults } from "./lib/currency";
import { useStore } from "./store";

/** The newest current result of each kind for the variant on the canvas (lib/currency.ts). */
export function useCurrentResults(): AnalysisResult[] {
  const results = useStore((s) => s.results);
  const resultVariants = useStore((s) => s.resultVariants);
  const activeVariant = useStore((s) => s.activeVariant);
  const dataset = useStore((s) => s.dataset);
  const constructs = useStore((s) => s.constructs);
  const paths = useStore((s) => s.paths);
  const covariances = useStore((s) => s.covariances);
  const moderations = useStore((s) => s.moderations);
  const hypotheses = useStore((s) => s.hypotheses);
  const demographics = useStore((s) => s.demographics);
  const columnRoles = useStore((s) => s.columnRoles);
  const variants = useStore((s) => s.variants);
  return useMemo(
    () =>
      currentResults({
        results,
        resultVariants,
        activeVariant,
        dataset,
        constructs,
        paths,
        covariances,
        moderations,
        hypotheses,
        demographics,
        columnRoles,
        variants,
      }),
    [
      results,
      resultVariants,
      activeVariant,
      dataset,
      constructs,
      paths,
      covariances,
      moderations,
      hypotheses,
      demographics,
      columnRoles,
      variants,
    ],
  );
}
