-- V70.7 REVIEW ONLY. Pilot: teacher forwards own immutable completed charter.
-- Apply only after reviewed migration and release gate. Never auto-approve or create a documents link.
CREATE TABLE IF NOT EXISTS public.sd_tamkeen_teacher_practice_v707 (
 school_id uuid NOT NULL, teacher_id uuid NOT NULL, cycle_key text NOT NULL,
 record_revision integer NOT NULL CHECK (record_revision > 0), forwarded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school_id,teacher_id,cycle_key,record_revision)
);
ALTER TABLE public.sd_tamkeen_teacher_practice_v707 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sd_tamkeen_teacher_practice_v707 FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.t360_ethics_evidence_state_v707(p_school_id uuid,p_cycle_key text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $state$
DECLARE uid uuid:=auth.uid(); sid uuid:=public.t360_ethics_school_v1(); rev integer;
BEGIN
 IF uid IS NULL OR sid IS NULL OR sid IS DISTINCT FROM p_school_id OR p_cycle_key IS DISTINCT FROM 'first-cycle'
 OR public.t360_ethics_role_v1(sid,uid) IS DISTINCT FROM 'teacher'
 OR NOT EXISTS(SELECT 1 FROM public.sd_tamkeen_bridge_schools_v684 b
 JOIN public.sd_tamkeen_live_sources_v685 s ON s.sd_school_id=b.sd_school_id
 WHERE b.tamkeen_school_id=sid AND b.is_active AND s.is_active AND s.source_type='ethics_report'
 AND s.source_key=p_cycle_key AND public.sd_tamkeen_role_v684(b.sd_school_id)='teacher') THEN
  RETURN jsonb_build_object('available',false,'eligible',false,'sent',false);
 END IF;
 SELECT r.revision INTO rev FROM public.t360_ethics_reviews_v1 r
 WHERE r.school_id=sid AND r.teacher_id=uid AND r.cycle_key=p_cycle_key AND r.review_kind='self'
 AND r.status='submitted' AND r.submitted_by=uid AND r.acknowledged_at IS NOT NULL AND r.submitted_at IS NOT NULL AND r.revision>0
 AND (SELECT count(DISTINCT d) FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(r.read_domains)='array' THEN r.read_domains ELSE '[]'::jsonb END) d WHERE d IN ('1','2','3','4','5','6','7','8'))=8
 AND (SELECT count(*) FROM jsonb_each_text(CASE WHEN jsonb_typeof(r.scores)='object' THEN r.scores ELSE '{}'::jsonb END) s WHERE s.key ~ '^([1-9]|[1-5][0-9]|6[0-4])$' AND s.value IN ('1','2','3','4','5','na','no'))=64;
 RETURN jsonb_build_object('available',true,'eligible',rev IS NOT NULL,'sent',rev IS NOT NULL AND EXISTS(SELECT 1 FROM public.sd_tamkeen_teacher_practice_v707 f WHERE f.school_id=sid AND f.teacher_id=uid AND f.cycle_key=p_cycle_key AND f.record_revision=rev));
END;
$state$;
REVOKE ALL ON FUNCTION public.t360_ethics_evidence_state_v707(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.t360_ethics_evidence_state_v707(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.t360_ethics_evidence_forward_v707(p_school_id uuid,p_cycle_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $forward$
DECLARE uid uuid:=auth.uid(); rev integer; state jsonb;
BEGIN
 state:=public.t360_ethics_evidence_state_v707(p_school_id,p_cycle_key);
 IF state->>'eligible' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Access denied'; END IF;
 SELECT r.revision INTO rev FROM public.t360_ethics_reviews_v1 r WHERE r.school_id=p_school_id AND r.teacher_id=uid AND r.cycle_key=p_cycle_key AND r.review_kind='self' AND r.status='submitted' FOR SHARE;
 state:=public.t360_ethics_evidence_state_v707(p_school_id,p_cycle_key);
 IF rev IS NULL OR state->>'eligible' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Access denied'; END IF;
 INSERT INTO public.sd_tamkeen_teacher_practice_v707(school_id,teacher_id,cycle_key,record_revision) VALUES(p_school_id,uid,p_cycle_key,rev) ON CONFLICT DO NOTHING;
 RETURN jsonb_build_object('available',true,'eligible',true,'sent',true);
END;
$forward$;
REVOKE ALL ON FUNCTION public.t360_ethics_evidence_forward_v707(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.t360_ethics_evidence_forward_v707(uuid,text) TO authenticated;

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
    v_teacher_forwarded integer;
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
            )) AS practice_complete,
            (v_role = 'admin' AND COALESCE(public.ee_is_admin(),false) AND EXISTS(
                SELECT 1 FROM public.t360_ethics_reviews_v1 r JOIN public.sd_tamkeen_teacher_practice_v707 f
                ON f.school_id=r.school_id AND f.teacher_id=r.teacher_id AND f.cycle_key=r.cycle_key AND f.record_revision=r.revision
                WHERE r.school_id=v_school AND r.teacher_id=m.user_id AND r.cycle_key=p_cycle_key AND r.review_kind='self'
                AND r.status='submitted' AND r.submitted_by=m.user_id AND r.acknowledged_at IS NOT NULL AND r.submitted_at IS NOT NULL
            )) AS teacher_forwarded
        FROM members m
    )
    SELECT count(*), count(*) FILTER (WHERE completed),
           count(*) FILTER (WHERE draft AND NOT completed),
           count(*) FILTER (WHERE admin_submitted),
           count(*) FILTER (WHERE admin_draft AND NOT admin_submitted),
           COALESCE(bool_or(practice_complete),false), count(*) FILTER (WHERE practice_complete AND teacher_forwarded)
    INTO v_total, v_completed, v_draft, v_admin_submitted, v_admin_draft, v_practice_complete, v_teacher_forwarded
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
    || CASE WHEN v_role='admin' AND COALESCE(public.ee_is_admin(),false) THEN jsonb_build_object('teacher_forwarded_count',v_teacher_forwarded) ELSE '{}'::jsonb END
    || CASE WHEN v_role='admin' AND v_practice_complete THEN jsonb_build_object('practice_sample',jsonb_build_object(
        'schema_version',1,'kind','redacted_completed_acknowledgement','cycle',p_cycle_key,
        'read_domains',8,'answered_items',64,'acknowledgement_recorded',true,'submission_recorded',true
    ) || CASE WHEN v_teacher_forwarded>0 THEN jsonb_build_object('origin','teacher_account') ELSE '{}'::jsonb END) ELSE '{}'::jsonb END;
END;
$v70$;
