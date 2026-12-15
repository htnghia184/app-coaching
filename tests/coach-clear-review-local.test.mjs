// Local-only test for docs/proposed/coaching_clear_review_review_only.sql. Run manually:
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54321 LOCAL_SUPABASE_ANON_KEY=... \
//   TEST_USER_PASSWORD=... node --test tests/coach-clear-review-local.test.mjs
// Needs the disposable accounts from scripts/provision-test-users.mjs and the proposed
// SQL applied to Supabase Local. Refuses any backend other than Supabase Local.
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const url = process.env.LOCAL_SUPABASE_URL;
const key = process.env.LOCAL_SUPABASE_ANON_KEY;
const password = process.env.TEST_USER_PASSWORD;
assert.equal(url, 'http://127.0.0.1:54321', 'Local backend only');
assert.ok(key && password, 'LOCAL_SUPABASE_ANON_KEY and TEST_USER_PASSWORD are required');

async function as(email) {
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  return { client, id: data.user.id };
}
const admin = await as('admin-test@e-master.vn');
const coachA = await as('teacher2@e-master.vn');
const coachB = await as('teacher3@e-master.vn');
const student = await as('student2@e-master.vn');

const enrollment = await admin.client.from('coaching_enrollments')
  .insert({ student_id: student.id, coach_id: coachA.id, program: 'IELTS', goal_label: 'clear review test' })
  .select('id').single();
assert.ifError(enrollment.error);

const clear = (who, id) => who.client.rpc('clear_coaching_submission_review', { p_submission_id: id });
const review = (id, text, requestRevision) => coachA.client.rpc('review_coaching_submission', {
  p_submission_id: id, p_feedback_text: text, p_feedback_score: 7, p_feedback_data: {}, p_request_revision: requestRevision });
const revisions = async id => (await admin.client.from('coaching_submission_revisions')
  .select('revision_number,review_status,feedback_text,reviewed_by').eq('submission_id', id).order('revision_number')).data;
const sub = async id => (await admin.client.from('coaching_submissions').select('*').eq('id', id).single()).data;

try {
  const plan = await coachA.client.from('coaching_weekly_plans')
    .insert({ enrollment_id: enrollment.data.id, week_number: 1, title: 'W1' }).select('id').single();
  assert.ifError(plan.error);
  const task = await coachA.client.from('coaching_tasks')
    .insert({ weekly_plan_id: plan.data.id, task_type: 'text', title: 'T', instructions: '', sequence: 1, is_required: true })
    .select('id').single();
  assert.ifError(task.error);
  const created = await admin.client.from('coaching_submissions')
    .insert({ task_id: task.data.id, student_id: student.id, text_response: 'v1', status: 'submitted', submitted_at: new Date().toISOString() })
    .select('id').single();
  assert.ifError(created.error);
  const id = created.data.id;

  // Nothing to clear before a review has been sent.
  assert.ok((await clear(coachA, id)).error, 'submitted (no feedback) cannot be cleared');

  assert.ifError((await review(id, 'Good job', false)).error);
  assert.equal((await sub(id)).status, 'reviewed');

  // Only the assigned coach may clear: not another coach, the student, or an admin.
  for (const who of [coachB, student, admin]) {
    assert.ok((await clear(who, id)).error, 'must be denied');
  }
  assert.equal((await sub(id)).status, 'reviewed', 'denied attempts changed nothing');

  // Assigned coach clears: back to submitted, feedback gone, no duplicate revision.
  const cleared = await clear(coachA, id);
  assert.ifError(cleared.error);
  assert.equal(cleared.data.status, 'submitted');
  assert.equal(cleared.data.feedback_text, null);
  assert.equal(cleared.data.feedback_score, null);
  assert.equal(cleared.data.reviewed_by, null);
  assert.equal(cleared.data.reviewed_at, null);
  assert.equal(cleared.data.text_response, 'v1', 'learner work untouched');
  let revs = await revisions(id);
  assert.equal(revs.length, 1, 'status trigger revision was removed');
  assert.equal(revs[0].review_status, 'pending');
  assert.equal(revs[0].feedback_text, null);
  assert.ok((await clear(coachA, id)).error, 'clearing twice is rejected');

  // Can be reviewed again after clearing, including a revision request.
  assert.ifError((await review(id, 'Please redo', true)).error);
  assert.equal((await sub(id)).status, 'revision_requested');
  assert.equal((await clear(coachA, id)).data.status, 'submitted');
  assert.equal((await revisions(id)).length, 1);
  assert.ifError((await review(id, 'Please redo', true)).error);

  // Learner resubmits (revision 2); clearing the second review leaves revision 1 feedback alone.
  assert.ifError((await student.client.rpc('update_own_coaching_submission', {
    p_submission_id: id, p_text_response: 'v2', p_storage_path: null, p_duration_seconds: null, p_submit: true })).error);
  assert.equal((await revisions(id)).length, 2);
  assert.ifError((await review(id, 'Better', false)).error);
  assert.equal((await clear(coachA, id)).data.status, 'submitted');
  revs = await revisions(id);
  assert.equal(revs.length, 2, 'real learner revisions are kept');
  assert.equal(revs[0].feedback_text, 'Please redo', 'older review feedback preserved');
  assert.equal(revs[1].review_status, 'pending');
  assert.equal(revs[1].feedback_text, null);
  assert.equal((await sub(id)).text_response, 'v2');

  // A learner draft (feedback still on the row) cannot be cleared.
  assert.ifError((await review(id, 'Again', true)).error);
  assert.ifError((await student.client.rpc('update_own_coaching_submission', {
    p_submission_id: id, p_text_response: 'v3 draft', p_storage_path: null, p_duration_seconds: null, p_submit: false })).error);
  assert.equal((await sub(id)).status, 'draft');
  assert.ok((await clear(coachA, id)).error, 'draft state is rejected');

  // Anonymous callers have no EXECUTE.
  const anon = createClient(url, key, { auth: { persistSession: false } });
  assert.ok((await anon.rpc('clear_coaching_submission_review', { p_submission_id: id })).error);
} finally {
  await admin.client.from('coaching_enrollments').delete().eq('id', enrollment.data.id);
}
console.log('clear review: all checks passed');
