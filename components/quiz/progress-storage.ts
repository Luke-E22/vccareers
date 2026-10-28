/**
 * The sessionStorage key the quiz keeps its progress under, and the helper that clears it. A file of
 * its own, with no imports, so the results page's Retake can clear progress without pulling the
 * question set (progress.ts) into its bundle. progress.ts re-exports both.
 */

/** sessionStorage key: answers and position, so a refresh keeps your place (SPEC 8.1). */
export const QUIZ_STORAGE_KEY = "vcc-quiz-v1";

/** Clears saved progress. Call on Retake and after a finished quiz. Never throws (private mode). */
export function clearQuizProgress(): void {
  try {
    window.sessionStorage.removeItem(QUIZ_STORAGE_KEY);
  } catch {
    // Storage is blocked or missing: there is nothing to clear, and the quiz starts fresh anyway.
  }
}
