# Triage Labels

The skills speak in terms of two category roles and five state roles. This file maps those roles to the actual label strings used in this repo's issue tracker. Every triaged issue carries exactly one of each.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `bug`                      | `bug`                | Something is broken                      |
| `enhancement`              | `enhancement`        | New feature or improvement               |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

## Other label families

Two label families sit outside triage; they are defined by the skills that use them:

- **Spec lifecycle**: `spec:tracking` on a spec issue once its tickets are published (see `/to-tickets` and `/setup-matt-pocock-skills`).
- **Wayfinder**: `wayfinder:map` and `wayfinder:<type>` (research / prototype / grilling / task) on a map and its decision tickets (see `/wayfinder`).

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.
