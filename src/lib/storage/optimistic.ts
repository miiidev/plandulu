// Shared optimistic mutation helper (Stage C): one atomic pattern for
// apply-instantly → persist → revert-with-notice, used by the Now, Week
// and Plan screens so single-plan and multi-plan mutations stay
// consistent.

export interface OptimisticRun<T> {
  /** The optimistic value to apply immediately. */
  next: T;
  /** The previous value, restored when the write fails. */
  previous: T;
  /** The write itself (updatePlan / updatePlanRow …). */
  persist: (next: T) => Promise<void>;
}

export async function runOptimistic<T>(args: {
  apply: (next: T) => void;
  revert: (previous: T) => void;
  setNote?: (message: string) => void;
  run: OptimisticRun<T>;
  successMessage?: string;
}): Promise<void> {
  const { apply, revert, setNote, run, successMessage } = args;
  apply(run.next);
  if (successMessage && setNote) setNote(successMessage);
  try {
    await run.persist(run.next);
  } catch {
    revert(run.previous);
    if (setNote) {
      setNote("Could not save. Check your connection and try again.");
    }
  }
}
