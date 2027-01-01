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
