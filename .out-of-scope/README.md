# Out of scope

This directory holds rejected requests that the `triage` skill rules out of scope. One file per **concept**, kebab-case names (e.g. `inline-clock-widget.md`). Multiple requests for the same thing share one file and are listed under "Prior requests".

Each file records what was asked, why it was rejected, and anything that would reopen it (`## What would reopen this`). The `triage` skill reads these files before recommending a state (it skips this README, which documents the directory), so a request that was already ruled out does not get relitigated — and a reopen condition it can check is what makes reopening a decision rather than a mood.

An already-implemented request does **not** belong here — that is a different `wontfix` reason, and the code itself is the record.
