# Ejtaaz: school attribution gate (not applied)

Actual schema inspection found no school identifier on
`t360_ejtaz_training_banks` or `t360_ejtaz_training_sessions`.
The bank's owner has current school membership, which does not establish the
school at publication or the school of a student using a shareable bank link.
The session's public token or student name cannot establish school membership.
No existing bank/session is backfilled from those fields.

## Proposed future event contract (separate Ejtaaz release and review)
- Bank publication: require explicit selected source school; server derives
  authenticated owner, active school membership and applicable school role.
  Write a school-scoped immutable publication event with bank UUID, revision,
  school UUID, publication event ID/time and owner authorization at the time.
  The existing publish operation must remain atomic with the provenance event.
- Session starts: distinguish verified school access from public/unknown access.
  A shared bank link is NOT proof; only an authorized school-scoped invitation
  or verified school enrollment workflow can establish the session's school.
  Issue server-bound, single-use session scope; no school ID accepted solely
  from the browser. Do not export names/tokens/individual scores.
- Historical data: keep unattributed; separate reviewed provenance workflow
  may record authoritative source evidence and reviewer only after validation.
  Never infer student school from the bank, current owner or slug.
- Evidence reports: count published bank activity only from validated historical
  events; report completed school practice only from independently verified
  school-session evidence. Do not report mastery from counts or infer compliance.
- Existing Ejtaaz remains unchanged. A new provenance transaction, schema,
  permission checks, migration tests and protected regression are prerequisites.
  Until then leave the source unlinked in V72, with no count and no AI nomination.
