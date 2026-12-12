/**
 * Run jobs with at most `limit` in flight. A worker may add more jobs (to
 * retry smaller pieces) through `push`, and may lower the limit through
 * `setLimit` (to back off when the server says it is busy).
 *
 * On the first thrown error no new jobs start; jobs already running finish,
 * then the error is thrown. Work that completed before that is kept by the
 * worker itself, so a rerun only has to do what is left.
 */
export interface QueueControl<T> {
  push(job: T): void;
  setLimit(limit: number): void;
}

export async function runQueue<T>(
  jobs: readonly T[],
  limit: number,
  worker: (job: T, control: QueueControl<T>) => Promise<void>
): Promise<void> {
  const queue = [...jobs];
  let max = Math.max(1, limit);
  let running = 0;
  let failure: { error: unknown } | undefined;

  await new Promise<void>((resolve) => {
    const control: QueueControl<T> = {
      push: (job) => queue.push(job),
      setLimit: (n) => {
        max = Math.max(1, n);
      },
    };
    const pump = () => {
      while (!failure && running < max && queue.length > 0) {
        const job = queue.shift()!;
        running++;
        worker(job, control)
          .catch((error) => {
            failure ??= { error };
          })
          .finally(() => {
            running--;
            pump();
          });
      }
      if (running === 0 && (failure || queue.length === 0)) {
        resolve();
      }
    };
    pump();
  });

  if (failure) {
    throw failure.error;
  }
}
