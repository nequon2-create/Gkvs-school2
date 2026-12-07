-- Migration: 021_fix_fee_triggers_and_student_fees_cascade.sql
-- Description:
-- 1. Drop conflicting legacy trigger trg_final_billing_sync (proc_sync_billing_totals)
--    which summed item & cancelled receipts into student_fees and did not handle DELETE.
-- 2. Upgrade update_student_fees_on_receipt() to recalculate both OLD and NEW buckets
--    on INSERT, UPDATE, and DELETE, and keep payment_status in sync.
-- 3. Remove orphaned student_fees/student_item_fees rows for deleted students and add
--    ON DELETE CASCADE FK on student_fees(student_id).
-- 4. Recalculate all existing student_fees and student_item_fees balances from active receipts.

BEGIN;

-- 1. Remove conflicting legacy trigger & function
DROP TRIGGER IF EXISTS trg_final_billing_sync ON public.fee_receipts;
DROP FUNCTION IF EXISTS public.proc_sync_billing_totals();

-- 2. Helper to recalculate one student/year fee bucket cleanly
CREATE OR REPLACE FUNCTION public.recalculate_student_fee_balance(
    p_student_id UUID,
    p_academic_year_id UUID,
    p_receipt_type VARCHAR,
    p_item_type VARCHAR
)
RETURNS VOID AS $$
DECLARE
    v_total_paid NUMERIC;
BEGIN
    IF p_student_id IS NULL OR p_academic_year_id IS NULL THEN
        RETURN;
    END IF;

    IF (COALESCE(p_receipt_type, 'academic') = 'academic' OR p_item_type IS NULL) THEN
        SELECT COALESCE(SUM(amount_paid), 0)
        INTO v_total_paid
        FROM public.fee_receipts
        WHERE student_id = p_student_id
          AND academic_year_id = p_academic_year_id
          AND (receipt_type = 'academic' OR receipt_type IS NULL)
          AND (is_cancelled IS FALSE OR is_cancelled IS NULL);

        UPDATE public.student_fees
        SET amount_paid = v_total_paid,
            amount_pending = GREATEST(0, total_amount - v_total_paid),
            payment_status = CASE
                WHEN v_total_paid >= total_amount AND total_amount > 0 THEN 'Paid'
                WHEN v_total_paid > 0 THEN 'Partial'
                ELSE 'Pending'
            END,
            updated_at = NOW()
        WHERE student_id = p_student_id
          AND academic_year_id = p_academic_year_id;
    ELSE
        SELECT COALESCE(SUM(amount_paid), 0)
        INTO v_total_paid
        FROM public.fee_receipts
        WHERE student_id = p_student_id
          AND academic_year_id = p_academic_year_id
          AND receipt_type = 'item'
          AND item_type = p_item_type
          AND (is_cancelled IS FALSE OR is_cancelled IS NULL);

        UPDATE public.student_item_fees
        SET amount_paid = v_total_paid,
            amount_pending = GREATEST(0, amount_total - v_total_paid),
            updated_at = NOW()
        WHERE student_id = p_student_id
          AND academic_year_id = p_academic_year_id
          AND item_type = p_item_type;
    END IF;
END;
$$ LANGUAGE plpgsql;

-- 3. Trigger function handling INSERT, UPDATE (including item_type/student/cancel changes), and DELETE
CREATE OR REPLACE FUNCTION public.update_student_fees_on_receipt()
RETURNS TRIGGER AS $$
BEGIN
    IF (TG_OP = 'DELETE') THEN
        PERFORM public.recalculate_student_fee_balance(
            OLD.student_id,
            OLD.academic_year_id,
            COALESCE(OLD.receipt_type, 'academic'),
            OLD.item_type
        );
        RETURN OLD;
    ELSIF (TG_OP = 'UPDATE') THEN
        IF (
            OLD.student_id IS DISTINCT FROM NEW.student_id OR
            OLD.academic_year_id IS DISTINCT FROM NEW.academic_year_id OR
            COALESCE(OLD.receipt_type, 'academic') IS DISTINCT FROM COALESCE(NEW.receipt_type, 'academic') OR
            OLD.item_type IS DISTINCT FROM NEW.item_type
        ) THEN
            PERFORM public.recalculate_student_fee_balance(
                OLD.student_id,
                OLD.academic_year_id,
                COALESCE(OLD.receipt_type, 'academic'),
                OLD.item_type
            );
        END IF;

        PERFORM public.recalculate_student_fee_balance(
            NEW.student_id,
            NEW.academic_year_id,
            COALESCE(NEW.receipt_type, 'academic'),
            NEW.item_type
        );
        RETURN NEW;
    ELSE
        PERFORM public.recalculate_student_fee_balance(
            NEW.student_id,
            NEW.academic_year_id,
            COALESCE(NEW.receipt_type, 'academic'),
            NEW.item_type
        );
        RETURN NEW;
    END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_update_student_fees_on_receipt ON public.fee_receipts;
CREATE TRIGGER trg_update_student_fees_on_receipt
AFTER INSERT OR UPDATE OR DELETE ON public.fee_receipts
FOR EACH ROW
EXECUTE FUNCTION public.update_student_fees_on_receipt();

-- 4. Guard proc_sync_class_fees_to_students against negative amount_pending
CREATE OR REPLACE FUNCTION public.proc_sync_class_fees_to_students()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  INSERT INTO public.student_fees (
    student_id,
    class_id,
    academic_year_id,
    total_amount,
    amount_paid,
    amount_pending,
    payment_status,
    admission_fee,
    tuition_fee,
    betterment_fee,
    sports_fee,
    reading_room_fee,
    medical_fee,
    laboratory_fee,
    ave_fee,
    swf,
    tbf,
    examination_fee,
    fines,
    others
  )
  SELECT
    s.id,
    NEW.class_id,
    NEW.academic_year_id,
    NEW.total_fee,
    0,
    NEW.total_fee,
    'Pending',
    NEW.admission_fee,
    NEW.tuition_fee,
    NEW.betterment_fee,
    NEW.sports_fee,
    NEW.reading_room_fee,
    NEW.medical_fee,
    NEW.laboratory_fee,
    NEW.ave_fee,
    NEW.swf,
    NEW.tbf,
    NEW.examination_fee,
    NEW.fines,
    NEW.others
  FROM public.students s
  WHERE s.class_id = NEW.class_id AND s.is_active = true
  ON CONFLICT (student_id, academic_year_id) DO UPDATE SET
    class_id = EXCLUDED.class_id,
    total_amount = EXCLUDED.total_amount,
    amount_pending = GREATEST(0, EXCLUDED.total_amount - student_fees.amount_paid),
    payment_status = CASE
      WHEN student_fees.amount_paid >= EXCLUDED.total_amount AND EXCLUDED.total_amount > 0 THEN 'Paid'
      WHEN student_fees.amount_paid > 0 THEN 'Partial'
      ELSE 'Pending'
    END,
    admission_fee = EXCLUDED.admission_fee,
    tuition_fee = EXCLUDED.tuition_fee,
    betterment_fee = EXCLUDED.betterment_fee,
    sports_fee = EXCLUDED.sports_fee,
    reading_room_fee = EXCLUDED.reading_room_fee,
    medical_fee = EXCLUDED.medical_fee,
    laboratory_fee = EXCLUDED.laboratory_fee,
    ave_fee = EXCLUDED.ave_fee,
    swf = EXCLUDED.swf,
    tbf = EXCLUDED.tbf,
    examination_fee = EXCLUDED.examination_fee,
    fines = EXCLUDED.fines,
    others = EXCLUDED.others,
    updated_at = NOW();

  RETURN NEW;
END;
$function$;

-- 5. Delete orphaned student_fees & student_item_fees rows (deleted students) and add CASCADE FK
DELETE FROM public.student_fees sf
WHERE NOT EXISTS (SELECT 1 FROM public.students s WHERE s.id = sf.student_id);

DELETE FROM public.student_item_fees sif
WHERE NOT EXISTS (SELECT 1 FROM public.students s WHERE s.id = sif.student_id);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'student_fees_student_id_fkey'
          AND table_schema = 'public'
          AND table_name = 'student_fees'
    ) THEN
        ALTER TABLE public.student_fees
            ADD CONSTRAINT student_fees_student_id_fkey
            FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;
    END IF;
END $$;

-- 6. Recalculate all existing student_fees and student_item_fees rows from active receipts
UPDATE public.student_fees sf
SET amount_paid = COALESCE(sub.paid, 0),
    amount_pending = GREATEST(0, sf.total_amount - COALESCE(sub.paid, 0)),
    payment_status = CASE
        WHEN COALESCE(sub.paid, 0) >= sf.total_amount AND sf.total_amount > 0 THEN 'Paid'
        WHEN COALESCE(sub.paid, 0) > 0 THEN 'Partial'
        ELSE 'Pending'
    END,
    updated_at = NOW()
FROM (
    SELECT
        sf_inner.id,
        (
            SELECT COALESCE(SUM(fr.amount_paid), 0)
            FROM public.fee_receipts fr
            WHERE fr.student_id = sf_inner.student_id
              AND fr.academic_year_id = sf_inner.academic_year_id
              AND (fr.receipt_type = 'academic' OR fr.receipt_type IS NULL)
              AND (fr.is_cancelled IS FALSE OR fr.is_cancelled IS NULL)
        ) AS paid
    FROM public.student_fees sf_inner
) sub
WHERE sf.id = sub.id;

UPDATE public.student_item_fees sif
SET amount_paid = COALESCE(sub.paid, 0),
    amount_pending = GREATEST(0, sif.amount_total - COALESCE(sub.paid, 0)),
    updated_at = NOW()
FROM (
    SELECT
        sif_inner.id,
        (
            SELECT COALESCE(SUM(fr.amount_paid), 0)
            FROM public.fee_receipts fr
            WHERE fr.student_id = sif_inner.student_id
              AND fr.academic_year_id = sif_inner.academic_year_id
              AND fr.receipt_type = 'item'
              AND fr.item_type = sif_inner.item_type
              AND (fr.is_cancelled IS FALSE OR fr.is_cancelled IS NULL)
        ) AS paid
    FROM public.student_item_fees sif_inner
) sub
WHERE sif.id = sub.id;

NOTIFY pgrst, 'reload schema';

COMMIT;
