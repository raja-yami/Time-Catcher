# Time Catcher (SyntaxHacks 2026)

**Pitch:** Lost a study slot? Time Catcher shows what slipped, why, and which safe schedule change gets you back on track.

## Who It Is For

University students juggling overlapping assignment deadlines who lose a planned study block and need to know immediately which task is at risk and what single change fixes it without breaking another deadline.

## The Problem

When a study block gets cancelled in a standard calendar, students have to mentally recalculate remaining minutes, check minimum usable session lengths, compare every affected deadline, and guess whether moving another task causes a hidden regression. Existing calendars show empty boxes, not shortfall arithmetic or safe recovery options.

## How Time Catcher Works (Technical Contribution)

Time Catcher separates a pure, deterministic ES-module scheduling engine (`js/engine/`) from its accessible static interface (`js/ui/`):

1. **Whole-minute half-open interval engine:** Every timestamp uses integer epoch minutes and `[start, end)` intervals formatted in English 24-hour `Asia/Jakarta` (WIB, UTC+07:00), independent of device timezone.
2. **Merge before minimum check:** When a slot is cancelled, only that slot's sessions are removed. Existing valid sessions and manual reservations stay put. Free gaps fill deterministically by nearest deadline, priority, and insertion order, allowing sub-minimum fragments only when they attach and merge cleanly into a compatible valid session (for example, `15 + 5 -> 20`).
3. **One safe single-move search:** For each flexible task still short after gap-filling, the engine clones the frozen post-fill schedule and evaluates moving one whole automatic, unlocked session belonging to an equal- or lower-priority task into a free gap finishing on or before the donor's deadline. Candidates pass only if target shortfall decreases, no other task's shortfall increases, and manual reservations remain identical.
4. **Atomic transactions and stale-card protection:** **Preview** never mutates active state. **Apply** re-checks mode, version, current reference clock, and re-simulates from live state before committing atomically. **Undo** reverses only the latest Apply, leaving cancelled slots cancelled. **Restore slot** reopens only the chosen slot without reviving stale snapshots or reservations.
5. **Single-session protection:** Uninterruptible tasks lock one full manual slot and are never split or automatically moved when cancelled.

## Demo Result (`0 -> 30 -> 0`)

- **Initial:** Locked demo clock `Demo · Mon, Jan 11, 2027 · 08:00 WIB`. Report (High, 60 min, due Thu Jan 14 17:00) sits in Slot A (45 min) and Slot B (15 min + 15 min free). Slides (Medium, 30 min, due Fri Jan 15 17:00) sits in Slot C (30 min). Slot D (Fri Jan 15 14:00–14:30) is free.
- **Cancel Slot A:** Report extends in Slot B to `15:00–15:30` (`Extended · +15 min`). Banner reports `45 min lost · 15 min recovered · 30 min still needed.` Slides stays in Slot C.
- **Preview:** Recommends **Move Slides to Friday and recover 30 min for Report.** and explains: `Friday is too late for Report, but Slides can finish at 14:30 before its 17:00 deadline.` Slots C and D show `If applied` highlights while the active schedule still shows 30 min short.
- **Apply:** Report fills B and C (0 min short), Slides moves to D (0 min short).
- **Undo / Restore / Reset:** Undo restores the post-cancellation state with A still cancelled. Restore slot reopens A cleanly without reverting B+C or D after Apply. Reset demo returns strictly to the initial table without touching **My schedule**.

## Verification Evidence

- **Automated tests (Node.js `node:test`):** 51 passed, 0 failed, 0 skipped (`evidence/test-results/phase-bcd-results.txt`), including unconditional `TZ=UTC` and `TZ=Asia/Jakarta` timezone verification on `2027-01-30T12:00:00Z`.
- **Browser ESM test runner (`tests/runner.html`):** 50 passed, 0 failed, 0 console errors.
- **VerdictGate `v0.3.5` full check:** `PASS` (`mode: "full"`, `0` blockers, `0` warnings, `0` findings, `1/1` gate passed, `evidenceFresh: true`). Note: `lint` and `typecheck` are not configured for this plain static JS project and are reported as `notEvaluated`.
- **Browser walkthrough and responsive verification:** Tested at `1280x800` (Light and Dark themes), `680x900` tablet, and `360x800` mobile (`0` horizontal overflow, `44px` minimum tap target height, `0` console errors). Screenshots stored in `evidence/screenshots/`.

## Honest Limits

- Out of scope: global multi-step optimization, `.ics` import/export, calendar sync, accounts, and backend storage.
- Evidence of benefit is currently limited to deterministic simulation and automated/browser verification. The optional three-student comparative user study (`D11`) was skipped during this build.
- Entering the general track only (no sponsor-specific category claimed without verifying official requirements).

## Libraries, Assets, Templates, and AI Tools

- **Runtime libraries:** None (plain HTML, CSS, and standard ES modules).
- **External assets / fonts / templates:** None. Uses local system serif and sans-serif fonts.
- **Verification tooling:** Node.js built-in `node:test` and VerdictGate `v0.3.5`.
- **AI tools:** Built with assistance from Antigravity (AI coding assistant) following an explicit specification (`Plan-timecatcher_2_2.md`) and sequential execution checklist (`plan-executor.md`). All scheduling logic, UI states, and tests were verified locally.
