// Long work in short steps. A generator yields wherever it could stop for a
// frame, and whoever runs it decides how much of that fits into one.

export type Steps<R> = Generator<void, R>;

/** Run all of it now. */
export function finish<R>(steps: Generator<unknown, R>): R {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value as R;
  }
}
