# Medication recognition follow-ups in 0.1.18

This follow-up changes only the requested brand aliases, missing-adjacent-strength
fallback and mixed-indication precedence. The retained 0.1.17 document records
that historical version's earlier adjacent-only and exclusion-first behavior.

The recognition list now maps Depakote to divalproex, Lamictal to lamotrigine,
Lithobid to lithium and Tegretol to carbamazepine. The earliest printed known
name still supplies the displayed name; brand and generic names keep one generic
medicationKey. These aliases do not remove the conditional indication rule for
non-lithium mood stabilizers.

The parser first tries the existing strength grammar immediately after the
matched name and formulation. If no strength is found there, it returns the
first strength printed anywhere in the order. This is an expressly requested
literal fallback: no calculation, conversion or implied dose is added.
firstPrintedMedicationStrength is exported for applications checking retained
legacy order text. It returns the exact captured source text or an empty string,
using the existing unsigned amount, unit, compound-range and ratio grammar.
A suffix of an unsupported fraction, signed number, decimal or identifier does
not invent a standalone strength. An adjacent matched-name strength continues
to take precedence over a different earlier strength elsewhere in the text.

Printed indications are still read only after for or related to. The existing
psychiatric mood-stabilizer keywords qualify when a seizure or epilepsy reason
is also printed. Hydroxyzine stays antianxiety when a psychiatric reason,
including anxiety, accompanies itching or the other existing allergy terms.
A solely non-psychiatric reason stays unclassified. These are the requested
application review conventions; no actual resident indication is inferred.

Order Category and source-ownership checks, the canonical PRN observation
schema, PDF reader 0.1.1 and PDF.js 6.5.438 are unchanged. The new authored
synthetic-medications-v18 fixture and run-medications-v18 public regression
cover all four verbatim brand-first orders, both supplied mixed-indication
examples, legacy printed-name keys, literal strength fallback and pure
non-psychiatric controls. Only numbered Test records appear in report fixtures.
