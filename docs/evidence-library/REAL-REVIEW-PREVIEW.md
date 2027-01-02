# V72 opt-in read-only review panel on the preserved V71 preview

The original V71 modules for Google Drive and live evidence are unchanged.
The existing index receives only one optional button in the two criterion
action locations. It is hidden unless the URL has `?review=1`, an
authenticated nonanonymous school editor and existing authorized plan
bridge are present. The panel is independent of the source hub that
automatically starts analysis. It calls only two existing protected read
RPCs and scoped table selects. No Edge Function invocation, source import,
file download, approval, link insert, plan change or publication is added.

The panel selects a verified legacy program relationship and a registered
document or existing, revision-verified external candidate. It does not
assert that the document proves the criterion or is already approved.
No scores, raw evidence text, file paths, URLs, report snapshots or reviewer
identities appear. It preserves the distinction between partial and full
reading and explicitly keeps coverage incomplete. It checks current scope
and canonical criterion revision again before exposing results, clears
prior results during refresh, and closes when the local account/school
scope changes. Program/evidence selectors are temporary review state only.

The ZIP is intended for a SEPARATE test worker or local server, not the
worker currently importing Drive. The existing V71 application still has
its original normal write features; only the added panel is read-only.
Do not start another import or update the live worker from this ZIP.
The authorization of the existing V65 bridge remains school-specific.
No actual authenticated browser test or production deployment is performed
by the fixture tests; school admin must open the real preview and review
source content. The SQL reverse handoff remains fixture-only, so this
preview does not actually approve or deliver evidence into the plan.
