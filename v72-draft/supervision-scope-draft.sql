-- DRAFT ONLY, Documents staging database. Scope comes from the verified user
-- and existing explicit links in both registries, not a user supplied source id.
BEGIN;
CREATE SCHEMA IF NOT EXISTS sd_evidence_v72_private;
REVOKE ALL ON SCHEMA sd_evidence_v72_private FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA sd_evidence_v72_private TO authenticated;
CREATE OR REPLACE FUNCTION sd_evidence_v72_private.supervision_scope(p_sd_school_id uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_school uuid; v_n bigint;
BEGIN
 IF auth.uid() IS NULL OR coalesce(auth.jwt()->>'is_anonymous','false')='true'
  OR public.sd_tamkeen_role_v684(p_sd_school_id) IS DISTINCT FROM 'admin'
  OR NOT coalesce(public.sd_can_manage_school(p_sd_school_id),false)
  OR NOT coalesce(public.ee_is_admin(),false)
 THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 SELECT count(*),min(p.id::text)::uuid INTO v_n,v_school
 FROM public.sd_schools d
 JOIN public.sd_tamkeen_bridge_schools_v684 b ON b.sd_school_id=d.id AND b.is_active
 JOIN public.portal365_schools p ON p.id=b.tamkeen_school_id AND p.is_active
 JOIN public.portal365_school_links l ON l.portal_school_id=p.id AND l.documents_school_id=d.id AND l.is_active
 WHERE d.id=p_sd_school_id AND d.is_active
  AND NOT EXISTS(SELECT 1 FROM public.portal365_school_links other
    WHERE other.is_active AND ((other.documents_school_id=d.id AND other.portal_school_id<>p.id)
     OR (other.portal_school_id=p.id AND other.documents_school_id<>d.id)));
 IF v_n<>1 OR v_school IS NULL THEN RAISE EXCEPTION 'School mapping unavailable' USING ERRCODE='42501'; END IF;
 RETURN v_school;
END;
$function$;
REVOKE ALL ON FUNCTION sd_evidence_v72_private.supervision_scope(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION sd_evidence_v72_private.supervision_scope(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.sd_tamkeen_supervision_scope_v72(p_sd_school_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $function$
 SELECT sd_evidence_v72_private.supervision_scope(p_sd_school_id);
$function$;
REVOKE ALL ON FUNCTION public.sd_tamkeen_supervision_scope_v72(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sd_tamkeen_supervision_scope_v72(uuid) TO authenticated;
COMMIT;
