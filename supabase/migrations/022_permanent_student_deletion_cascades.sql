-- Migration: 022_permanent_student_deletion_cascades.sql
-- Description:
-- 1. Permanently delete the remaining Ramayya student records requested by admin.
-- 2. Clean up orphaned rows in marks, attendance, and certificates from previously deleted students.
-- 3. Add ON DELETE CASCADE foreign keys to public.students(id) for marks, attendance, and certificates
--    so future student deletions permanently remove all associated records.

BEGIN;

-- 1. Permanently delete the two remaining Ramayya student rows
DELETE FROM public.students
WHERE id IN (
    'e71a6130-82c5-46b1-87b8-f3d4181b0d1d',
    'fd249e82-4167-4498-b71e-60322af3137c'
);

-- 2. Clean up orphaned records from previously deleted students
DELETE FROM public.marks m
WHERE NOT EXISTS (SELECT 1 FROM public.students s WHERE s.id = m.student_id);

DELETE FROM public.attendance a
WHERE NOT EXISTS (SELECT 1 FROM public.students s WHERE s.id = a.student_id);

DELETE FROM public.certificates c
WHERE NOT EXISTS (SELECT 1 FROM public.students s WHERE s.id = c.student_id);

-- 3. Ensure ON DELETE CASCADE foreign keys exist on marks, attendance, and certificates
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'marks_student_id_fkey'
          AND table_schema = 'public'
          AND table_name = 'marks'
    ) THEN
        ALTER TABLE public.marks
            ADD CONSTRAINT marks_student_id_fkey
            FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'attendance_student_id_fkey'
          AND table_schema = 'public'
          AND table_name = 'attendance'
    ) THEN
        ALTER TABLE public.attendance
            ADD CONSTRAINT attendance_student_id_fkey
            FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'certificates_student_id_fkey'
          AND table_schema = 'public'
          AND table_name = 'certificates'
    ) THEN
        ALTER TABLE public.certificates
            ADD CONSTRAINT certificates_student_id_fkey
            FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;
    END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
