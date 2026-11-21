// Icons: Material "Rounded" (@mui/icons-material), chosen with the owner for Tahap 1. Why this set:
// its rounded terminals match IBM Plex Sans at 13px, it ships offline as plain SVG, and it has
// literal glyphs for this domain (a tree for the model, a table for results, a document for
// Chapter IV). Each icon names its action: it sits next to a text label, or has an aria-label and
// a tooltip. No icon is decorative. IconBrandMark is SEMora's own mark (scripts/make-icon.py).
import AccountTreeRounded from "@mui/icons-material/AccountTreeRounded";
import AlignHorizontalLeftRounded from "@mui/icons-material/AlignHorizontalLeftRounded";
import AddCircleOutlineRounded from "@mui/icons-material/AddCircleOutlineRounded";
import CheckRounded from "@mui/icons-material/CheckRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import DescriptionRounded from "@mui/icons-material/DescriptionRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import DragIndicatorRounded from "@mui/icons-material/DragIndicatorRounded";
import FitScreenRounded from "@mui/icons-material/FitScreenRounded";
import FolderOpenRounded from "@mui/icons-material/FolderOpenRounded";
import GridOnRounded from "@mui/icons-material/GridOnRounded";
import GridViewRounded from "@mui/icons-material/GridViewRounded";
import HubRounded from "@mui/icons-material/HubRounded";
import KeyboardArrowDownRounded from "@mui/icons-material/KeyboardArrowDownRounded";
import NearMeRounded from "@mui/icons-material/NearMeRounded";
import PlayArrowRounded from "@mui/icons-material/PlayArrowRounded";
import RedoRounded from "@mui/icons-material/RedoRounded";
import SaveRounded from "@mui/icons-material/SaveRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import StorageRounded from "@mui/icons-material/StorageRounded";
import TableChartRounded from "@mui/icons-material/TableChartRounded";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import UndoRounded from "@mui/icons-material/UndoRounded";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;
type MuiWrapProps = { className?: string };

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

const sz: SvgIconProps["sx"] = { fontSize: 16 };
const szSm: SvgIconProps["sx"] = { fontSize: 14 };

export function IconFolderOpen({ className }: MuiWrapProps) {
  return <FolderOpenRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconDiagram({ className }: MuiWrapProps) {
  return <AccountTreeRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconTable({ className }: MuiWrapProps) {
  return <TableChartRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconPlay({ className }: MuiWrapProps) {
  return <PlayArrowRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconAlign({ className }: MuiWrapProps) {
  return <AlignHorizontalLeftRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconChevronDown({ className }: MuiWrapProps) {
  return <KeyboardArrowDownRounded className={className} sx={szSm} aria-hidden="true" />;
}
export function IconCursor({ className }: MuiWrapProps) {
  return <NearMeRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconPath({ className }: MuiWrapProps) {
  return <TrendingUpRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconPlusCircle({ className }: MuiWrapProps) {
  return <AddCircleOutlineRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconGroup({ className }: MuiWrapProps) {
  return <GridViewRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconLayout({ className }: MuiWrapProps) {
  return <HubRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconUndo({ className }: MuiWrapProps) {
  return <UndoRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconRedo({ className }: MuiWrapProps) {
  return <RedoRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconTrash({ className }: MuiWrapProps) {
  return <DeleteOutlineRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconFit({ className }: MuiWrapProps) {
  return <FitScreenRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconSearch({ className }: MuiWrapProps) {
  return <SearchRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconX({ className }: MuiWrapProps) {
  return <CloseRounded className={className} sx={szSm} aria-hidden="true" />;
}
export function IconGrip({ className }: MuiWrapProps) {
  return <DragIndicatorRounded className={className} sx={szSm} aria-hidden="true" />;
}
export function IconCopy({ className }: MuiWrapProps) {
  return <ContentCopyRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconCheck({ className }: MuiWrapProps) {
  return <CheckRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconGrid({ className }: MuiWrapProps) {
  return <GridOnRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconDownload({ className }: MuiWrapProps) {
  return <DownloadRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconSave({ className }: MuiWrapProps) {
  return <SaveRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconFileText({ className }: MuiWrapProps) {
  return <DescriptionRounded className={className} sx={sz} aria-hidden="true" />;
}
export function IconDatabase({ className }: MuiWrapProps) {
  return <StorageRounded className={className} sx={sz} aria-hidden="true" />;
}
