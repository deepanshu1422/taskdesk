// The sidebar's search box: one rule for the app (App.tsx) and the service's search of the whole archive
// (server/tasklist.ts), so the app never hides a task the service found. Pure, tested in tasksearch.test.ts.

export type Searchable = { id: string; title?: string; prompt?: string; brief?: string; cwd?: string; status?: string };

/** What the service found in the archive for one search. */
export type ArchiveFound = { q: string; ids: ReadonlySet<string> };

/** Every word somewhere in the task's title, prompt, brief, folder or id. */
export function matchesSearch(t: Searchable, q: string): boolean {
  const hay = `${t.title ?? ''} ${t.prompt ?? ''} ${t.brief ?? ''} ${t.cwd ?? ''} ${t.id}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

/**
 * Whether a task shows for what is in the search box: it matches here, or it is an archived one the service found for
 * this very search. The list holds an archived task's prompt and brief cut (server/tasklist.ts ARCHIVED_TEXT), so a
 * word further down is only known to the service.
 */
export const showsInSearch = (t: Searchable, q: string, found: ArchiveFound) =>
  matchesSearch(t, q) || (t.status === 'archived' && found.q === q.trim() && found.ids.has(t.id));

/**
 * Asks the service for one search after a short pause. The returned cleanup drops the timer, and an answer that comes
 * after it: a slow answer for an earlier search must not take the place of a newer one.
 */
export function askArchive<P>(ask: () => Promise<P>, got: (page: P) => void, ms = 250): () => void {
  let stale = false;
  const timer = setTimeout(
    () =>
      void ask()
        .then((page) => {
          if (!stale) got(page);
        })
        .catch(() => {}),
    ms,
  );
  return () => {
    stale = true;
    clearTimeout(timer);
  };
}
