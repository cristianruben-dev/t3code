interface EditingThread {
  readonly key: string;
  /** Only copies of one project can edit the same file. */
  readonly projectKey: string;
  readonly files: ReadonlySet<string>;
}

export interface SharedEdit {
  readonly from: string;
  readonly to: string;
  readonly files: readonly string[];
}

/** Each pair of threads that edits the same files. */
export function sharedEdits(threads: readonly EditingThread[]): readonly SharedEdit[] {
  return threads.flatMap((thread, index) =>
    threads.slice(index + 1).flatMap((other): SharedEdit[] => {
      if (other.projectKey !== thread.projectKey) return [];
      const files = [...thread.files].filter((file) => other.files.has(file));
      return files.length === 0 ? [] : [{ from: thread.key, to: other.key, files }];
    }),
  );
}
