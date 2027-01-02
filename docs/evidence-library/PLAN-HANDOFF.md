# Reverse evidence projection to operational plan — fixture only

Production schema inspection established that V65 source/attachment links are
plan-to-documents, and V67 uses explicitly approved program/criterion links.
The V684 Tamkeen evidence status and V685 approved snapshot are separate from
the V67 plan program status. The ordinary document `is_published` flag controls
public publication; private documents must not be published for plan use.
No existing approval or task is created or changed by this draft.

The disposable PostgreSQL fixture demonstrates a separately authorized,
explicit school-admin handoff of a selected source to a selected approved plan
program relation. It is not automatic bulk matching on the same criterion.
A private document (local/Drive/indexed link or manual entry) is eligible for
explicit review to show it in the plan, independently of public publishing.
Its revision binds metadata and content hash if recorded, NOT an immutable
copy of the actual file. Legacy Tamkeen ethics must already have approved
status, reviewer/date and a retained nonempty approved snapshot from its
school-scoped source; supporting remains supporting. Other Tamkeen service
adapters await authentic approved snapshots and scope verification.

Only authorized plan + documents school administrators can read or attach in
this draft. The projection revalidates the explicit school mappings, enabled
plan, active role, actual program/criterion association, source identity,
approval/revision and reference. It exposes minimal titles, source identity,
kind and dates; no paths, raw reports, personal records, scores, public
publication flag or assessment values. Source edits invalidate current
display until explicitly re-reviewed, preserving historical receipts.
Duplicate submissions are idempotent. Multiple approved programs for one
criterion do not auto-share evidence. Program details, existing attachments,
status and evaluation remain untouched.

## Remaining production gates
- No verified active approved V67 mapping or approved V685 snapshot for the
  target Ibn Rushd school at inspection time; these fixtures are not such
  records. No official school records are modified.
- A real explicit program/criterion approval, a genuine reviewed witness
  and authorized account are needed for end-to-end staging.
- Review canonical source access, source version/byte preservation, exact
  release-specific snapshot contracts, policy design, UI and revocation
  semantics in isolated staging. Current receipt history is fixture-only.
- The existing production V65 permission guard and all existing functions
  remain unchanged. Do not deploy these scripts to production.

The isolated `plan-handoff-view.mjs` mount validates the full school/program/
association/criterion scope, rejects any unexpected payload fields and clears
stale content before rendering a different program or disabling the fixture.
It uses text nodes and has no source retrieval, write control, or public links.
