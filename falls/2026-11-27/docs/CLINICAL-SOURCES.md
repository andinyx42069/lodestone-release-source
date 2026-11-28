# Clinical rule sources

Checked against the final CMS RAI User's Manual v1.20.11, effective October 1, 2026, on October 30, 2026. Primary source: [CMS manual page](https://www.cms.gov/medicare/quality/nursing-home-improvement/resident-assessment-instrument-manual), [full manual](https://www.cms.gov/files/document/final-mds-3-0-rai-manual-v1-20-11-october-2026.pdf).

| Rule in the app | Source | Version followed | Last checked | Check again |
|---|---|---|---|---|
| CMS injury definitions retained as reference; earlier text interpreter (`majorInjuryInText`, `classifySeverity`) is not the active facility major-injury flag | CMS RAI Section J, J1900, pp. J-37 to J-41 | v1.20.11, effective 2026-10-01. Review traumatic versus pathological fractures, dislocations, organ/spinal injuries, amputations, serious head injury and crush injury against the original record. Confirmed pathological fractures are excluded from fall-related major injury. | 2026-10-30 | September 2027, and before release if CMS changes Section J |

As of the November 5 owner-approved change, the active major-injury flag follows selected report injury findings (default Fracture and Dislocation) or an individual mark/unmark. Individual decisions override the selections and survive reimport. Narrative text does not decide this flag. The selections apply to saved and future incidents and are facility review policy, not CMS definitions or completed MDS coding. A checked Fracture finding does not establish traumatic versus pathological cause; the original record and an individual decision remain necessary for that review. This implementation is not a new CMS source check; Security retains v1.20.11 and the actual October 30, 2026 check date.

The earlier bounded keyword/negation interpreter remains in the source for regression comparisons, not as the active flag. It is not validated clinical NLP. It cannot establish a diagnosis or causal attribution, review every external record, determine the resident's assessment look-back, or complete MDS coding. The app does not assign coding categories; J1900's actual resident-level responses depend on the applicable assessment interval and clinical record. Matches from the retained legacy interpreter do not control the active facility flag and are not confirmed CMS major-injury diagnoses.

Repeat-faller thresholds and pattern checks are Lodestone review heuristics, not CMS mandates. Building follow-up timing defaults to every 8 elapsed hours for 72 hours and is configurable for future falls. Neuro instructions are a typical schedule subject to facility protocol, not a CMS-prescribed schedule.

A September source review is the maintenance convention. The design handoff reports an existing annual task; that task's configuration and execution were not verified in this code review. A schedule does not replace an actual dated source check.

## October 30 intervention sources

PALTmed's **2025 revision**, published as *JAMDA* **27 (2026), 106033**, replaces the 2011 guideline for the intervention suggestions. [Publisher article](https://www.jamda.com/article/S1525-8610%2825%2900550-X/fulltext), [DOI](https://doi.org/10.1016/j.jamda.2025.106033). Codex read the user-supplied publisher PDF on **2026-10-30**. The source was reviewed and the approved tables are implemented on the clinical review branch. Check again in September 2027, or sooner if PALTmed issues an update.

| Suggestion | Primary-source location | Review finding |
|---|---|---|
| Vitamin D testing and supplementation | Table 5, p. 7; Vitamin D status, p. 13 | The guideline distinguishes risk-based testing from baseline admission testing and individualizes supplementation. Do not replace this with a blanket daily or weekly supplementation instruction. |
| Transfer assessment and goals of care | Step 4, pp. 9-10 | Review the acute findings, existing orders and care preferences; document discussion when transfer is declined. Portable imaging is discussed. This is clinical guidance, not an automatic transfer decision. |
| Anticoagulants and head-trauma imaging | Anticoagulants and Risk of Intracranial Hemorrhage; Limitations of Imaging for Signs of Brain Injury, p. 10 | Guidance considers reliable evidence or a credible history of head trauma. Anticoagulant use alone is not the complete decision rule. |
| Bed and wheelchair interventions | Table 6, p. 9 | Examples include perimeter-defined or wider beds, wheelchair anti-rollback brakes and therapy assessment. The app uses the approved factor wording in CLINICAL-RULES.md. |

The following references are carried forward from Claude's October 30 source review. Their reported check date is **2026-10-30**; Codex has not independently rechecked them in this pass. Their corresponding approved product rules are now implemented; that does not turn the reported source checks into independent Codex checks. Recheck in September 2027 and before implementing any rule whose source or applicability is uncertain.

| Rule or suggestion | Source | Version reported in design handoff |
|---|---|---|
| First 30 days after admission | [Falls in newly admitted nursing home residents: a national study](https://ohsu.elsevierpure.com/en/publications/falls-in-newly-admitted-nursing-home-residents-a-national-study) | 2012 study; the app's 30-day review window is a product rule, not a mandated deadline |
| Admission monitoring and revising interventions | [AHRQ Falls Management Program](https://www.ahrq.gov/patient-safety/settings/long-term-care/resource/injuries/fallspx/man4-tabtxt4.html) | Undated toolkit |
| Evaluating falls and care-plan revision | [CMS Appendix PP, F689](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/som107ap_pp_guidelines_ltcf.pdf) | Revision 232, 2025-07-23; Claude reported reading a secondary quotation, so verify the primary text before attributing a requirement |
| Excluding alarm suggestions | [CMS Transmittal 225, F604](https://www.cms.gov/files/document/r225soma.pdf) | Effective 2024-08-08 |
| Hospital-transfer documentation tasks | [42 CFR 483.15](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.15) | eCFR reported current on 2026-10-30; distinguish regulatory conditions from the application's 24-hour task deadline |
| Tailored interventions and medication review | [World guidelines for falls prevention and management for older adults](https://academic.oup.com/ageing/article/51/9/afac205/6730755) | September 2022 |
| Footwear, osteoporosis and hip protectors | [Australian residential aged care falls guidelines](https://www.safetyandquality.gov.au/sites/default/files/2025-06/falls-guidelines-for-racs.pdf) | June 2025; vitamin D wording instead follows PALTmed above |
| Tailored plans and exercise | [Cochrane care-facility falls interventions review](https://doi.org/10.1002/14651858.CD016064) | August 2025 |
| Hip protectors for injury prevention | [Cochrane hip-protectors review](https://doi.org/10.1002/14651858.CD001255.pub5) | March 2014 |

The complete approved factor tables, thresholds, hospital instructions and workbook specification arrived in `docs/CLINICAL-RULES.md` and `docs/DOWNLOADS-SPEC.md` at design commit `b207124`. Those files supplied the product decisions.

Additional primary-source checks by Codex on 2026-10-30: 42 CFR 483.15(c)(2)-(4), (d) (documentation, written notice, transfer information, bed-hold notice), and CMS Transmittal 225 F604, PDF pp. 18 and 21 (position-change alarms). The 24-hour app task deadline is a review deadline, not a replacement for notice timing in the regulation or building transfer policy. The Ombudsman task follows the approved wording about a copy of the notice or the building list; regulatory requirements still govern. The app does not authenticate a confirmation or verify the EHR.

## October 31 review workflow, items 38-46 (superseded in part below)

The current implementation follows `design/flagged-links` items 38-46, particularly amendments 44-45. These supersede the earlier October 31 test-only manual MDS and right-as-is controls. Saved manual levels and right-as-is answers are retired on load; earlier audit entries, tasks, confirmations and notes remain.

`mdsInjury` uses the report-based suggestion from `suggestedMdsInjury`. No one selects a level in the application. Eligible head-injury, hospital-result or loss-of-consciousness review flags can be dismissed when the report has an injury value; with every active MDS reason dismissed, the displayed category uses that recorded value. An unrecognized/missing injury value cannot be supplied by Dismiss. A later imported report still recalculates the category, records source changes and can issue major-injury RCA. This workflow does not change the CMS definition or establish a new source-check date. The app's Security page retains v1.20.11 and the actual October 30, 2026 check date.

Fixed in PCC records a person's mark, then waits for a newer accepted PDF carrying the affected fields. Duplicate, older or field-filtered reports do not verify it. The next qualifying report either confirms the fix or reopens the line; the original mark remains in the action history. A verified fix stays closed until Undo. Eligible dismissals stay closed through imports until Undo. Neither action verifies the EHR independently. Waiting/closed decisions do not count in Flagged or its work filters; the report-based MDS label can remain Needs review while verification is pending.

Select One, missing injury detail from an Excel-only fall and no predisposing factor have no Dismiss control. Blank predisposing factors means all three categories are blank or None. The imported Immediate action field must be present and empty before that documentation issue displays. These are product review rules, not new CMS requirements. The corrected Witnessed box wording is a documentation prompt only; neuro tasks still follow the coded fall type. The PDF parser, clinical definitions, source dates and existing task bundles are unchanged. The app applies its existing no-injury meaning to the exact strings None, No injury, No apparent injury and No injury noted even when the PDF parser has preserved them with an unknown-label prefix. Other unknown values remain unresolved; source text is retained.

## October 31 log polish, items 47-51 (current workflow)

Item 51 removes MDS fields, flags, reasons and controls from the fall and Incident log. The Overview keeps one aggregate link to the Falls for MDS download. Source-based categorization remains in the downloads; old saved MDS decisions and their audit entries are retained for compatibility, without adding new MDS decisions in the interface. This supersedes the MDS fix-list controls described above, not the CMS definitions.

Excel-only falls now take source injury from the checked Injury Noted - During and Injury Noted - Post labels, using the existing injury normalizer. A checked fracture can therefore produce major injury; no checked box produces the ordinary Select One documentation issue. A later accepted incident PDF supplies the authoritative injury values. This changes application-side Excel import handling, not the PDF parser or the clinical classifier's definitions.

The separate Excel-only notice concerns missing narrative, location and factors. It permits Dismiss only. Its dismissed export label, Coded from PCC, records the user's decision and leaves the category code blank; it does not infer or complete J1900 coding. Missing injury and no predisposing factor remain non-dismissible documentation issues. Fixed in PCC still requires a qualifying later PDF, with a failed check reopening the line and retaining the original mark in History.

Verified records a person's confirmation after checking completion, not independent evidence of an EHR assessment. Narrative hints never verify tasks automatically. Shared date-and-shift staff, compact history and the new page layout are administrative workflow changes. Existing issued tasks, confirmations and clinical wording remain. CMS RAI v1.20.11 and the actual October 30 source-check date remain unchanged; this implementation is not a new clinical-source review or independent audit.

## October 31, handoff item 53

Injury-level review and its download were removed. The major-injury definition, its CMS source/version and actual October 30 check date remain unchanged. The classifier supports major-injury findings and task issuance; it does not perform MDS coding. Older saved decisions and injury-level history validate and load but are hidden from the interface and exports. This supersedes the earlier review/export workflows above and is not a new clinical source check.

## November 5 owner decisions

Repeat-faller dashboard counts include all imported falls within the current 7- and 30-day windows, independently of follow-up start. Follow-up timing still uses its own start date. This is a local review heuristic. Conflicting head wording across the report produces the existing nurse review question for a witnessed fall; it does not confirm checks, diagnose an injury or change facility protocol. Restoring standard items applies to future falls, preserving earlier task records. These changes do not establish a new CMS source-check date or independent clinical audit.

## November 5 nurse-facing workflow changes

Repeat-faller counts are now configurable facility review settings, defaulting to 2 in 7 days or 3 in 30 days. The windows and exclusion of voided/suspect/non-fall records are unchanged, and the follow-up start date does not limit the counts. The rule appears on the dashboard title hover and in the Excel playbook. This is not a CMS rule, a new CMS source check or an independent clinical audit; Security retains the same CMS version and actual October 30 check date.
# November 5 local workflow amendment

The owner-approved [measure and follow-up defaults](CLINICAL-DEFAULTS-2026-11-05.md) supersede older local task deadlines and repeat thresholds. Calendar-day Care plan/Kardex deadlines, optional transfer assessment and automatic neuro Yes are building workflow defaults, not CMS definitions. The report goal is explicitly a percentage of falls, separate from the resident-based published measure. No RAI classification rule or source-check date changed in this implementation.


## Local follow-up start-date consistency

The follow-up start date also limits new major-injury RCA issuance and the active open RCA count in Settings. Pre-start records retain their issued tasks, RCA drafts, confirmations and audit history; changing the cutoff does not delete them. This is a local administrative review workflow, not a CMS definition or a new clinical-source check. The recorded CMS manual version, effective date and actual source-check date, including the same information on Security, remain unchanged.

## November 18, 2026 Sources-page citation corrections

The Sources-page quotations were checked on **2026-11-18** against the CMS documents below. This was a quotation/citation maintenance check, not a new review of the CMS MDS definitions or intervention guidelines. The RAI version, effective date and actual October 30, 2026 source-check date above and on Security remain unchanged.

| Sources-page reference | Primary source and location | Version actually checked | Actual check date |
|---|---|---|---|
| Kardex reviewed and updated: F656 comprehensive care-plan implementation | [42 CFR 483.21(b)(1), GovInfo official CFR PDF](https://www.govinfo.gov/content/pkg/CFR-2025-title42-vol5/pdf/CFR-2025-title42-vol5-sec483-21.pdf), printed p. 78 / PDF p. 1 | Official 42 CFR Ch. IV, 10-1-2025 edition. The quoted duty is to develop and implement a comprehensive person-centered care plan. The former quoted paragraph (b)(3)(ii) concerns qualified persons and is no longer misattributed to this F656 block. | 2026-11-18 |
| Accidents Critical Element Pathway excerpts across follow-up/pattern/factor Sources entries | [CMS Nursing Homes Survey Resources](https://www.cms.gov/medicare/provider-enrollment-and-certification/guidanceforlawsandregulations/nursing-homes), [official Survey Resources ZIP](https://www.cms.gov/files/zip/survey-resources.zip), entry `Survey Resources/LTC Survey Pathways/CMS-20127 Accidents.pdf`; pp. 1-8 as mapped below | Form CMS 20127 **(04/2025)**, 8 pages. The printed form version was verified from the currently linked CMS bundle; no separate effective date is inferred. PDF SHA-256 `0c9581ff3fd93db51d14f5a1b093e66849219148f3cfc39e149efa53c8d18fa3`. | 2026-11-18 |

The 35 old CMS-20127 source blocks became 33: only the two obsolete form quotations about refusal and call-light access were removed, with other sources for those items retained. All fourteen unique remaining form excerpts were checked against the official DOCX wording and located in the official PDF. Whitespace, apostrophe glyph extraction and PDF line splitting were normalized for matching; the official hyphen in **care-planned** was restored. The two staff-break suggestions now say to stagger breaks; their existing source blocks remain.

| Verified CMS-20127 excerpt | Form page(s) |
|---|---|
| Did the facility reassess the effectiveness of the interventions and review and revise the resident's care plan | 8 |
| Do staff respond timely to resident requests, and how often is monitoring provided? | 2 |
| Do you involve the resident or resident representative in decisions regarding interventions? | 5 |
| Has the resident's accident risk been assessed | 5 |
| How did you identify that the interventions were suitable for this resident? | 5 |
| How do you know what interventions or assistance is needed | 5 |
| How do you monitor staff to ensure they are implementing care-planned interventions? | 5 |
| If the resident requires assistance with transfers, does staff assist per the care plan? | 2 |
| Is the resident being supervised and interventions implemented as care planned? | 1 |
| Was the accident investigated to identify cause and patterns | 6 |
| adequate lighting, assuring no trip hazards | 2 |
| how often is monitoring provided? | 2 |
| low bed, fall mat, proper footwear | 2 |
| such as spilled liquids, slippery areas, uneven flooring, or debris on the floor? | 3 |

The clinical suggestions remain review prompts and facility policy, not completed CMS coding or a claim that the Sources-page quotation check constitutes an independent clinical audit.

CMS primary tag-mapping cross-check: [Appendix PP](https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/Downloads/som107ap_pp_guidelines_ltcf.pdf), overall Rev. 232 issued July 23, 2025, PDF p. 264 identifies F656 with 483.21(b)(1); PDF p. 283 identifies the qualified-persons context at F659 and directs care-plan implementation to F656. The F656-specific entry is Rev. 225, effective/implemented August 8, 2024. These two locations were actually checked on November 18, 2026.


## November 18 owner-approved workflow defaults and open-report review window

The November 17 approved fixes set the fallback Care plan and Kardex due-day defaults to day 0 for a new building without saved due-day settings. An explicit saved standardDueDays object, including a seven-day Kardex value, is preserved. Previously issued task due dates, confirmations and history are not recalculated by this default change.

The application-side open-report documentation alert now consistently means In Progress in PCC for more than 14 elapsed days after the incident. The incident Doc issues card, report review filter, dashboard discrepancy row, discrepancy count and overview openPast/olderOpen counts use the same threshold as the existing QAPI isAging/export calculation. An incident exactly 14 elapsed days old is not yet over 14 days. Descriptive status-analysis bins under 7 days / 7 to 14 days / over 14 days remain age groups, not earlier overdue alerts.

These are owner-selected administrative workflow defaults and review heuristics, not CMS deadlines or changes to clinical definitions. The CMS MDS RAI v1.20.11 effective date and actual October 30, 2026 source-check date on this table and Security remain unchanged. This implementation does not establish a new CMS rule review or an independent clinical audit.


## November 18 resident flags and shift comparison presentation

Major injury is an owner-approved resident-review flag, enabled by default and based on the existing facility major-injury flag within the current resident-list window. It does not add a new CMS classification. Existing review, reopen, history and repeat-only rules are retained. Shift comparison deltas display the difference in fall counts, including a zero prior count, without changing periods, counts or clinical definitions.

Current-regulation corroboration: [eCFR 42 CFR 483.21(b)(1)](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-G/part-483/subpart-B/section-483.21) was checked on November 18, 2026. The page displayed Title 42 current through November 13, 2026, and retained the quoted develop-and-implement duty. This corroborates the Sources quotation; it does not establish a new MDS manual or broader regulatory audit.

## November 18 owner-approved pattern and documentation wording

Shift and unwitnessed pattern headings explicitly describe an increased **share of falls**. Their existing counts, denominators, thresholds, date windows and comparison-coverage gates are unchanged. A shift can account for a larger share while its absolute count decreases. Count-based unit increase headings are unchanged. New generated dashboard/export/review titles use the clarified wording; historical saved observations and their original titles are not rewritten.

The missing-predisposing-factor tooltip asks staff to review the record and document factors supported by their assessment, following facility investigation policy if no factor has been identified. The short missing-factor label, blank/None detection, review/closure controls and import behavior are unchanged. This is presentation wording, not a new CMS definition, mandated cause selection, completed MDS coding or a new clinical-source review. The CMS MDS RAI v1.20.11 effective October 1, 2026 and actual October 30, 2026 check date remain unchanged on this table and Security.


## November 18, 2026 owner-approved intervention review and recorded history

Yes records an appropriateness review without requiring intervention prose. No records one structured reason (including Other) with optional intervention details. It does not establish that a clinical change was implemented and does not complete the care-plan or Kardex items. Cannot determine from available documentation records the uncertainty and leaves the review open; it is separate from No reasons used for education. Later Yes or No resolves the open uncertainty without deleting its history. Undo marks that actively reversed Yes or No as undone and restores a preceding unresolved Cannot determine decision when applicable; the original answers, reasons and details remain in history.

The existing resident-row history keeps the report's immediate action and app-entered interventions. Care-plan and Kardex confirmations remain separate checks with no required intervention typing. The workbook separates PCC Immediate action from app-entered Intervention; resident-row label/history redesign and D/C controls are deferred. An entry is not proof of current orders, bedside implementation or effectiveness; removing one from this display does not discontinue care in PCC. Prior review history, plans and confirmations retain their original meanings. New decision types may be rejected by an older Falls version; the current version continues to accept earlier saved files.

These are local review and documentation workflows, not CMS rules, a new RAI source check or an independent audit. The existing CMS RAI v1.20.11, effective October 1, 2026, and actual October 30, 2026 rule-check date remain unchanged on this table and the app's Security page.

## November 21, 2026 Recent hospitalization source check

The new **Recent hospitalization** Rule out item is a local clinical-review prompt. Its two Sources blocks are **Best practice**, not CMS requirements. The following bounded quotation/citation check actually ran on **2026-11-21** (America/New_York); it is not a new review of existing CMS definitions, the full intervention tables or an independent clinical audit.

| Sources-page reference | Source and location actually checked | Version/date and check limits | Actual check date |
|---|---|---|---|
| Recent hospitalization: post-hospital discharge context | [CDC STEADI, Inpatient Care](https://www.cdc.gov/steadi/inpatient-care.html), redirects to [current page](https://www.cdc.gov/steadi/hcp/clinical-resources/inpatient-care.html), **Overview** | The supplied quotation matches the primary page. Header date August 4, 2025; lower page date August 3, 2025. The statement concerns falls in the first month after hospital discharge. | 2026-11-21 |
| Recent hospitalization: complementary admission-transition context | [PALTmed guideline DOI](https://doi.org/10.1016/j.jamda.2025.106033), *Falls and Fall Prevention in the Post-Acute and Long-Term Care Setting Clinical Practice Guideline*, **Recognition / Step 2**, printed p. 7 | **2025 revision**, *JAMDA* **27(4), April 2026, 106033**; [PubMed PMID 41644101](https://pubmed.ncbi.nlm.nih.gov/41644101/) reports Epub March 9, 2026. The supplied quotation matches the retained user-supplied publisher-PDF extraction after PDF whitespace normalization. Fresh publisher full text returned 403; no new publisher PDF was retrieved. | 2026-11-21, bounded recheck of retained primary text and metadata |

The PALTmed quotation concerns LTC **admission**, which can follow hospitalization but does not prove that every admission follows a hospital stay. The app does not infer hospitalization from an admission date or establish that hospitalization caused an individual fall. A Rule out suggestion does not diagnose a condition, add a PCC finding or complete MDS coding.

The owner-selected every-fall RCA setting, default On for future imported falls, and existing 72-hour due date remain local workflow choices. Previously saved falls receive no retrospective tasks merely from opening the file; already-issued RCA items remain. This package does not establish a new CMS rule or deadline. The CMS RAI v1.20.11 effective October 1, 2026 and actual October 30, 2026 check date, together with the October 30 broader PALTmed intervention-review date, remain unchanged on this table and Security.
