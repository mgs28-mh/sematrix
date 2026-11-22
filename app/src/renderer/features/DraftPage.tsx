// The Chapter IV draft set as a manuscript page: headings, lists, traced numbers, APA tables
// (docs/19 section 3.3). Offsets of the spans refer to the plain text, which stays the source.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { AnalysisResult, NarrativeSpan } from "../../shared/rpc-types";
import { toDisplay } from "../lib/tables";
import { useStore } from "../store";

// The same lines the DOCX export turns into headings (export/docx_export.py).
const HEADING =
  /^(\d+\.\s+\S.*|Analisis Moderasi|Moderation Analysis|Daftar Pustaka.*|(CB-SEM )?Method References)$/;

function Line({
  text,
  from,
  to,
  spans,
  picked,
  onPick,
}: {
  text: string;
  from: number;
  to: number;
  spans: NarrativeSpan[];
  picked: NarrativeSpan | null;
  onPick: (span: NarrativeSpan) => void;
}) {
  const { t } = useTranslation();
  const parts: ReactNode[] = [];
  let at = from;
  for (const span of spans) {
    if (span.start < at || span.end > to) continue;
    parts.push(text.slice(at, span.start));
    const shown = text.slice(span.start, span.end);
    parts.push(
      <button
        key={span.start}
        type="button"
        className={span === picked ? "trace-num picked" : "trace-num"}
        aria-pressed={span === picked}
        aria-label={t("narrative.trace_label", { value: shown })}
        onClick={() => onPick(span)}
      >
        {shown}
      </button>,
    );
    at = span.end;
  }
  parts.push(text.slice(at, to));
  return <>{parts}</>;
}

export function DraftText({
  text,
  spans,
  picked,
  onPick,
}: {
  text: string;
  spans: NarrativeSpan[];
  picked: NarrativeSpan | null;
  onPick: (span: NarrativeSpan) => void;
}) {
  const ordered = [...spans].sort((a, b) => a.start - b.start);
  const blocks: ReactNode[] = [];
  let bullets: ReactNode[] = [];
  const closeList = (key: number) => {
    if (bullets.length === 0) return;
    blocks.push(<ul key={`list-${key}`}>{bullets}</ul>);
    bullets = [];
  };

  let start = 0;
  for (const raw of text.split("\n")) {
    const from = start;
    const to = from + raw.length;
    start = to + 1;
    const line = raw.trim();
    if (!line) continue;
    const inside = ordered.filter((s) => s.start >= from && s.end <= to);
    if (line.startsWith("- ")) {
      const body = from + raw.indexOf("- ") + 2;
      bullets.push(
        <li key={from}>
          <Line text={text} from={body} to={to} spans={inside} picked={picked} onPick={onPick} />
        </li>,
      );
      continue;
    }
    closeList(from);
    const content = <Line text={text} from={from} to={to} spans={inside} picked={picked} onPick={onPick} />;
    if (HEADING.test(line) && line.length < 90) blocks.push(<h2 key={from}>{content}</h2>);
    else blocks.push(<p key={from}>{content}</p>);
  }
  closeList(start);
  return <>{blocks}</>;
}

/** The numbered APA tables that follow the text, the same list the DOCX prints. */
export function DraftTables({
  list,
  results,
  language,
}: {
  list: { result_id: string; table: string }[];
  results: AnalysisResult[];
  language: "id" | "en";
}) {
  const { t } = useTranslation();
  const apa = useStore((s) => s.narrativeApa);
  const word = language === "en" ? "Table" : "Tabel";
  const found = list.flatMap((item) => {
    const result = results.find((r) => r.result_id === item.result_id);
    const table = result?.tables[item.table];
    return result && table ? [{ item, table, display: toDisplay(table, result.settings, apa) }] : [];
  });
  if (found.length === 0) return null;
  return (
    <div className="draft-tables">
      <p className="draft-tables-note">{t("narrative.tables_note")}</p>
      {found.map(({ item, table, display }, i) => (
        <figure key={`${item.result_id}:${item.table}`} className="apa-table">
          <figcaption>
            <strong>
              {word} {i + 1}
            </strong>
            <em>{table.meta.title}</em>
          </figcaption>
          <table>
            <thead>
              <tr>
                <th scope="col" />
                {display.headers.map((header, j) => (
                  <th scope="col" key={j}>
                    {language === "id" ? header.replace(/(\d)\.(\d+%)/, "$1,$2") : header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {display.rows.map((row, r) => (
                <tr key={r}>
                  {/* A manuscript sets arrows as arrows; the result tables keep SmartPLS's "->". */}
                  <th scope="row">{row.label.replaceAll(" -> ", " → ").replaceAll(" <- ", " ← ")}</th>
                  {row.cells.map((cell, c) => (
                    <td key={c}>{language === "id" ? cell.replace(".", ",") : cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </figure>
      ))}
    </div>
  );
}
