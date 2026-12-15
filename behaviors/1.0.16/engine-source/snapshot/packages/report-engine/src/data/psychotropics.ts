/**
 * Name-based medication classification, shared by Orders and PRN Audit.
 * Existing four-class names follow CMS RAI Manual N0415:
 * https://www.cms.gov/medicare/quality/nursing-home-improvement/resident-assessment-instrument-manual
 * Drug/brand names follow US FDA labels, https://dailymed.nlm.nih.gov/dailymed/.
 * This is a bounded recognition list, not an exhaustive drug database. Unknown
 * medications remain unclassified. The additional Appendix PP psychotropic
 * purpose rules below use only the indication printed after for / related to.
 * Existing antipsychotic names remain recognized. No dose is inferred.
 */
export const PSYCHOTROPIC_DRUGS = {
  antipsychotic: {
    quetiapine: ['seroquel'], risperidone: ['risperdal'], olanzapine: ['zyprexa'],
    haloperidol: ['haldol'], aripiprazole: ['abilify'], clozapine: ['clozaril'],
    paliperidone: ['invega'], ziprasidone: ['geodon'], lurasidone: ['latuda'],
    chlorpromazine: ['thorazine'], fluphenazine: ['prolixin'], perphenazine: [],
    thioridazine: [], thiothixene: ['navane'], trifluoperazine: ['stelazine'],
    asenapine: ['saphris'], brexpiprazole: ['rexulti'], cariprazine: ['vraylar'],
    lumateperone: ['caplyta'], pimavanserin: ['nuplazid'],
  },
  antianxiety: {
    lorazepam: ['ativan'], alprazolam: ['xanax'], buspirone: ['buspar'],
    diazepam: ['valium'], clonazepam: ['klonopin'], oxazepam: ['serax'],
    chlordiazepoxide: ['librium'], clorazepate: ['tranxene'], hydroxyzine: ['atarax', 'vistaril'],
  },
  antidepressant: {
    sertraline: ['zoloft'], citalopram: ['celexa'], escitalopram: ['lexapro'],
    fluoxetine: ['prozac'], paroxetine: ['paxil'], fluvoxamine: ['luvox'],
    venlafaxine: ['effexor'], desvenlafaxine: ['pristiq'], duloxetine: ['cymbalta'],
    mirtazapine: ['remeron'], trazodone: ['desyrel', 'oleptro'], bupropion: ['wellbutrin', 'zyban'],
    amitriptyline: ['elavil'], nortriptyline: ['pamelor'], imipramine: ['tofranil'],
    desipramine: ['norpramin'], doxepin: ['sinequan', 'silenor'], clomipramine: ['anafranil'],
    vortioxetine: ['trintellix'], vilazodone: ['viibryd'], phenelzine: ['nardil'],
    tranylcypromine: ['parnate'], selegiline: ['emsam'],
  },
  hypnotic: {
    zolpidem: ['ambien'], eszopiclone: ['lunesta'], zaleplon: ['sonata'],
    temazepam: ['restoril'], triazolam: ['halcion'], flurazepam: ['dalmane'],
    estazolam: ['prosom'], quazepam: ['doral'], ramelteon: ['rozerem'],
    suvorexant: ['belsomra'], lemborexant: ['dayvigo'], daridorexant: ['quviviq'],
  },
  'mood stabilizer': {
    lithium: ['lithobid'], divalproex: ['depakote'], 'valproic acid': [], valproate: [],
    carbamazepine: ['tegretol'], lamotrigine: ['lamictal'], oxcarbazepine: [],
  },
  'other psychotropic': {
    'dextromethorphan-quinidine': ['nuedexta'],
  },
} as const;

export type PsychotropicClass = keyof typeof PSYCHOTROPIC_DRUGS;
export interface MedicationDetails {
  medicationName: string;
  /** Generic identity for matching brand/generic versions of the same drug. */
  medicationKey: string;
  psychotropicClass: PsychotropicClass | '';
  strength: string;
  frequency: string;
  isPrn: boolean;
}

type NamedDrug = { name: string; key: string; className: PsychotropicClass; start: number; end: number };
function namedDrug(text: string): NamedDrug | undefined {
  let first: NamedDrug | undefined;
  for (const [className, drugs] of Object.entries(PSYCHOTROPIC_DRUGS)) {
    for (const [generic, brands] of Object.entries(drugs)) {
      for (const name of [generic, ...brands]) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const match = new RegExp(`\\b${escaped}\\b`, 'i').exec(text);
        if (match && (!first || match.index < first.start)) {
          first = { name: match[0], key: generic, className: className as PsychotropicClass, start: match.index, end: match.index + match[0].length };
        }
      }
    }
  }
  return first;
}

/** A bounded purpose is read only from a printed indication delimiter. */
function indication(text: string): string {
  return /\b(?:for|related\s+to)\s+(.+)$/i.exec(text)?.[1] || '';
}

export function classifyPsychotropic(text: string): PsychotropicClass | '' {
  const match = namedDrug(text);
  if (!match) return '';
  const purpose = indication(text);
  const psychiatricPurpose = /\b(?:anxiety|mood|behaviors?|bipolar|agitation|aggression|psychosis|schizoaffective|dementia|depression)\b/i.test(purpose);
  if (match.key === 'hydroxyzine' && /\b(?:itching|pruritus|rash|hives|urticaria|allergy)\b/i.test(purpose) && !psychiatricPurpose) return '';
  if (match.className === 'mood stabilizer' && match.key !== 'lithium') {
    if (!/\b(?:mood|behaviors?|bipolar|agitation|aggression|psychosis|schizoaffective|dementia|depression)\b/i.test(purpose)) return '';
  }
  return match.className;
}

const PRINTED_MEDICATION_STRENGTH = String.raw`(\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*(?:mg|mcg|g|ml|units?|%)(?:\s*\/\s*\d*(?:\.\d+)?\s*(?:ml|mg|g|tablet|capsule))?)(?=\s|\b|$)`;

/** First printed strength anywhere in source order text, without dose inference. */
export function firstPrintedMedicationStrength(source: string): string {
  // Do not turn a suffix of a decimal, fraction, signed value or identifier
  // into an unsigned strength that the source never printed by itself.
  return new RegExp(String.raw`(?<![\w.+/-])${PRINTED_MEDICATION_STRENGTH}`, 'i').exec(source)?.[1] || '';
}

/** Extract only printed name/strength/frequency. Empty means not printed or ambiguous. */
export function parseMedicationDetails(source: string): MedicationDetails {
  const text = source.replace(/\s+/g, ' ').trim();
  const drug = namedDrug(text);
  const prefix = text.split(/\b(?:give|take|apply|administer|inhale|instill|inject|insert|for|every|as needed|daily|twice|three times|four times|at bedtime)\b|\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|units?|%)\b/i)[0].trim();
  const medicationName = drug?.name || prefix.replace(/\s*[,;:]\s*$/, '').trim();
  const tail = drug ? text.slice(drug.end) : text.slice(medicationName.length);
  // Prefer the printed strength immediately after this first drug name/form;
  // when absent there, retain the first strength printed anywhere in the order.
  const strengthMatch = new RegExp(String.raw`^\s*(?:(?:fumarate|hydrochloride|hcl|hbr|sodium|carbonate|sulfate|succinate|tartrate|oral|tablet|tablets|capsule|capsules|solution|concentrate|suspension|extended release|delayed release|er|xr|dr|odt)\s+){0,4}${PRINTED_MEDICATION_STRENGTH}`, 'i').exec(tail);
  const frequencyMatch = /\b(?:every\s+\d+(?:\s*(?:-|to)\s*\d+)?\s*(?:hours?|days?)|(?:one|two|three|four|1|2|3|4)\s+times?\s+(?:a|per)\s+day|once\s+(?:a|per)\s+day|twice\s+(?:a|per)\s+day|at\s+bedtime|each\s+(?:morning|evening|night)|daily|nightly|BID|TID|QID|QHS|QAM|QPM|Q\d+H)\b/i.exec(text);
  return {
    medicationName,
    medicationKey: drug?.key || medicationName.toLowerCase(),
    psychotropicClass: classifyPsychotropic(text),
    strength: strengthMatch?.[1]?.trim() || firstPrintedMedicationStrength(source),
    frequency: frequencyMatch?.[0] || '',
    isPrn: /\bPRN\b|\bas needed\b/i.test(text),
  };
}

/** Order Listing classification additionally needs its own printed medication evidence. */
export function parseOrderMedicationDetails(source: string, orderCategory?: string): MedicationDetails {
  const details = parseMedicationDetails(source);
  if (!details.strength || orderCategory !== undefined && orderCategory.trim().toLowerCase() !== 'pharmacy') {
    return { ...details, psychotropicClass: '' };
  }
  return details;
}
