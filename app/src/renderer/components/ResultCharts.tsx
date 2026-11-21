import { useTranslation } from "react-i18next";
import type { ResultTable } from "../../shared/rpc-types";
import { formatNumber } from "../lib/format";

// Colors come from the theme tokens (classes in styles.css), so both themes stay readable.

/** SVG chart for simple slope moderation lines (-1 SD, Mean, +1 SD). */
export function SimpleSlopeChart({ table }: { table: ResultTable }) {
  const { t } = useTranslation();
  const rows = table.data;
  if (rows.length === 0) return null;

  // Group by (moderator, iv, dv) and plot the first group cleanly.
  const first = rows[0];
  if (!first) return null;
  const mod = String(first[0]);
  const iv = String(first[1]);
  const dv = String(first[2]);
  const group = rows.filter((r) => String(r[0]) === mod && String(r[1]) === iv && String(r[2]) === dv);
  const slopes = group.map((r) => ({
    level: Number(r[3]),
    slope: Number(r[4]),
  }));
  if (slopes.length === 0) return null;

  const w = 420;
  const h = 210;
  const pad = 38;
  const ys = slopes.flatMap((s) => [-s.slope, s.slope]);
  const maxAbs = Math.max(0.2, ...ys.map((v) => Math.abs(v)));
  const toY = (v: number) => h - pad - ((v + maxAbs) / (2 * maxAbs)) * (h - 2 * pad);
  // Ordered levels (-1 SD, mean, +1 SD): graphite, ink, pen.
  const tones = ["slope-low", "slope-mid", "slope-high"];
  const labels: Record<number, string> = { [-1]: "-1 SD", 0: "Mean", 1: "+1 SD" };

  return (
    <div className="chart-card">
      <h4>
        {t("charts.simple_slope")}: {iv} → {dv} ({t("charts.moderator")}: {mod})
      </h4>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t("charts.simple_slope")}>
        <line x1={pad} y1={toY(0)} x2={w - pad} y2={toY(0)} className="chart-zero" strokeDasharray="3 3" />
        <line x1={pad} y1={pad} x2={pad} y2={h - pad} className="chart-axis" />
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} className="chart-axis" />
        <text x={pad} y={h - 14} className="chart-note">
          {t("charts.low_sd", { name: iv })}
        </text>
        <text x={w - pad - 85} y={h - 14} className="chart-note">
          {t("charts.high_sd", { name: iv })}
        </text>
        {slopes.map((s, idx) => (
          <g key={s.level}>
            <line
              x1={pad}
              y1={toY(-s.slope)}
              x2={w - pad}
              y2={toY(s.slope)}
              className={`chart-series ${tones[idx % tones.length]}`}
              strokeWidth={2.5}
            />
            <text x={w - pad + 4} y={toY(s.slope) + 4} className={`chart-note ${tones[idx % tones.length]}`}>
              {labels[s.level] ?? s.level} ({formatNumber(s.slope, 2)})
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/** SVG confidence interval (forest) plot for bootstrap path coefficients. */
export function BootstrapIntervalChart({ table }: { table: ResultTable }) {
  const { t } = useTranslation();
  const cols = table.columns;
  const oIdx = cols.indexOf("original");
  const loIdx = cols.indexOf("ci_lo");
  const hiIdx = cols.indexOf("ci_hi");
  if (oIdx < 0 || loIdx < 0 || hiIdx < 0 || table.data.length === 0) return null;

  const items = table.data.slice(0, 12).map((row) => ({
    label: `${String(row[0])} → ${String(row[1])}`,
    o: Number(row[oIdx]),
    lo: Number(row[loIdx]),
    hi: Number(row[hiIdx]),
  }));
  const allVals = items.flatMap((i) => [i.o, i.lo, i.hi, 0]).filter(Number.isFinite);
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const span = Math.max(0.1, maxV - minV);
  const w = 460;
  const rowH = 24;
  const h = items.length * rowH + 44;
  const left = 145;
  const right = w - 24;
  const toX = (v: number) => left + ((v - minV) / span) * (right - left);

  return (
    <div className="chart-card">
      <h4>{t("charts.bootstrap_ci")}</h4>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t("charts.bootstrap_ci")}>
        <line x1={toX(0)} y1={16} x2={toX(0)} y2={h - 24} className="chart-zero" strokeDasharray="3 3" />
        {items.map((item, idx) => {
          const y = 26 + idx * rowH;
          return (
            <g key={item.label}>
              <text x={4} y={y + 4} className="chart-label">
                {item.label}
              </text>
              <line
                x1={toX(item.lo)}
                y1={y}
                x2={toX(item.hi)}
                y2={y}
                className="chart-series slope-high"
                strokeWidth={2}
              />
              <circle cx={toX(item.o)} cy={y} r={4} className="chart-dot" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
