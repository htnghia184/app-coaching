-- REVIEW ONLY. Never run against production without separate owner approval.
-- Apply to Supabase Local first. Adds one RPC; changes no table, policy or trigger.
--
-- Purpose: let an assigned coach withdraw ("xóa") the feedback they already sent
-- for the CURRENT review of a submission, returning it to "submitted" so it can be
-- reviewed again. Older revisions keep their own feedback (history is untouched).
--
-- Why an RPC: coaches have no UPDATE policy on coaching_submissions and only SELECT
-- on coaching_submission_revisions (by design, see review_coaching_submission).
--
-- Trigger interaction: record_coaching_submission_revision_trigger inserts a new
-- revision whenever status becomes 'submitted'. Returning to 'submitted' is not a new
-- learner submission, so the revision the trigger just added is removed again in the
-- same transaction. The submission row is locked first, so a concurrent learner save
-- (update_own_coaching_submission) waits and cannot interleave.

create or replace function public.clear_coaching_submission_review(p_submission_id uuid)
returns public.coaching_submissions
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.coaching_submissions;
  last_revision integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if public.get_user_role() <> 'teacher' then
    raise exception 'Teacher role required';
  end if;

  -- Lock the row; only a reviewed / revision_requested submission of an enrollment
  -- assigned to this coach qualifies.
  perform 1
  from public.coaching_submissions cs
  where cs.id = p_submission_id
    and cs.status in ('reviewed', 'revision_requested')
    and exists (
      select 1
      from public.coaching_tasks ct
      join public.coaching_weekly_plans cwp on cwp.id = ct.weekly_plan_id
      join public.coaching_enrollments ce on ce.id = cwp.enrollment_id
      where ct.id = cs.task_id
        and ce.coach_id = auth.uid()
    )
  for update;

  if not found then
    raise exception
      'Submission not found, has no sent feedback, or not assigned to this coach';
  end if;

  select coalesce(max(revision_number), 0)
  into last_revision
  from public.coaching_submission_revisions
  where submission_id = p_submission_id;

  -- review_coaching_submission attaches feedback to the newest revision.
  update public.coaching_submission_revisions
  set feedback_text = null,
      feedback_score = null,
      feedback_data = '{}'::jsonb,
      reviewed_by = null,
      reviewed_at = null,
      review_status = 'pending'
  where submission_id = p_submission_id
    and revision_number = last_revision;

  update public.coaching_submissions
  set feedback_text = null,
      feedback_score = null,
      feedback_data = '{}'::jsonb,
      reviewed_by = null,
      reviewed_at = null,
      status = 'submitted',
      updated_at = now()
  where id = p_submission_id
  returning * into result;

  -- Remove the revision the status trigger just recorded (not a new submission).
  delete from public.coaching_submission_revisions
  where submission_id = p_submission_id
    and revision_number > last_revision;

  return result;
end;
$$;

revoke all on function public.clear_coaching_submission_review(uuid) from public, anon;
grant execute on function public.clear_coaching_submission_review(uuid) to authenticated;
