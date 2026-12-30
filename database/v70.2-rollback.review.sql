-- V70.2 REVIEW-ONLY ROLLBACK. Original function definitions captured from the authorized production project.
-- Restores V68.5 output and authorization behavior; does NOT drop tables, columns, links, approvals or source URL configuration.
-- Use only after reviewing current function versions. Run in an explicit transaction with an authorized maintenance operator.

CREATE OR REPLACE FUNCTION public.sd_tamkeen_sources_v685(p_sd_school_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_role text;
    v_existing jsonb;
    v_live jsonb;
BEGIN
    v_role := public.sd_tamkeen_role_v684(
        p_sd_school_id
    );

    IF auth.uid() IS NULL
       OR v_role IS NULL
       OR v_role NOT IN ('teacher','admin')
    THEN
        RAISE EXCEPTION 'Access denied';
    END IF;

    IF v_role = 'admin' AND (
        NOT COALESCE(
            public.sd_can_manage_school(
                p_sd_school_id
            ), false
        )
        OR NOT COALESCE(
            public.ee_is_admin(), false
        )
    ) THEN
        RAISE EXCEPTION 'Access denied';
    END IF;

    v_existing :=
        public.sd_tamkeen_sources_v684(
            p_sd_school_id
        );

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'source_id', s.id,
                'source_type', s.source_type,
                'source_key', s.source_key,
                'title', s.title,
                'description', s.description,
                'keywords', s.keywords,
                'live_source', true,
                'status', 'available',
                'report',
                    public.sd_tamkeen_ethics_report_v685(
                        p_sd_school_id,
                        s.source_key
                    )
            )
        ),
        '[]'::jsonb
    )
    INTO v_live
    FROM public.sd_tamkeen_live_sources_v685 s
    WHERE s.sd_school_id = p_sd_school_id
      AND s.is_active = true
      AND s.source_type = 'ethics_report';

    RETURN v_existing || v_live;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sd_tamkeen_ethics_report_v685(p_sd_school_id uuid, p_cycle_key text DEFAULT 'first-cycle'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_school uuid;
    v_role text;
    v_total integer;
    v_completed integer;
    v_draft integer;
BEGIN
    v_role := public.sd_tamkeen_role_v684(
        p_sd_school_id
    );

    IF auth.uid() IS NULL
       OR v_role IS NULL
       OR v_role NOT IN ('teacher','admin')
    THEN
        RAISE EXCEPTION 'Access denied';
    END IF;

    IF v_role = 'admin' AND NOT COALESCE(
        public.sd_can_manage_school(
            p_sd_school_id
        ), false
    ) THEN
        RAISE EXCEPTION 'Access denied';
    END IF;

    SELECT tamkeen_school_id
    INTO v_school
    FROM public.sd_tamkeen_bridge_schools_v684
    WHERE sd_school_id = p_sd_school_id
      AND is_active = true;

    IF v_school IS NULL THEN
        RAISE EXCEPTION 'Invalid school';
    END IF;

    WITH members AS (
        SELECT DISTINCT m.user_id
        FROM public.t360_school_memberships m
        JOIN public.t360_members t
          ON t.user_id = m.user_id
         AND t.is_active = true
        WHERE m.school_id = v_school
          AND m.role = 'teacher'
          AND m.is_active = true
          AND (
              v_role = 'admin'
              OR m.user_id = auth.uid()
          )
    ),
    progress AS (
        SELECT
            m.user_id,
            EXISTS (
                SELECT 1
                FROM public.t360_ethics_reviews_v1 r
                WHERE r.school_id = v_school
                  AND r.teacher_id = m.user_id
                  AND r.cycle_key = p_cycle_key
                  AND r.review_kind = 'self'
                  AND r.status = 'submitted'
                  AND r.acknowledged_at IS NOT NULL
                  AND r.submitted_at IS NOT NULL
            ) AS completed,
            EXISTS (
                SELECT 1
                FROM public.t360_ethics_reviews_v1 r
                WHERE r.school_id = v_school
                  AND r.teacher_id = m.user_id
                  AND r.cycle_key = p_cycle_key
                  AND r.review_kind = 'self'
                  AND r.status = 'draft'
            ) AS draft
        FROM members m
    )
    SELECT
        count(*),
        count(*) FILTER (WHERE completed),
        count(*) FILTER (
            WHERE draft AND NOT completed
        )
    INTO v_total, v_completed, v_draft
    FROM progress;

    RETURN jsonb_build_object(
        'title', 'ميثاق التعليم وأخلاقيات المهنة',
        'cycle', p_cycle_key,
        'scope', v_role,
        'total_teachers', v_total,
        'completed', v_completed,
        'in_progress', v_draft,
        'remaining', v_total - v_completed,
        'not_started',
            v_total - v_completed - v_draft,
        'completion_rate',
            CASE WHEN v_total > 0 THEN
                round(
                    100.0 * v_completed / v_total, 2
                )
            ELSE 0 END,
        'generated_at', now(),
        'live_source', true
    );
END;
$function$;
