-- Lock legacy helper & trigger functions against mutable search_path and anon execution

ALTER FUNCTION public.get_class_student_count(uuid) SET search_path = public;
ALTER FUNCTION public.get_student_attendance_percentage(uuid, date, date) SET search_path = public;
ALTER FUNCTION public.get_student_exam_average(uuid, uuid) SET search_path = public;
ALTER FUNCTION public.get_teacher_average_rating(uuid) SET search_path = public;
ALTER FUNCTION public.update_classes_updated_at() SET search_path = public;
ALTER FUNCTION public.update_student_fees_on_payment() SET search_path = public;
ALTER FUNCTION public.update_updated_at_column() SET search_path = public;

REVOKE ALL ON FUNCTION public.get_class_student_count(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_student_attendance_percentage(uuid, date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_student_exam_average(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_teacher_average_rating(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_classes_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_student_fees_on_payment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_class_student_count(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_student_attendance_percentage(uuid, date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_student_exam_average(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_teacher_average_rating(uuid) TO authenticated, service_role;
