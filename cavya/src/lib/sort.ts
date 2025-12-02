import type { Prompt } from "./data";

type SortKey = keyof Pick<Prompt, "description" | "type" | "created_at">;

export function sortPrompts(
  prompts: Prompt[],
  sortKey: SortKey | null,
  sortDirection: "asc" | "desc" | null
): Prompt[] {
  if (!sortKey || !sortDirection) {
    return prompts;
  }

  return [...prompts].sort((a, b) => {
    const aValue = a[sortKey];
    const bValue = b[sortKey];

    if (sortDirection === "asc") {
      if (aValue < bValue) return -1;
      if (aValue > bValue) return 1;
      return 0;
    } else {
      if (aValue < bValue) return 1;
      if (aValue > bValue) return -1;
      return 0;
    }
  });
}
