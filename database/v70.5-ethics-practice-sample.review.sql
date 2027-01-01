-- V70.5 REVIEW ONLY: extends V70.1 with proof from a qualifying submitted source record.
-- No identity, individual timestamp, score, note, or answer value is returned. Existing ACL remains untouched.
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
    v_practice_complete boolean;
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
            )) AS admin_draft,
            (v_role = 'admin' AND COALESCE(public.ee_is_admin(), false) AND EXISTS (
                SELECT 1 FROM public.t360_ethics_reviews_v1 r
                WHERE r.school_id = v_school AND r.teacher_id = m.user_id
                  AND r.cycle_key = p_cycle_key AND r.review_kind = 'self'
                  AND r.status = 'submitted' AND r.acknowledged_at IS NOT NULL AND r.submitted_at IS NOT NULL
                  AND (SELECT count(DISTINCT d) FROM jsonb_array_elements_text(
                    CASE WHEN jsonb_typeof(r.read_domains)='array' THEN r.read_domains ELSE '[]'::jsonb END
                  ) d WHERE d IN ('1','2','3','4','5','6','7','8'))=8
                  AND (SELECT count(*) FROM jsonb_each_text(
                    CASE WHEN jsonb_typeof(r.scores)='object' THEN r.scores ELSE '{}'::jsonb END
                  ) s WHERE s.key ~ '^([1-9]|[1-5][0-9]|6[0-4])$' AND s.value IN ('1','2','3','4','5','na','no'))=64
            )) AS practice_complete
        FROM members m
    )
    SELECT count(*), count(*) FILTER (WHERE completed),
           count(*) FILTER (WHERE draft AND NOT completed),
           count(*) FILTER (WHERE admin_submitted),
           count(*) FILTER (WHERE admin_draft AND NOT admin_submitted),
           COALESCE(bool_or(practice_complete),false)
    INTO v_total, v_completed, v_draft, v_admin_submitted, v_admin_draft, v_practice_complete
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
    )) ELSE '{}'::jsonb END
    || jsonb_build_object('official_charter_reference',jsonb_build_object(
        'url','https://www.moe.gov.sa/media/uploads/d3/d36cf3cc192042786adf084658028366a5e663150a4b9adf9ac45bebd8de5308.pdf',
        'decision_date','1447/2/3هـ'
    ))
    || CASE WHEN v_role='admin' AND v_practice_complete THEN jsonb_build_object('practice_sample',jsonb_build_object(
        'schema_version',1,'kind','redacted_completed_acknowledgement','cycle',p_cycle_key,
        'read_domains',8,'answered_items',64,'acknowledgement_recorded',true,'submission_recorded',true
    )) ELSE '{}'::jsonb END;
END;
$v70$;
