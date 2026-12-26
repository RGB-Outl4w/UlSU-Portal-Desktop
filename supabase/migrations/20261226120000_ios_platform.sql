-- Allow iOS in the existing opt-in reports and platform-specific notices.
-- Preserve null for notices addressed to all platforms and keep all RLS policies.
alter table public.announcements
  drop constraint announcements_platform_check,
  add constraint announcements_platform_check check (platform in ('win32', 'darwin', 'android', 'ios'));

alter table public.reports
  drop constraint reports_platform_check,
  add constraint reports_platform_check check (platform in ('win32', 'darwin', 'android', 'ios'));
