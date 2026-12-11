/**
 * Name-based medication classification, shared by Orders and PRN Audit.
 * Source: CMS RAI Manual, N0415 (pharmacological class, not indication),
 * https://www.cms.gov/medicare/quality/nursing-home-improvement/resident-assessment-instrument-manual
 * Drug/brand names follow US FDA labels, https://dailymed.nlm.nih.gov/dailymed/.
 * This is a bounded recognition list, not an exhaustive drug database. Unknown
 * medications remain unclassified; a purpose such as sleep never changes class.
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

function namedDrug(text: string): { name: string; key: string; className: PsychotropicClass; end: number } | undefined {
  for (const [className, drugs] of Object.entries(PSYCHOTROPIC_DRUGS)) {
    for (const [generic, brands] of Object.entries(drugs)) {
      for (const name of [generic, ...brands]) {
        const match = new RegExp(`\\b${name}\\b`, 'i').exec(text);
        if (match) return { name: match[0], key: generic, className: className as PsychotropicClass, end: match.index + match[0].length };
      }
    }
  }
  return undefined;
}

export function classifyPsychotropic(text: string): PsychotropicClass | '' {
  const match = namedDrug(text);
  if (match) return match.className;
  // Retain the old explicit class-label recognition without inferring a drug.
  return (Object.keys(PSYCHOTROPIC_DRUGS) as PsychotropicClass[])
    .find((className) => new RegExp(`\\b${className}\\b`, 'i').test(text)) || '';
}

/** Extract only printed name/strength/frequency. Empty means not printed or ambiguous. */
export function parseMedicationDetails(source: string): MedicationDetails {
  const text = source.replace(/\s+/g, ' ').trim();
  const drug = namedDrug(text);
  const prefix = text.split(/\b(?:give|take|apply|administer|inhale|instill|inject|insert|for|every|as needed|daily|twice|three times|four times|at bedtime)\b|\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|units?|%)\b/i)[0].trim();
  const medicationName = drug?.name || prefix.replace(/\s*[,;:]\s*$/, '').trim();
  const tail = drug ? text.slice(drug.end) : text.slice(medicationName.length);
  // Strength must immediately follow the medication name/formulation, rather
  // than a later administration instruction or unrelated numeric value.
  const strengthMatch = /^\s*(?:(?:fumarate|hydrochloride|hcl|succinate|tartrate|oral|tablet|tablets|capsule|capsules|solution|concentrate|suspension|extended release|delayed release|er|xr|dr|odt)\s+){0,4}(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|units?|%)(?:\s*\/\s*\d*(?:\.\d+)?\s*(?:ml|mg|g|tablet|capsule))?)(?=\s|\b|$)/i.exec(tail);
  const frequencyMatch = /\b(?:every\s+\d+(?:\s*(?:-|to)\s*\d+)?\s*(?:hours?|days?)|(?:one|two|three|four|1|2|3|4)\s+times?\s+(?:a|per)\s+day|once\s+(?:a|per)\s+day|twice\s+(?:a|per)\s+day|at\s+bedtime|each\s+(?:morning|evening|night)|daily|nightly|BID|TID|QID|QHS|QAM|QPM|Q\d+H)\b/i.exec(text);
  return {
    medicationName,
    medicationKey: drug?.key || medicationName.toLowerCase(),
    psychotropicClass: classifyPsychotropic(text),
    strength: strengthMatch?.[1]?.trim() || '',
    frequency: frequencyMatch?.[0] || '',
    isPrn: /\bPRN\b|\bas needed\b/i.test(text),
  };
}
