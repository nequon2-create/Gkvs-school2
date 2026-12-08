-- ============================================================================
-- Migration 025: Scalability Indexes, Trigger Cleanup & Aggregation RPCs
-- Remediates 1,000-student truncation, N+1 query storms, and DB advisor lints
-- ============================================================================

-- 1. Missing FK & Composite Indexes
CREATE INDEX IF NOT EXISTS idx_fee_receipts_student_year ON public.fee_receipts (student_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_fee_receipts_created_by ON public.fee_receipts (created_by);
CREATE INDEX IF NOT EXISTS idx_student_enrollment_history_student ON public.student_enrollment_history (student_id);
CREATE INDEX IF NOT EXISTS idx_student_enrollment_history_year ON public.student_enrollment_history (academic_year_id);
CREATE INDEX IF NOT EXISTS idx_student_enrollment_history_class ON public.student_enrollment_history (class_id);
CREATE INDEX IF NOT EXISTS idx_student_fees_class ON public.student_fees (class_id);
CREATE INDEX IF NOT EXISTS idx_student_item_fees_class_year ON public.student_item_fees (class_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_certificates_student ON public.certificates (student_id);
CREATE INDEX IF NOT EXISTS idx_teacher_ratings_teacher ON public.teacher_ratings (teacher_id);
CREATE INDEX IF NOT EXISTS idx_student_attendance_marked_by ON public.student_attendance (marked_by);
CREATE INDEX IF NOT EXISTS idx_student_attendance_class_date ON public.student_attendance (class_id, date);
CREATE INDEX IF NOT EXISTS idx_teacher_attendance_marked_by ON public.teacher_attendance (marked_by);
CREATE INDEX IF NOT EXISTS idx_class_fees_year ON public.class_fees (academic_year_id);
CREATE INDEX IF NOT EXISTS idx_class_item_fees_year ON public.class_item_fees (academic_year_id);
CREATE INDEX IF NOT EXISTS idx_students_year_active_class ON public.students (academic_year_id, is_active, class_id);

-- 2. Drop duplicate update trigger on classes
DROP TRIGGER IF EXISTS classes_updated_at_trigger ON public.classes;

-- 3. Server-side Next Receipt Number helper (prevents client count(*)+1 race)
CREATE OR REPLACE FUNCTION public.get_next_receipt_numbers()
RETURNS TABLE (
    next_academic integer,
    next_item integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
    SELECT
        COALESCE(MAX(receipt_number) FILTER (WHERE COALESCE(receipt_type, 'academic') = 'academic'), 0) + 1 AS next_academic,
        COALESCE(MAX(item_receipt_number), 0) + 1 AS next_item
    FROM public.fee_receipts;
$$;

REVOKE ALL ON FUNCTION public.get_next_receipt_numbers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_next_receipt_numbers() TO authenticated, service_role;

-- 4. Server-side Billing Metrics RPC (avoids 1,000-row PostgREST truncation)
CREATE OR REPLACE FUNCTION public.get_billing_metrics(p_academic_year_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_academic_collected numeric := 0;
    v_item_collected numeric := 0;
    v_academic_pending numeric := 0;
    v_item_pending numeric := 0;
BEGIN
    SELECT
        COALESCE(SUM(amount_paid) FILTER (WHERE COALESCE(receipt_type, 'academic') = 'academic'), 0),
        COALESCE(SUM(amount_paid) FILTER (WHERE receipt_type = 'item'), 0)
    INTO v_academic_collected, v_item_collected
    FROM public.fee_receipts
    WHERE COALESCE(is_cancelled, false) = false
      AND (p_academic_year_id IS NULL OR academic_year_id = p_academic_year_id);

    SELECT COALESCE(SUM(GREATEST(0, COALESCE(amount_pending, 0))), 0)
    INTO v_academic_pending
    FROM public.student_fees sf
    JOIN public.students s ON s.id = sf.student_id
    WHERE COALESCE(s.is_active, true) = true
      AND (p_academic_year_id IS NULL OR sf.academic_year_id = p_academic_year_id);

    SELECT COALESCE(SUM(GREATEST(0, COALESCE(amount_pending, 0))), 0)
    INTO v_item_pending
    FROM public.student_item_fees sif
    JOIN public.students s ON s.id = sif.student_id
    WHERE COALESCE(s.is_active, true) = true
      AND (p_academic_year_id IS NULL OR sif.academic_year_id = p_academic_year_id);

    RETURN jsonb_build_object(
        'academicCollected', v_academic_collected,
        'itemCollected', v_item_collected,
        'totalCollected', v_academic_collected + v_item_collected,
        'academicPending', v_academic_pending,
        'itemPending', v_item_pending,
        'totalPending', v_academic_pending + v_item_pending
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_billing_metrics(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_billing_metrics(uuid) TO authenticated, service_role;

-- 5. Server-side Student Marks Averages RPC (replaces 1 + N queries in MarksPage)
CREATE OR REPLACE FUNCTION public.get_students_marks_averages(
    p_academic_year_id uuid DEFAULT NULL,
    p_class_id uuid DEFAULT NULL,
    p_exam_id uuid DEFAULT NULL,
    p_exam_slot text DEFAULT NULL
)
RETURNS TABLE (
    id uuid,
    full_name text,
    registration_number text,
    gender text,
    photo_url text,
    class_id uuid,
    class_name text,
    avg_marks integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
    SELECT
        s.id,
        s.full_name,
        COALESCE(s.registration_number, '') AS registration_number,
        s.gender,
        s.photo_url,
        s.class_id,
        c.class_name,
        CASE
            WHEN COALESCE(SUM(CASE WHEN COALESCE(m.max_marks, 0) > 0 THEN m.max_marks ELSE 100 END) FILTER (WHERE m.id IS NOT NULL), 0) > 0
            THEN ROUND(
                (SUM(m.marks_obtained) FILTER (WHERE m.id IS NOT NULL)
                 / SUM(CASE WHEN COALESCE(m.max_marks, 0) > 0 THEN m.max_marks ELSE 100 END) FILTER (WHERE m.id IS NOT NULL))
                * 100
            )::integer
            ELSE 0
        END AS avg_marks
    FROM public.students s
    LEFT JOIN public.classes c ON c.id = s.class_id
    LEFT JOIN public.marks m ON m.student_id = s.id
        AND (p_exam_id IS NULL OR m.exam_id = p_exam_id)
        AND (
            p_exam_slot IS NULL
            OR EXISTS (
                SELECT 1 FROM public.exams e
                WHERE e.id = m.exam_id
                  AND (
                      upper(COALESCE(e.exam_name, '')) = upper(p_exam_slot)
                      OR upper(COALESCE(e.exam_type, '')) = upper(p_exam_slot)
                  )
            )
        )
    WHERE COALESCE(s.is_active, true) = true
      AND (p_academic_year_id IS NULL OR s.academic_year_id = p_academic_year_id)
      AND (p_class_id IS NULL OR s.class_id = p_class_id)
    GROUP BY s.id, s.full_name, s.registration_number, s.gender, s.photo_url, s.class_id, c.class_name
    ORDER BY s.full_name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_students_marks_averages(uuid, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_students_marks_averages(uuid, uuid, uuid, text) TO authenticated, service_role;

-- 6. Server-side Class Attendance Counts RPC (replaces 1 + C queries in StudentAttendancePage)
CREATE OR REPLACE FUNCTION public.get_class_attendance_counts(
    p_academic_year_id uuid DEFAULT NULL,
    p_date date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
    class_id uuid,
    class_name text,
    section text,
    numeric_value integer,
    student_count bigint,
    present_count bigint,
    absent_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
    SELECT
        c.id AS class_id,
        c.class_name,
        c.section,
        c.numeric_value,
        COUNT(DISTINCT s.id) AS student_count,
        COUNT(DISTINCT sa.student_id) FILTER (WHERE sa.is_present = true) AS present_count,
        COUNT(DISTINCT sa.student_id) FILTER (WHERE sa.is_present = false) AS absent_count
    FROM public.classes c
    LEFT JOIN public.students s
        ON s.class_id = c.id
       AND COALESCE(s.is_active, true) = true
       AND (p_academic_year_id IS NULL OR s.academic_year_id = p_academic_year_id)
    LEFT JOIN public.student_attendance sa
        ON sa.student_id = s.id
       AND sa.date = p_date
    WHERE COALESCE(c.is_active, true) = true
      AND (p_academic_year_id IS NULL OR c.academic_year_id = p_academic_year_id)
    GROUP BY c.id, c.class_name, c.section, c.numeric_value
    ORDER BY c.numeric_value ASC NULLS LAST, c.class_name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_class_attendance_counts(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_class_attendance_counts(uuid, date) TO authenticated, service_role;

-- 7. Server-side Attendance Trends RPC (replaces 15-day / 30-day client raw row downloads)
CREATE OR REPLACE FUNCTION public.get_attendance_trends(
    p_days integer DEFAULT 15,
    p_class_id uuid DEFAULT NULL
)
RETURNS TABLE (
    att_date date,
    total_marked bigint,
    present_count bigint,
    absent_count bigint,
    percentage integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
    WITH dates AS (
        SELECT generate_series(
            CURRENT_DATE - (GREATEST(1, LEAST(p_days, 90)) - 1),
            CURRENT_DATE,
            interval '1 day'
        )::date AS d
    ),
    agg AS (
        SELECT
            sa.date AS d,
            COUNT(*) AS total_marked,
            COUNT(*) FILTER (WHERE sa.is_present = true) AS present_count,
            COUNT(*) FILTER (WHERE sa.is_present = false) AS absent_count
        FROM public.student_attendance sa
        WHERE sa.date >= CURRENT_DATE - (GREATEST(1, LEAST(p_days, 90)) - 1)
          AND (p_class_id IS NULL OR sa.class_id = p_class_id)
        GROUP BY sa.date
    )
    SELECT
        dates.d AS att_date,
        COALESCE(agg.total_marked, 0) AS total_marked,
        COALESCE(agg.present_count, 0) AS present_count,
        COALESCE(agg.absent_count, 0) AS absent_count,
        CASE
            WHEN COALESCE(agg.total_marked, 0) > 0
            THEN ROUND((agg.present_count::numeric / agg.total_marked::numeric) * 100)::integer
            ELSE 0
        END AS percentage
    FROM dates
    LEFT JOIN agg ON agg.d = dates.d
    ORDER BY dates.d ASC;
$$;

REVOKE ALL ON FUNCTION public.get_attendance_trends(integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_attendance_trends(integer, uuid) TO authenticated, service_role;
