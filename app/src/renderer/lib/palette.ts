// Construct colours on the model canvas: one muted hue per latent variable, so its indicators and
// loadings read as one group. OKLCH keeps the lightness equal across hues; only the hue changes.

/**
 * Hues in drawing order, spaced so neighbours in the list never look alike: blue, ochre, teal,
 * terracotta, violet, olive, cyan, rose. Saturated red and green are left out because the canvas
 * already uses them for "empty construct" and pass/fail.
 */
export const HUES = [255, 70, 175, 35, 305, 125, 215, 0] as const;

export type ConstructColors = {
  /** Oval background. */
  fill: string;
  /** Oval outline and the construct's arrowheads. */
  line: string;
  /** Construct name on the fill. */
  text: string;
  /** Indicator box background. */
  tint: string;
  /** Indicator box outline and the loading lines. */
  tintLine: string;
};

export function hueAt(index: number): number {
  return HUES[((index % HUES.length) + HUES.length) % HUES.length] ?? HUES[0];
}

/**
 * Light: pale fill, mid outline, near-black hued text (contrast above 10:1 on the fill).
 * Dark: deep fill, light outline, near-white text; no glow, no gradients.
 */
export function constructColors(hue: number, theme: "light" | "dark"): ConstructColors {
  const c = (l: number, chroma: number) => `oklch(${l}% ${chroma} ${hue})`;
  return theme === "dark"
    ? {
        fill: c(31, 0.045),
        line: c(74, 0.085),
        text: c(95, 0.02),
        tint: c(26, 0.025),
        tintLine: c(52, 0.05),
      }
    : {
        fill: c(95.5, 0.028),
        line: c(52, 0.1),
        text: c(28, 0.06),
        tint: c(97.5, 0.014),
        tintLine: c(72, 0.06),
      };
}
