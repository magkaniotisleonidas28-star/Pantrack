/** One choice in a searchable list: its id is the saved value; label and detail are searched. */
export type SearchOption = { id: string; label: string; detail?: string };

/**
 * Whether a choice matches what was typed: every word must appear somewhere in
 * its label or detail (a Clover item ID, say), in any order and any case.
 */
export function matchesSearch(option: SearchOption, query: string) {
  const text = (option.label + ' ' + (option.detail ?? '')).toLocaleLowerCase();
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}
