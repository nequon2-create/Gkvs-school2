-- Allow admins to delete subjects even if referenced by exam_schedules
ALTER TABLE public.exam_schedules
DROP CONSTRAINT IF EXISTS exam_schedules_subject_id_fkey;

ALTER TABLE public.exam_schedules
ADD CONSTRAINT exam_schedules_subject_id_fkey
FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE CASCADE;
