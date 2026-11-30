import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./i18n";
import { useStore } from "./store";
import "./styles.css";
import "./workflow.css";

const root = document.getElementById("root");
if (!root) throw new Error("root element missing");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Used by `npm run smoke` with SEMATRIX_SMOKE_SHOTS=1 to screenshot each view.
window.__sematrixView = async (view: string) => {
  const store = useStore.getState;
  store().setView(view as Parameters<ReturnType<typeof store>["setView"]>[0]);
  const first = store().results[0];
  if (view === "results" && first) store().selectResult(first.result_id);
};

// Used by `npm run smoke`: drives the same store actions as the buttons do.
window.__sematrixSmoke = async (dataPath: string, examplePath = "") => {
  const store = useStore.getState;
  await store().init();
  if (store().engine !== "ready") throw new Error(`engine: ${store().error?.message ?? "not ready"}`);
  await store().importData(dataPath);
  const dataset = store().dataset;
  if (!dataset) throw new Error(`import failed: ${store().error?.message ?? ""}`);
  await store().autoGroup();
  const grouped = store().constructs.map((c) => c.id);
  const keep = store().constructs.filter((c) => ["COMP", "LIKE", "CUSL"].includes(c.id));
  await store().setModel(
    [...keep, { id: "CUSA", indicators: ["cusa"], mode: "single_item" }],
    [
      { from: "COMP", to: "CUSA" },
      { from: "COMP", to: "CUSL" },
      { from: "LIKE", to: "CUSA" },
      { from: "LIKE", to: "CUSL" },
      { from: "CUSA", to: "CUSL" },
    ],
  );
  if (!store().validation?.valid) throw new Error("model did not validate");
  const algorithm = await store().run("pls.run");
  if (!algorithm) throw new Error(`pls.run failed: ${store().error?.message ?? ""}`);
  const boot = await store().run("pls.bootstrap", { nboot: 200, seed: 1234 });
  if (!boot) throw new Error(`pls.bootstrap failed: ${store().error?.message ?? ""}`);
  const paths = algorithm.tables.path_coefficients;
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  // Canvas: the path CUSA -> CUSL must carry its coefficient and bootstrap p value, and the
  // endogenous constructs their R-square.
  store().autoLayout();
  const readLabels = () => [...document.querySelectorAll(".edge-label")].map((e) => e.textContent ?? "");
  // React Flow draws labels after it has measured the nodes; wait for them instead of guessing.
  for (let waited = 0; waited < 8000 && readLabels().length < 14; waited += 200) await pause(200);
  const edgeLabels = readLabels();
  const r2OnCanvas = [...document.querySelectorAll(".construct-r2")].map((e) => e.textContent ?? "");
  const nodesOnCanvas = document.querySelectorAll(".react-flow__node").length;
  if (!edgeLabels.some((label) => label.startsWith("0.504 ("))) {
    const box = document.querySelector(".react-flow")?.getBoundingClientRect();
    throw new Error(
      `canvas: path label missing, got ${JSON.stringify(edgeLabels)}; edges=${document.querySelectorAll(".react-flow__edge").length} nodes=${nodesOnCanvas} box=${box?.width}x${box?.height} results=${store().results.length}`,
    );
  }
  if (!r2OnCanvas.includes("0.562"))
    throw new Error(`canvas: R-square missing, got ${JSON.stringify(r2OnCanvas)}`);
  if (nodesOnCanvas !== 14)
    throw new Error(`canvas: expected 4 constructs + 10 indicators, got ${nodesOnCanvas}`);
  // Variable labels are drawn in place of the id (View > Variable labels is on by default).
  const named: [string, string][] = [
    ["COMP", "Kompetensi"],
    ["LIKE", "Daya Tarik Perusahaan"],
    ["CUSA", "Kepuasan Pelanggan"],
    ["CUSL", "Loyalitas Pelanggan"],
  ];
  for (const [id, label] of named) await store().setConstructLabel(id, label);
  await pause(300);
  const shownNames = [...document.querySelectorAll(".construct-name.labelled")].map(
    (e) => e.textContent ?? "",
  );
  if (!shownNames.includes("Kepuasan Pelanggan"))
    throw new Error(`canvas: variable label missing, got ${JSON.stringify(shownNames)}`);
  // Editing the model must hide the now stale numbers.
  await store().removePath("COMP", "CUSL");
  await pause(300);
  const staleLabels = document.querySelectorAll(".edge-label").length;
  if (staleLabels !== 0) throw new Error(`canvas: ${staleLabels} stale labels still drawn`);
  await store().addPath("COMP", "CUSL");
  // Tables.
  store().selectResult(algorithm.result_id);
  store().setView("results");
  await pause(400);
  const firstCell = document.querySelector("table tbody td")?.textContent ?? null;
  if (firstCell !== "0.162") throw new Error(`unexpected first cell on screen: ${firstCell}`);
  const headerOnScreen = document.querySelector(".report-title")?.textContent ?? null;
  // CB-SEM on the same model (lavaan).
  const cb = await store().run("cb.run", { estimator: "ML" });
  if (!cb) throw new Error(`cb.run failed: ${store().error?.message ?? ""}`);
  const cbFit = cb.tables.cb_fit_measures;
  if (cbFit?.kind !== "list" || !cbFit.data.some((row) => row[0] === "cfi"))
    throw new Error("cb.run: no CFI in cb_fit_measures");
  // Interpretation, Chapter IV narrative, DOCX and XLSX (save dialogs answer themselves in smoke).
  await store().evaluateResult(algorithm.result_id);
  if (!store().interpretations[algorithm.result_id]) throw new Error("interpret.evaluate failed");
  await store().generateNarrative("id");
  const narrativeChars = store().narrativeText.length;
  if (narrativeChars < 200) throw new Error(`narrative too short: ${narrativeChars} chars`);
  // Traceable numbers: a reliability number in the draft opens and marks the same cell in Results.
  const spans = store().narrativeSpans ?? [];
  const reliabilitySpan = spans.find((span) => span.table === "reliability");
  if (spans.length < 10 || !reliabilitySpan)
    throw new Error(`narrative: only ${spans.length} traced numbers`);
  const tracedShown = store().narrativeText.slice(reliabilitySpan.start, reliabilitySpan.end);
  store().showSource(reliabilitySpan);
  await pause(500);
  const tracedCell = document.querySelector("td.traced span")?.textContent ?? null;
  if (tracedCell !== tracedShown.replace(",", "."))
    throw new Error(`trace: draft shows ${tracedShown}, marked cell shows ${tracedCell}`);
  await store().exportDocx("Smoke test");
  if (store().notice !== "narrative.exported")
    throw new Error(`export.docx failed: ${store().error?.message ?? store().notice}`);
  store().setView("narrative");
  await pause(800);
  await store().exportPdf();
  if (store().notice !== "narrative.exported_pdf")
    throw new Error(`export pdf failed: ${store().error?.code ?? store().notice}`);
  store().setView("results");
  await pause(300);
  await store().exportXlsx();
  if (store().notice !== "results.exported_xlsx")
    throw new Error(`export.xlsx failed: ${store().error?.message ?? store().notice}`);
  // Save the project, open it again: model and results must come back.
  const resultsBefore = store().results.length;
  const constructsBefore = store().constructs.length;
  await store().saveProject(true);
  const projectPath = store().projectPath;
  if (!projectPath) throw new Error(`project.save failed: ${store().error?.message ?? ""}`);
  await store().openProject(projectPath);
  if (store().constructs.length !== constructsBefore || store().results.length !== resultsBefore)
    throw new Error(
      `project.open: ${store().constructs.length}/${constructsBefore} constructs, ${store().results.length}/${resultsBefore} results`,
    );
  // The example project (scripts/make-example.py) has no saved layout: it must open with every
  // construct at its own place, then the smoke project is opened again.
  let exampleConstructs: number | null = null;
  if (examplePath) {
    await store().openProject(examplePath);
    const spots = new Set(Object.values(store().layout).map((p) => `${p.x},${p.y}`));
    exampleConstructs = store().constructs.length;
    if (exampleConstructs !== 8 || spots.size !== 8 || store().results.length !== 2)
      throw new Error(
        `example: ${exampleConstructs} constructs at ${spots.size} places, ${store().results.length} results`,
      );
    await store().openProject(projectPath);
  }
  // Model variants: duplicate, change the copy, switch back and forth, survive save + open.
  store().setView("model");
  const pathsInOriginal = store().paths.length;
  const originalVariant = store().activeVariant;
  if (!store().narrativeText) await store().generateNarrative("id");
  const originalDraft = store().narrativeText;
  await store().duplicateVariant("Smoke tanpa COMP->CUSL");
  const copyVariant = store().activeVariant;
  if (store().narrativeText !== "") throw new Error("variants: the copy inherited the original's draft");
  await store().removePath("COMP", "CUSL");
  await store().switchVariant(originalVariant);
  if (store().paths.length !== pathsInOriginal)
    throw new Error(`variants: original has ${store().paths.length}/${pathsInOriginal} paths`);
  if (store().narrativeText !== originalDraft)
    throw new Error("variants: original lost its Chapter IV draft");
  // Back on the original, its earlier results are drawn again.
  for (let waited = 0; waited < 8000 && readLabels().length < 14; waited += 200) await pause(200);
  if (readLabels().length === 0) throw new Error("variants: original lost its numbers on the canvas");
  await store().switchVariant(copyVariant);
  if (store().paths.length !== pathsInOriginal - 1) throw new Error("variants: copy lost its change");
  await store().saveProject(false);
  await store().openProject(projectPath);
  const reopened = store();
  if (reopened.variants.length !== 2 || reopened.activeVariant !== copyVariant)
    throw new Error(
      `variants: reopened ${reopened.variants.length} variants, active ${reopened.activeVariant}`,
    );
  await store().removeVariant(copyVariant);
  if (store().variants.length !== 1 || store().paths.length !== pathsInOriginal)
    throw new Error("variants: delete did not return to the original model");
  // Align: two constructs to the same left edge, then undo puts them back.
  const beforeAlign = { ...store().layout };
  store().setConstructSelection(["COMP", "LIKE"]);
  store().alignConstructs("left");
  const aligned = store().layout;
  if (aligned.COMP?.x !== aligned.LIKE?.x) throw new Error("align: COMP and LIKE not on one edge");
  await store().undo();
  if (store().layout.COMP?.x !== beforeAlign.COMP?.x || store().layout.LIKE?.x !== beforeAlign.LIKE?.x)
    throw new Error("align: undo did not restore the layout");
  store().setConstructSelection([]);
  const variantsChecked = true;
  // Leave the canvas on screen for the screenshot, with fresh numbers.
  const rerun = await store().run("pls.run");
  if (!rerun) throw new Error("re-run failed");
  if (!(await store().run("pls.bootstrap", { nboot: 200, seed: 1234 })))
    throw new Error("re-bootstrap failed");
  store().setView("model");
  store().autoLayout();
  for (let waited = 0; waited < 8000 && readLabels().length < 14; waited += 200) await pause(200);
  await pause(700);
  return {
    rows: dataset.rows,
    grouped,
    paths: paths?.kind === "list" ? paths.data : null,
    bootTables: Object.keys(boot.tables),
    results: store().results.length,
    firstCellOnScreen: firstCell,
    headerOnScreen,
    cbTables: Object.keys(cb.tables),
    narrativeChars,
    projectSaved: projectPath,
    exampleConstructs,
    variantsChecked,
    tracedNumbers: spans.length,
    edgeLabels,
    r2OnCanvas,
    nodesOnCanvas,
  };
};
