# Approved measure and follow-up defaults

Implemented locally on `latest` from the owner-approved `docs/mockups/clinical-defaults.html`. These decisions supersede conflicting older task defaults. Both builds come from `src/Falls_Master.html`; no deployment was performed.

## Measure and goal

The local major-injury percentage is major-injury falls divided by imported falls in the selected period. The interface explicitly labels it as a percentage **of falls**. It does not calculate the CMS long-stay resident quality measure.

There is no default goal. A local major-injury goal must be entered explicitly in Care Compare's separate local report goal field, labelled percent of falls. Blank means no goal line. Published building/state/national CMS figures remain separate and do not become local goals. Historical `store.goal` major-injury targets remain in the saved file but do not drive comparison; the explicit local goal is `local.majorFallGoal`.

## Future follow-up defaults

- Transfer assessment is off by default. Follow-up items offers an explicit building opt-in. Activation is dated so refreshing missing tasks cannot add it to earlier imported falls. Already issued transfer tasks remain available, including completed records.
- Physician and family notification retain their fall-time deadline. Care plan default: the day of the fall; editable in Settings. Kardex defaults to the day of the fall for a new building without saved due dates (November 18, 2026 amendment). Both are editable as whole days from zero through 365. These are local building workflow defaults, not claims about CMS or universal clinical deadlines. Existing task deadlines and confirmations remain unchanged.
- The new Care plan/Kardex calculations add calendar days to parsed date-string components and retain the timestamp's explicit offset, if any. They do not parse naive timestamps in the viewer's timezone. The owner subsequently specified calendar-text calculations with no building timezone setting. The remaining schedules and due-date display now follow that approach too; no timezone information is required from the owner. Existing issued deadline strings and recorded completions are preserved.
- Unwitnessed and positive head-involvement cases issue the neuro-check task as before and also keep the question visible with Yes selected automatically. The default is not a nurse's answer: no reviewer or completion is invented. A person's Yes/No answer uses the existing recorded-answer workflow. Earlier issued neuro tasks are retained when an answer changes; a completed task is never deleted. Conflicting or missing head wording still asks for a nurse's answer.
- New/default repeat thresholds are two falls in seven days or two in thirty days; this is equivalent to two in thirty days. Explicit previously saved thresholds remain as entered. Counts still include imported falls independently of follow-up start.

## Notification flags

The current importer and mapped report records do not expose structured physician/family notification timestamps. No next-day notification flag was added. Narrative suggestions and local task confirmations do not establish a source notification date or prove late notification. Revisit only when an actual supported export supplies those fields.

The RAI classification rules, their manual version and actual source-check date have not changed. These workflow changes are not a new CMS review, clinical audit or verification of EHR work. Native browser pickers and permission dialogs remain simulated in automated checks.

## Completed validation

A complete `npm test` run exited successfully with **97/97 test executions passed**. The log is `test-results/clinical-defaults-complete-suite.log`. Both builds were regenerated and checked from the master; `git diff --check` passed. Earlier diagnostic/partial runs in this workspace are superseded by this complete run.

The new end-to-end regression uses fourteen fictional falls for one resident, with one major-injury fall, and verifies **7.1% of falls**. It also checks goal entry, clearing and actual reopening; retained legacy goal data without comparison; saved deadline/transfer settings; existing-task preservation; automatic neuro Yes without completed checks; and aligned Yes/No buttons at phone width. It runs in New York, UTC, Los Angeles and Auckland, plus the Development build. An existing same-minute import test now waits for the new import's completion rather than accepting a stale prior message.
