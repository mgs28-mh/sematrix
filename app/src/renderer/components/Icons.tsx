// Crisp 1.5px-stroke inline SVG icons for the SEMora workbench (offline, zero dependencies).
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: IconProps) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export function IconBrandMark(props: IconProps) {
  return (
    // Same drawing as the app icon (scripts/make-icon.py): two constructs with arrows into a third.
    <Icon width="18" height="18" {...props}>
      <ellipse cx="3.6" cy="4" rx="2.9" ry="1.9" fill="currentColor" stroke="none" />
      <ellipse cx="3.6" cy="12" rx="2.9" ry="1.9" fill="currentColor" stroke="none" />
      <ellipse cx="12.6" cy="8" rx="2.9" ry="2.1" fill="currentColor" stroke="none" />
      <path d="M5.9 5.3L8.06 6.36M5.9 10.7L8.06 9.64" strokeWidth="1.2" />
      <path
        d="M9.85 7.25L7.14 7.53L8.43 4.93Z M9.85 8.75L8.43 11.07L7.14 8.47Z"
        fill="currentColor"
        stroke="none"
      />
    </Icon>
  );
}

export function IconFolderOpen(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.8l1.4 1.5h4.8A1.5 1.5 0 0 1 14 6v1" />
      <path d="M2 6.5h12l-1.1 6a1.2 1.2 0 0 1-1.2 1H3.2a1.2 1.2 0 0 1-1.2-1z" />
    </Icon>
  );
}

export function IconDiagram(props: IconProps) {
  return (
    <Icon {...props}>
      <ellipse cx="4.5" cy="8" rx="2.5" ry="2" />
      <ellipse cx="11.5" cy="8" rx="2.5" ry="2" />
      <path d="M7 8h2" />
    </Icon>
  );
}

export function IconTable(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="2" y="3" width="12" height="10" rx="1" />
      <path d="M2 6.5h12M6.5 6.5V13" />
    </Icon>
  );
}

export function IconPlay(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 3.2L12.5 8l-8 4.8z" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function IconChevronDown(props: IconProps) {
  return (
    <Icon width="12" height="12" {...props}>
      <path d="M4 6l4 4 4-4" />
    </Icon>
  );
}

export function IconCursor(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 2.5l9 5.2-4.1 1.2-1.6 4.1z" />
    </Icon>
  );
}

export function IconPath(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 12.5L13 3.5" />
      <path d="M8.5 3.5H13V8" />
    </Icon>
  );
}

export function IconPlusCircle(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5.5v5M5.5 8h5" />
    </Icon>
  );
}

export function IconGroup(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="9" width="4.5" height="4.5" rx="1" />
    </Icon>
  );
}

export function IconLayout(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="2" y="3" width="3.5" height="3" rx="0.8" />
      <rect x="2" y="10" width="3.5" height="3" rx="0.8" />
      <rect x="10.5" y="6.5" width="3.5" height="3" rx="0.8" />
      <path d="M5.5 4.5L10.5 8M5.5 11.5L10.5 8" />
    </Icon>
  );
}

export function IconUndo(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 6H10a3.5 3.5 0 1 1 0 7H7" />
      <path d="M6.5 3.5L4 6l2.5 2.5" />
    </Icon>
  );
}

export function IconRedo(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M11.5 6H6a3.5 3.5 0 1 0 0 7h3" />
      <path d="M9.5 3.5L12 6l-2.5 2.5" />
    </Icon>
  );
}

export function IconTrash(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 4.5h10M6 4.5V3h4v1.5M5 4.5l.6 8.5h4.8l.6-8.5" />
    </Icon>
  );
}

export function IconFit(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 5.5V3h2.5M11 3h2.5v2.5M13.5 10.5V13H11M5 13H2.5v-2.5" />
    </Icon>
  );
}

export function IconSearch(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="7" cy="7" r="4.2" />
      <path d="M10.2 10.2L13.5 13.5" />
    </Icon>
  );
}

export function IconX(props: IconProps) {
  return (
    <Icon width="12" height="12" {...props}>
      <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
    </Icon>
  );
}

export function IconGrip(props: IconProps) {
  return (
    <Icon width="12" height="12" {...props}>
      <circle cx="5.5" cy="4" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="4" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="5.5" cy="8" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="8" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="5.5" cy="12" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="12" r="0.8" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function IconCopy(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="5" y="5" width="8" height="8" rx="1" />
      <path d="M3 10.5V3.5A1 1 0 0 1 4 2.5h7" />
    </Icon>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 8.5l3.2 3.2L13 4.8" />
    </Icon>
  );
}

export function IconSunMoon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="8" r="3.2" />
      <path d="M8 1.8v1.2M8 13v1.2M1.8 8H3M13 8h1.2M3.6 3.6l.9.9M11.5 11.5l.9.9M12.4 3.6l-.9.9M4.5 11.5l-.9.9" />
    </Icon>
  );
}

export function IconGrid(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 5.5h11M2.5 10.5h11M5.5 2.5v11M10.5 2.5v11" />
    </Icon>
  );
}

export function IconDownload(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 2.5v8M5 7.5L8 10.5l3-3M2.5 13h11" />
    </Icon>
  );
}

export function IconSave(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 2.5h8.5L13.5 4.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5z" />
      <path d="M5.5 2.5v3.5h4V2.5M5 13.5v-4h6v4" />
    </Icon>
  );
}

export function IconFileText(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 2.5h5.5L12.5 5.5V13a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5z" />
      <path d="M9.5 2.5v3h3M5.5 8h5M5.5 10.5h3.5" />
    </Icon>
  );
}

export function IconDatabase(props: IconProps) {
  return (
    <Icon {...props}>
      <ellipse cx="8" cy="4.2" rx="5" ry="1.8" />
      <path d="M3 4.2v7.6c0 1 2.2 1.8 5 1.8s5-.8 5-1.8V4.2" />
      <path d="M3 8c0 1 2.2 1.8 5 1.8s5-.8 5-1.8" />
    </Icon>
  );
}

export function IconLifebuoy(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="8" r="5.5" />
      <circle cx="8" cy="8" r="2.2" />
      <path d="M4.1 4.1l2.3 2.3M11.9 4.1L9.6 6.4M4.1 11.9l2.3-2.3M11.9 11.9L9.6 9.6" />
    </Icon>
  );
}
