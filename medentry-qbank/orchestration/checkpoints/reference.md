# Reference worker checkpoint

Updated: 27 Dec 2026 — autonomous cycle 1 continuation

## Completed this cycle

- Resumed from `P0-QS-001` / `EXAM-02`, the highest-priority unverified reference item with sufficient retained evidence.
- Inspected only retained PNG captures; did not open a database or start/change a live attempt.
- Located and inventoried `/Users/leoooooshin/Downloads/UCAT-Kit/DM/data/DM/attempts/20261220-145426-974272/001.png` through `035.png`.
- Classified the 35-question DM set as 25 single-choice and 10 five-statement Yes/No screens.
- Measured the shared 1800 × 1100 shell and exact five-statement card, target and answer-bank geometry.
- Cross-checked the existing VR and QR archives to confirm VR's 8 px split divider and the DM/QR full-width canvas rule.
- Recorded full evidence and integrator recommendations in `evaluation/workstreams/autonomous-reference.md`.

## Continuation evidence

- Re-read the integrated trackers and did not repeat the completed DM geometry audit.
- Browser inventory succeeded, but Computer Use was again not approved for Google Chrome; no live state was changed.
- Audited the retained footer sequence across DM #37, three DM #168 capture runs, QR #68 and VR #308.
- Established a repeatable white-at-rest versus exact `#ffff00` post-activation hover-like Next state. At 1800 × 1100 the yellow glyph bounds are x=1723–1784/y=1075–1092; at 1600 × 1000 they are x=1523–1584/y=975–992.
- Confirmed that Previous/Navigator stay white and that the final question still shows Next rather than Finish.
- Confirmed the primary DM archive has 139 numeric question-capture directories and no extra navigator/confirmation/finish PNG. No retained SJT or navigator PNG was found in the known UCAT-Kit reference structure.
- Sampled three fresh complete DM capture sets: every five-statement target remained the unpopulated `#bab1b1` rectangle pattern, so selected/corrected states are still not evidenced.

## Evidence confidence

- High: capture dimensions, static geometry, sampled colours, visible controls and unanswered/unflagged renderer states.
- Unverified: live URL, CSS viewport/DPR/zoom, answer interactions, correction, keyboard, transitions, navigator/submission and SJT.
- Browser blocker: the authorised Chrome session was inventoried, but Computer Use access to Google Chrome was not approved. No live state was changed.

## Verification performed

- `./status.sh`
- `git status --short`
- Read-only PNG dimension checks with `sips`.
- Read-only pixel-band, colour, divider and DM row-geometry checks with the repository's installed `pngjs` package.
- Read-only cross-sequence Next-state and glyph-bounds checks with `pngjs`.
- Read-only archive filename/count inspection; an attempted all-archive pixel scan was stopped after the tree was found to contain 22,448 PNGs, then safely narrowed to four complete DM sequences plus the indexed VR/QR sets.
- Visual inspection of representative DM, VR and QR PNGs.
- No implementation tests or complete regression gate were run; this role is read-only.

## Remaining work

1. Inspect selected, corrected and flagged DM states, the shared Yes/No bank's actual input semantics, and keyboard behaviour in an already-authorised active/completed state.
2. Capture navigator, quit, final-question Next, incomplete and submit transitions without consuming a one-time mock.
3. Obtain retained or already-authorised SJT evidence; keep SJT unverified until then.
4. Verify CSS viewport, zoom/DPR and responsive DM/SJT behaviour from a live browser session.

## Precise restart point

If authorised browser access is available, open only an existing active or completed non-mock state and start with a DM five-statement item: record the untouched target, one selected target, correction/replacement, keyboard focus and flag state at an exact reported CSS viewport/zoom. Distinguish pointer hover from keyboard focus, then inspect the final-question `Next` result and navigator without submitting or clearing anything. If browser access is still unavailable, do not repeat either the geometry or footer-colour audit; inspect only a newly available retained authorised SJT/navigator capture and otherwise report the evidence blocker.

## Practice continuation checkpoint

- Browser access was available for the signed-in Practice Subtest route; the page reported Chrome zoom **67%** and exposed the initial setup text/order.
- No subtest card, Start action, attempt, official mock, submission or destructive control was activated.
- The MedEntry native window binding was lost before Category/Time inspection. A screenshot from another Chrome window was rejected, and no misleading reference artifact was saved.
- `P0-PRA-001` remains in progress: timed, untimed and Start-transition paired visuals are still missing.

Restart point for Practice: use a dedicated stable browser window; first record CSS viewport, zoom and DPR, then capture timed and untimed at the same viewport without pressing Start. Preserve the reported 67% zoom only if deliberately comparing this exact session; otherwise reset/record the chosen zoom consistently for both reference and local captures.

## Calendar continuation checkpoint

- The authorised signed-in Calendar route loaded at `/ucat/calendar` in Chrome at a reported **67% zoom**.
- The native accessibility tree exposed the initial December 2026 month grid, previous/next controls, disabled Today, selected Month/unselected Week, a semantic six-row Sun–Sat table, and the Resources filter/search/group structure.
- No date cell, month/view control, resource, Load More control or event action was activated. No event or account data was created or changed.
- CSS viewport and DPR were not exposed. Although the native capture surface was 2582 × 2168 physical pixels, the screenshot/address-bar image remained stale on Practice after the Calendar tree loaded; that image was rejected and no visual geometry claim was made.
- Exact labels, roles and states are recorded in `evaluation/workstreams/autonomous-reference.md`.

Restart point for Calendar: first obtain a stable Calendar-specific screenshot and exact CSS viewport/DPR/zoom. Then inspect view/month/filter transitions without creating, moving or editing events. Keep resource scheduling and the two unnamed buttons unverified until their semantics are exposed safely.

## Learn inspection checkpoint

- A bounded initial-page inspection was attempted for `/ucat/learn`.
- The native Chrome binding returned a different, non-MedEntry window, so the pass stopped before navigation.
- No link, address field, lesson, module or progress control was activated; no data changed and no screenshot was retained.
- Learn remains route-observed/body-unverified. No heading, content/loading boundary, control semantics, viewport, zoom or visual claim was added.

Restart point for Learn: bind a dedicated authenticated MedEntry window, verify the current MedEntry URL first, then inspect only the `/ucat/learn` initial page without opening a lesson or changing progress.
