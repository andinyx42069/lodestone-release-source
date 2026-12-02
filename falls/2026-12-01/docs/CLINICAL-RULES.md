# Clinical rules, as decided October 30, 2026

> October 31 workflow update: the user-approved single master supersedes the older sign-off and selected-timeframe monitoring workflow described below. See [SINGLE-MASTER-WORKFLOW.md](SINGLE-MASTER-WORKFLOW.md). Retained clinical source definitions and historical saved-data validation are unchanged.

This file is the build source for every clinical rule and every line of clinical text a nurse sees. It mirrors the user's review document "Falls Management System - Clinical Rules for Review" (a private Claude doc) as of its revision 63, with lines that predate a later decision brought up to date. Quoted text in this file is user-facing wording: use it exactly. Where this file and `DESIGN-HANDOFF.md` differ, this file wins for clinical wording and thresholds; the handoff wins for layout.

Saved falls keep their stored tasks, labels, due times and confirmations in every case. Every rule here applies to new falls only unless it says otherwise.

## Principles

1. Every suggestion is an intervention a nurse can add to the care plan, Kardex or POC, never an audit of whether something was done.
2. Suggestions and thresholds are the same for every building. They are not editable in Settings. A building's own required steps go in building tasks.
3. Bed and chair alarms are never suggested (CMS F604).
4. Suggestions are written for any building, not one organization's PCC pick lists.
5. Rules surface things for a nurse to verify in PointClickCare. None of them decides anything clinical.

## Analytics date ranges and available report facts, November 6, 2026

Last N days means N calendar dates including today: midnight N minus one dates before today through the current time. The comparison is the N whole calendar dates immediately before the current first date, shown with its actual start and end dates. Its boundaries stay fixed throughout today and use calendar arithmetic across DST. Calendar-month and full-history choices retain their own rules. Repeat-faller 7/30/90-day counts use the same inclusive date convention.

Dashboard, workbook and QAPI use available structured injury and hospital-transfer facts from Excel-only falls, including retained individual major-injury decisions. No matching PDF remains a separate documentation issue; it does not erase known facts. These are local analytics rules, not CMS definitions or a new CMS source check.

## Definitions

**Repeat faller.** A resident qualifies if any fall in the relevant dates reached the facility’s threshold within the preceding 7 or 30 calendar dates, including that fall date. Defaults are 2 in 7 or 3 in 30; explicit facility counts stay in use. Earlier imported falls contribute to the look-back even when outside the selected period or before follow-up tracking. The Dashboard and Repeat fallers tab use their shared current 30- or 90-day window; the workbook and QAPI retain their selected periods. All dates includes every historical qualifying cluster. These are local review thresholds, not CMS definitions.

**Major injury.** The owner-approved November 5 workflow uses selected report injury findings, defaulting to Fracture and Dislocation, or an individual mark/unmark. An individual decision takes precedence and is retained after report updates. Narrative text stays visible but does not automatically set this flag. The facility selections affect saved and future incidents. Existing follow-up confirmations and RCA records are retained when a flag changes; an eligible newly major fall receives the ordinary RCA item. These flags are facility review classifications, not diagnoses, causal determinations or completed CMS MDS coding. CMS J1900 remains reference information, with the source version and actual check date in CLINICAL-SOURCES.md and Security. The earlier narrative interpreter is retained only for regression comparisons.

**No injury.** Every injury value reads none, no injury, no apparent injury or no injury noted.

**Unknown injury.** The injury field is blank, still on Select One, or has a label the app does not recognize. Unrecognized labels are never promoted to major by keyword alone.

**Head involved.** The narrative or injury names the head, skull, forehead, face, occiput, scalp, nose, nasal, eye(s), eyebrow, ear(s) or chin, as whole words, and it is not negated ("denies hitting head", "no head strike"). "Bumped" and "hit" count only with a body word ("hit head"). "Ahead" and "near" do not count. Unwitnessed falls are always treated as head involved.

## Follow-up tasks for each fall

Tasks are created only when follow-up tasks are on for the building and the fall happened on or after the building's follow-up start date. This also applies to new root cause analysis items for major-injury falls. Previously issued RCA items, drafts, confirmations and audit history remain in the saved record; pre-start items do not count as active open RCA items in Settings or the Follow-up card. Moving the start date earlier can make retained items eligible again. This is a local review workflow, not a CMS definition. The day-of-fall items (Neuros needed, post-fall assessment, fall risk evaluation, lift and transfer assessment, post-fall huddle, physician notified and family notified) have no tracker deadline. They show their confirmation buttons with no due-date text and never become overdue. Items with a deadline become overdue at local midnight after their due date. Overdue counts, Due today and the QAPI on-time percentage include deadline items only. A confirmation on or before the due date is on time. This tracker records verification, not independent clinical completion.

| Task | When it is created | Due | Notes and exact instruction lines |
|---|---|---|---|
| Neuro checks needed? | Unwitnessed or positive head involvement: automatic Yes with the question visible. Unclear or conflicting head wording: ask the nurse. | No tracker deadline | Automatic Yes does not record a nurse answer or completed checks. Previously issued tasks and confirmations remain. |
| Neuro checks completed and confirmed in the chart | Unwitnessed fall, head involved, or Yes to Neuro checks needed? | 72 hours after the fall | Instruction line: "Per your facility protocol." Required; can be renamed. |
| Neuros uploaded to chart | Same as Neuros done, only when the building turns it on | 72 hours after the fall | Off by default. |
| Post-fall assessments | Every fall | Fall box immediately after the fall (no deadline), then scheduled checks; default nine checks every 8 hours through 72 hours, cap 30 scheduled checks | One series, shown as done/total (1/10 after the Fall check). Settings apply to future falls. Existing saved schedules, numbered checks, deadlines and confirmations remain exactly as issued, including earlier nine-check schedules. The series counts as one item in log done/total. |
| Fall risk evaluation done | Every fall | No tracker deadline | Stays as a policy task. |
| Lift and transfer assessment done | Every new fall | No tracker deadline | Standard item; wording and removal in Settings apply to future falls. Saved tasks remain. |
| Post-fall huddle held | Every new fall | No tracker deadline | Grey to verify until Done; never overdue or wine, and excluded from on-time, overdue-fall and Due today measures. |
| Physician/practitioner notified | Every fall | No tracker deadline | Required. The app suggests it is done when the narrative names a doctor, MD, NP or provider near "notified", "aware", "called" or "updated", unless it also says "unable", "no answer", "message left" or "attempted". A nurse still confirms. |
| Family/representative notified | Every fall | No tracker deadline | Required. Same suggestion, for family, POA, guardian, spouse, son, daughter and similar words. |
| Care plan updated | Every fall | Default: the day of the fall; editable in Settings | Applies to future tasks; preserve issued deadlines. Confirmed by the nurse who updated the care plan. The fit check is the falls review below. |
| Falls review: intervention fits the fall | Every fall | 24 hours after the fall | See "Falls review" below. |
| Kardex reviewed and updated | Every fall | Default +7 calendar days; editable in Settings | Applies to future tasks; preserve issued deadlines. Answered Yes, No or N/A (no new intervention). |
| Incident report completed and signed | Removed for new falls | | A completed report shows as completed in the next PCC report run, and reports still In Progress already appear under Open on Flagged. Saved falls keep the task they have. |
| Root cause analysis | Falls with major injury | 72 hours after the fall | Do here (default) or In PCC or elsewhere. No N/A. Do here offers 5 Whys / Fishbone, What happened and factor prefill, root cause, action/owner/date and effectiveness check. Done requires a root cause and an action. Saved free-text RCA drafts are retained. Removing major status hides the RCA without deleting its saved record; restoring major status restores that record. QAPI includes done out of major-injury falls and locally recorded root causes/actions. |
| Building tasks | Every new fall, when the building has added them | Within the hours or days the building set | Building's own wording. Form placeholders: Task "Add a custom task", Instructions "Add optional instructions". |
| Hospital transfer tasks | Every new fall marked sent to hospital; each task removable for future falls | 24 hours after the fall | See "Hospital transfer tasks" below. |

### Falls review

- Task name: "Falls review: intervention fits the fall". Due 24 hours after the fall. Confirmed by whoever does falls review in the building (DON, ADON or unit manager).
- Two answers: **Fits**, or **Needs a change**. Needs a change asks for the new intervention (typed) and exactly one reason, from this list, in this wording:
  1. "Entered fall precaution was too generic"
  2. "Didn't match location"
  3. "Didn't match contributing factors"
- When one reason comes up 3 or more times in the timeframe, it shows on Flagged as an education topic for the next in-service or team meeting.
- The Dashboard shows the count of interventions changed at review and the most common reason.
- Tracked by reason, unit and shift. Never by nurse. Do not store or show who entered the original intervention.

### Hospital transfer tasks

All six tasks are on by default for a new fall marked sent to hospital, each due 24 hours after the fall. A later accepted import that newly marks a saved fall sent to hospital adds its missing transfer tasks due 24 hours after that import. There is no enabling setting. Each item has a wording box and × in Falls sent to hospital; removal stops it for new falls only. Saved tasks, deadlines and confirmations remain unchanged. Basis: 42 CFR 483.15 (F627, F628). The instruction lines tell staff to follow the building's transfer policy.

| Task | Instruction line |
|---|---|
| Provider note on the transfer | "The provider documents why the transfer was necessary." |
| Transfer information sent with the resident | "Practitioner and representative contacts, advance directives, special instructions or precautions, care plan goals, reason for transfer, current status and vital signs, diagnoses, allergies, medications with last dose." |
| Transfer notice to resident and representative | "In writing, as soon as practicable." |
| Bed-hold notice | "In writing, at the time of transfer, or within 24 hours for an emergency transfer." |
| Resident added to the Ombudsman list | "A copy of the transfer notice, or the building's routine list of hospital transfers." |
| Incident report updated with the transfer | "If the resident went out after the incident report was written, update Sent to hospital on the incident report in PCC." |

## Flagged on the Overview

Flagged follows the Overview timeframe except where noted.

| Group | What puts it there |
|---|---|
| Open | Incident reports still In Progress more than 7 days after the fall, with a count of those past 14 days (any timeframe). Falls with a follow-up task past its due time, when follow-up tasks are on (any timeframe). |
| Documentation | Any incident with one of the issues below, any count, tagged "fix in PCC", one line per issue type with its count. |
| Major injury | Each fall with a major injury, up to 3 by name, then a count of the rest. |
| Repeat falls | Each repeat faller. |
| Education | A falls review reason seen 3 or more times in the timeframe. |
| Patterns | Each pattern below that fires, except major injury and repeat fallers, which have their own groups. |

Documentation issues and their fix-in-PCC lines (the Incident log and Flagged use the same wording). Fixed in PCC waits for a qualifying later report to confirm the correction or reopen the line. Eligible Dismiss answers stay closed until Undo. Excel-only missing-detail notices belong to Documentation and have Dismiss only; their saved MDS_excel key is retained for compatibility. Imports never overwrite anything a person entered.

| Issue | Line |
|---|---|
| Injury left on Select One | "Injury noted is still on Select One. Open the incident in PCC and pick the real finding." |
| Witnessed box not checked (coded as a witnessed fall) | "The Witnessed box isn't checked, but the incident type is Witnessed Fall. Fix this in PCC." |
| Witnessed box checked on an unwitnessed fall | "Coded as an unwitnessed fall, but the Witnessed box is checked. Fix whichever one is wrong in PCC." |
| No immediate action recorded | "Immediate action is blank. Check the incident in PCC and fill it in." |
| No predisposing factor picked: no category names a factor (every category is blank or None). None beside a real factor, or Other with typed text, counts. | "The imported report does not identify a predisposing factor. Review the record in PCC and document contributing factors supported by your assessment. If no factor has been identified, follow your facility's process for documenting the investigation." |

## Repeat fallers

November 5 amendment: default to two or more falls in thirty days (the two editable counts default to 2 in seven days or 2 in thirty days). Preserve explicit saved thresholds. See [approved current defaults](CLINICAL-DEFAULTS-2026-11-05.md), which also supersedes older Care plan deadlines and neuro-question presentation below/above. These are local workflow choices, not a CMS repeat-faller definition.

What the app shows for each resident: falls in the timeframe and in the last 30 days; the shift, place or 2-hour window when half or more of their falls share it; falls within 7 days of the previous one; falls with injury; hospital transfers; last fall.

Focus line (decided October 30): kept short, since the full suggestions sit under it. It names the shared 2-hour window, shift or place (half or more of the resident's falls) and the first thing to do: toileting before the window's start time when there is a shared window; when there is a shared shift but no shared window, toileting before the earliest of their falls on that shift, rounded down to the hour (Resident 1's evening falls at 7:49 PM and 9:00 PM give "toileting before 7 PM"). Times are written "9 PM", "7 PM", and "midnight" or "noon" for 12. Examples: "12 to 2 AM, bathroom: toileting before midnight." "Evening shift, hallway: toileting before 7 PM." A fall within 30 days of admission adds "new admission". With no shared time or place: "No shared time or place: read the narratives side by side."

Resident-specific factor suggestions and the focus line precede these suggestions, in this order, pointing at "Care plan review":

1. "What they were doing at each fall: the narratives side by side. If it is the same every time, the new intervention targets that."
2. "Pull the care plan: if the same intervention was added after more than one fall, replace it with something different."
3. "Medications started or changed in the last 30 days, with a fall-focused pharmacy review; psychotropics: gradual dose reduction considered."
4. "Acute change ruled out: infection, pain, dehydration, delirium, and orthostatic blood pressure."
5. "Restorative walking or exercise program after PT/OT discharge, on the Kardex."
6. "Diet reviewed with the dietitian for protein and calcium."
7. "Asked about fear of falling."
8. "What matters to the resident, in the falls care plan."
9. "Usual routine (waking, toileting, bedtime) on the care plan."

## Patterns

Each pattern counts falls in the selected timeframe and, where noted, compares with the period before. "Names" means the finding lists the residents or falls by name.

| Pattern | Fires when | Points at | Suggestions, exact wording |
|---|---|---|---|
| Falls with major injury | Any fall with major injury | "Root cause analysis task on the fall" | Factor suggestions from that fall's own report (its predisposing factors). Then: "Medications started or changed in the last 30 days, with a fall-focused pharmacy review; psychotropics: gradual dose reduction considered." "Acute change ruled out: infection, pain, dehydration, delirium, and orthostatic blood pressure." "Fracture risk: osteoporosis treatment reviewed with the provider." "Diet reviewed with the dietitian for protein and calcium." Provider and family notification, care plan and the RCA are follow-up tasks and are not repeated. |
| A few residents account for most falls | 3 or fewer residents hold more than half of the falls, with at least 6 falls in the timeframe | "Care plan review" | Names only the fewest residents who together hold more than half (one, two or three), each linked to their Repeat faller entry. One resident: "[Name] has [n] of [N] falls ([p]%). Check whether this resident's interventions are working." Two or three: "[Names] have [n] of [N] falls ([p]%). Check whether these residents' interventions are working." Then: "If a resident keeps falling despite targeted interventions, the care plan goal becomes injury prevention (low bed, floor mat, hip protectors), and the family is part of that conversation." No other checks. |
| Falls in the first month after admission (underlying finding; resident display moved to Flagged residents) | 2 or more falls within 30 days of admission (was 14). Needs the admission date (PCC Excel export carries it; the PDF does not) | "Admission process" | "Fall interventions on the baseline care plan, within 48 hours of admission." "Admission med reconciliation: sedatives, blood pressure meds and diuretics started or doubled in the hospital." "PT/OT evaluate and treat on admission; update assist level in the Kardex." "Ask the family how the resident fell at home or in the hospital, and care plan for that." |
| Falls cluster at one time of day | 25% or more of falls inside one 2-hour window, with at least 3 falls in that window | "Care plan review" | Names the residents who fell in the window. "Toileting before [window start] for these residents, on their care plan and Kardex." Then that block's interventions from the Time of day table. When the window overlaps the building's shift change: "Rounding on these residents during that window: pain, toileting, items in reach, position." "Consider staggering staff breaks around this window" "Run the Point of Care Audit Report for tasks around the window, to check that aides are rounding and documenting in real time" |
| One shift is carrying the falls | A shift has more than half of falls, or 10 points more than the period before, with at least 5 on that shift and 8 overall | "Staffing review" | "Check overall shift staffing against resident acuity (short, agency, call-offs)" "Run the Point of Care Audit Report to check that aides are rounding and documenting in real time" If falls cluster in the first hour of the shift: "Rounding on that shift: pain, toileting, items in reach, position." "Consider staggering staff breaks around high-fall hours" |
| One unit is up | A unit has 5 or more falls and is up 50% or more over the period before, or 8 or more with none before | "Environmental review" | Names the time to walk: the 2-hour window with the most falls on that unit, or with no clear window the shift with the most. "Walk [unit] ([window]) with maintenance, when most of its falls happened: lighting, floor transitions, wet floors, clutter, equipment in walkways, bed height and brakes, call lights in reach and working." "What changed on the unit this period: room moves, new admissions, resident mix, staffing and agency." "Call light response report from the nurse call system, if the building has one." "Run the Point of Care Audit Report for that unit, to check that aides are rounding and documenting in real time" |
| Bathroom falls | 4 or more bathroom or shower falls and over 25% of falls | "Toileting plan" | Names the residents who fell in the bathroom. "Staff stay within arm's reach while the resident is on the toilet, for residents who need stand-by assist." "Update toileting assist level in the Kardex." "Toileting offered after meals and after diuretic or laxative doses." "Raised toilet seat or toilet safety frame; grab bars on both sides, by work order to maintenance." "Call light or pull cord within reach from the toilet." "Non-slip strips at the toilet and shower." "Bedside commode if the walker does not fit through the bathroom door." "Run the Point of Care Audit Report for toileting tasks, to check that they are done and documented in real time" |
| The share of unwitnessed falls increased | The unwitnessed share is up 15 points or more over the period before, with at least 10 falls (decided October 30: each building is compared with itself, since no national figure exists to set a fixed share; replaces "80% or more") | "Supervision" | Names the residents with unwitnessed falls. "Run the Point of Care Audit Report for safety checks and toileting around fall times, to check that they are done and documented in real time" "For residents who cannot use the call light: safety checks on a set schedule (every X hours or minutes), written in POC and the care plan." "For residents up alone at the times they fell: supervised in a common area during those hours." "Consider seating restless residents near the nurses' station or a structured evening activity during the hours they fall." "Halls quiet from 9 PM, with enough light to walk safely." "Continuity of care: the same aides consistently assigned to these residents." Fluids are never tapered. Head impact is not repeated (every unwitnessed fall already gets Neuros done). |
| Falls sent to hospital | 3 or more sent out, and double the period before or over 15% of falls | "Transfer review" | Names the falls that went out, and lists any whose "Post-fall assessment completed" task is still open (from the app's own task data). "Residents on anticoagulants: a provider plan for falls written in advance, saying when to send for imaging and when to monitor in house, in line with the resident's wishes and advance care plan." "Repeat fallers: osteoporosis treatment reviewed with the provider; hip protectors care planned; vitamin D supplement reviewed with the provider." "If a recommended transfer is refused: risks explained to the resident and representative, and documented." |

Retired: "Falls within a week of the previous fall" (v24, folded into Repeat fallers) and "Incident reports with holes" (Documentation on Flagged covers it at any count; remove it from Worth a look, the workbook and the Playbook).

## Factor suggestions

Targeted suggestions come from each fall's predisposing factors. The app matches on the words a building uses, so any wording of the same factor lands on the same suggestion (for example "Poor lighting", "Inadequate lighting", "Lighting poor"). A factor with no match adds nothing. Location is used the same way where a pattern names it (bathroom).

### Environmental

| Factor | Interventions to add |
|---|---|
| Poor lighting | Night light in room and bathroom; bathroom light left on overnight; motion-sensor light |
| Wet or slippery floor | Non-skid footwear on whenever up; if incontinence, scheduled toileting with the times on the Kardex; non-slip strips at the toilet and shower |
| Clutter or obstacles | Clear path from bed to bathroom; personal items within reach; furniture rearranged, family told why |
| Bed or chair height, brakes | Bed in low position; brakes locked on bed, wheelchair and recliner; floor mat at bedside for residents who don't walk on their own; for falls from bed, a wider bed |
| Call light out of reach | Call light clipped within reach in bed and in chair |
| Assistive device out of reach | Walker or wheelchair within the resident's immediate reach |
| Footwear | Well-fitting shoes with a firm non-slip sole; non-skid socks only when shoes can't be worn; family asked to bring well-fitting shoes |
| Unfamiliar surroundings | Bathroom door marked; familiar items from home; oriented to room, bathroom and call light |

### Physiological

| Factor | Interventions to add |
|---|---|
| Gait imbalance | PT/OT evaluate and treat, including the right device; update assist level in the Kardex; restorative walking or exercise program after PT/OT discharge, on the Kardex |
| Weakness or deconditioning | PT/OT evaluate and treat for strength and transfers; dietitian referral; update assist level in the Kardex; restorative walking or exercise program after PT/OT discharge, on the Kardex |
| Confusion or impaired cognition | Safety checks on a set schedule (every X hours or minutes), written in POC and the care plan; supervised in a common area during the hours they are most restless; new or worse confusion: provider asked to rule out delirium, including infection, dehydration and medication changes |
| Incontinence or urgency | Scheduled toileting with the times on the Kardex; urinal or bedside commode within immediate reach; provider asked about giving diuretics in the morning |
| Dizziness or low blood pressure | Orthostatic blood pressures; sit at the edge of the bed before standing. Blood pressure meds and diuretics are covered by the medication review. |
| Impaired vision | Glasses on when awake and within reach at night; eye exam referral |
| Pain | Pain medication timed before therapy and morning care, per provider; pain assessed before transfers |
| Acute illness | Provider notified of the change in condition; labs or urinalysis per provider order; fluids offered on a schedule |

### Situational

| Factor | Interventions to add |
|---|---|
| Ambulating without assist | Find out where they were going and meet that need: scheduled toileting, personal items within reach |
| Transferring without assist | Update assist level in the Kardex; call light within reach in bed and in chair |
| Reaching for an item | Water, phone, glasses and remote within reach; over-bed table at the bedside |
| Toileting | Toileting on a set schedule (every X hours or minutes), written in POC and the care plan; urinal or bedside commode within immediate reach; bathroom light on overnight |
| Did not use the call light | If they can't use the call light: safety checks on a set schedule (every X hours or minutes), written in POC and the care plan |
| Refused assistance | Resident's choice and the risk discussed with resident and family, and care planned; help offered at the times they usually get up |
| Restless or wandering | Supervised in a common area during restless hours; checked for toileting, pain and hunger |
| Sliding from wheelchair | OT for seating and positioning, including the cushion and the chair's fit |


### New admissions

Any single fall within 30 days of admission also gets these, so the falls person sees them at the 24-hour review even when the admission pattern has not fired:
- "Admission med reconciliation: sedatives, blood pressure meds and diuretics started or doubled in the hospital."
- "Ask the family how the resident fell at home or in the hospital, and care plan for that."
- "Vitamin D supplement reviewed with the provider."

### Time of day

For the residents who fell in the window, added to their care plan and Kardex. Every window starts with toileting before the window, with the time named (for a 9 to 11 PM window: "Toileting before 9 PM"), then the interventions for the block the window falls in.

| Block | Interventions to add |
|---|---|
| Overnight, 11 PM to 5 AM | Safety checks on a set schedule overnight (every X hours or minutes), written in POC and the care plan; toileting offered at overnight checks when awake; night light on |
| Early morning, 5 to 8 AM | Toileting at waking; call light and walker within immediate reach before they wake |
| Morning care, 8 to 11 AM | Update assist level in the Kardex for bathing and dressing |
| Midday, 11 AM to 2 PM | Staff in the dining room for arrivals and exits; toileting after meals |
| Afternoon, 2 to 5 PM | Supervised during activity transitions; rounding: pain, toileting, items in reach, position |
| Evening, 5 to 11 PM | Evening sedatives reviewed with the provider; if continued, given once the resident is in bed; psychotropics: gradual dose reduction considered; supervised in a common area if sundowning; lights on until they are in bed |

### Point of Care Audit Report

Where it applies, the app suggests running PCC's "Point of Care Audit Report" to compare when POC tasks were scheduled with when they were documented. Late or missing documentation of toileting or safety checks near the fall times points at the gap. Applies to: one shift carrying the falls, falls clustered at one time of day, one unit up, bathroom falls, mostly unwitnessed falls, and repeat fallers with toileting or safety-check tasks.

## Still open with the user

Nothing. All questions in the review were decided on October 30.

## Not this release

Fall risk score trends for QAPI, imported from a PCC assessment report rather than typed in by hand. Not built now so the parser stays untouched. A rise right after a fall is expected (fall history adds points on most scales), so a future trend should compare scores between falls, not across them.

## Sources

See `docs/CLINICAL-SOURCES.md` for every source, its version and its check-again date.

### Current interface amendment, October 31 (handoff 47-51)

Item 53 supersedes item 51: the app has no injury-level review, coding categories or associated download. Major-injury detection, its source citation, Injury noted, and the Dashboard quality-measure note remain. Older saved decisions validate and load without being displayed.

Excel-only falls use checked During/Post injury labels through the existing normalizer; no checked injury produces Select One. A later incident PDF replaces the Excel source injury. Their separate missing-detail notice concerns narrative, location and factors, permits Dismiss only, and keeps its earlier saved dismissal key for compatibility. This exception does not allow dismissing the ordinary Select One or missing-factor documentation issue. Exact documentation-fix and clinical instruction wording elsewhere in this file is unchanged.

Neuro checks follow how the fall is coded (Witnessed Fall or Unwitnessed Fall), as today. The Witnessed box is a documentation fix only and never changes which neuro task is issued.

## November 6 v1 release definitions

This amendment supersedes earlier local workflow text where it differs. Default repeat thresholds are 2 falls in 7 calendar dates or 3 in 30; existing explicit facility settings are retained and shared across views. N-day periods include today; preceding periods are N whole calendar dates. Month-to-date compares through the end of the same prior-month date, clamped to that month’s last date. Rate exposure uses whole calendar dates and certified beds, not elapsed hours or measured census.

Due today is on track for deadline items. The six day-of-fall verification items have no tracker deadline, including when an older saved task carries a due value. Only deadline items become overdue at the start of the next local day; confirmation by the end of the due date is on time. The percentage measures tracker verification, not clinical completion. Known Excel injury findings and individual decisions count normally; hospital transfer, location and factors require a matching PDF. Missing injury findings stay unknown and are disclosed with the denominator. Prior comparisons require continuous coverage of every calendar date from the first date of the previous period through yesterday. Any report coverage within a date covers that date; a report ending at 10 AM yesterday qualifies, while one ending two days ago does not. Otherwise withhold comparison dates, arrows and exported prior values, label Comparison not available, and disclose the report-end date. Documentation discrepancy flags are FYIs shown in ink; wine is reserved for overdue follow-up. Documentation discrepancies follow the Dashboard range; future-dated records remain visible in All dates with a warning and do not enter the monthly Trend export.

Settings save on change, retaining audit entries and the existing configuration-only browser allowlist. These are owner-approved local rules, not new CMS definitions or a new CMS source review. The actual source-check date is unchanged.

### November 11 item 82 updates

Major-injury settings include standard findings, facility injury types found in saved incidents and imported Excel fields, and previously saved choices. A checked facility type counts as major unless an individual decision overrides it. An unchecked unknown facility type remains injury not documented; it is not automatically counted as minor. These are local facility flags, not MDS coding.

The care-plan deadline for newly issued tasks defaults to the date of the fall. Existing facility settings and issued deadlines are unchanged; due today is not overdue. A planned intervention change may be undone with an audit entry. Repeat circumstances displays the most recently entered confirmed or planned intervention among the falls in that resident's row, using the later fall to break equal-time ties.


## Repeat circumstances and unit follow-up timing, November 7, 2026

Repeat circumstances is a local review heuristic. A resident qualifies when two falls within 30 calendar dates share two or more distinct categories: shift, a location other than the resident's own room, situational factor (activity), environmental factor. Resident room and equivalent own-room values never count or appear as shared circumstances; shift plus room alone does not qualify. The later fall must be in the Patterns dates, the last 30 calendar dates through now, starting later only when imported report coverage starts later, independently of the Dashboard range. Earlier matching falls are shown as context; the list includes matching falls plus the resident’s other falls in those Patterns dates. Changing the Dashboard range does not change this card. Blank, None and unfilled Other placeholders do not create a circumstance. The card uses existing clinical-library checks only; an unmatched circumstance has no hover. Earlier typed intervention changes are shown without adding a new intervention entry. Notes use the existing worksheet save.

Follow-up on time in QAPI and Excel uses deadline item due dates within the selected calendar dates and strictly before today. Due today remains on track and enters neither the numerator nor denominator, including when already confirmed. Falls use the same follow-up eligibility as the tracker: tracking on, on or after the follow-up start date, and not context, voided or suspect. A qualifying fall may predate the selected reporting window if its task is due in the window. Day-of-fall items are excluded. Each unit and All show done on or before the due date divided by due items; no due items shows a dash. Existing N/A confirmations use their recorded date, consistent with the earlier on-time rule. A result below the configured on-time target uses wine. This is a verification measure, not independent proof of clinical completion. CMS source versions and actual source-check dates are unchanged.


## Repeat-faller stretches and saved pattern notes, November 7, 2026

The Dashboard Flagged residents card and Incident log Repeat fallers tab use one shared current window: the last 30 calendar dates through today, or the last 90. Opening a saved file resets it to 30. This is session view state, not a saved facility setting. Dashboard and log date selections do not change these current lists; By date, By resident, Excel and QAPI retain their selected-date calculations. A resident qualifies as a repeat faller when a fall in the current window meets a facility-configured 7- or 30-calendar-date repeat threshold, including earlier falls in that lookback. Each rule retains its highest count, choosing the latest ending fall on ties. Rule met shows the earliest and ending dates of that winning stretch. An opened repeat-faller row lists the resident's falls in the window plus earlier falls in qualifying stretches, newest first. The Flagged residents card also includes residents with a fall within 30 days of admission and residents on the Repeat circumstances list. A resident appears once with all applicable flags; the Repeat falls count opens the log's Repeat fallers list.

Repeat circumstances has resident-specific notes keyed `pattern:repeat-circumstances:<resident key>`. A save captures the record IDs listed in that row. The latest saved resident note appears read-only only on those falls: after Follow-up items, or at the end of Incident report when Follow-up is unavailable. Editing remains on Patterns. The legacy card-level note is retained without alteration. Excel Residents adds the resident note’s three fields and save date; Excel Patterns is unchanged. QAPI excludes resident notes and includes saved card-level Patterns notes only when their save date is in the QAPI period, in a numbered Pattern notes section after Where and when.

These are local review and documentation features. CMS definitions, source versions and source-check dates are unchanged.


## Display refinements, November 8, 2026

Empty display values use a plain hyphen, and date/time or pagination ranges use “to.” Read-only display text normalizes em/en dashes without changing saved source strings, record identifiers, parsing rules or editable values. At a glance bar ends are square. In QAPI, a missing certified-bed count omits the estimated fall-rate tile and measure row, including setup prompts; entered-bed rate calculations are unchanged. These are display conventions, not a clinical-source review.

QAPI calculation notes omit the fall-rate calculation sentence when certified beds are missing, matching the omitted tile and measure row. Other calculation notes remain. This is a display rule; CMS source versions and check dates are unchanged.

## Repeat-faller review workflow, November 8, 2026

The DON may mark a flagged resident reviewed. The facility JSON stores an oldest-first review history in repeatReviews by resident key. Each new review records local ISO review time, reviewer, latest covered fall dateTime (through), and a snapshot of that fall's active interventions. An older single review opens as a one-entry history and retains its changed and owner text. Missing review data means never reviewed. A resident remains reviewed while no valid fall has a dateTime after through; a later fall returns them to Need review. Reopen marks the latest review with reopenedAt and reopenedBy and retains it in history. It counts as unreviewed on the tab, Dashboard and Excel until marked again; both actions remain in the audit log. Suspect, voided and non-fall incidents do not invalidate a review. The current 30/90-day qualification and counting stretches are unchanged.

Both resident lists place those needing review first and show the most recent review, its interventions and the number of valid later falls. The open row shows each fall's PCC immediate action, documented intervention changes, and interventions added in the app. Removal retains the original entry and is audited; a removed PCC action remains suppressed only while its imported text is unchanged. The Residents workbook keeps Reviewed with review date/name and the first subsequent fall date when present. Workbook date selection and QAPI calculations are unchanged. This is a local review workflow, not CMS coding or a clinical-source review; manual versions and actual check dates are unchanged.


## Patterns review, November 8, 2026

Patterns uses the imported reports, not the follow-up start. Every Patterns card, Repeat circumstances included, uses the last 30 calendar dates through now. It starts later only when the imported reports start later, using the Dashboard report-coverage convention. Follow-up tasks retain their existing start-date rules. This supersedes the November 7 activeMonitorStart rule. The period before is the preceding 30 calendar dates, using all imported falls with no follow-up-start cutoff. Comparison-dependent rules require continuous report coverage from the first preceding date through yesterday. Without it: shift fires only on more than half of falls; unit and unwitnessed do not fire; hospital fires only on more than 15% of falls, retaining its minimum of 3.

A shortened date line adds “ · full 30 days <Mon D>” with a dotted hover: “Patterns use the last 30 days of your PCC reports. Your reports start <Mon D>. Comparisons with the 30 days before start <Mon D>.” The full date is report start plus 29 calendar dates; comparison eligibility begins at report start plus 59 calendar dates, provided continuous reports reach yesterday. The empty state is exactly “No patterns in these dates.” Repeat circumstances uses “1 resident fell in the same circumstances within 30 days” for one resident. Excel Patterns date calculations are outside this amendment.

Shift titles use “Most falls are on Day shift” or “The share of falls on Night shift increased”; the first describes a current majority, while the second explicitly describes an increased share. Several names use “Day and Night shifts” or “Day, Evening and Night shifts”. A mixed finding reads “Most falls are on Day shift, and the share on Evening and Night shifts increased”. Each entry reads “<Shift> shift <n> of <N> falls (<p>%)”, with “, up from <q>%” only for a rise-only finding. List shifts in Settings order and round percents to whole numbers. Multiple-shift considerations use “each shift's staffing” and “for each shift”.

Unit titles use “Falls are increasing on Unit B”, “on Unit A and Unit C”, “on Unit A, Unit B and Unit C”, or “Falls are increasing on every unit” when every unit with falls qualifies. Each unit entry reads “<Unit> <n> falls, up from <p>” or “<Unit> <n> falls, none before”. Units are alphabetical. Multiple-unit considerations use “on each unit” and “for each unit”. Top-right incident counts are omitted.

Combine day unit walks into one line: “Walk Unit C (9 to 11 AM) and Unit A (8 to 10 AM) with maintenance, when most of their falls happened: lighting, floor transitions, wet floors, clutter, equipment in walkways, bed height and brakes, call lights in reach and working.” One unit uses “its”. A window starting from 11 PM through 6 AM uses: “Unit B falls were mostly 1 to 3 AM: walk it with maintenance during the day, and the night supervisor checks the same things between 1 AM and 3 AM.” Use the existing most-populated two-hour window, or the unit's shift when none is clear.

One-item Notes opens directly to its form; multi-item Notes labels each shift or unit, for example “+ Unit B · saved 10/26”. Existing worksheet keys and notes are retained.

### Approved clinical wording

Major-injury considerations omit the anticoagulant head-strike/neuro instruction. Hospital considerations omit transfer-criteria comparison. Concentration shows only “[Name] has [n] of [N] falls ([p]%).” or “[Names] have [n] of [N] falls ([p]%).” Its existing hover contains one of the following:

- Check whether this resident's interventions are working.
- Check whether these residents' interventions are working.

#### Falls cluster at one time of day

- Toileting before [window start] for these residents, on their care plan and Kardex.
- Rounding on these residents during that window: pain, toileting, items in reach, position.
- Consider staggering staff breaks around this window
- Run the Point of Care Audit Report for tasks around the window, to check that aides are rounding and documenting in real time

#### The share of unwitnessed falls increased

- Run the Point of Care Audit Report for safety checks and toileting around fall times, to check that they are done and documented in real time
- For residents who cannot use the call light: safety checks on a set schedule (every X hours or minutes), written in POC and the care plan.
- For residents up alone at the times they fell: supervised in a common area during those hours.
- Consider seating restless residents near the nurses' station or a structured evening activity during the hours they fall.
- Halls quiet from 9 PM, with enough light to walk safely.
- Continuity of care: the same aides consistently assigned to these residents.

#### Factor wording

- Bed or chair height, brakes: Bed in low position; brakes locked on bed, wheelchair and recliner; floor mat at bedside for residents who don't walk on their own; for falls from bed, a wider bed
- Confusion or impaired cognition: Safety checks on a set schedule (every X hours or minutes), written in POC and the care plan; supervised in a common area during the hours they are most restless; new or worse confusion: provider asked to rule out delirium, including infection, dehydration and medication changes
- Toileting: Toileting on a set schedule (every X hours or minutes), written in POC and the care plan; urinal or bedside commode within immediate reach; bathroom light on overnight
- Did not use the call light: If they can't use the call light: safety checks on a set schedule (every X hours or minutes), written in POC and the care plan
- Sliding from wheelchair: OT for seating and positioning, including the cushion and the chair's fit

#### Time of day and admission

- Safety checks on a set schedule overnight (every X hours or minutes), written in POC and the care plan; toileting offered at overnight checks when awake; night light on
- Update assist level in the Kardex for bathing and dressing
- Evening sedatives reviewed with the provider; if continued, given once the resident is in bed; psychotropics: gradual dose reduction considered; supervised in a common area if sundowning; lights on until they are in bed
- Vitamin D supplement reviewed with the provider.

#### Rule out

Every fall's falls-review row, including a building-renamed row, shows a small grey dotted “Rule out” hover. Reminder only: no task, no saved answer, and nothing in Excel or QAPI. One per line:

- Infection: UTI with urinary symptoms or fever, respiratory, skin
- New or worse confusion
- Dehydration
- Poor sleep
- Pain
- New or changed medications
- Low blood pressure or dizziness on standing
- Recent hospitalization

These are owner-approved local review rules and reminders. They do not change CMS definitions, manual versions or actual source-check dates.

### Follow-up item names and defaults, November 8, 2026 (items 75 to 77)

The defaults are Neuro checks needed?; Neuro checks completed and confirmed in the chart (Neuro checks in the on-time table); Fall risk evaluation done; Kardex reviewed and updated; and Lift and transfer assessment done. These names apply by task key to saved tasks, Settings, Falls audit headers, the on-time table and QAPI. Saved old default wording displays the new default; typed building wording stays.

Post-fall assessments is one Settings row, including the immediate assessment and scheduled checks: Post-fall assessments, 10 checks with the new default. Its schedule hover reads "Right after the fall, then every 8 hours for 72 hours." One wording field renames the entire series. Removal checks open copies of both keys and removes both from future falls together.

The local default for future falls is every 8 hours for 72 hours: nine scheduled checks plus the assessment right after the fall. Explicit saved building schedules and saved fall snapshots stay unchanged. Reading a fallback schedule or saving unrelated Settings does not materialize a building schedule. Editing and saving the schedule writes it explicitly. Existing falls can contain 8/64 snapshots even when the building never edited its schedule.

All six hospital transfer tasks are on by default, with individual wording and × controls. There is no checkbox or opt-in setting. The three retired setting keys are ignored when loading old files; they never control new task issuance. Existing falls and confirmations remain unchanged.

## Fixes, November 9, 2026

This supersedes the earlier optional lift/transfer and hospital-task settings. Lift and transfer assessment done and Post-fall huddle held are standard day-of-fall items for every new fall, without a tracker deadline. All six hospital tasks apply by default. Removing an item affects new falls only; saved tasks stay as issued. Neuro instructions are "Per your facility protocol." Rule out has eight lines following the November 21, 2026 owner amendment. Cards, Playbook and Patterns use the approved source wording; plural shift checks say "Rounding on each shift: pain, toileting, items in reach, position."

Standard order: Neuro checks needed?; Neuro checks completed and confirmed in the chart; Post-fall assessments; Fall risk evaluation done; Lift and transfer assessment done; Post-fall huddle held; Physician/practitioner notified; Family/representative notified; Care plan reviewed and updated; Interventions appropriate?; Kardex reviewed and updated; Root cause analysis. Hospital items follow in their existing order. This changes local workflow defaults and display wording, not the CMS RAI source-check date.

### Owner amendment, November 21, 2026

Root cause on every fall defaults On for newly imported falls eligible for follow-up. Off keeps the major-injury rule. This new default does not add an item to falls already in a building's file; issued tasks, drafts and completions stay when the setting is turned Off. The existing 72-hour due date and Do here / In PCC or elsewhere choices remain. The guided form shows read-only PCC contributing factors from the PDF, refreshed on reimport and omitted for Excel-only incidents.

Recent hospitalization is the eighth Rule out reminder, supported by the two Best practice sources below. These are local workflow and review changes; CMS definitions, manual versions and actual CMS source-check dates are unchanged.

## Phones and tablets, November 10, 2026

Item 79 implements the November 9 approved phone and tablet layout. On phones the side strip becomes a narrow pattern band and a row of navigation links across the top. Incident and past-fall rows use two lines, follow-up controls sit below their item names, and Patterns tables stack without sideways scrolling. Tablet rows keep the follow-up count and caret inside the available width. Desktop layout, clinical rules, counts, saved records and confirmations are unchanged.

### Sources, November 9, 2026

Item 78 uses the following approved source text for standard follow-up hovers and the Instructions Sources section. Counts, Excel and QAPI are unchanged. This source-display update does not establish a new CMS RAI manual check date.

## Patterns review action items, November 10, 2026

Every Patterns card with Notes now uses Review, except Repeat circumstances, which retains its existing resident notes, and Repeat fallers, which retains Mark reviewed. Multi-unit, multi-shift and other segmented reviews keep their existing worksheet keys. Findings uses the existing found field. A saved review captures its own segment title, the record IDs shown by that segment and a matching subject for later counts. Saving retains worksheet_note, reviewer and timestamp.

A review requires Findings and either No change needed or at least one action item with text, Owner and Due date. Add action item adds an empty row. Completely empty rows are ignored. A partially completed row blocks the entire save and underlines its missing fields in wine without message text. No change needed hides the action rows and saves an empty list. Existing changed and owner values stay untouched and display read-only under their old labels; they are never converted into actions. Done items cannot be removed; their fields are read-only in Edit, with Reopen available. No change needed cannot discard done history.

Each actionItems entry has a stable id, text, owner, due (a calendar date), doneAt and doneBy. Completion captures doneMatch, preserving the matching subject if a later review changes its time window or resident group; Reopen clears that completion snapshot. Existing completed items retain their earlier subject when a review is edited. The review adds noChange, segmentTitle, recordIds and match metadata. Saved-file validation rejects wrong types, invalid dates, duplicate IDs, incomplete actions and inconsistent completion stamps; old files require no migration. Resident information and action items remain in the facility JSON, outside configuration-only browser settings.

Saved reviews show Findings, optional legacy text, and Action items | Owner | Due date with status and a Done button. Due is grey through the due date. Overdue is wine and weight 600 from the following calendar day. Done records the confirmation name and timestamp, keeps the due date, removes the button and displays Done with its date. Edit preloads the findings and items. Each Follow-up group also has Edit beside its review date, so the same form remains available after the pattern disappears. Editing from Follow-up retains the saved falls and matching subject; a reopened item moves to the open list with its editor. Reopen clears the completion stamp after confirmation and retains the prior stamp in the audit log. Added, done and reopened events include the note key and item ID and display Action item added, Action item done and Action item reopened. Card Review summaries show the segment review count or review date, replaced by an overdue item count when present.

Action items appear inside Follow-up beneath its existing three fall counts, which remain counts of falls. The subtitle adds the number of open action items. Reviews with open items group by their saved segment title, review date and View falls disclosure; their saved falls use the existing incident table, resident links and eight-row pager. Overdue groups come first by their earliest due date, then other groups by earliest due date; each group's items sort by due date. These lists ignore Dashboard date filters and persist after the pattern disappears and when incident follow-up tracking is off. Done is closed by default, counts completed items, retains disclosure state, and pages eight completed items at a time, newest completion first. Its summary counts items with more matching falls since completion in wine.

Since the change appears from the calendar day after completion. Days is the local calendar-date difference between completion and today. After counts matching valid imported falls strictly after the done timestamp through now; Before counts matching falls from the same local time that many calendar dates earlier up to, but excluding, the done timestamp. Future, voided, suspect and non-fall records do not count. There is no follow-up-start cutoff. After is wine and weight 600 whenever it exceeds Before, with no minimum fall count. The hover cautions that one or two months can vary greatly. Completion never creates another check or automatically reopens an item.

| Card | Saved matching subject | Matching falls |
|---|---|---|
| Unit | Unit name, e.g. Unit A | That unit |
| Shift | Shift name plus shift, e.g. Day shift | That shift under the building's shift settings |
| Time of day | Two-hour range, e.g. 9 to 11 AM | The same saved two-hour window |
| Bathroom | Bathroom falls | Bathroom, toilet or shower locations, as on the card |
| Unwitnessed | Unwitnessed falls | Unwitnessed fall category |
| Major injury | Falls with major injury | Current major-injury classification |
| Hospital | Falls sent to hospital | Hospital falls with source PDF detail, as on the card |
| Admission | Falls within 30 days of admission | The existing admission test |
| Concentration | The saved residents' names joined with and | Those residents, using saved resident keys |

At 600px and below, action-table headings hide, findings precede actions, owner is grey and Done stays at the right. Review forms put action text on its own line and Owner and Due date on the next. From 601 to 950px findings sit above the action rows. Saved-falls disclosures and action tables wrap without horizontal scrolling. Other desktop dashboard components are unchanged.

The QAPI Pattern notes table keeps its existing period and resident-note exclusions and becomes Pattern | Findings | Action items | Owner | Due date | Status. Each action has one row; findings appear on the review's first row. No change needed is explicit. Legacy changed and owner text appears without an invented due date or status. Excel is unchanged pending rewritten item 80.

### App rules added to Sources, November 10, 2026

- **Action items: Overdue once the due date has passed.** App rule: No regulation sets the due date. The reviewer sets it. Supporting regulation: [42 CFR 483.75(g)(2)(ii)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.75), “Develop and implement appropriate plans of action to correct identified quality deficiencies.”
- **Since the change: matching falls after an action item is done, compared with the same number of days before.** App rule: No regulation or guideline sets the window. Supporting regulation: [42 CFR 483.75(d)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.75), “measure its success, and track performance to ensure that improvements are realized and sustained.” Best practice: [AHRQ Falls Management Program, Chapter 3](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man3.html), “it is better not to rely upon one or two months' data to detect change.”

These are owner-approved local work-management and descriptive comparison rules. They do not establish that an action caused a change in falls, change CMS MDS coding definitions or update any RAI manual version or actual check date. The two primary source excerpts above were checked November 10, 2026. The original November 9 source appendix below is retained unchanged.

## Pattern display and building action items, November 11, 2026

Patterns are informational. Each row opens its contributing residents, incidents and suggestions. A building action item records a facility-level action, owner, due date, reviewer and the pattern and dates that prompted it. Existing pattern reviews remain unchanged; their action items are copied once by ID. Completion and removal retain the record and are audited. The facility may independently turn each resident flag and pattern display on or off; turning one off does not erase its reviews, resident interventions or building items. The workbook and QAPI continue to use their selected-date reporting calculations and existing saved pattern reviews.

The on-screen pattern suggestions use the same source associations as the corresponding patterns above, with shorter wording:

- Shift: check overall shift staffing against resident acuity (short, agency, call-offs); run the Point of Care Audit Report to check that aides are rounding and documenting in real time; consider staggering staff breaks around high-fall hours. When falls cluster at shift change, also check rounding for pain, toileting, items in reach and position.
- Unit: walk the affected unit and time with maintenance; check room moves, admissions, resident mix, staffing and agency; run the call-light response report if available and the Point of Care Audit Report for that unit, to check that aides are rounding and documenting in real time. For an overnight cluster, walk with maintenance during the day and have the night supervisor check during the fall window.
- Time of day: toilet before the named window and update the care plan and Kardex; check rounding for pain, toileting, items in reach and position; add staff when able; run the Point of Care Audit Report for tasks around the window, to check that aides are rounding and documenting in real time. The time-specific resident suggestions above remain applicable.
- Bathroom: use stand-by assistance when needed; update the Kardex; offer toileting after meals and diuretic or laxative doses; consider a raised seat or safety frame and request grab bars; keep the call light in reach; add non-slip strips; consider a bedside commode if a walker cannot fit through the door; run the toileting task audit.
- Unwitnessed: review safety-check and toileting records; schedule checks for residents unable to use the call light; consider supervision or structured activity during fall hours; keep halls quiet and adequately lit; assign consistent aides when possible.
- Sent to hospital: agree with the provider on imaging or in-house monitoring for residents on anticoagulants in line with resident wishes; review osteoporosis treatment, hip protectors and vitamin D for repeat fallers; explain and document the risks when a recommended transfer is refused.
- Major injury: review recent medication changes with pharmacy and consider psychotropic dose reduction; assess for acute changes; review osteoporosis treatment with the provider and protein and calcium with the dietitian. Resident-specific factor suggestions remain available.
- A few residents: review their interventions and, if falls continue despite targeted interventions, plan injury prevention and involve the family.

These are local presentation and workflow changes. The source associations above remain in place; no CMS manual version or source-check date is changed by this edit.

Exact current on-screen suggestion text, including placeholders:

**Falls with major injury**

- Review medications changed in the last 30 days with pharmacy; consider psychotropic dose reduction
- Rule out acute change: infection, pain, dehydration, delirium and orthostatic blood pressure
- Review osteoporosis treatment with the provider
- Review protein and calcium with the dietitian

**A few residents account for most falls**

- [Name] has [n] of [N] falls ([p]%).
- [Names] have [n] of [N] falls ([p]%).
- If falls continue despite targeted interventions, plan injury prevention and involve the family

**Falls in the first month after admission**

- Fall interventions on the baseline care plan, within 48 hours of admission.
- Admission med reconciliation: sedatives, blood pressure meds and diuretics started or doubled in the hospital.
- PT/OT evaluate and treat on admission; update assist level in the Kardex.
- Ask the family how the resident fell at home or in the hospital, and care plan for that.

**Falls cluster at one time of day**

- Toileting before [window start]; update the care plan and Kardex
- Check rounding for pain, toileting, items in reach and position
- Consider staggering staff breaks around this window
- Run the Point of Care Audit Report for tasks around the window, to check that aides are rounding and documenting in real time

**One shift is carrying the falls**

- Check overall shift staffing against resident acuity (short, agency, call-offs)
- Run the Point of Care Audit Report to check that aides are rounding and documenting in real time
- Check rounding at shift change (pain, toileting, items in reach, position)
- Consider staggering staff breaks around high-fall hours

**One unit is up**

- Walk [unit] ([window]) with maintenance
- Check what changed (room moves, admissions, resident mix, staffing and agency)
- Run the call light response report if available
- Run the Point of Care Audit Report for that unit, to check that aides are rounding and documenting in real time

**Bathroom falls**

- Stay within arm's reach for residents needing stand-by assist on the toilet
- Update toileting assist level in the Kardex
- Offer toileting after meals and diuretic or laxative doses
- Consider a raised seat or safety frame; request grab bars on both sides
- Keep the call light or pull cord within reach from the toilet
- Add non-slip strips at the toilet and shower
- Consider a bedside commode if the walker cannot fit through the door
- Run the Point of Care Audit Report for toileting tasks, to check that they are done and documented in real time

**The share of unwitnessed falls increased**

- Run the Point of Care Audit Report for safety checks and toileting around fall times, to check that they are done and documented in real time
- For residents unable to use the call light, schedule safety checks in POC and the care plan
- Supervise residents up alone at their fall times in a common area
- Consider seating restless residents near staff or offering structured activity during fall hours
- Keep halls quiet from 9 PM with enough light to walk safely
- Assign the same aides consistently when possible

**Falls sent to hospital**

- Post-fall assessment completed
- For anticoagulants, agree with the provider on imaging or in-house monitoring in line with resident wishes
- For repeat fallers, review osteoporosis treatment, hip protectors and vitamin D with the provider
- If transfer is refused, explain and document risks with the resident and representative

## Suggestion wording, November 15, 2026 (item 95)

Andi approved clearer local review suggestions for staffing against resident acuity, the purpose of the Point of Care Audit Report, and coverage during high-fall hours. The seven current labels above supersede the corresponding earlier wording. Pattern thresholds, list order, detection, stored actions and clinical classifications are unchanged. The app suggests reviewing staffing and documentation; it does not measure acuity, verify bedside care or authenticate real-time charting. These are local workflow considerations, not new CMS requirements. No CMS manual version, source-check date, citation or primary-source quotation was changed. The historical November 9 Sources appendix below is retained byte-for-byte; current application source labels are updated while their quoted evidence blocks are unchanged. Andi explicitly chose to leave the current workbook unchanged: its Patterns sheet retains the existing five columns, with no Suggestions column or suggestion comments.

## Sources (November 9, 2026)

Every follow-up item and suggestion, its basis, the exact quote and the source. The app shows the same content in the follow-up item hovers and in the Sources section of the Instructions page; both read `ClinicalData.sources`. Labels: Regulation (42 CFR 483), CMS guidance (State Operations Manual Appendix PP or the CMS-20127 Accidents pathway), Best practice (a named nursing home source), App rule (the app's own threshold or definition).

### Follow-up items

**Neuro checks needed?** (`neuro_review`)

Yes for an unwitnessed fall, a head strike, or a resident on an anticoagulant or antiplatelet.

- Best practice: “Neurological check for change in mental status” [AHRQ, On-Time Falls Prevention for nursing homes, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/ontime/fallspx/implmatls.html)
- Best practice · unwitnessed fall, head strike, or anticoagulant or antiplatelet use: “every 30 to 60 minutes as indicated by parameters on the observational chart” [ECRI, Immediate Post-Fall Procedures, 2016](https://www.ecri.org/EmailResources/PSRQ/CaringComm/1f%20Immediate%20Postfall%20Procedures%20Checklist.pdf)

**Neuro checks completed and confirmed in the chart** (`neuro_sheet`)

Per your facility protocol.

- Best practice · no regulation names neuro checks: “every 30 to 60 minutes for 4 hours, then review” “hourly if stable” to 12 hours “4 hourly if stable” to 48 hours “If resident is considered stable at 72 hours, return to pre-fall level of observations.” [ECRI, Immediate Post-Fall Procedures, 2016](https://www.ecri.org/EmailResources/PSRQ/CaringComm/1f%20Immediate%20Postfall%20Procedures%20Checklist.pdf)

**Post-fall assessments** (`post_fall_assessment`)

- Best practice: “Immediate evaluation by the nurse after a resident falls” “Residents should have increased monitoring for the first 72 hours after a fall.” “Each shift, the nurse should record in the medical record a review of systems” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)
- Best practice: “Body check for injury and pain” “Vital signs” [AHRQ, On-Time Falls Prevention for nursing homes, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/ontime/fallspx/implmatls.html)
- Best practice: “The standard is to observe the patient for 72 hours, or per community policy, after a fall and to document this in the medical record.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Fall risk evaluation done** (`fall_risk`)

- Best practice: “We recommend conducting a post-fall assessment in care home residents following a fall in order to reassess fall risk factors” [World Falls Guidelines, care homes, 2022 (GRADE E)](https://doi.org/10.1093/ageing/afac205)
- CMS guidance · F689: “Has the resident's accident risk been assessed” CMS-20127 Accidents Critical Element Pathway, 10/2023
- Best practice: “Reevaluate the patient’s fall risk at least quarterly, after a fall, and with a change of condition.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Lift and transfer assessment done** (`transfer_assessment`)

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- CMS guidance · F689: “If the resident requires assistance with transfers, does staff implement care-planned interventions for transfers?” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Post-fall huddle held** (`post_fall_huddle`)

- Best practice: “Use an immediate post-fall huddle for real-time problem-solving and individualized interventions” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)

**Physician/practitioner notified** (`md_notified`)

- Regulation · F580 · injury or significant change: “An accident involving the resident which results in injury and has the potential for requiring physician intervention;” [42 CFR 483.10(g)(14)(i)(A)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)
- Best practice · every fall: “Notify physician or nurse practitioner.” [ECRI, Immediate Post-Fall Procedures, 2016](https://www.ecri.org/EmailResources/PSRQ/CaringComm/1f%20Immediate%20Postfall%20Procedures%20Checklist.pdf)
- Best practice: “the nurse should send a FAX Alert to the primary care provider” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)

**Family/representative notified** (`family_notified`)

- Regulation · F580 · injury or significant change: “notify, consistent with his or her authority, the resident representative(s)” [42 CFR 483.10(g)(14)(i)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)
- Best practice · every fall: “Notify family and provide update.” [ECRI, Immediate Post-Fall Procedures, 2016](https://www.ecri.org/EmailResources/PSRQ/CaringComm/1f%20Immediate%20Postfall%20Procedures%20Checklist.pdf)

**Care plan reviewed and updated** (`careplan`)

- Regulation · F657: “Reviewed and revised by the interdisciplinary team after each assessment,” [42 CFR 483.21(b)(2)(iii)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.21)
- CMS guidance · F657: “Has the care plan been reviewed and revised if indicated to reflect any changes as a result of an accident(s)?” CMS-20127 Accidents Critical Element Pathway, 10/2023
- CMS guidance · F689: “Revising the resident's plan of care and/or facility practices, as needed, to reduce the likelihood of another fall.” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- Best practice: “an immediate intervention should be put in place by the nurse during the same shift that the fall occurred.” “within 1-7 days after the fall” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)
- Best practice: “Percentage of care plans that are updated with a new intervention within 24 hours of a completed fall investigation” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Interventions appropriate?** (`falls_review`)

Root cause: ask why until you reach something you can change.

- CMS guidance · F689: “Determining what may have caused or contributed to the fall” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- CMS guidance · F689: “How did you identify that the interventions were suitable for this resident?” CMS-20127 Accidents Critical Element Pathway, 10/2023
- Best practice: “the primary care plan does not include specific enough detail to effectively reduce fall risk.” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)
- Best practice: “Use the 5 Whys to identify the root cause of the fall.” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)
- Best practice: “Do you investigate each fall using a consistent investigative framework, (e.g., root cause analysis)?” [AHRQ, On-Time Falls Prevention for nursing homes, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/ontime/fallspx/implmatls.html)
- Best practice: “If possible, begin the identification of possible causes within 24 hours of a fall, using established quality improvement tools such as the Five Whys or a Fishbone diagram” “Evaluate whether interventions identified in the patient’s falls care plan were in place at the time of the fall.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Kardex reviewed and updated** (`kardex`)

- Regulation · F656: “Be provided by qualified persons in accordance with each resident's written plan of care.” [42 CFR 483.21(b)(3)(ii)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.21)
- CMS guidance · F689: “How do you know what interventions or assistance is needed” CMS-20127 Accidents Critical Element Pathway, 10/2023
- Best practice: “Communication of falls risk and prevention strategies to direct care staff (e.g., via CNA care cards)” [AHRQ, On-Time Falls Prevention for nursing homes, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/ontime/fallspx/implmatls.html)
- Best practice: “within 1-7 days after the fall” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)

**Root cause analysis** (`rca`)

The building's default is 72 hours after a fall with major injury. No regulation sets the deadline.

- Regulation · F867: “How they will use a systematic approach to determine underlying causes of problems impacting larger systems” [42 CFR 483.75(d)(2)(i)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.75)
- CMS guidance · F689: “Were the circumstances surrounding an accident thoroughly investigated to determine causal factors” CMS-20127 Accidents Critical Element Pathway, 10/2023
- Best practice: “Use the 5 Whys to identify the root cause of the fall.” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)

### Falls sent to hospital

**Provider note on the transfer** (`transfer_provider`)

- Regulation · F627: “The basis for the transfer per paragraph (c)(1)(i) of this section.” [42 CFR 483.15(c)(2)(i)(A)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.15)
- CMS guidance · F627: “the resident's physician must document information about the basis for the transfer or discharge.” “Documentation of the transfer or discharge may be completed by a non-physician practitioner (NPP) in accordance with State law.” [CMS State Operations Manual, Appendix PP, F627](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)

**Transfer information sent with the resident** (`transfer_information`)

- Regulation · F628: “Information provided to the receiving provider must include a minimum of the following:” “All other necessary information” [42 CFR 483.15(c)(2)(iii)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.15)
- CMS guidance · F628: “It may not be possible to convey all care plan information prior to urgent transfers, however, this information must be conveyed as close as possible to the actual time of transfer.” [CMS State Operations Manual, Appendix PP, F628](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)

**Transfer notice to resident and representative** (`transfer_notice`)

- Regulation · F628: “Notice must be made as soon as practicable before transfer or discharge” [42 CFR 483.15(c)(4)(ii)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.15)
- CMS guidance · F628: “a notice of transfer must be provided to the resident and resident representative as soon as practicable before the transfer” [CMS State Operations Manual, Appendix PP, F628](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)

**Bed-hold notice** (`transfer_bedhold`)

- Regulation · F628: “At the time of transfer of a resident for hospitalization or therapeutic leave, a nursing facility must provide to the resident and the resident representative written notice which specifies the duration of the bed-hold policy” [42 CFR 483.15(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.15)
- CMS guidance · F628: “at the time of transfer, or in cases of emergency transfer, within 24 hours.” [CMS State Operations Manual, Appendix PP, F628](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)

**Resident added to the Ombudsman list** (`transfer_ombudsman`)

- Regulation · F628: “The facility must send a copy of the notice to a representative of the Office of the State Long-Term Care Ombudsman.” [42 CFR 483.15(c)(3)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.15)
- CMS guidance · F628: “they may be sent when practicable, such as in a list of residents on a monthly basis, as long as the list meets all requirements for content of such notices” [CMS State Operations Manual, Appendix PP, F628](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)

**Incident report updated with the transfer** (`transfer_incident`)

- App rule: Keeps the PCC record and the app's hospital counts right. No regulation. Falls Management System

### Rule out

**Infection: UTI with urinary symptoms or fever, respiratory, skin**

- Best practice: “Enquire about urinary symptoms as part of a multifactorial falls risk assessment” [World Falls Guidelines, 2022 (GRADE E)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “Don't obtain urine tests until clinical criteria are met.” [AMDA (PALTmed) Choosing Wisely list, 2022](https://res.cloudinary.com/paltc/image/upload/v1666280559/docs/AMDA_Choosing_Wisely_Statements_10_xtww3e.pdf)
- Best practice: “An acute illness such as pneumonia may cause weakness, dizziness, or deconditioning and thus may lead to falls.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**New or worse confusion**

- Best practice: “Delirium, cognitive impairment and dementia are independent risk factors for falls in older adults” [World Falls Guidelines, 2022](https://doi.org/10.1093/ageing/afac205)
- Best practice: “routine assessment of cognition should be included as part of multifactorial falls risk assessment” [World Falls Guidelines, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)

**Dehydration**

- Regulation · F692: “Is offered sufficient fluid intake to maintain proper hydration and health;” [42 CFR 483.25(g)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)

**Poor sleep**

- Best practice: “Reduce noise at night to promote uninterrupted sleep” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)
- Best practice: “Insomnia has been found to be a strong risk factor for falls in PALTC settings.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Pain**

- Best practice: “Pain is an established risk factor for falling” [World Falls Guidelines, 2022](https://doi.org/10.1093/ageing/afac205)
- Regulation · F697: “The facility must ensure that pain management is provided to residents who require such services,” [42 CFR 483.25(k)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)

**New or changed medications**

- Best practice: “medication review and appropriate deprescribing of FRIDs should be part of multidomain falls prevention” [World Falls Guidelines, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)
- Regulation · F756: “The drug regimen of each resident must be reviewed at least once a month by a licensed pharmacist.” [42 CFR 483.45(c)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.45)

**Low blood pressure or dizziness on standing**

- Best practice: “management of orthostatic hypotension should be included as a component of multidomain intervention” [World Falls Guidelines, 2022 (GRADE 1A)](https://doi.org/10.1093/ageing/afac205)

**Recent hospitalization**

- Best practice: “Older adults who have had a hospital stay are more likely to experience a fall in the first month after discharge compared to those who have not been hospitalized.” [CDC STEADI, Inpatient Care](https://www.cdc.gov/steadi/inpatient-care.html)
- Best practice: “In one study, 1 in 5 residents of long-term care (LTC) communities were found to have had a fall within 30 days of admission.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

### Patterns

#### Falls with major injury

**Medications started or changed in the last 30 days, with a fall-focused pharmacy review; psychotropics: gradual dose reduction considered.**

- Best practice: “in long-term care residents, the falls prevention strategy should always include rational deprescribing of fall-risk-increasing drugs.” [World Falls Guidelines, 2022 (GRADE 1C)](https://doi.org/10.1093/ageing/afac205)
- Regulation · F756: “The drug regimen of each resident must be reviewed at least once a month by a licensed pharmacist.” [42 CFR 483.45(c)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.45)
- Regulation · F758: “Residents who use psychotropic drugs receive gradual dose reductions” [42 CFR 483.45(e)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.45)
- Best practice: “Falls that start after a change in a medication regimen should trigger a review of the patient’s medications.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Acute change ruled out: infection, pain, dehydration, delirium, and orthostatic blood pressure.**

Same sources as the Rule out list.


**Fracture risk: osteoporosis treatment reviewed with the provider.**

- Best practice: “We recommend inclusion of fracture risk management (including need for osteoporosis treatment) to reduce fracture risk.” [World Falls Guidelines, 2022](https://doi.org/10.1093/ageing/afac205)

**Diet reviewed with the dietitian for protein and calcium.**

- Best practice: “nutritional optimisation including food rich in calcium and proteins” [World Falls Guidelines, care homes, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)

#### A few residents account for most falls

**The residents' share of falls, with the hover “Check whether this resident's interventions are working.”**

- CMS guidance · F689: “Facilities must implement comprehensive, resident-centered fall prevention plans for each resident at risk for falls” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- CMS guidance · F689: “were interventions reviewed and revised based on the resident's response(s) and evaluated for effectiveness?” CMS-20127 Accidents Critical Element Pathway, 10/2023

**If a resident keeps falling despite targeted interventions, the care plan goal becomes injury prevention (low bed, floor mat, hip protectors), and the family is part of that conversation.**

- CMS guidance · F689: “Placing the resident in a low bed, or providing a fall mat;” CMS-20127 Accidents Critical Element Pathway, 10/2023
- Best practice: “Protective clothing (helmets, wrist guards, hip protectors).” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)
- Best practice: “including both the older adult's and caregiver's perspectives” [World Falls Guidelines, 2022 (GRADE 1C)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “an appropriate goal for many residents may be to reduce the number of falls and the risk of injury from falls” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)
- Best practice: “making hip protectors available to older people in PALTC communities and encouraging compliance can reduce hip fractures, but does not appear to reduce the likelihood of falls.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

#### Falls in the first month after admission

**Fall interventions on the baseline care plan, within 48 hours of admission.**

- Regulation · F655: “Be developed within 48 hours of a resident's admission.” [42 CFR 483.21(a)(1)(i)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.21)
- Best practice: “We recommend performing a multifactorial falls risk assessment at admission to identify factors contributing to fall risk” [World Falls Guidelines, care homes, 2022 (GRADE 1C)](https://doi.org/10.1093/ageing/afac205)

**Admission med reconciliation: sedatives, blood pressure meds and diuretics started or doubled in the hospital.**

- Best practice: “We recommend performing a multifactorial falls risk assessment at admission to identify factors contributing to fall risk” [World Falls Guidelines, care homes, 2022 (GRADE 1C)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “medication review and appropriate deprescribing of FRIDs should be part of multidomain falls prevention” [World Falls Guidelines, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)

**PT/OT evaluate and treat on admission; update assist level in the Kardex.**

- Best practice: “includes the following domains: gait and balance, muscle strength, medications,” [World Falls Guidelines, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)
- CMS guidance · F689: “How do you know what interventions or assistance is needed” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Ask the family how the resident fell at home or in the hospital, and care plan for that.**

- Best practice: “Older adults presenting with a fall or related injury should be asked about the details of the event and its consequences” [World Falls Guidelines, 2022 (GRADE E)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “In one study, 1 in 5 residents of long-term care (LTC) communities were found to have had a fall within 30 days of admission.” “A history of prior falls is the strongest predictor of future falls.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

#### Falls cluster at one time of day

**Toileting before the window for these residents, on their care plan and Kardex.**

- Best practice: “Increased toileting with specified frequency of assistance from staff.” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)
- Best practice: “Use toileting programs based on voiding diaries and specific resident needs” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)
- Best practice: “look for patterns and trends in fall incidents” “those residing in the same unit who fall at a similar time of day, or with the same direct-care staff.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Rounding on these residents during that window: pain, toileting, items in reach, position.**

- CMS guidance · F689: “purposeful checks to proactively address resident needs” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- Best practice: “Frequent rounding by frontline staff with the 4 Ps: pain, potty, personal items, and position” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)

**When able, add staff during that window.**

- CMS guidance · F689: “adjusting staff to cover times of day when most falls occur” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- Regulation · F725: “The facility must have sufficient nursing staff with the appropriate competencies and skills sets” [42 CFR 483.35](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.35)
- Best practice: “Addition of staff when able during times of highest frequency of falls” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Point of Care Audit Report for these residents' tasks around the window.**

- CMS guidance · F689: “How do you monitor staff to ensure they are implementing careplanned interventions?” CMS-20127 Accidents Critical Element Pathway, 10/2023

#### Falls by shift

**Put the fall dates next to that shift's staffing: short days, agency, call-offs.**

- Regulation · F867: “Facility adverse event monitoring, including the methods by which the facility will systematically identify, report, track,” [42 CFR 483.75(c)(4)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.75)
- Regulation · F725: “The facility must have sufficient nursing staff with the appropriate competencies and skills sets” [42 CFR 483.35](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.35)
- Best practice: “look for patterns and trends in fall incidents” “those residing in the same unit who fall at a similar time of day, or with the same direct-care staff.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Run the Point of Care Audit Report for that shift.**

- CMS guidance · F689: “How do you monitor staff to ensure they are implementing careplanned interventions?” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Rounding on that shift: pain, toileting, items in reach, position.**

- CMS guidance · F689: “purposeful checks to proactively address resident needs” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- Best practice: “Frequent rounding by frontline staff with the 4 Ps: pain, potty, personal items, and position” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)

**When able, add staff during the hours with the most falls.**

- CMS guidance · F689: “adjusting staff to cover times of day when most falls occur” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- Regulation · F725: “The facility must have sufficient nursing staff with the appropriate competencies and skills sets” [42 CFR 483.35](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.35)
- Best practice: “Addition of staff when able during times of highest frequency of falls” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

#### Falls by unit

**Walk the unit with maintenance when most of its falls happened: lighting, floor transitions, wet floors, clutter, equipment in walkways, bed height and brakes, call lights in reach and working. For a night window, a daytime walk and a night supervisor check at those hours.**

- Regulation · F689: “The resident environment remains as free of accident hazards as is possible; and” [42 CFR 483.25(d)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- CMS guidance · F689: “Environmental hazards, such as wet floors, poor lighting, incorrect bed height and/or width” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- CMS guidance · F689: “providing adequate lighting, assuring there are no trip hazards,” CMS-20127 Accidents Critical Element Pathway, 10/2023
- Best practice: “look for patterns and trends in fall incidents” “those residing in the same unit who fall at a similar time of day, or with the same direct-care staff.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)
- Best practice: “Environment scan to correct areas of high risk (eg, uneven floors)” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**What changed on the unit this period: room moves, new admissions, resident mix, staffing and agency.**

- Best practice: “Description of new environmental changes, including new furniture arrangement, new admission, new room” [AHRQ, On-Time Falls Prevention for nursing homes, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/ontime/fallspx/implmatls.html)
- Regulation · F867: “How they will use a systematic approach to determine underlying causes of problems impacting larger systems” [42 CFR 483.75(d)(2)(i)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.75)

**Call light response report from the nurse call system, if the building has one.**

- Regulation · F919: “The facility must be adequately equipped to allow residents to call for staff assistance” [42 CFR 483.90(g)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.90)
- CMS guidance · F689: “Responding to the resident's requests timely;” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Point of Care Audit Report for that unit.**

- CMS guidance · F689: “How do you monitor staff to ensure they are implementing careplanned interventions?” CMS-20127 Accidents Critical Element Pathway, 10/2023

#### Bathroom falls

**Staff stay within arm's reach while the resident is on the toilet, for residents who need stand-by assist.**

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- CMS guidance · F689: “If the resident requires assistance with transfers, does staff implement care-planned interventions for transfers?” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Update toileting assist level in the Kardex.**

- CMS guidance · F689: “How do you know what interventions or assistance is needed” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Toileting offered after meals and after diuretic or laxative doses.**

- Best practice: “Increased toileting with specified frequency of assistance from staff.” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)
- Best practice: “Use toileting programs based on voiding diaries and specific resident needs” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)
- Best practice: “Toileting and continence programs or a timed voiding schedule” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Raised toilet seat or toilet safety frame; grab bars on both sides, by work order to maintenance.**

- Regulation · F689: “The resident environment remains as free of accident hazards as is possible; and” [42 CFR 483.25(d)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- Best practice: “Identification of an individual's environmental hazards where they live” [World Falls Guidelines, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)

**Call light or pull cord within reach from the toilet.**

- Regulation · F919: “Toilet and bathing facilities.” [42 CFR 483.90(g)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.90)

**Non-slip strips at the toilet and shower.**

- Regulation · F689: “The resident environment remains as free of accident hazards as is possible; and” [42 CFR 483.25(d)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- CMS guidance · F689: “Environmental hazards, such as wet floors, poor lighting, incorrect bed height and/or width” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)

**Bedside commode if the walker does not fit through the bathroom door.**

- Regulation · F689: “The resident environment remains as free of accident hazards as is possible; and” [42 CFR 483.25(d)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- Best practice: “Identification of an individual's environmental hazards where they live” [World Falls Guidelines, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)

**Point of Care Audit Report for these residents' toileting tasks.**

- CMS guidance · F689: “How do you monitor staff to ensure they are implementing careplanned interventions?” CMS-20127 Accidents Critical Element Pathway, 10/2023

#### The share of unwitnessed falls increased

**Point of Care Audit Report for safety checks and toileting around the fall times.**

- CMS guidance · F689: “How do you monitor staff to ensure they are implementing careplanned interventions?” CMS-20127 Accidents Critical Element Pathway, 10/2023

**For residents who cannot use the call light: safety checks on a set schedule (every X hours or minutes), written in POC and the care plan.**

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- CMS guidance · F689: “purposeful checks to proactively address resident needs” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- CMS guidance · F689: “What type of supervision is provided to the resident and by whom?” “how often is monitoring provided?” CMS-20127 Accidents Critical Element Pathway, 10/2023

**For residents up alone at the times they fell: supervised in a common area during those hours.**

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)

**Consider seating restless residents near the nurses' station or a structured evening activity during the hours they fall.**

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- Best practice: “Meaningful activities need to be provided during all waking hours” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)

**Halls quiet from 9 PM, with enough light to walk safely.**

- Best practice: “Reduce noise at night to promote uninterrupted sleep” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)
- Regulation · F584: “Adequate and comfortable lighting levels in all areas;” [42 CFR 483.10(i)(5)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)

**Continuity of care: the same aides consistently assigned to these residents.**

- Best practice: “Consistent staffing allows staff to be more acutely aware of residents' needs and patterns and proactively respond” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)

#### Falls sent to hospital

**Post-fall assessment completed**

- Best practice: “We recommend conducting a post-fall assessment in care home residents following a fall in order to reassess fall risk factors” [World Falls Guidelines, care homes, 2022 (GRADE E)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “avoid unnecessary transfer to acute care.” [World Falls Guidelines, care homes, 2022 (GRADE E)](https://doi.org/10.1093/ageing/afac205)

**Residents on anticoagulants: a provider plan for falls written in advance, saying when to send for imaging and when to monitor in house, in line with the resident's wishes and advance care plan.**

- Best practice: “Current use of anticoagulants is a risk factor for significant injury from falls” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)
- Best practice: “To avoid unnecessary hospitalizations, care providers should engage in advance care planning.” [AMDA (PALTmed) Choosing Wisely list, 2022](https://res.cloudinary.com/paltc/image/upload/v1666280559/docs/AMDA_Choosing_Wisely_Statements_10_xtww3e.pdf)

**Repeat fallers: osteoporosis treatment reviewed with the provider; hip protectors care planned; vitamin D supplement reviewed with the provider.**

- Best practice: “We recommend inclusion of fracture risk management (including need for osteoporosis treatment) to reduce fracture risk.” [World Falls Guidelines, 2022](https://doi.org/10.1093/ageing/afac205)
- Best practice: “Protective clothing (helmets, wrist guards, hip protectors).” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)
- Best practice: “vitamin D supplementation as part of a multidomain intervention for falls prevention in care home residents.” [World Falls Guidelines, care homes, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “probably reduces the rate of falls” [Cochrane review, falls in care facilities, 2025: vitamin D, moderate certainty](https://doi.org/10.1002/14651858.CD016064)
- Best practice: “making hip protectors available to older people in PALTC communities and encouraging compliance can reduce hip fractures, but does not appear to reduce the likelihood of falls.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)
- Best practice: “The decision to prescribe vitamin D should ultimately be individualized to each patient with consideration to the lack of clear overall benefit” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**If a recommended transfer is refused: risks explained to the resident and representative, and documented.**

- Regulation · F578: “The right to request, refuse, and/or discontinue treatment,” [42 CFR 483.10(c)(6)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)
- CMS guidance · F689: “Does the resident refuse? What do you do if the resident refuses?” CMS-20127 Accidents Critical Element Pathway, 10/2023

### Suggestions by factor

**Poor lighting: Night light in room and bathroom; bathroom light left on overnight; motion-sensor light**

- Regulation · F584: “Adequate and comfortable lighting levels in all areas;” [42 CFR 483.10(i)(5)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)
- CMS guidance · F689: “providing adequate lighting, assuring there are no trip hazards,” CMS-20127 Accidents Critical Element Pathway, 10/2023
- Best practice: “Install motion-sensor lights to assist staff with knowing when a resident gets up at night” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)

**Wet or slippery floor: Non-skid footwear on whenever up; if incontinence, scheduled toileting with the times on the Kardex; non-slip strips at the toilet and shower**

- CMS guidance · F689: “Environmental hazards, such as wet floors, poor lighting, incorrect bed height and/or width” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- CMS guidance · F689: “Do staff promptly clean up spilled liquids in a resident area?” CMS-20127 Accidents Critical Element Pathway, 10/2023
- CMS guidance · F689: “Providing proper footwear to prevent slipping;” CMS-20127 Accidents Critical Element Pathway, 10/2023
- Best practice: “Increased toileting with specified frequency of assistance from staff.” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)

**Clutter or obstacles: Clear path from bed to bathroom; personal items within reach; furniture rearranged, family told why**

- Regulation · F689: “The resident environment remains as free of accident hazards as is possible; and” [42 CFR 483.25(d)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- CMS guidance · F689: “providing adequate lighting, assuring there are no trip hazards,” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Bed or chair height, brakes: Bed in low position; brakes locked on bed, wheelchair and recliner; floor mat at bedside for residents who don't walk on their own; for falls from bed, a wider bed**

- CMS guidance · F689: “Placing the resident in a low bed, or providing a fall mat;” CMS-20127 Accidents Critical Element Pathway, 10/2023
- CMS guidance · F689: “Environmental hazards, such as wet floors, poor lighting, incorrect bed height and/or width” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)

**Call light out of reach: Call light clipped within reach in bed and in chair**

- Regulation · F919: “Each resident's bedside” [42 CFR 483.90(g)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.90)
- CMS guidance · F689: “(e.g., access to the call light)” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Assistive device out of reach: Walker or wheelchair within the resident's immediate reach**

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)

**Footwear: Well-fitting shoes with a firm non-slip sole; non-skid socks only when shoes can't be worn; family asked to bring well-fitting shoes**

- CMS guidance · F689: “Providing proper footwear to prevent slipping;” CMS-20127 Accidents Critical Element Pathway, 10/2023
- CMS guidance · F689: “Unsafe or absent footwear and loose or improperly worn clothing;” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- Best practice: “Screen for potential inappropriate footwear (including bare footedness)” [World Falls Guidelines, 2022](https://doi.org/10.1093/ageing/afac205)

**Unfamiliar surroundings: Bathroom door marked; familiar items from home; oriented to room, bathroom and call light**

- Regulation · F584: “The resident has a right to a safe, clean, comfortable and homelike environment, including but not limited to” [42 CFR 483.10(i)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)
- Best practice: “We recommend performing a multifactorial falls risk assessment at admission to identify factors contributing to fall risk” [World Falls Guidelines, care homes, 2022 (GRADE 1C)](https://doi.org/10.1093/ageing/afac205)

**Gait imbalance: PT/OT evaluate and treat, including the right device; update assist level in the Kardex; restorative walking or exercise program after PT/OT discharge, on the Kardex**

- Best practice: “the promotion of physical activity (when feasible and safe) as part of a multidomain falls prevention intervention in care homes” [World Falls Guidelines, care homes, 2022 (GRADE 1C)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “probably reduces the rate of falls” [Cochrane review, falls in care facilities, 2025: exercise; the effect is not kept once exercise stops, moderate certainty](https://doi.org/10.1002/14651858.CD016064)
- CMS guidance · F689: “How do you know what interventions or assistance is needed” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Weakness or deconditioning: PT/OT evaluate and treat for strength and transfers; dietitian referral; update assist level in the Kardex; restorative walking or exercise program after PT/OT discharge, on the Kardex**

- Best practice: “the promotion of physical activity (when feasible and safe) as part of a multidomain falls prevention intervention in care homes” [World Falls Guidelines, care homes, 2022 (GRADE 1C)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “nutritional optimisation including food rich in calcium and proteins” [World Falls Guidelines, care homes, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “probably reduces the rate of falls” [Cochrane review, falls in care facilities, 2025: exercise; the effect is not kept once exercise stops, moderate certainty](https://doi.org/10.1002/14651858.CD016064)

**Confusion or impaired cognition: Safety checks on a set schedule (every X hours or minutes), written in POC and the care plan; supervised in a common area during the hours they are most restless; new or worse confusion: provider asked to rule out delirium, including infection, dehydration and medication changes**

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- Best practice: “Delirium, cognitive impairment and dementia are independent risk factors for falls in older adults” [World Falls Guidelines, 2022](https://doi.org/10.1093/ageing/afac205)
- Regulation · F580: “A significant change in the resident's physical, mental, or psychosocial status” [42 CFR 483.10(g)(14)(i)(B)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)

**Incontinence or urgency: Scheduled toileting with the times on the Kardex; urinal or bedside commode within immediate reach; provider asked about giving diuretics in the morning**

- Best practice: “Enquire about urinary symptoms as part of a multifactorial falls risk assessment” [World Falls Guidelines, 2022 (GRADE E)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “Increased toileting with specified frequency of assistance from staff.” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)
- Best practice: “Change medication schedules to allow flexibility to minimize potential side effects” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)

**Dizziness or low blood pressure: Orthostatic blood pressures; sit at the edge of the bed before standing. Blood pressure meds and diuretics are covered by the medication review.**

- Best practice: “management of orthostatic hypotension should be included as a component of multidomain intervention” [World Falls Guidelines, 2022 (GRADE 1A)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “advise patients with orthostatic hypotension to first rise from a supine to a sitting position and then, if possible, to slowly stand up and count to 10 before ambulating.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Impaired vision: Glasses on when awake and within reach at night; eye exam referral**

- Best practice: “Impaired vision is an important and independent risk factor for falls in older adults who live in the community.” [World Falls Guidelines, 2022](https://doi.org/10.1093/ageing/afac205)

**Pain: Pain medication timed before therapy and morning care, per provider; pain assessed before transfers**

- Best practice: “Pain is an established risk factor for falling” [World Falls Guidelines, 2022](https://doi.org/10.1093/ageing/afac205)
- Regulation · F697: “The facility must ensure that pain management is provided to residents who require such services,” [42 CFR 483.25(k)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)

**Acute illness: Provider notified of the change in condition; labs or urinalysis per provider order; fluids offered on a schedule**

- Regulation · F580: “A significant change in the resident's physical, mental, or psychosocial status” [42 CFR 483.10(g)(14)(i)(B)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)
- Regulation · F692: “Is offered sufficient fluid intake to maintain proper hydration and health;” [42 CFR 483.25(g)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- Best practice: “Don't obtain urine tests until clinical criteria are met.” [AMDA (PALTmed) Choosing Wisely list, 2022](https://res.cloudinary.com/paltc/image/upload/v1666280559/docs/AMDA_Choosing_Wisely_Statements_10_xtww3e.pdf)

**Ambulating without assist: Find out where they were going and meet that need: scheduled toileting, personal items within reach**

- Best practice: “Older adults presenting with a fall or related injury should be asked about the details of the event and its consequences” [World Falls Guidelines, 2022 (GRADE E)](https://doi.org/10.1093/ageing/afac205)
- CMS guidance · F689: “What caused the accident;” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Transferring without assist: Update assist level in the Kardex; call light within reach in bed and in chair**

- CMS guidance · F689: “If the resident requires assistance with transfers, does staff implement care-planned interventions for transfers?” CMS-20127 Accidents Critical Element Pathway, 10/2023
- Regulation · F919: “Each resident's bedside” [42 CFR 483.90(g)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.90)

**Reaching for an item: Water, phone, glasses and remote within reach; over-bed table at the bedside**

- Regulation · F558: “The right to reside and receive services in the facility with reasonable accommodation of resident needs and preferences” [42 CFR 483.10(e)(3)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)

**Toileting: Toileting on a set schedule (every X hours or minutes), written in POC and the care plan; urinal or bedside commode within immediate reach; bathroom light on overnight**

- Best practice: “Increased toileting with specified frequency of assistance from staff.” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)
- Best practice: “Use toileting programs based on voiding diaries and specific resident needs” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)
- Regulation · F584: “Adequate and comfortable lighting levels in all areas;” [42 CFR 483.10(i)(5)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)

**Did not use the call light: If they can't use the call light: safety checks on a set schedule (every X hours or minutes), written in POC and the care plan**

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- CMS guidance · F689: “purposeful checks to proactively address resident needs” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)

**Refused assistance: Resident's choice and the risk discussed with resident and family, and care planned; help offered at the times they usually get up**

- Regulation · F578: “The right to request, refuse, and/or discontinue treatment,” [42 CFR 483.10(c)(6)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)
- CMS guidance · F689: “When a resident's choice poses some risk, staff should work with the resident to understand reasons for the choice” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- CMS guidance · F689: “assessing resident routines” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- CMS guidance · F689: “Do you involve the resident or resident representative in decisions regarding interventions?” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Restless or wandering: Supervised in a common area during restless hours; checked for toileting, pain and hunger**

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- Best practice: “Frequent rounding by frontline staff with the 4 Ps: pain, potty, personal items, and position” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)
- Best practice: “Meaningful activities need to be provided during all waking hours” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)

**Sliding from wheelchair: OT for seating and positioning, including the cushion and the chair's fit**

- Best practice: “Make appropriate referrals to physical and occupational therapy for seating and positioning or further assessment of balance and musculoskeletal deficits.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

### Time of day

**Overnight, 11 PM to 5 AM: Safety checks on a set schedule overnight (every X hours or minutes), written in POC and the care plan; toileting offered at overnight checks when awake; night light on**

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- Best practice: “assisting patients who need help with toileting during evening and night shifts” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)
- Regulation · F584: “Adequate and comfortable lighting levels in all areas;” [42 CFR 483.10(i)(5)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)

**Early morning, 5 to 8 AM: Toileting at waking; call light and walker within immediate reach before they wake**

- Best practice: “Increased toileting with specified frequency of assistance from staff.” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)
- Regulation · F919: “Each resident's bedside” [42 CFR 483.90(g)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.90)
- CMS guidance · F689: “assessing resident routines” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)

**Morning care, 8 to 11 AM: Update assist level in the Kardex for bathing and dressing**

- CMS guidance · F689: “How do you know what interventions or assistance is needed” CMS-20127 Accidents Critical Element Pathway, 10/2023

**Midday, 11 AM to 2 PM: Staff in the dining room for arrivals and exits; toileting after meals**

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- Best practice: “Increased toileting with specified frequency of assistance from staff.” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)

**Afternoon, 2 to 5 PM: Supervised during activity transitions; rounding: pain, toileting, items in reach, position**

- Regulation · F689: “Each resident receives adequate supervision and assistance devices to prevent accidents.” [42 CFR 483.25(d)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.25)
- CMS guidance · F689: “purposeful checks to proactively address resident needs” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- Best practice: “Frequent rounding by frontline staff with the 4 Ps: pain, potty, personal items, and position” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)

**Evening, 5 to 11 PM: Evening sedatives reviewed with the provider; if continued, given once the resident is in bed; psychotropics: gradual dose reduction considered; supervised in a common area if sundowning; lights on until they are in bed**

- Best practice: Sedative-hypnotics “are associated with an increased risk of falls.” [AMDA (PALTmed) Choosing Wisely list, 2022](https://res.cloudinary.com/paltc/image/upload/v1666280559/docs/AMDA_Choosing_Wisely_Statements_10_xtww3e.pdf)
- Best practice: “Stop administering medications at night unless necessary” [QIN-QIO Fall Prevention Toolkit, CMS contractor, 2023](https://quality.allianthealth.org/wp-content/uploads/2023/08/QIN-QIO-Fall-Toolkit-Fillable_508.pdf)
- Regulation · F758: “Residents who use psychotropic drugs receive gradual dose reductions” [42 CFR 483.45(e)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.45)
- Regulation · F584: “Adequate and comfortable lighting levels in all areas;” [42 CFR 483.10(i)(5)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.10)

### New admissions

**Admission med reconciliation: sedatives, blood pressure meds and diuretics started or doubled in the hospital.**

- Best practice: “We recommend performing a multifactorial falls risk assessment at admission to identify factors contributing to fall risk” [World Falls Guidelines, care homes, 2022 (GRADE 1C)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “medication review and appropriate deprescribing of FRIDs should be part of multidomain falls prevention” [World Falls Guidelines, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)

**Ask the family how the resident fell at home or in the hospital, and care plan for that.**

- Best practice: “Older adults presenting with a fall or related injury should be asked about the details of the event and its consequences” [World Falls Guidelines, 2022 (GRADE E)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “In one study, 1 in 5 residents of long-term care (LTC) communities were found to have had a fall within 30 days of admission.” “A history of prior falls is the strongest predictor of future falls.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Vitamin D supplement reviewed with the provider.**

- Best practice: “vitamin D supplementation as part of a multidomain intervention for falls prevention in care home residents.” [World Falls Guidelines, care homes, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “probably reduces the rate of falls” [Cochrane review, falls in care facilities, 2025: vitamin D, moderate certainty](https://doi.org/10.1002/14651858.CD016064)
- Best practice: “In the general population ages 75 years and older, we suggest against routine testing for 25(OH)D levels.” [Endocrine Society vitamin D guideline, 2024, recommendation 7](https://www.endocrine.org/clinical-practice-guidelines/vitamin-d-for-prevention-of-disease)
- Best practice: “The decision to prescribe vitamin D should ultimately be individualized to each patient with consideration to the lack of clear overall benefit” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

### Repeat fallers

**What they were doing at each fall: the narratives side by side. If it is the same every time, the new intervention targets that.**

- CMS guidance · F689: “Were the cause and any pattern identified” CMS-20127 Accidents Critical Element Pathway, 10/2023
- Best practice: “Older adults presenting with a fall or related injury should be asked about the details of the event and its consequences” [World Falls Guidelines, 2022 (GRADE E)](https://doi.org/10.1093/ageing/afac205)

**Pull the care plan: if the same intervention was added after more than one fall, replace it with something different.**

- CMS guidance · F689: “were interventions reviewed and revised based on the resident's response(s) and evaluated for effectiveness?” CMS-20127 Accidents Critical Element Pathway, 10/2023
- CMS guidance · F689: “modifying or replacing interventions as needed” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)

**Medications started or changed in the last 30 days, with a fall-focused pharmacy review; psychotropics: gradual dose reduction considered.**

- Best practice: “in long-term care residents, the falls prevention strategy should always include rational deprescribing of fall-risk-increasing drugs.” [World Falls Guidelines, 2022 (GRADE 1C)](https://doi.org/10.1093/ageing/afac205)
- Regulation · F756: “The drug regimen of each resident must be reviewed at least once a month by a licensed pharmacist.” [42 CFR 483.45(c)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.45)
- Regulation · F758: “Residents who use psychotropic drugs receive gradual dose reductions” [42 CFR 483.45(e)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.45)
- Best practice: “Falls that start after a change in a medication regimen should trigger a review of the patient’s medications.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Acute change ruled out: infection, pain, dehydration, delirium, and orthostatic blood pressure.**

Same sources as the Rule out list.


**Restorative walking or exercise program after PT/OT discharge, on the Kardex.**

- Best practice: “the promotion of physical activity (when feasible and safe) as part of a multidomain falls prevention intervention in care homes” [World Falls Guidelines, care homes, 2022 (GRADE 1C)](https://doi.org/10.1093/ageing/afac205)
- Best practice: “probably reduces the rate of falls” [Cochrane review, falls in care facilities, 2025: exercise; the effect is not kept once exercise stops, moderate certainty](https://doi.org/10.1002/14651858.CD016064)

**Diet reviewed with the dietitian for protein and calcium.**

- Best practice: “nutritional optimisation including food rich in calcium and proteins” [World Falls Guidelines, care homes, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)

**Asked about fear of falling.**

- Best practice: “concerns (fear) about falling” [World Falls Guidelines, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)

**What matters to the resident, in the falls care plan.**

- Best practice: “should incorporate the goals, values and preferences of the older adult” [World Falls Guidelines, 2022 (GRADE 1B)](https://doi.org/10.1093/ageing/afac205)

**Usual routine (waking, toileting, bedtime) on the care plan.**

- CMS guidance · F689: “assessing resident routines” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)

### Documentation discrepancies

**Injury left on Select One; Witnessed box not matching the incident type**

- App rule: Keeps the PCC record consistent so the counts are right. No clinical claim. Falls Management System

**No immediate action recorded**

- Best practice: “an immediate intervention should be put in place by the nurse during the same shift that the fall occurred.” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)

**No predisposing factor picked**

- CMS guidance · F689: “Determining what may have caused or contributed to the fall” [CMS State Operations Manual, Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf)
- Best practice: “response of 'unknown' should rarely if ever be accepted by the nurse manager” [AHRQ, Falls Management Program for nursing facilities, 2017](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man2.html)

### App rules

**Repeat faller: 2 falls in 7 days or 3 in 30, by default**

- App rule: Set in Settings. No regulation or guideline sets the count. Falls Management System

**Repeat circumstances: two falls within 30 days sharing two or more circumstances**

- App rule: No regulation or guideline sets the rule. Falls Management System
- CMS guidance · F689: “Were the cause and any pattern identified” CMS-20127 Accidents Critical Element Pathway, 10/2023
- Best practice: “Review circumstances of the fall and compare them with prior falls if relevant.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**When each Patterns card shows (the thresholds in CLINICAL-RULES)**

- App rule: No regulation or guideline sets the thresholds. The regulation requires the tracking. Falls Management System
- Regulation · F867: “Performance improvement activities must track medical errors and adverse resident events,” [42 CFR 483.75(e)(2)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.75)
- Best practice: “look for patterns and trends in fall incidents” “those residing in the same unit who fall at a similar time of day, or with the same direct-care staff.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Major injury: Fracture or Dislocation, or the building’s own mark**

- App rule: The building’s definition for its counts. Not MDS coding. Falls Management System

**An intervention reason given 3 or more times goes to Flagged as an in-service topic**

- App rule: No regulation or guideline sets the count. Falls Management System

**Building action items**

- Best practice: “Environment scan to correct areas of high risk (eg, uneven floors)” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)

**Bed and chair alarms are never suggested**

- Best practice: “Studies have shown that alarms alone are not effective at preventing falls” “their use for this purpose is not the current standard of care in PALTC settings.” [PALTmed falls guideline, 2025](https://doi.org/10.1016/j.jamda.2025.106033)
