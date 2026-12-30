# Reviewing saved practice questions on this Mac

From the website directory, run `npm run dev:saved` and open
[Saved questions](http://127.0.0.1:5196/ucat/qbank/saved). You can also use
**Review saved questions** on the Practice page in that session. Stop the
server with Ctrl+C.

This view reads the local collection monitor’s current QR, VR and DM
checkpoints. Each question comes from a matching cleaned bank and pending
candidate manifest. The viewer checks their digests and row identities before
showing any text. If the monitor is replacing a checkpoint, retry once the
section audit finishes.

The viewer is read-only. Use the section, filter and question number controls
to inspect a record. Source screenshots stay private. A placement count is
the number of flagged visual locations among candidates in the section.
File integrity alone cannot establish that a diagram belongs beside a prompt
or an explanation. Unsupported and locally generated explanations are hidden.

The rest of this dedicated session uses the synthetic demo. Pending candidates
never enter scored Practice, History or mocks. Human-reviewed records continue
to use the existing approved import and trusted bundle configuration for
the normal local server. The review route and data endpoint are disabled in
production builds and in ordinary development sessions.

## Validating an individual record

Run `npm run dev:validate` and open [Local validation](http://127.0.0.1:5197/ucat/qbank/saved).
Check the stimulus, each choice, the key and the explanation against the
source. Inspect each image. Only isolated diagrams belong in the question
or explanation. Keep full screenshots as evidence. If anything is ambiguous
or missing, leave the record pending.

Confirming a record saves its digest and your media decisions in the local
section's `approved.json`. Use this file as the validation manifest for
`npm run questions:import`. Import rechecks the source, media and group
membership. A VR passage needs all four questions approved. The validation
server does not rebuild the active bank or upload any records. Stop it with
Ctrl+C. Keep the manifests, source files, assets and output bundles private.
