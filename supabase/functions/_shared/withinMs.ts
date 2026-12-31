/**
 * `work`'s answer if it arrives within `ms`, otherwise a rejection saying it
 * did not. The work is not stopped (a fetch already has its own time limit):
 * its late answer is dropped, and a late failure does not surface as an
 * unhandled rejection. `onLate` runs once, at the moment the wait ends.
 */
export function withinMs<T>(work: Promise<T>, ms: number, onLate?: () => void): Promise<T> {
  work.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onLate?.();
      reject(new Error(`no answer in ${ms} ms`));
    }, ms);
  });
  return Promise.race([work, tooSlow]).finally(() => clearTimeout(timer));
}
