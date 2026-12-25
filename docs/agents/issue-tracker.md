# Issue tracker: Local Markdown

Issues and specs for this repo live as markdown files in `.scratch/`.

Scratch git: ignored

`ignored` or `committed` — the one repo decision `/setup-matt-pocock-skills` settles in this file (see the conventions below). It is a machine-read line like every other field here: a downstream skill reads this line rather than inferring the answer from `.gitignore`, from a `git worktree`, or from prose elsewhere.

## Conventions

- One feature per directory: `.scratch/<feature-slug>/`. The slug is the feature's name in lower-case kebab-case, and the first skill that writes the directory fixes it. Every later skill reuses the directory that already matches instead of deriving its own slug: the spec, tickets, index, exploration notes, and design record must all land in one directory, or half the pipeline reads an empty one
- The spec is `.scratch/<feature-slug>/spec.md`, with `Spec status: ready | tracking | done` and `Category: bug | enhancement` near the top
- Implementation tickets are one file per ticket at `.scratch/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01`, never a single combined tickets file. Each carries `Category:`, `Ticket status: ready | in-progress | merged | done`, and `Seams:` near the top. A number is an identity, not a position: a ticket added after the first cut takes the next free number, and no existing file is ever renumbered, because other tickets' `Blocked by` lines and the index refer to numbers and a file may already hold a claim or a merge
- Triage-managed issues live in `.scratch/inbox/<NN>-<slug>.md`, one file per incoming report: the report itself, `Category:`, `Triage state:`, and a `## Comments` tail. They never go under a feature's `issues/` — that directory is an implementation frontier, and a file without a `Ticket status:` line there reads as a ticket whose claim went missing. A fresh report starts at `Triage state: needs-triage`; a file with no `Triage state:` line yet is the local stand-in for an unlabeled issue. There is no query API, so "show me what needs attention" means scanning `inbox/` oldest-first and reading each file's single state line. A report is never a grabbable unit: there is no assignee to claim and `/implement` scans ticket files only, so `Triage state: ready-for-agent` means ready to be **cut**, and `/to-tickets` — or `/to-spec` first, for a report too big for one session — is what puts it on the implementation frontier
- Triage-managed issues record `Category:` and `Triage state:` lines near the top (see `triage-labels.md` for the role strings). A state transition overwrites the `Triage state:` line; never leave two state lines
- The three status fields are namespaced by artifact and never share a line: `Spec status:` on a spec, `Ticket status:` on a ticket, `Triage state:` on a triage-managed issue. Wayfinder and implementation tickets both use `Ticket status:`, but their value sets are disjoint (`open`/`claimed`/`resolved` vs `ready`/`in-progress`/`merged`/`done`) and scoped by directory
- A directory under `.scratch/` that holds an `issues/` is a **feature** when `spec.md` or `tickets.md` sits beside it (a cut from an inbox report has tickets but no spec), or a **wayfinder effort** when the directory sits under `.scratch/efforts/`. Path wins over the sibling file, so an effort stays an effort even if a spec is later written for the same feature. **Efforts live one level deeper — `.scratch/efforts/<effort>/` — and never beside a feature.** The two `Ticket status:` value sets are disjoint, and separating them by path is what stops the two families from ever sharing one `issues/`: a scanner reads the path before it reads a status line, and `/to-tickets` never renumbers or reconciles a file it did not create
- A `git worktree` checks out tracked files only, so an ignored `.scratch/` does not appear inside one: the tickets and spec then live in exactly one working tree. A subagent reads them by that tree's **absolute path** and writes none of them; the dispatching session owns every status change. A local tracker whose `.scratch/` is gitignored is single-workspace, not shared — it does not travel to another clone, another worktree, or a new session on another machine
- There is no close operation. `Ticket status: done` plus a completion note is the local equivalent of closing a ticket; `Spec status: done` is the equivalent for a spec
- `.scratch/`'s git status is a decision, made once by `/setup-matt-pocock-skills` and recorded as this file's `Scratch git:` line: ignored (the default — reports other people wrote, questionnaires, and handoffs land here, so an unignored tree walks into the first `git add -A`) or committed (the workspace is shared). No skill guesses it, and leaving it untracked-but-not-ignored is not a third option. A code commit stages the change surface by naming paths, never `git add -A` or `.`, so `.scratch/` never rides along
- Directories under `.scratch/` that hold no `issues/` are neither features nor efforts — `inbox/` (triage-managed reports), `questionnaires/`, `findings/`, `handoffs/`, `exploration/` (notes written by an exploration subagent). The path test above does not classify them, and a ticket-frontier scan skips them rather than reading their files as tickets without a claim
- Comments and conversation history append to the bottom of the file under a `## Comments` heading. When the appended comment's own body begins with an `##` heading — the triage templates do, with `## Triage Notes` — demote that heading one level (`### Triage Notes`) so it nests under `## Comments` instead of sitting beside it as a second top-level section; two `##` headings in a row read as siblings, and nothing then says which one the comment belongs to
- The machine-read fields are **plain lines**: each begins a line with the bare field name and a colon — never bolded, never wrapped in emphasis. By artifact: a spec (`spec.md`) carries `Spec status:`, `Category:`; an implementation ticket carries `Ticket status:`, `Category:`, `Blocked by:`, `Seams:`, `Green:`; a wayfinder ticket carries `Type:`, `Ticket status:`, `Blocked by:`; a triage-managed report carries `Triage state:`, `Category:`; and this tracker doc itself carries `Scratch git:`. That enumeration is the whole vocabulary — a field a scan reads but this list omits is a field the plain-line rule never protects, which is how `Type:` gets written as a bolded `**Type:**` and read by nobody. They are read by line, not by rendering, so `**Ticket status:** ready` is a different line from `Ticket status: ready` and the prettier one is the one a scan misses

## Closure policy

**Closes work through PRs: no (not applicable).** Local markdown has no pull requests; a ticket is done when its file says `Ticket status: done`.

## When a skill says "publish to the issue tracker"

Create a new file under `.scratch/<feature-slug>/`, creating the directory first — `mkdir -p .scratch/<feature-slug>/` (`New-Item -ItemType Directory -Force <path>` in PowerShell); a non-zero exit is this step failing, not a reason to publish elsewhere. That covers specs and the tickets cut from them. A triage-managed report is not published by a skill: it is filed by hand into `.scratch/inbox/`, which is why nothing writes one there on its own.

## Filing a triage report by hand

A report arrives as an email, a chat message, or a half-formed issue — no skill wrote it. Give it the next free `NN` in `inbox/` and this shape, because the readers assume it: `/triage` looks for the one `Triage state:` line, and every skill that walks the frontier relies on the file having no `Ticket status:` line at all.

<inbox-template>

# <NN>: <report title>

Category: <bug|enhancement>

Triage state: needs-triage

<the report as it arrived — what this person asked for, in their words, not a summary of it>

## Comments

<triage notes, the agent brief, and any replies, appended in order>

</inbox-template>

Leave `Category:` out only when nobody can tell yet whether this is a bug or an enhancement; `/triage` fills it in and never leaves an issue with a state but no category. Markdown emphasis in the prose is fine; the field lines above are the exception, per the plain-line rule in Conventions.

## When a skill says "fetch the relevant ticket"

Read the file at the referenced path. The user will normally pass the path or the issue number directly.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a file with one **child** file per ticket.

- **Map**: `.scratch/efforts/<effort>/map.md` (the Notes / Decisions-so-far / Fog body). Create `.scratch/efforts/<effort>/` before writing it — `mkdir -p .scratch/efforts/<effort>/` (`New-Item -ItemType Directory -Force <path>` in PowerShell); a non-zero exit is this step failing, not a reason to keep the map in the conversation, and `/setup-matt-pocock-skills` creates `efforts/` only, since the effort name is not known then. The `efforts/` level is what keeps an effort out of a feature's namespace: a feature is `.scratch/<feature-slug>/`, an effort is `.scratch/efforts/<effort>/`, and the two never resolve to the same directory even when the work shares a name.
- **Child ticket**: `.scratch/efforts/<effort>/issues/NN-<slug>.md` — create `issues/` inside the effort before writing, `mkdir -p .scratch/efforts/<effort>/issues/` the same way and a non-zero exit meaning this step failed — numbered from `01`, with the question in the body. A `Type:` line records the ticket type (`research`/`prototype`/`grilling`/`task`); a `Ticket status:` line records `open`/`claimed`/`resolved`, written `open` the moment the ticket is created. (Implementation tickets use the same field with `ready`/`in-progress`/`merged`/`done`; they live under a feature directory, not a wayfinder effort.)
- **Blocking**: a `Blocked by: NN, NN` line near the top. A ticket is unblocked when every file it lists is `resolved` (or `done`, for
implementation tickets; `/implement-spec` also treats `merged` as unblocking for the
ticket frontier while it runs — see `to-tickets` and `implement-spec`).
- **Ticket frontier query**: scan `.scratch/efforts/<effort>/issues/` for files that are open, unblocked, and unclaimed; first by number wins. This is the ticket frontier, not the question frontier `/grilling` works.
- **Claim**: set `Ticket status: claimed` and save before any work. A claim is a lease, not a lock: a session that ends without resolving the ticket sets it back to `open` first, so the ticket returns to the frontier instead of staying claimed forever.
- **Resolve**: append the answer under an `## Answer` heading, set `Ticket status: resolved`, then append a context pointer (gist + link) to the map's Decisions-so-far in `map.md`.
