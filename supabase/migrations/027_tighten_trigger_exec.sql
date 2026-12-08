-- Revoke direct RPC execute permissions from trigger/mock functions
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_profile_password_hash() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_mock_data() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.generate_mock_data() SET search_path = public;
ALTER FUNCTION public.update_enrollment_history_updated_at() SET search_path = public;
