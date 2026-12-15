// Local-only RLS/data test for coach task edit + delete. Run manually:
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54321 LOCAL_SUPABASE_ANON_KEY=... \
//   TEST_USER_PASSWORD=... node --test tests/coach-task-edit-delete-local.test.mjs
// Requires the disposable accounts from scripts/provision-test-users.mjs.
// It writes (and cleans up) rows, so it refuses any backend except Supabase Local.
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
  .insert({ student_id: student.id, coach_id: coachA.id, program: 'IELTS', goal_label: 'task edit/delete test' })
  .select('id').single();
assert.ifError(enrollment.error);
const enrollmentId = enrollment.data.id;

try {
  const plan = await coachA.client.from('coaching_weekly_plans')
    .insert({ enrollment_id: enrollmentId, week_number: 1, title: 'W1' }).select('id').single();
  assert.ifError(plan.error);

  const newTask = async title => {
    const r = await coachA.client.from('coaching_tasks')
      .insert({ weekly_plan_id: plan.data.id, task_type: 'text', title, instructions: 'x', sequence: 1, due_at: null, is_required: true })
      .select('*').single();
    assert.ifError(r.error);
    return r.data;
  };
  // Same statements as updateTask() / deleteTask() in src/lib/coachingService.ts.
  const update = (who, id, patch) => who.client.from('coaching_tasks').update(patch).eq('id', id).select('*').maybeSingle();
  const remove = (who, id) => who.client.from('coaching_tasks').delete().eq('id', id).select('id');
  const exists = async id => (await admin.client.from('coaching_tasks').select('id').eq('id', id)).data.length === 1;

  // Assigned coach can edit; protected fields stay as they were.
  const task = await newTask('Original');
  const edited = await update(coachA, task.id, { title: 'Edited', instructions: 'new', due_at: '2026-12-31', is_required: false });
  assert.ifError(edited.error);
  assert.equal(edited.data.title, 'Edited');
  assert.equal(edited.data.is_required, false);
  assert.equal(edited.data.due_at.slice(0, 10), '2026-12-31');
  assert.equal(edited.data.task_type, 'text');
  assert.equal(edited.data.sequence, 1);
  assert.equal(edited.data.weekly_plan_id, plan.data.id);

  // Unassigned coach and the student: RLS filters the row, nothing changes.
  for (const who of [coachB, student]) {
    const u = await update(who, task.id, { title: 'Hacked' });
    assert.equal(u.data, null, 'update must affect no row');
    const d = await remove(who, task.id);
    assert.deepEqual(d.data ?? [], [], 'delete must affect no row');
  }
  assert.equal((await admin.client.from('coaching_tasks').select('title').eq('id', task.id).single()).data.title, 'Edited');

  // Delete without a submission.
  const del = await remove(coachA, task.id);
  assert.ifError(del.error);
  assert.equal(del.data.length, 1);
  assert.equal(await exists(task.id), false);
  // Deleting again is detectable (the UI reports an error instead of silently succeeding).
  assert.deepEqual((await remove(coachA, task.id)).data, []);

  // Delete with a submission cascades to submission and revisions.
  const withSub = await newTask('With submission');
  const sub = await admin.client.from('coaching_submissions')
    .insert({ task_id: withSub.id, student_id: student.id, text_response: 'answer', status: 'submitted', submitted_at: new Date().toISOString() })
    .select('id').single();
  assert.ifError(sub.error);
  const revisionsBefore = (await admin.client.from('coaching_submission_revisions').select('id').eq('task_id', withSub.id)).data.length;
  assert.ok(revisionsBefore >= 1, 'a revision row is recorded for the submission');
  assert.equal((await remove(coachA, withSub.id)).data.length, 1);
  assert.equal((await admin.client.from('coaching_submissions').select('id').eq('id', sub.data.id)).data.length, 0);
  assert.equal((await admin.client.from('coaching_submission_revisions').select('id').eq('task_id', withSub.id)).data.length, 0);
} finally {
  await admin.client.from('coaching_enrollments').delete().eq('id', enrollmentId);
}
console.log('coach task edit/delete: all checks passed');
