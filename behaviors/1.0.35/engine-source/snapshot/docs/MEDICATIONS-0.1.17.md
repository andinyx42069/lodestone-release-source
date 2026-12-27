# Medication recognition in 0.1.17

Order Listing rows retain their exact source text, category, status, identifiers
and cell ownership. A row receives a psychotropic class only when a recognized
drug has an adjacent printed strength and its Order Category is Pharmacy when
that column exists. A blank Category cell is not Pharmacy. Bare class words do
not create a drug. PRN Audit uses the shared drug recognition but preserves its
existing observation schema and does not require an Order Category column.

The earliest printed recognized name supplies the displayed medication name.
The generic `medicationKey` joins the brand/generic identities: Seroquel and
quetiapine share `quetiapine`; Ativan and lorazepam share `lorazepam`. Strength
comes from the text following that first printed name and formulation. Later
administration numbers do not supply missing strength.

The requested application convention adds `mood stabilizer` for lithium and
for divalproex, valproic acid, valproate, carbamazepine, lamotrigine and
oxcarbazepine with a printed indication naming mood, behavior, bipolar,
agitation, aggression, psychosis, schizoaffective, dementia or depression.
The latter six names stay unclassified without an indication or when a seizure
or epilepsy indication is printed. `other psychotropic` recognizes
Dextromethorphan-quinidine and Nuedexta. Hydroxyzine retains its antianxiety
class unless its printed indication names itching, pruritus, rash, hives,
urticaria or allergy. Indications are read only after `for` or `related to`.
These requested categories support the application's Appendix PP workflow;
they do not change an N0415 assessment classification or establish the
indication for any actual resident. Unconditional Nuedexta recognition is the
requested application convention rather than a verbatim CMS enumeration.

`test/synthetic-medications-v17.mjs` and `test/run-medications-v17.mjs` under
the engine package provide authored numbered Test source rows and public
regressions for the medication gate, brand-first strength, stable generic keys,
indications and all existing positioned Order Listing profiles.
