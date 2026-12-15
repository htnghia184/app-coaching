// Feature flags. Defaults keep production behaviour identical to the baseline
// coaching app: the IELTS module / learning-outcome subsystem is OFF unless the
// build explicitly sets VITE_ENABLE_MODULES=true AND the database migrations in
// docs/proposed/ have been reviewed and applied to that backend.

/** IELTS micro-module assignment, player, admin inventory and coach review. */
export const modulesEnabled = import.meta.env.VITE_ENABLE_MODULES === 'true';

/** Synthetic prototypes and local-only harness routes: dev server only. */
export const prototypesEnabled = import.meta.env.DEV;

/**
 * Coach "delete sent feedback" button. Needs the RPC clear_coaching_submission_review
 * from docs/proposed/coaching_clear_review_review_only.sql to exist on the backend.
 * Keep off until that SQL has been reviewed and applied.
 */
export const clearFeedbackEnabled = import.meta.env.VITE_ENABLE_CLEAR_FEEDBACK === 'true';
