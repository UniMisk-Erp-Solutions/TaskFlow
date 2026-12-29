-- Which "at a glance" boxes each person hides on their dashboard, set in Settings.
-- Shape: { "admin" | "manager" | "employee": { "split": bool, "desktop": [tile ids], "phone": [tile ids] } }
-- NULL means every box is shown. The row is already owner-only through notification_preferences' RLS policy.
ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS dashboard_tiles jsonb;

COMMENT ON COLUMN public.notification_preferences.dashboard_tiles IS
  'Dashboard stat tiles the user hides, per portal, optionally separate for phone. NULL = show all.';
