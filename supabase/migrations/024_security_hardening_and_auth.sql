-- ============================================================================
-- Migration 024: Security Hardening, Hashed Passwords & Role-Scoped RLS
-- Remediates Play Store / Production P0 security blockers:
-- 1. Hashes plain-text student/teacher passwords with bcrypt (extensions.crypt)
-- 2. Adds students.user_id for real Supabase Auth JWT sessions from mobile-login
-- 3. Replaces open {public} RLS policies with role-scoped authenticated policies
-- 4. Locks down SECURITY DEFINER RPCs (promote_students, handle_new_user)
-- 5. Hardens storage buckets & storage.objects policies + creates school-assets
-- ============================================================================

-- 1. Ensure columns exist on students & teachers
ALTER TABLE public.students
    ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS password_hash text;

ALTER TABLE public.teachers
    ADD COLUMN IF NOT EXISTS password_hash text;

CREATE INDEX IF NOT EXISTS idx_students_user_id ON public.students(user_id);
CREATE INDEX IF NOT EXISTS idx_teachers_user_id ON public.teachers(user_id);

-- 2. Backfill existing plain-text passwords into bcrypt hashes & scrub plain text
UPDATE public.students
SET
    password_hash = extensions.crypt(password, extensions.gen_salt('bf')),
    password = NULL
WHERE password IS NOT NULL AND btrim(password) <> '';

UPDATE public.teachers
SET
    password_hash = extensions.crypt(password, extensions.gen_salt('bf')),
    password = NULL
WHERE password IS NOT NULL AND btrim(password) <> '';

-- 3. Trigger to auto-hash passwords on INSERT/UPDATE and never persist plain text
CREATE OR REPLACE FUNCTION public.sync_profile_password_hash()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
BEGIN
    IF NEW.password IS NOT NULL AND btrim(NEW.password) <> '' THEN
        NEW.password_hash := extensions.crypt(NEW.password, extensions.gen_salt('bf'));
        NEW.password := NULL;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_students_hash_password ON public.students;
CREATE TRIGGER trg_students_hash_password
    BEFORE INSERT OR UPDATE ON public.students
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_profile_password_hash();

DROP TRIGGER IF EXISTS trg_teachers_hash_password ON public.teachers;
CREATE TRIGGER trg_teachers_hash_password
    BEFORE INSERT OR UPDATE ON public.teachers
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_profile_password_hash();

-- 4. Role & Identity Helper Functions (initplan-friendly)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.users
        WHERE id = (SELECT auth.uid())
          AND role = 'admin'::public.user_role
    );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
    SELECT (
        EXISTS (
            SELECT 1
            FROM public.users
            WHERE id = (SELECT auth.uid())
              AND role = 'teacher'::public.user_role
        )
        OR EXISTS (
            SELECT 1
            FROM public.teachers
            WHERE user_id = (SELECT auth.uid())
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.my_student_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
    SELECT id
    FROM public.students
    WHERE user_id = (SELECT auth.uid())
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.my_teacher_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
    SELECT id
    FROM public.teachers
    WHERE user_id = (SELECT auth.uid())
    LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_teacher() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_teacher() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.my_student_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_student_id() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.my_teacher_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_teacher_id() TO authenticated, service_role;

-- 5. Lock down handle_new_user() — never allow client signup to elevate to admin
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
    INSERT INTO public.users (id, email, role, full_name)
    VALUES (
        NEW.id,
        NEW.email,
        'student'::public.user_role,
        COALESCE(NEW.raw_user_meta_data->>'full_name', '')
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

-- 6. Lock down promote_students() & rewrite as set-based SQL
CREATE OR REPLACE FUNCTION public.promote_students(
    p_student_ids uuid[],
    p_new_class_id uuid,
    p_new_academic_year_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: only administrators may promote students';
    END IF;

    IF p_student_ids IS NULL OR array_length(p_student_ids, 1) IS NULL THEN
        RETURN;
    END IF;

    INSERT INTO public.student_enrollment_history (student_id, academic_year_id, class_id, status)
    SELECT s.id, s.academic_year_id, s.class_id, 'completed'
    FROM public.students s
    WHERE s.id = ANY(p_student_ids)
      AND s.academic_year_id IS NOT NULL;

    UPDATE public.students
    SET
        class_id = p_new_class_id,
        academic_year_id = p_new_academic_year_id,
        updated_at = timezone('utc'::text, now())
    WHERE id = ANY(p_student_ids);
END;
$$;

REVOKE ALL ON FUNCTION public.promote_students(uuid[], uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_students(uuid[], uuid, uuid) TO authenticated, service_role;

-- Restrict helper functions from anon
REVOKE ALL ON FUNCTION public.get_user_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_role(uuid) TO authenticated, service_role;

-- 7. Service-role-only credential verification RPC for mobile-login Edge Function
CREATE OR REPLACE FUNCTION public.verify_mobile_credentials(
    p_role text,
    p_login_id text,
    p_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
    v_clean_id text := btrim(COALESCE(p_login_id, ''));
    v_teacher record;
    v_student record;
BEGIN
    IF v_clean_id = '' OR COALESCE(p_password, '') = '' THEN
        RETURN NULL;
    END IF;

    IF p_role = 'teacher' THEN
        SELECT
            id, user_id, full_name, login_id, registration_number,
            subjects, phone, email, photo_url, password_hash, password
        INTO v_teacher
        FROM public.teachers
        WHERE lower(btrim(COALESCE(login_id, ''))) = lower(v_clean_id)
           OR lower(btrim(COALESCE(registration_number, ''))) = lower(v_clean_id)
        LIMIT 1;

        IF NOT FOUND THEN
            RETURN NULL;
        END IF;

        IF v_teacher.password_hash IS NOT NULL THEN
            IF v_teacher.password_hash <> extensions.crypt(p_password, v_teacher.password_hash) THEN
                RETURN NULL;
            END IF;
        ELSIF v_teacher.password IS NOT NULL THEN
            IF v_teacher.password <> p_password THEN
                RETURN NULL;
            END IF;
        ELSE
            RETURN NULL;
        END IF;

        RETURN jsonb_build_object(
            'id', v_teacher.id,
            'user_id', v_teacher.user_id,
            'role', 'teacher',
            'full_name', v_teacher.full_name,
            'login_id', v_teacher.login_id,
            'registration_number', v_teacher.registration_number,
            'subjects', to_jsonb(v_teacher.subjects),
            'phone', v_teacher.phone,
            'email', v_teacher.email,
            'photo_url', v_teacher.photo_url
        );
    ELSE
        SELECT
            id, user_id, full_name, login_id, registration_number,
            class_id, roll_number, academic_year_id, photo_url,
            is_active, password_hash, password
        INTO v_student
        FROM public.students
        WHERE COALESCE(is_active, true) = true
          AND (
              lower(btrim(COALESCE(login_id, ''))) = lower(v_clean_id)
              OR lower(btrim(COALESCE(registration_number, ''))) = lower(v_clean_id)
          )
        LIMIT 1;

        IF NOT FOUND THEN
            RETURN NULL;
        END IF;

        IF v_student.password_hash IS NOT NULL THEN
            IF v_student.password_hash <> extensions.crypt(p_password, v_student.password_hash) THEN
                RETURN NULL;
            END IF;
        ELSIF v_student.password IS NOT NULL THEN
            IF v_student.password <> p_password THEN
                RETURN NULL;
            END IF;
        ELSE
            RETURN NULL;
        END IF;

        RETURN jsonb_build_object(
            'id', v_student.id,
            'user_id', v_student.user_id,
            'role', CASE WHEN p_role = 'parent' THEN 'parent' ELSE 'student' END,
            'full_name', v_student.full_name,
            'login_id', COALESCE(v_student.login_id, v_student.registration_number),
            'registration_number', v_student.registration_number,
            'class_id', v_student.class_id,
            'roll_number', v_student.roll_number,
            'academic_year_id', v_student.academic_year_id,
            'photo_url', v_student.photo_url
        );
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_mobile_credentials(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_mobile_credentials(text, text, text) TO service_role;

-- 8. Safe RPCs for Parent Teacher Directory & Class Arena Leaderboard (no PII leak)
CREATE OR REPLACE FUNCTION public.get_teacher_directory()
RETURNS TABLE (
    id uuid,
    full_name text,
    subjects text[],
    photo_url text,
    qualification text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
    SELECT t.id, t.full_name, t.subjects, t.photo_url, t.qualification
    FROM public.teachers t
    ORDER BY t.full_name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_teacher_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_teacher_directory() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_class_arena_leaderboard(
    p_class_id uuid,
    p_academic_year_id uuid DEFAULT NULL,
    p_exam_id uuid DEFAULT NULL
)
RETURNS TABLE (
    student_id uuid,
    full_name text,
    photo_url text,
    avg_marks integer,
    total_obtained numeric,
    total_max numeric,
    rank integer,
    subjects jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
    IF NOT (
        public.is_admin()
        OR public.is_teacher()
        OR EXISTS (
            SELECT 1 FROM public.students s
            WHERE s.user_id = (SELECT auth.uid()) AND s.class_id = p_class_id
        )
    ) THEN
        RAISE EXCEPTION 'Unauthorized to view class leaderboard';
    END IF;

    RETURN QUERY
    WITH class_students AS (
        SELECT s.id, s.full_name, s.photo_url
        FROM public.students s
        WHERE s.class_id = p_class_id
          AND COALESCE(s.is_active, true) = true
          AND (p_academic_year_id IS NULL OR s.academic_year_id = p_academic_year_id)
    ),
    student_marks AS (
        SELECT
            m.student_id,
            sub.subject_name,
            COALESCE(sub.subject_code, '') AS subject_code,
            m.marks_obtained,
            CASE WHEN COALESCE(m.max_marks, 0) > 0 THEN m.max_marks ELSE 100 END AS max_marks,
            COALESCE(m.grade, 'C') AS grade
        FROM public.marks m
        JOIN public.exams e ON e.id = m.exam_id
        JOIN public.subjects sub ON sub.id = m.subject_id
        JOIN class_students cs ON cs.id = m.student_id
        WHERE e.is_published = true
          AND (p_exam_id IS NULL OR m.exam_id = p_exam_id)
          AND (p_academic_year_id IS NULL OR e.academic_year_id = p_academic_year_id)
    ),
    aggregated AS (
        SELECT
            cs.id AS student_id,
            cs.full_name,
            cs.photo_url,
            COALESCE(SUM(sm.marks_obtained), 0) AS total_obtained,
            COALESCE(SUM(sm.max_marks), 0) AS total_max,
            CASE
                WHEN COALESCE(SUM(sm.max_marks), 0) > 0
                THEN ROUND((SUM(sm.marks_obtained) / SUM(sm.max_marks)) * 100)::integer
                ELSE 0
            END AS avg_marks,
            COALESCE(
                jsonb_agg(
                    jsonb_build_object(
                        'subject_name', sm.subject_name,
                        'subject_code', sm.subject_code,
                        'marks_obtained', sm.marks_obtained,
                        'max_marks', sm.max_marks,
                        'grade', sm.grade
                    )
                    ORDER BY sm.subject_name
                ) FILTER (WHERE sm.subject_name IS NOT NULL),
                '[]'::jsonb
            ) AS subjects
        FROM class_students cs
        LEFT JOIN student_marks sm ON sm.student_id = cs.id
        GROUP BY cs.id, cs.full_name, cs.photo_url
    )
    SELECT
        a.student_id,
        a.full_name,
        a.photo_url,
        a.avg_marks,
        a.total_obtained,
        a.total_max,
        DENSE_RANK() OVER (ORDER BY a.avg_marks DESC, a.total_obtained DESC)::integer AS rank,
        a.subjects
    FROM aggregated a
    ORDER BY rank ASC, a.full_name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_class_arena_leaderboard(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_class_arena_leaderboard(uuid, uuid, uuid) TO authenticated, service_role;

-- 9. Drop all permissive/duplicate policies across public tables & create clean role-scoped policies
DO $$
DECLARE
    pol record;
BEGIN
    FOR pol IN
        SELECT tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN (
              'academic_years', 'attendance', 'certificates', 'class_fees', 'class_item_fees',
              'classes', 'events', 'exam_schedules', 'exam_timetables', 'exams',
              'fee_payments', 'fee_receipts', 'fee_structure', 'homework', 'marks',
              'notifications', 'parents', 'school_settings', 'student_attendance',
              'student_enrollment_history', 'student_fees', 'student_item_fees',
              'students', 'subjects', 'teacher_attendance', 'teacher_ratings', 'teachers'
          )
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, pol.tablename);
    END LOOP;
END $$;

-- academic_years
CREATE POLICY ay_select_auth ON public.academic_years FOR SELECT TO authenticated USING (true);
CREATE POLICY ay_admin_all ON public.academic_years FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- classes
CREATE POLICY classes_select_auth ON public.classes FOR SELECT TO authenticated USING (true);
CREATE POLICY classes_admin_all ON public.classes FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- subjects
CREATE POLICY subjects_select_auth ON public.subjects FOR SELECT TO authenticated USING (true);
CREATE POLICY subjects_admin_all ON public.subjects FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- school_settings
CREATE POLICY settings_select_auth ON public.school_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY settings_admin_all ON public.school_settings FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- events
CREATE POLICY events_select_auth ON public.events FOR SELECT TO authenticated USING (true);
CREATE POLICY events_admin_all ON public.events FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- exam_timetables & exam_schedules
CREATE POLICY timetables_select_auth ON public.exam_timetables FOR SELECT TO authenticated USING (is_published = true OR (SELECT public.is_admin()) OR (SELECT public.is_teacher()));
CREATE POLICY timetables_admin_all ON public.exam_timetables FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY schedules_select_auth ON public.exam_schedules FOR SELECT TO authenticated USING (true);
CREATE POLICY schedules_admin_all ON public.exam_schedules FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- students (NO anon access; student sees only own row; teachers/admins manage active rosters)
CREATE POLICY students_admin_all ON public.students FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY students_select_scoped ON public.students FOR SELECT TO authenticated USING ((SELECT public.is_teacher()) OR user_id = (SELECT auth.uid()));
CREATE POLICY students_teacher_update ON public.students FOR UPDATE TO authenticated USING ((SELECT public.is_teacher())) WITH CHECK ((SELECT public.is_teacher()));

-- teachers (NO anon access; teacher sees own row; admin manages all)
CREATE POLICY teachers_admin_all ON public.teachers FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY teachers_select_own ON public.teachers FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- exams & marks
CREATE POLICY exams_staff_all ON public.exams FOR ALL TO authenticated USING ((SELECT public.is_admin()) OR (SELECT public.is_teacher())) WITH CHECK ((SELECT public.is_admin()) OR (SELECT public.is_teacher()));
CREATE POLICY exams_student_select ON public.exams FOR SELECT TO authenticated USING (is_published = true);

CREATE POLICY marks_staff_all ON public.marks FOR ALL TO authenticated USING ((SELECT public.is_admin()) OR (SELECT public.is_teacher())) WITH CHECK ((SELECT public.is_admin()) OR (SELECT public.is_teacher()));
CREATE POLICY marks_student_select ON public.marks FOR SELECT TO authenticated USING (
    student_id = (SELECT public.my_student_id())
    AND EXISTS (SELECT 1 FROM public.exams e WHERE e.id = marks.exam_id AND e.is_published = true)
);

-- homework
CREATE POLICY homework_staff_all ON public.homework FOR ALL TO authenticated USING ((SELECT public.is_admin()) OR (SELECT public.is_teacher())) WITH CHECK ((SELECT public.is_admin()) OR (SELECT public.is_teacher()));
CREATE POLICY homework_student_select ON public.homework FOR SELECT TO authenticated USING (
    class_id = (SELECT s.class_id FROM public.students s WHERE s.id = (SELECT public.my_student_id()))
);

-- student_attendance & attendance & teacher_attendance
CREATE POLICY sa_staff_all ON public.student_attendance FOR ALL TO authenticated USING ((SELECT public.is_admin()) OR (SELECT public.is_teacher())) WITH CHECK ((SELECT public.is_admin()) OR (SELECT public.is_teacher()));
CREATE POLICY sa_student_select ON public.student_attendance FOR SELECT TO authenticated USING (student_id = (SELECT public.my_student_id()));

CREATE POLICY attendance_staff_all ON public.attendance FOR ALL TO authenticated USING ((SELECT public.is_admin()) OR (SELECT public.is_teacher())) WITH CHECK ((SELECT public.is_admin()) OR (SELECT public.is_teacher()));

CREATE POLICY ta_admin_all ON public.teacher_attendance FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY ta_teacher_select ON public.teacher_attendance FOR SELECT TO authenticated USING (teacher_id = (SELECT public.my_teacher_id()));

-- teacher_ratings
CREATE POLICY ratings_admin_all ON public.teacher_ratings FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY ratings_select_scoped ON public.teacher_ratings FOR SELECT TO authenticated USING ((SELECT public.is_teacher()) OR parent_id = (SELECT public.my_student_id()) OR parent_id = (SELECT auth.uid()));
CREATE POLICY ratings_student_insert ON public.teacher_ratings FOR INSERT TO authenticated WITH CHECK (parent_id = (SELECT public.my_student_id()) OR parent_id = (SELECT auth.uid()));
CREATE POLICY ratings_student_update ON public.teacher_ratings FOR UPDATE TO authenticated USING (parent_id = (SELECT public.my_student_id()) OR parent_id = (SELECT auth.uid())) WITH CHECK (parent_id = (SELECT public.my_student_id()) OR parent_id = (SELECT auth.uid()));

-- billing / fees / receipts / certificates
CREATE POLICY class_fees_admin_all ON public.class_fees FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY class_fees_select_auth ON public.class_fees FOR SELECT TO authenticated USING (true);

CREATE POLICY class_item_fees_admin_all ON public.class_item_fees FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY class_item_fees_select_auth ON public.class_item_fees FOR SELECT TO authenticated USING (true);

CREATE POLICY fee_structure_admin_all ON public.fee_structure FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY fee_structure_select_auth ON public.fee_structure FOR SELECT TO authenticated USING (true);

CREATE POLICY student_fees_admin_all ON public.student_fees FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY student_fees_student_select ON public.student_fees FOR SELECT TO authenticated USING (student_id = (SELECT public.my_student_id()));

CREATE POLICY student_item_fees_admin_all ON public.student_item_fees FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY student_item_fees_student_select ON public.student_item_fees FOR SELECT TO authenticated USING (student_id = (SELECT public.my_student_id()));

CREATE POLICY fee_receipts_admin_all ON public.fee_receipts FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY fee_receipts_student_select ON public.fee_receipts FOR SELECT TO authenticated USING (student_id = (SELECT public.my_student_id()));

CREATE POLICY fee_payments_admin_all ON public.fee_payments FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY fee_payments_student_select ON public.fee_payments FOR SELECT TO authenticated USING (
    EXISTS (
        SELECT 1 FROM public.student_fees sf
        WHERE sf.id = fee_payments.student_fee_id
          AND sf.student_id = (SELECT public.my_student_id())
    )
);

CREATE POLICY certificates_admin_all ON public.certificates FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY certificates_student_select ON public.certificates FOR SELECT TO authenticated USING (student_id = (SELECT public.my_student_id()));

-- student_enrollment_history
CREATE POLICY seh_admin_all ON public.student_enrollment_history FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY seh_scoped_select ON public.student_enrollment_history FOR SELECT TO authenticated USING ((SELECT public.is_teacher()) OR student_id = (SELECT public.my_student_id()));

-- notifications
CREATE POLICY notifications_admin_all ON public.notifications FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY notifications_own_select ON public.notifications FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY notifications_own_update ON public.notifications FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- parents
CREATE POLICY parents_admin_all ON public.parents FOR ALL TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY parents_own_select ON public.parents FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- 10. Storage Bucket Configuration & storage.objects RLS Hardening
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('school-assets', 'school-assets', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

UPDATE storage.buckets
SET
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id IN ('teacher-photos', 'student-gallery', 'teacher-gallery', 'student-photos', 'profiles', 'avatars', 'school-assets');

DO $$
DECLARE
    pol record;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects;', pol.policyname);
    END LOOP;
END $$;

CREATE POLICY gkvs_storage_public_read
    ON storage.objects FOR SELECT TO public
    USING (bucket_id = ANY (ARRAY['teacher-photos', 'student-gallery', 'teacher-gallery', 'student-photos', 'profiles', 'avatars', 'school-assets']));

CREATE POLICY gkvs_storage_staff_insert
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = ANY (ARRAY['teacher-photos', 'student-gallery', 'teacher-gallery', 'student-photos', 'profiles', 'avatars', 'school-assets'])
        AND ((SELECT public.is_admin()) OR (SELECT public.is_teacher()))
    );

CREATE POLICY gkvs_storage_staff_update
    ON storage.objects FOR UPDATE TO authenticated
    USING (
        bucket_id = ANY (ARRAY['teacher-photos', 'student-gallery', 'teacher-gallery', 'student-photos', 'profiles', 'avatars', 'school-assets'])
        AND ((SELECT public.is_admin()) OR (SELECT public.is_teacher()))
    )
    WITH CHECK (
        bucket_id = ANY (ARRAY['teacher-photos', 'student-gallery', 'teacher-gallery', 'student-photos', 'profiles', 'avatars', 'school-assets'])
        AND ((SELECT public.is_admin()) OR (SELECT public.is_teacher()))
    );

CREATE POLICY gkvs_storage_staff_delete
    ON storage.objects FOR DELETE TO authenticated
    USING (
        bucket_id = ANY (ARRAY['teacher-photos', 'student-gallery', 'teacher-gallery', 'student-photos', 'profiles', 'avatars', 'school-assets'])
        AND ((SELECT public.is_admin()) OR (SELECT public.is_teacher()))
    );
