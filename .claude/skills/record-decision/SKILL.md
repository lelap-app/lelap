---
name: record-decision
description: Use when the user makes or changes a Lelap decision (a choice of technology, protocol, scope, naming, policy, or “we won't do X”), when a discussion ends in “let's go with…”, or when a decision is found only in a planning file, a milestone file or a pull request.
---

# Recording a decision

Decisions live in one place: the Decisions list in `docs/brief.md`, one line each. Anywhere else they get lost
or contradicted by a later plan. Record a decision in the same pull request as the change it
causes, or in its own small pull request when nothing else changes.

## Steps

1. **State it back** to the user in one sentence, with the reason, and confirm it is a decision
   (not an idea to try). Only the user makes decisions; an agent proposes.
2. **Search for conflicts:** `grep -rn` the topic's key words across `docs/`, `AGENTS.md`,
   `README.md` and `apps/site/src`. List every place that says otherwise, including planned
   milestones that the decision rules in or out.
3. **Write the line** in the Decisions list of `docs/brief.md`:
   `- **Topic:** Decision. _Why:_ Reason. (YYYY-MM-DD)`. Topic is one or two words; Decision is
   what we do, in present tense; Why is the reason a newcomer would ask for; the date is today's.
   If it replaces an older decision, change that line instead of adding one, and say what it was
   before when that helps (“it was “Lull” until M1”). Keep it a list, never a table: Prettier
   pads every table row to its longest.
4. **If it changes the architecture, the stack or the look**, update `docs/architecture.md` or
   `docs/design.md` too, `docs/spec.md` when it changes what Lelap must do, and `AGENTS.md` when
   it changes a rule or a stack line (AGENTS.md says the stack can't change without the brief).
5. **Fix every conflict** from step 2: reword or delete the stale text, change the scope of a
   planned milestone file, or ask the user when a conflict is a judgement call (for example a
   milestone that would become pointless).
6. Run `pnpm format:check`; commit as `Brief: <decision in a few words>`.

## Example

A planning file said “No guessed chapters: never from silence detection”, while milestone M45
planned chapters from silences. The user settled it: “We can plan chapters from silence.”

- Brief line: `- **Chapters:** From tags, feeds and Audnexus; for books with none, found on the device from long silences. _Why:_ Silence chapters are a fallback for books that have no marks at all (M45). (2026-11-17)`
- Conflict fixed: the old rule left the planning file, and M45 stays as planned.
