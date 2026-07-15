export function resolveKeyboardNavigation(
  cellOrder: string[],
  currentCellId: string,
  key: "ArrowUp" | "ArrowDown"
): string {
  const currentIndex = cellOrder.indexOf(currentCellId);
  if (currentIndex < 0) {
    return cellOrder[0] ?? currentCellId;
  }

  if (key === "ArrowUp") {
    return cellOrder[Math.max(0, currentIndex - 1)] ?? currentCellId;
  }

  return cellOrder[Math.min(cellOrder.length - 1, currentIndex + 1)] ?? currentCellId;
}
