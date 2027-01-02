# Verify existing plan-to-evidence relationships before any reverse handoff

The new review-only adapter consumes the existing authenticated
`sd_plan_bridge_load_v65` and `sd_plan_manager_details_v67` results.
The former lists source keys currently available to the authorized school
manager and already stored V65 links. The latter identifies the active
criterion and explicit V67 program relations. The adapter maps exact
program-file, program-legacy-file and program-url source keys to their
program identifiers, keeps two programs with the same title distinct,
deduplicates multiple source links for one program, and preserves an
existing suggested/approved/rejected status. Missing source records remain
unresolved. General plan/appendix links are not program associations.

A V65 source association is not a V67 program approval, nor evidence
of content relevance, implementation or assessment. This adapter never
calls a write function; it does not insert a proposed link, approve a
program, create a task, transfer proof, or touch Drive imports. It excludes
raw source URLs and storage paths from its candidate output. The existing
V65 authorization is still restricted and must not be silently generalized.
Current server responses are not a single transactional snapshot. Review
and validate the selected program and content before any real attachment.

The module is tested only using synthetic protected RPC responses and not
mounted on the current preview. Actual school-level aggregate readiness was
inspected read-only separately; production titles, source keys, file names,
school UUIDs and other records are deliberately not stored in this public
branch. No new Supabase branch was provisioned.
