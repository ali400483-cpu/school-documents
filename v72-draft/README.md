# V72 – Tamkeen live-source catalog (draft, not release-ready)

**Do not deploy or merge to production.** The V71/V68.16.8 preview assets, existing
evidence tables, legacy ethics report and release gate are intentionally
unchanged.

This is the first isolated, read-only stage toward a common live-source provider.
It separates a documented workflow record from proof that an educational
indicator has been achieved. The SQL reports aggregate counts only; the catalog
does not contain teacher/student identities, scores, raw files or credentials.

## Implemented in the draft

- One authorized school and explicit date range (maximum 366 days).
- Existing active school bridge; no browser-supplied Tamkeen school mapping.
- Same-school unique scheduled preparations; draft records are review-only.
- Weekly items need both a publication timestamp and published parent plan;
  inconsistent item/parent state is review-only rather than proof of publication.
- Approved classroom evaluations under the existing single-current-school
  membership policy; the approved timestamp is also required. This is a
  conservative current-membership policy, not validated historical affiliation.
- Completed, approved professional-support plans; the count alone does not
  establish professional growth or impact.
- Preserve the legacy ethics report. Ejtaaz and supervision remain unlinked;
  they need an authorized source mapping and evidence workflow. No inferred
  affiliation or fake results.
- All verified source types pass through the same strictly validated catalog;
  exact indicator and details can be passed to the next review layer, without
  automatic recommendation or approval.

## Files

- `catalog-select.sql`: read-only SELECT used to validate source shape and
  scoped counts (requires explicit caller scope; not an exposed API).
- `catalog-rpc-draft.sql`: proposed RPC; private scoped security-definer and
  public invoker wrapper with existing admin checks; not applied or
  end-to-end authenticated-tested.
- `catalog.mjs`: payload/period/school/indicator validation and catalog.
- `catalog.test.mjs`: synthetic validation, denied school/period, unsupported
  sources, incomplete payload, review-only logic and inactive element checks.

Run: `node --test v72-draft/catalog.test.mjs`.

## Release gate (not completed by this PR)

1. Exercise the RPC in isolated staging with real-role fixtures; check anon,
   unauthorized/mismatched school, multiple school memberships, revocation,
   stale/invalid range, and grants. Verify source ownership historically where
   needed. Review database advisors before any rollout.
2. Verify item and parent plan publication semantics with the school; do not
   invent or change approval status. Add explicit school ownership for each
   missing/ambiguous source, including Ejtaaz and supervision. Configure verified
   bridge mappings for every participating school, including schools not yet
   mapped. Never infer identity from a name alone.
3. Connect a generic source-type-specific report view and indicator/examples
   analysis using actual authorized content/features. Counts alone are not
   sufficient for matching. Keep the existing ethics report path intact.
4. Add source-specific authorized original links, review and versioned
   snapshots/history with deduplication; keep reports private until approved.
   Never treat a suitability score as operational-plan evaluation.
5. Pass synthetic, real-account, school-isolation, protected V71 regression and
   new exact release-fingerprint verification; user acceptance in the separate
   preview before official publication.

No production DDL or data mutation was used to develop this draft.

## Staging picker integration (draft only)

The existing Tamkeen picker now has an **inert** V72 hook in the draft branch.
`v72StagingConfig=null` must remain disabled until an isolated staging origin
and staging database have been reviewed and explicitly configured. The hook is
only for authorized, non-anonymous administrators in the currently selected
school; it blocks the known production databases and official domain. It does
not replace the legacy ethics report. No data mutation or production deployment.
The browser and proposed edge both fetch the official criterion through
`sd_tamkeen_element_details_v684`, requiring the exact active element in the
authorized school, combining its own and template details and excluding
unverified suggestions. Choose the report dates (default last 30 Riyadh days).
The report remains review-only; linking and approval require a separate,
server-validated snapshot workflow. The view closes and removes visible data
when the local signed-in school/session context becomes invalid.
CI exercises the isolated report picker, scope and disabled staging hook, and
re-runs the protected external evidence, legacy live evidence, and auth contracts.

A real staging Supabase project is not configured in the current draft; do not
create a billed project or deploy to production as a shortcut. Ejtaaz/supervision
mappings and real model, role, snapshot and cross-school tests remain required.

## Federated supervision source (draft only)
The LIVE source is a separate database. `supervision-select.sql` is an
operator-only aggregate query, verified read-only against the existing explicit
platform and school UUID mappings. It counts only completed duties with a
submitted field report, a valid period and a published/archived term; observed
indicator keys are whitelisted, no individual ratings, notes, or staff records
are returned. Pending/uncovered or incomplete duties are review-only. A source
that cannot be connected is distinct from a verified empty source.

`supervision-scope-draft.sql` requires the existing active Documents bridge,
active portal link, unambiguous school, and existing school admin checks.
`supervision-rpc-draft.sql` belongs only to disposable LIVE staging, granted
only to its server-side service role. The proposed separate staging Edge
Function resolves school scope from a verified Documents token, passes only
verified scope to LIVE, checks the returned scope, rechecks access and strips
external IDs before returning. It refuses known production project refs.
`supervision-source.mjs` permits an optional verified remote aggregate in the
generic catalog and matching contract; empty/unverified content is never
nominated. The picker and model service can consume the verified result but
no remote transport is configured in the deployed application. No existing
source function is replaced.

`school-readiness-select.sql` inventories explicit school mappings for an
authorized operator only. Portal-only schools need their own Documents record,
authorized accounts, and verified explicit link before evidence is enabled.
`EJTAZ-PROVENANCE.md` records the separate publication/session attribution
prerequisite; past records are not assigned based on current owner membership.
