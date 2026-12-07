// The name tapped for the task in progress on a café tablet (decision 0013, step S4c). The
// staff screen sets it when a task starts ("Who's this?" or Skip) and clears it when the task
// ends, so nothing is remembered for the next person. Waste, run-out and delivery saves send
// it; the server records it with the entry (staff-names.ts).
const HEADER = 'X-Pantrack-Staff-Name';
let current: string | null = null;

/** A listed name's id, 'skip', or null when the tablet didn't ask. */
export function startStaffTask(tapped: string | null) {
  current = tapped;
}

export function endStaffTask() {
  current = null;
}

export function staffTaskHeaders(): Record<string, string> {
  return current ? { [HEADER]: current } : {};
}
