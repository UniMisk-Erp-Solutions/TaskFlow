-- Leave approval rights, chosen by an admin per organisation:
--   'admin'               only an admin approves or rejects (how it worked before; the default)
--   'manager_then_admin'  the employee's team manager reviews first, then an admin gives the final approval
--   'manager'             the employee's team manager approves or rejects on their own
-- An admin can still decide any request at any time. Employees without a team manager, and managers' own leave,
-- always go straight to an admin.

alter table public.organizations
  add column if not exists leave_approval text not null default 'admin';

do $$ begin
  alter table public.organizations
    add constraint organizations_leave_approval_check check (leave_approval in ('admin', 'manager_then_admin', 'manager'));
exception when duplicate_object then null; end $$;

-- Where a pending request is waiting: 'manager' or 'admin'. Null on a pending request means the admin.
alter table public.leave_requests add column if not exists review_stage text;
do $$ begin
  alter table public.leave_requests
    add constraint leave_requests_review_stage_check check (review_stage is null or review_stage in ('manager', 'admin'));
exception when duplicate_object then null; end $$;

-- The manager's step, kept after the admin decides so the record shows both.
alter table public.leave_requests add column if not exists manager_reviewed_by uuid references public.profiles(id) on delete set null;
alter table public.leave_requests add column if not exists manager_reviewed_at timestamptz;
alter table public.leave_requests add column if not exists manager_note text;
do $$ begin
  alter table public.leave_requests
    add constraint leave_requests_manager_note_length check (manager_note is null or char_length(manager_note) <= 500);
exception when duplicate_object then null; end $$;

create index if not exists leave_requests_org_stage_idx on public.leave_requests (org_id, review_stage) where status = 'pending';

comment on column public.organizations.leave_approval is 'Who approves leave: admin | manager_then_admin | manager.';
comment on column public.leave_requests.review_stage is 'Pending requests: manager or admin (null = admin).';
