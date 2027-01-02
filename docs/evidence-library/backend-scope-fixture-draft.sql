-- ISOLATED FIXTURE DRAFT ONLY. It must not be executed on the production database.
-- No existing RPC, RLS policy, plan authorization or school data is changed.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'fixture_library_v72' THEN
  RAISE EXCEPTION 'Draft is restricted to disposable fixture_library_v72';
 END IF;
END $$;
CREATE SCHEMA sd_library_review_draft_private;
REVOKE ALL ON SCHEMA sd_library_review_draft_private FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA sd_library_review_draft_private TO authenticated;

CREATE FUNCTION sd_library_review_draft_private.resolve_reference(p_school_id uuid,p_element_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $fn$
DECLARE
 v_ref record;
 v_school_fingerprint text;
 v_template_fingerprint text;
 v_bridge_count bigint;
 v_portal_count bigint;
 v_plan_school uuid;
 v_plan_status text;
BEGIN
 IF auth.uid() IS NULL
  OR coalesce(auth.jwt()->>'is_anonymous','false') <> 'false'
  OR NOT coalesce(public.sd_can_manage_school(p_school_id),false)
  OR NOT EXISTS(SELECT 1 FROM public.sd_schools s WHERE s.id=p_school_id AND s.is_active)
 THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;

 SELECT e.title AS school_title,
  CASE WHEN nullif(btrim(e.details),'') IS NULL THEN t.details ELSE e.details END AS school_details,
  t.title AS template_title,t.details AS template_details,
  ts.standard_number,t.element_number
 INTO v_ref
 FROM public.sd_elements e
 JOIN public.sd_standards s ON s.id=e.standard_id AND s.school_id=e.school_id AND s.is_active
 JOIN public.sd_template_elements t ON t.id=e.template_id AND t.is_active
 JOIN public.sd_template_standards ts ON ts.id=t.standard_id AND ts.is_active
 WHERE e.id=p_element_id AND e.school_id=p_school_id AND e.is_active
  AND s.template_id=ts.id AND s.standard_number=ts.standard_number AND e.element_number=t.element_number
  AND NOT EXISTS(SELECT 1 FROM public.sd_elements e2 WHERE e2.school_id=e.school_id AND e2.is_active AND e2.id<>e.id
    AND (e2.template_id=t.id OR (e2.standard_id=s.id AND e2.element_number=e.element_number)))
  AND NOT EXISTS(SELECT 1 FROM public.sd_standards s2 WHERE s2.school_id=s.school_id AND s2.is_active AND s2.id<>s.id
    AND (s2.template_id=ts.id OR s2.standard_number=s.standard_number))
  AND NOT EXISTS(SELECT 1 FROM public.sd_template_elements t2 WHERE t2.standard_id=ts.id AND t2.is_active AND t2.id<>t.id AND t2.element_number=t.element_number)
  AND NOT EXISTS(SELECT 1 FROM public.sd_template_standards ts2 WHERE ts2.is_active AND ts2.id<>ts.id AND ts2.standard_number=ts.standard_number);
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid or ambiguous reference' USING ERRCODE='22023'; END IF;
 v_template_fingerprint:=md5(coalesce(v_ref.template_title,'')||chr(31)||coalesce(v_ref.template_details,''));
 v_school_fingerprint:=md5(coalesce(v_ref.school_title,'')||chr(31)||coalesce(v_ref.school_details,''));
 IF v_template_fingerprint<>v_school_fingerprint THEN
  RAISE EXCEPTION 'School criterion differs from active template' USING ERRCODE='22023';
 END IF;

 -- This is a *candidate* authorization probe. It never changes the old V65
 -- permission guard or grants actual access to plan content.
 SELECT count(*) INTO v_bridge_count FROM public.sd_plan_bridge_schools_v65 b WHERE b.sd_school_id=p_school_id;
 IF v_bridge_count=0 THEN v_plan_status:='not_linked';
 ELSIF v_bridge_count<>1 THEN v_plan_status:='mapping_conflict';
 ELSE
  SELECT b.plan_school_id INTO v_plan_school FROM public.sd_plan_bridge_schools_v65 b WHERE b.sd_school_id=p_school_id;
  SELECT count(*) INTO v_portal_count FROM public.portal365_school_links l WHERE l.documents_school_id=p_school_id AND l.is_active;
  IF v_portal_count<>1 OR NOT EXISTS(SELECT 1 FROM public.portal365_school_links l WHERE l.documents_school_id=p_school_id AND l.portal_school_id=v_plan_school AND l.is_active)
   OR EXISTS(SELECT 1 FROM public.portal365_school_links l WHERE l.portal_school_id=v_plan_school AND l.documents_school_id<>p_school_id AND l.is_active)
   OR EXISTS(SELECT 1 FROM public.sd_plan_bridge_schools_v65 b JOIN public.sd_schools d ON d.id=b.sd_school_id AND d.is_active WHERE b.plan_school_id=v_plan_school AND b.sd_school_id<>p_school_id)
  THEN v_plan_status:='mapping_conflict';
  ELSIF NOT EXISTS(SELECT 1 FROM public.portal365_schools s JOIN public.plan_school_settings_v49 cfg ON cfg.school_id=s.id AND cfg.is_enabled WHERE s.id=v_plan_school AND s.is_active)
  THEN v_plan_status:='unavailable';
  ELSIF NOT coalesce(public.plan_can_access_school_v49(v_plan_school),false)
   OR NOT EXISTS(SELECT 1 FROM public.plan_members m JOIN public.plan_school_users_v49 u ON u.school_id=m.school_id AND u.user_id=m.user_id AND u.is_active
    WHERE m.school_id=v_plan_school AND m.user_id=auth.uid() AND m.role='admin')
  THEN v_plan_status:='plan_permission_missing';
  ELSE v_plan_status:='authorized_candidate_only';
  END IF;
 END IF;

 RETURN jsonb_build_object(
  'version','V72-library-scope-fixture-1','school_id',p_school_id,'element_id',p_element_id,
  'reference_id',v_ref.standard_number::text||'.'||v_ref.element_number::text,
  'current_fingerprint',v_template_fingerprint,'school_criterion_fingerprint',v_school_fingerprint,
  'has_official_details',nullif(btrim(v_ref.template_details),'') IS NOT NULL,
  'scope_verified',true,'active',true,'authorized_school_management',true,
  'plan_scope_status',v_plan_status,'plan_content_access_verified',false,
  'auto_approval',false,'counts_as_evidence',false
 );
END;
$fn$;
REVOKE ALL ON FUNCTION sd_library_review_draft_private.resolve_reference(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION sd_library_review_draft_private.resolve_reference(uuid,uuid) TO authenticated;
CREATE FUNCTION public.sd_library_reference_scope_v72_fixture(p_school_id uuid,p_element_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $$ SELECT sd_library_review_draft_private.resolve_reference(p_school_id,p_element_id) $$;
REVOKE ALL ON FUNCTION public.sd_library_reference_scope_v72_fixture(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sd_library_reference_scope_v72_fixture(uuid,uuid) TO authenticated;
COMMIT;
