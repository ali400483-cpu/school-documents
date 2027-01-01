-- REVIEW ONLY: additive enrichment of the existing V68.5 authorized report.
-- Not deployed automatically. No schema, role, grant, RLS, evidence-link or approval changes.
-- Existing access gates, membership scope, completion criteria, and JSON fields are preserved.
CREATE OR REPLACE FUNCTION public.sd_tamkeen_ethics_report_v685(
    p_sd_school_id uuid,
    p_cycle_key text DEFAULT 'first-cycle'::text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $v70$
DECLARE
    v_school uuid;
    v_role text;
    v_total integer;
    v_completed integer;
    v_draft integer;
    v_admin_submitted integer;
    v_admin_draft integer;
BEGIN
    v_role := public.sd_tamkeen_role_v684(p_sd_school_id);
    IF auth.uid() IS NULL OR v_role IS NULL OR v_role NOT IN ('teacher','admin') THEN
        RAISE EXCEPTION 'Access denied';
    END IF;
    IF v_role = 'admin' AND NOT COALESCE(public.sd_can_manage_school(p_sd_school_id), false) THEN
        RAISE EXCEPTION 'Access denied';
    END IF;

    SELECT tamkeen_school_id INTO v_school
    FROM public.sd_tamkeen_bridge_schools_v684
    WHERE sd_school_id = p_sd_school_id AND is_active = true;
    IF v_school IS NULL THEN
        RAISE EXCEPTION 'Invalid school';
    END IF;

    WITH members AS (
        SELECT DISTINCT m.user_id
        FROM public.t360_school_memberships m
        JOIN public.t360_members t ON t.user_id = m.user_id AND t.is_active = true
        WHERE m.school_id = v_school
          AND m.role = 'teacher'
          AND m.is_active = true
          AND (v_role = 'admin' OR m.user_id = auth.uid())
    ), progress AS (
        SELECT m.user_id,
            EXISTS (
                SELECT 1 FROM public.t360_ethics_reviews_v1 r
                WHERE r.school_id = v_school AND r.teacher_id = m.user_id
                  AND r.cycle_key = p_cycle_key AND r.review_kind = 'self'
                  AND r.status = 'submitted' AND r.acknowledged_at IS NOT NULL AND r.submitted_at IS NOT NULL
            ) AS completed,
            EXISTS (
                SELECT 1 FROM public.t360_ethics_reviews_v1 r
                WHERE r.school_id = v_school AND r.teacher_id = m.user_id
                  AND r.cycle_key = p_cycle_key AND r.review_kind = 'self' AND r.status = 'draft'
            ) AS draft,
            (v_role = 'admin' AND EXISTS (
                SELECT 1 FROM public.t360_ethics_reviews_v1 r
                WHERE r.school_id = v_school AND r.teacher_id = m.user_id
                  AND r.cycle_key = p_cycle_key AND r.review_kind = 'admin'
                  AND r.status = 'submitted' AND r.submitted_at IS NOT NULL
            )) AS admin_submitted,
            (v_role = 'admin' AND EXISTS (
                SELECT 1 FROM public.t360_ethics_reviews_v1 r
                WHERE r.school_id = v_school AND r.teacher_id = m.user_id
                  AND r.cycle_key = p_cycle_key AND r.review_kind = 'admin' AND r.status = 'draft'
            )) AS admin_draft
        FROM members m
    )
    SELECT count(*), count(*) FILTER (WHERE completed),
           count(*) FILTER (WHERE draft AND NOT completed),
           count(*) FILTER (WHERE admin_submitted),
           count(*) FILTER (WHERE admin_draft AND NOT admin_submitted)
    INTO v_total, v_completed, v_draft, v_admin_submitted, v_admin_draft
    FROM progress;

    RETURN jsonb_build_object(
        'title','ميثاق التعليم وأخلاقيات المهنة',
        'cycle',p_cycle_key,'scope',v_role,'total_teachers',v_total,
        'completed',v_completed,'in_progress',v_draft,'remaining',v_total-v_completed,
        'not_started',v_total-v_completed-v_draft,
        'completion_rate',CASE WHEN v_total>0 THEN round(100.0*v_completed/v_total,2) ELSE 0 END,
        'generated_at',now(),'live_source',true
    ) || CASE WHEN v_role='admin' THEN jsonb_build_object('admin_followup',jsonb_build_object(
        'submitted',v_admin_submitted,'draft',v_admin_draft,
        'not_started',v_total-v_admin_submitted-v_admin_draft
    )) ELSE '{}'::jsonb END;
END;
$v70$;
