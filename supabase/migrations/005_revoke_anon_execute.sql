-- Follow-up to 004_security_hardening.sql: Supabase auto-grants EXECUTE to
-- `anon` and `authenticated` on new public-schema functions by default —
-- a role-specific grant, not just the PUBLIC pseudo-role. 004's
-- `revoke ... from public` therefore did not remove anon's explicit grant,
-- as confirmed by inspecting pg_proc.proacl directly after applying it.
-- Revoke from anon by name — authenticated keeps EXECUTE, which is
-- sufficient for RLS policy evaluation on the tables that reference
-- sd_is_collaborator (see docs/decisions/ADR-011-collaboration.md).
revoke execute on function public.sd_is_collaborator(uuid, text) from anon;
