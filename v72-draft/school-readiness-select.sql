-- Operator-only read-only inventory. Never expose this multi-school query to the
-- browser. Explicit portal links only: school slugs/names do not establish identity.
WITH doc_links AS (
 SELECT d.id,d.slug,count(DISTINCT l.portal_school_id) FILTER(WHERE l.is_active) AS linked_portals,
  count(DISTINCT p.id) FILTER(WHERE l.is_active AND p.is_active) AS active_portals,
  count(DISTINCT p.id) FILTER(WHERE l.is_active AND p.is_active AND EXISTS(
   SELECT 1 FROM public.t360_school_memberships m JOIN public.t360_members u ON u.user_id=m.user_id AND u.is_active
   WHERE m.school_id=p.id AND m.is_active AND m.role='admin')) AS portals_with_active_admin,
  count(DISTINCT p.id) FILTER(WHERE l.is_active AND p.is_active AND b.is_active AND b.tamkeen_school_id=p.id) AS matching_active_bridges,
  count(DISTINCT p.id) FILTER(WHERE l.is_active AND EXISTS(
   SELECT 1 FROM public.portal365_school_links other WHERE other.portal_school_id=p.id AND other.documents_school_id<>d.id AND other.is_active)) AS shared_portals
 FROM public.sd_schools d
 LEFT JOIN public.portal365_school_links l ON l.documents_school_id=d.id
 LEFT JOIN public.portal365_schools p ON p.id=l.portal_school_id
 LEFT JOIN public.sd_tamkeen_bridge_schools_v684 b ON b.sd_school_id=d.id
 WHERE d.is_active GROUP BY d.id,d.slug
)
SELECT slug,'documents' AS registry,
 CASE WHEN linked_portals=0 THEN 'missing_portal_link'
  WHEN linked_portals<>1 OR shared_portals>0 THEN 'conflicting_portal_links'
  WHEN active_portals<>1 THEN 'portal_inactive'
  WHEN portals_with_active_admin<>1 THEN 'no_active_source_admin'
  WHEN matching_active_bridges<>1 THEN 'bridge_not_verified'
  ELSE 'bridge_and_source_admin_present' END AS readiness
FROM doc_links
UNION ALL
SELECT p.slug,'portal' AS registry,'missing_active_documents_link' AS readiness
FROM public.portal365_schools p WHERE p.is_active AND NOT EXISTS(
 SELECT 1 FROM public.portal365_school_links l JOIN public.sd_schools d ON d.id=l.documents_school_id AND d.is_active
 WHERE l.portal_school_id=p.id AND l.is_active)
ORDER BY registry,slug;
