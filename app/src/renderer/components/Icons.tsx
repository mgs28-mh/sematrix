// Icons. The glyphs are Material Symbols "Rounded" path data (Apache-2.0, credited in Tentang),
// inlined so no icon library ships with the app. Why this set: its rounded terminals match IBM Plex
// Sans at 13px, and it has literal glyphs for this domain (a tree for the model, a table for
// results, a document for Chapter IV). Each icon names its action: it sits next to a text label,
// or its button has an aria-label and a tooltip. No icon is decorative. IconBrandMark is SEMora's
// own mark (scripts/make-icon.py).
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;
type GlyphProps = { className?: string };

/** One 24-unit glyph drawn in currentColor; 16px next to text, 14px for small chevrons. */
function Glyph({ d, size, className }: { d: readonly string[]; size: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {d.map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}

export function IconBrandMark(props: IconProps) {
  return (
    // Official SEMora mark (matches scripts/make-icon.py): two constructs with arrows into a third.
    <svg
      width="20"
      height="20"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <ellipse cx="3.6" cy="4" rx="2.9" ry="1.9" fill="currentColor" stroke="none" />
      <ellipse cx="3.6" cy="12" rx="2.9" ry="1.9" fill="currentColor" stroke="none" />
      <ellipse cx="12.6" cy="8" rx="2.9" ry="2.1" fill="currentColor" stroke="none" />
      <path d="M5.9 5.3L8.06 6.36M5.9 10.7L8.06 9.64" strokeWidth="1.2" />
      <path
        d="M9.85 7.25L7.14 7.53L8.43 4.93Z M9.85 8.75L8.43 11.07L7.14 8.47Z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

/** FolderOpenRounded */
const FOLDEROPEN_D = [
  "M20 6h-8l-1.41-1.41C10.21 4.21 9.7 4 9.17 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2m-1 12H5c-.55 0-1-.45-1-1V9c0-.55.45-1 1-1h14c.55 0 1 .45 1 1v8c0 .55-.45 1-1 1",
] as const;
export function IconFolderOpen({ className }: GlyphProps) {
  return <Glyph d={FOLDEROPEN_D} size={16} className={className} />;
}
/** AccountTreeRounded */
const DIAGRAM_D = [
  "M17 11h3c1.11 0 2-.9 2-2V5c0-1.11-.9-2-2-2h-3c-1.11 0-2 .9-2 2v1H9.01V5c0-1.11-.9-2-2-2H4c-1.1 0-2 .9-2 2v4c0 1.11.9 2 2 2h3c1.11 0 2-.9 2-2V8h2v7.01c0 1.65 1.34 2.99 2.99 2.99H15v1c0 1.11.9 2 2 2h3c1.11 0 2-.9 2-2v-4c0-1.11-.9-2-2-2h-3c-1.11 0-2 .9-2 2v1h-1.01c-.54 0-.99-.45-.99-.99V8h2v1c0 1.1.9 2 2 2",
] as const;
export function IconDiagram({ className }: GlyphProps) {
  return <Glyph d={DIAGRAM_D} size={16} className={className} />;
}
/** TableChartRounded */
const TABLE_D = [
  "M10 10.02h5V21h-5zM17 21h3c1.1 0 2-.9 2-2v-9h-5zm3-18H5c-1.1 0-2 .9-2 2v3h19V5c0-1.1-.9-2-2-2M3 19c0 1.1.9 2 2 2h3V10H3z",
] as const;
export function IconTable({ className }: GlyphProps) {
  return <Glyph d={TABLE_D} size={16} className={className} />;
}
/** PlayArrowRounded */
const PLAY_D = [
  "M8 6.82v10.36c0 .79.87 1.27 1.54.84l8.14-5.18c.62-.39.62-1.29 0-1.69L9.54 5.98C8.87 5.55 8 6.03 8 6.82",
] as const;
export function IconPlay({ className }: GlyphProps) {
  return <Glyph d={PLAY_D} size={16} className={className} />;
}
/** AlignHorizontalLeftRounded */
const ALIGN_D = [
  "M3 22c-.55 0-1-.45-1-1V3c0-.55.45-1 1-1s1 .45 1 1v18c0 .55-.45 1-1 1M20.5 7h-13C6.67 7 6 7.67 6 8.5S6.67 10 7.5 10h13c.83 0 1.5-.67 1.5-1.5S21.33 7 20.5 7m-6 7h-7c-.83 0-1.5.67-1.5 1.5S6.67 17 7.5 17h7c.83 0 1.5-.67 1.5-1.5s-.67-1.5-1.5-1.5",
] as const;
export function IconAlign({ className }: GlyphProps) {
  return <Glyph d={ALIGN_D} size={16} className={className} />;
}
/** KeyboardArrowDownRounded */
const CHEVRONDOWN_D = [
  "M8.12 9.29 12 13.17l3.88-3.88c.39-.39 1.02-.39 1.41 0s.39 1.02 0 1.41l-4.59 4.59c-.39.39-1.02.39-1.41 0L6.7 10.7a.996.996 0 0 1 0-1.41c.39-.38 1.03-.39 1.42 0",
] as const;
export function IconChevronDown({ className }: GlyphProps) {
  return <Glyph d={CHEVRONDOWN_D} size={14} className={className} />;
}
/** NearMeRounded */
const CURSOR_D = [
  "M18.75 3.94 4.07 10.08c-.83.35-.81 1.53.02 1.85L9.43 14c.26.1.47.31.57.57l2.06 5.33c.32.84 1.51.86 1.86.03l6.15-14.67c.33-.83-.5-1.66-1.32-1.32",
] as const;
export function IconCursor({ className }: GlyphProps) {
  return <Glyph d={CURSOR_D} size={16} className={className} />;
}
/** TrendingUpRounded */
const PATH_D = [
  "m16.85 6.85 1.44 1.44-4.88 4.88-3.29-3.29a.996.996 0 0 0-1.41 0l-6 6.01c-.39.39-.39 1.02 0 1.41s1.02.39 1.41 0L9.41 12l3.29 3.29c.39.39 1.02.39 1.41 0l5.59-5.58 1.44 1.44c.31.31.85.09.85-.35V6.5c.01-.28-.21-.5-.49-.5h-4.29c-.45 0-.67.54-.36.85",
] as const;
export function IconPath({ className }: GlyphProps) {
  return <Glyph d={PATH_D} size={16} className={className} />;
}
/** AddCircleOutlineRounded */
const PLUSCIRCLE_D = [
  "M12 7c-.55 0-1 .45-1 1v3H8c-.55 0-1 .45-1 1s.45 1 1 1h3v3c0 .55.45 1 1 1s1-.45 1-1v-3h3c.55 0 1-.45 1-1s-.45-1-1-1h-3V8c0-.55-.45-1-1-1m0-5C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2m0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8",
] as const;
export function IconPlusCircle({ className }: GlyphProps) {
  return <Glyph d={PLUSCIRCLE_D} size={16} className={className} />;
}
/** GridViewRounded */
const GROUP_D = [
  "M5 11h4c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2m0 10h4c1.1 0 2-.9 2-2v-4c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2m8-16v4c0 1.1.9 2 2 2h4c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-4c-1.1 0-2 .9-2 2m2 16h4c1.1 0 2-.9 2-2v-4c0-1.1-.9-2-2-2h-4c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2",
] as const;
export function IconGroup({ className }: GlyphProps) {
  return <Glyph d={GROUP_D} size={16} className={className} />;
}
/** HubRounded */
const LAYOUT_D = [
  "M8.4 18.2c.38.5.6 1.12.6 1.8 0 1.66-1.34 3-3 3s-3-1.34-3-3 1.34-3 3-3c.44 0 .85.09 1.23.26l1.41-1.77c-.92-1.03-1.29-2.39-1.09-3.69l-2.03-.68c-.54.83-1.46 1.38-2.52 1.38-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3c0 .07 0 .14-.01.21l2.03.68c.64-1.21 1.82-2.09 3.22-2.32V5.91C9.96 5.57 9 4.4 9 3c0-1.66 1.34-3 3-3s3 1.34 3 3c0 1.4-.96 2.57-2.25 2.91v2.16c1.4.23 2.58 1.11 3.22 2.32L18 9.71V9.5c0-1.66 1.34-3 3-3s3 1.34 3 3-1.34 3-3 3c-1.06 0-1.98-.55-2.52-1.37l-2.03.68c.2 1.29-.16 2.65-1.09 3.69l1.41 1.77Q17.34 17 18 17c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3c0-.68.22-1.3.6-1.8l-1.41-1.77c-1.35.75-3.01.76-4.37 0z",
] as const;
export function IconLayout({ className }: GlyphProps) {
  return <Glyph d={LAYOUT_D} size={16} className={className} />;
}
/** UndoRounded */
const UNDO_D = [
  "M12.5 8c-2.65 0-5.05.99-6.9 2.6L3.71 8.71C3.08 8.08 2 8.52 2 9.41V15c0 .55.45 1 1 1h5.59c.89 0 1.34-1.08.71-1.71l-1.91-1.91c1.39-1.16 3.16-1.88 5.12-1.88 3.16 0 5.89 1.84 7.19 4.5.27.56.91.84 1.5.64.71-.23 1.07-1.04.75-1.72C20.23 10.42 16.65 8 12.5 8",
] as const;
export function IconUndo({ className }: GlyphProps) {
  return <Glyph d={UNDO_D} size={16} className={className} />;
}
/** RedoRounded */
const REDO_D = [
  "M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.16 0-7.74 2.42-9.44 5.93-.32.67.04 1.47.75 1.71.59.2 1.23-.08 1.5-.64 1.3-2.66 4.03-4.5 7.19-4.5 1.95 0 3.73.72 5.12 1.88l-1.91 1.91c-.63.63-.19 1.71.7 1.71H21c.55 0 1-.45 1-1V9.41c0-.89-1.08-1.34-1.71-.71z",
] as const;
export function IconRedo({ className }: GlyphProps) {
  return <Glyph d={REDO_D} size={16} className={className} />;
}
/** DeleteOutlineRounded */
const TRASH_D = [
  "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2H8c-1.1 0-2 .9-2 2zM9 9h6c.55 0 1 .45 1 1v8c0 .55-.45 1-1 1H9c-.55 0-1-.45-1-1v-8c0-.55.45-1 1-1m6.5-5-.71-.71c-.18-.18-.44-.29-.7-.29H9.91c-.26 0-.52.11-.7.29L8.5 4H6c-.55 0-1 .45-1 1s.45 1 1 1h12c.55 0 1-.45 1-1s-.45-1-1-1z",
] as const;
export function IconTrash({ className }: GlyphProps) {
  return <Glyph d={TRASH_D} size={16} className={className} />;
}
/** FitScreenRounded */
const FIT_D = [
  "M18 4h2c1.1 0 2 .9 2 2v2c0 .55-.45 1-1 1s-1-.45-1-1V6h-2c-.55 0-1-.45-1-1s.45-1 1-1M4 8V6h2c.55 0 1-.45 1-1s-.45-1-1-1H4c-1.1 0-2 .9-2 2v2c0 .55.45 1 1 1s1-.45 1-1m16 8v2h-2c-.55 0-1 .45-1 1s.45 1 1 1h2c1.1 0 2-.9 2-2v-2c0-.55-.45-1-1-1s-1 .45-1 1M6 18H4v-2c0-.55-.45-1-1-1s-1 .45-1 1v2c0 1.1.9 2 2 2h2c.55 0 1-.45 1-1s-.45-1-1-1M16 8H8c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2v-4c0-1.1-.9-2-2-2",
] as const;
export function IconFit({ className }: GlyphProps) {
  return <Glyph d={FIT_D} size={16} className={className} />;
}
/** SearchRounded */
const SEARCH_D = [
  "M15.5 14h-.79l-.28-.27c1.2-1.4 1.82-3.31 1.48-5.34-.47-2.78-2.79-5-5.59-5.34-4.23-.52-7.79 3.04-7.27 7.27.34 2.8 2.56 5.12 5.34 5.59 2.03.34 3.94-.28 5.34-1.48l.27.28v.79l4.25 4.25c.41.41 1.08.41 1.49 0s.41-1.08 0-1.49zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14",
] as const;
export function IconSearch({ className }: GlyphProps) {
  return <Glyph d={SEARCH_D} size={16} className={className} />;
}
/** CloseRounded */
const X_D = [
  "M18.3 5.71a.996.996 0 0 0-1.41 0L12 10.59 7.11 5.7a.996.996 0 0 0-1.41 0c-.39.39-.39 1.02 0 1.41L10.59 12 5.7 16.89c-.39.39-.39 1.02 0 1.41s1.02.39 1.41 0L12 13.41l4.89 4.89c.39.39 1.02.39 1.41 0s.39-1.02 0-1.41L13.41 12l4.89-4.89c.38-.38.38-1.02 0-1.4",
] as const;
export function IconX({ className }: GlyphProps) {
  return <Glyph d={X_D} size={14} className={className} />;
}
/** DragIndicatorRounded */
const GRIP_D = [
  "M11 18c0 1.1-.9 2-2 2s-2-.9-2-2 .9-2 2-2 2 .9 2 2m-2-8c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2m0-6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2m6 4c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2m0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2m0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2",
] as const;
export function IconGrip({ className }: GlyphProps) {
  return <Glyph d={GRIP_D} size={14} className={className} />;
}
/** ContentCopyRounded */
const COPY_D = [
  "M15 20H5V7c0-.55-.45-1-1-1s-1 .45-1 1v13c0 1.1.9 2 2 2h10c.55 0 1-.45 1-1s-.45-1-1-1m5-4V4c0-1.1-.9-2-2-2H9c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h9c1.1 0 2-.9 2-2m-2 0H9V4h9z",
] as const;
export function IconCopy({ className }: GlyphProps) {
  return <Glyph d={COPY_D} size={16} className={className} />;
}
/** CheckRounded */
const CHECK_D = [
  "M9 16.17 5.53 12.7a.996.996 0 0 0-1.41 0c-.39.39-.39 1.02 0 1.41l4.18 4.18c.39.39 1.02.39 1.41 0L20.29 7.71c.39-.39.39-1.02 0-1.41a.996.996 0 0 0-1.41 0z",
] as const;
export function IconCheck({ className }: GlyphProps) {
  return <Glyph d={CHECK_D} size={16} className={className} />;
}
/** GridOnRounded */
const GRID_D = [
  "M20 2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2M8 20H5c-.55 0-1-.45-1-1v-3h4zm0-6H4v-4h4zm0-6H4V5c0-.55.45-1 1-1h3zm6 12h-4v-4h4zm0-6h-4v-4h4zm0-6h-4V4h4zm5 12h-3v-4h4v3c0 .55-.45 1-1 1m1-6h-4v-4h4zm0-6h-4V4h3c.55 0 1 .45 1 1z",
] as const;
export function IconGrid({ className }: GlyphProps) {
  return <Glyph d={GRID_D} size={16} className={className} />;
}
/** DownloadRounded */
const DOWNLOAD_D = [
  "M16.59 9H15V4c0-.55-.45-1-1-1h-4c-.55 0-1 .45-1 1v5H7.41c-.89 0-1.34 1.08-.71 1.71l4.59 4.59c.39.39 1.02.39 1.41 0l4.59-4.59c.63-.63.19-1.71-.7-1.71M5 19c0 .55.45 1 1 1h12c.55 0 1-.45 1-1s-.45-1-1-1H6c-.55 0-1 .45-1 1",
] as const;
export function IconDownload({ className }: GlyphProps) {
  return <Glyph d={DOWNLOAD_D} size={16} className={className} />;
}
/** SaveRounded */
const SAVE_D = [
  "M17.59 3.59c-.38-.38-.89-.59-1.42-.59H5c-1.11 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7.83c0-.53-.21-1.04-.59-1.41zM12 19c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3m1-10H7c-1.1 0-2-.9-2-2s.9-2 2-2h6c1.1 0 2 .9 2 2s-.9 2-2 2",
] as const;
export function IconSave({ className }: GlyphProps) {
  return <Glyph d={SAVE_D} size={16} className={className} />;
}
/** DescriptionRounded */
const FILETEXT_D = [
  "M14.59 2.59c-.38-.38-.89-.59-1.42-.59H6c-1.1 0-2 .9-2 2v16c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8.83c0-.53-.21-1.04-.59-1.41zM15 18H9c-.55 0-1-.45-1-1s.45-1 1-1h6c.55 0 1 .45 1 1s-.45 1-1 1m0-4H9c-.55 0-1-.45-1-1s.45-1 1-1h6c.55 0 1 .45 1 1s-.45 1-1 1m-2-6V3.5L18.5 9H14c-.55 0-1-.45-1-1",
] as const;
export function IconFileText({ className }: GlyphProps) {
  return <Glyph d={FILETEXT_D} size={16} className={className} />;
}
/** StorageRounded */
const DATABASE_D = [
  "M4 20h16c1.1 0 2-.9 2-2s-.9-2-2-2H4c-1.1 0-2 .9-2 2s.9 2 2 2m0-3h2v2H4zM2 6c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2s-.9-2-2-2H4c-1.1 0-2 .9-2 2m4 1H4V5h2zm-2 7h16c1.1 0 2-.9 2-2s-.9-2-2-2H4c-1.1 0-2 .9-2 2s.9 2 2 2m0-3h2v2H4z",
] as const;
export function IconDatabase({ className }: GlyphProps) {
  return <Glyph d={DATABASE_D} size={16} className={className} />;
}
