import type { CSSProperties, ReactElement } from "react";

import { combineClassNames, combineStyles } from "./styling";

export interface VirtualWindowInput {
  itemCount: number;
  rowHeight: number;
  viewportHeight: number;
  scrollTop: number;
  overscan?: number;
}

export interface VirtualWindow {
  startIndex: number;
  endIndex: number;
}

export function computeVirtualWindow(input: VirtualWindowInput): VirtualWindow {
  const overscan = input.overscan ?? 2;
  const firstVisible = Math.floor(input.scrollTop / input.rowHeight);
  const visibleCount = Math.ceil(input.viewportHeight / input.rowHeight);

  const startIndex = Math.max(0, firstVisible - overscan);
  const endIndex = Math.min(input.itemCount - 1, firstVisible + visibleCount - 1 + overscan);

  return {
    startIndex,
    endIndex
  };
}

export interface VirtualizedCellListProps<TCell extends { id: string }> {
  cells: TCell[];
  rowHeight: number;
  viewportHeight: number;
  scrollTop: number;
  overscan?: number;
  className?: string;
  style?: CSSProperties;
  rowClassName?: string;
  rowStyle?: CSSProperties;
  renderCell(cell: TCell): ReactElement;
}

export function VirtualizedCellList<TCell extends { id: string }>(props: VirtualizedCellListProps<TCell>) {
  const window = computeVirtualWindow({
    itemCount: props.cells.length,
    rowHeight: props.rowHeight,
    viewportHeight: props.viewportHeight,
    scrollTop: props.scrollTop,
    overscan: props.overscan
  });

  const slice = props.cells.slice(window.startIndex, window.endIndex + 1);

  return (
    <div
      className={combineClassNames("notebook-virtualized-cell-list", props.className)}
      style={combineStyles({ height: props.viewportHeight, overflow: "hidden" }, props.style)}
      data-virtual-start={window.startIndex}
    >
      {slice.map((cell) => (
        <div
          key={cell.id}
          className={combineClassNames("notebook-virtualized-cell-list__row", props.rowClassName)}
          style={combineStyles({ height: props.rowHeight }, props.rowStyle)}
        >
          {props.renderCell(cell)}
        </div>
      ))}
    </div>
  );
}
