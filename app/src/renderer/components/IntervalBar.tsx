// The confidence interval inside its cell (docs/19). The numbers next to it carry the meaning,
// so it is hidden from screen readers.
import type { Interval } from "../lib/charts";

const WIDTH = 64;
const HEIGHT = 6;

export function IntervalBar({ interval }: { interval: Interval | null }) {
  if (!interval) return null;
  const { lo, hi, zero, excludesZero } = interval;
  const x = (share: number) => 1 + share * (WIDTH - 2);
  return (
    <svg
      className={excludesZero ? "ci-bar clear-of-zero" : "ci-bar"}
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-hidden="true"
    >
      <line className="ci-zero" x1={x(zero)} y1={0} x2={x(zero)} y2={HEIGHT} />
      <line className="ci-range" x1={x(lo)} y1={HEIGHT / 2} x2={x(hi)} y2={HEIGHT / 2} />
    </svg>
  );
}
