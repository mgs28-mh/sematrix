// Keyboard- and pointer-operable panel divider with persisted size helper.
import { type KeyboardEvent as ReactKeyboardEvent, useCallback, useEffect, useRef, useState } from "react";

const STEP = 16;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function usePersistedSize(
  key: string,
  fallback: number,
  min: number,
  max: number,
): [number, (next: number) => void] {
  const [size, setSize] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(key));
      if (Number.isFinite(saved) && saved > 0) return clamp(saved, min, max);
    } catch {
      // Storage unavailable; fall back to default.
    }
    return clamp(fallback, min, max);
  });

  const update = useCallback(
    (next: number) => {
      const clamped = clamp(next, min, max);
      setSize(clamped);
      try {
        localStorage.setItem(key, String(clamped));
      } catch {
        // Best-effort persistence.
      }
    },
    [key, min, max],
  );

  return [size, update];
}

export function Splitter({
  orientation = "vertical",
  side,
  size,
  min,
  max,
  setSize,
  label,
}: {
  orientation?: "vertical" | "horizontal";
  side: "left" | "right" | "bottom";
  size: number;
  min: number;
  max: number;
  setSize: (next: number) => void;
  label: string;
}) {
  const dragRef = useRef<{ startPos: number; startSize: number } | null>(null);

  useEffect(() => {
    const onMove = (event: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const delta =
        orientation === "horizontal"
          ? drag.startPos - event.clientY
          : side === "left"
            ? event.clientX - drag.startPos
            : drag.startPos - event.clientX;
      setSize(clamp(drag.startSize + delta, min, max));
    };
    const onUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [orientation, side, min, max, setSize]);

  function onMouseDown(event: React.MouseEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    dragRef.current = {
      startPos: orientation === "horizontal" ? event.clientY : event.clientX,
      startSize: size,
    };
    document.body.style.cursor = orientation === "horizontal" ? "row-resize" : "col-resize";
    document.body.style.userSelect = "none";
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? STEP * 3 : STEP;
    let next: number | null = null;
    if (orientation === "horizontal") {
      if (event.key === "ArrowUp") next = size + step;
      else if (event.key === "ArrowDown") next = size - step;
    } else {
      const grow = side === "left" ? "ArrowRight" : "ArrowLeft";
      const shrink = side === "left" ? "ArrowLeft" : "ArrowRight";
      if (event.key === grow) next = size + step;
      else if (event.key === shrink) next = size - step;
    }
    if (event.key === "Home") next = min;
    else if (event.key === "End") next = max;
    if (next === null) return;
    event.preventDefault();
    setSize(clamp(next, min, max));
  }

  return (
    <div
      className={orientation === "horizontal" ? "splitter horizontal" : "splitter"}
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={size}
      aria-valuemin={min}
      aria-valuemax={max}
      onMouseDown={onMouseDown}
      onKeyDown={onKeyDown}
    />
  );
}
