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
