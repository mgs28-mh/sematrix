import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./i18n";
import { useStore } from "./store";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("root element missing");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Used by `npm run smoke`: drives the same store actions as the buttons do.
window.__semoraSmoke = async (dataPath: string) => {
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
    const overlaySources = Object.values(store().resultRevisions).join(",");
    throw new Error(
      `canvas: path label missing, got ${JSON.stringify(edgeLabels)}; edges=${document.querySelectorAll(".react-flow__edge").length} nodes=${nodesOnCanvas} box=${box?.width}x${box?.height} rev=${store().modelRevision} resultRevs=${overlaySources}`,
    );
  }
  if (!r2OnCanvas.includes("0.562"))
    throw new Error(`canvas: R-square missing, got ${JSON.stringify(r2OnCanvas)}`);
  if (nodesOnCanvas !== 14)
    throw new Error(`canvas: expected 4 constructs + 10 indicators, got ${nodesOnCanvas}`);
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
    edgeLabels,
    r2OnCanvas,
    nodesOnCanvas,
  };
};
