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
export declare const PSYCHOTROPIC_DRUGS: {
    readonly antipsychotic: {
        readonly quetiapine: readonly ["seroquel"];
        readonly risperidone: readonly ["risperdal"];
        readonly olanzapine: readonly ["zyprexa"];
        readonly haloperidol: readonly ["haldol"];
        readonly aripiprazole: readonly ["abilify"];
        readonly clozapine: readonly ["clozaril"];
        readonly paliperidone: readonly ["invega"];
        readonly ziprasidone: readonly ["geodon"];
        readonly lurasidone: readonly ["latuda"];
        readonly chlorpromazine: readonly ["thorazine"];
        readonly fluphenazine: readonly ["prolixin"];
        readonly perphenazine: readonly [];
        readonly thioridazine: readonly [];
        readonly thiothixene: readonly ["navane"];
        readonly trifluoperazine: readonly ["stelazine"];
        readonly asenapine: readonly ["saphris"];
        readonly brexpiprazole: readonly ["rexulti"];
        readonly cariprazine: readonly ["vraylar"];
        readonly lumateperone: readonly ["caplyta"];
        readonly pimavanserin: readonly ["nuplazid"];
    };
    readonly antianxiety: {
        readonly lorazepam: readonly ["ativan"];
        readonly alprazolam: readonly ["xanax"];
        readonly buspirone: readonly ["buspar"];
        readonly diazepam: readonly ["valium"];
        readonly clonazepam: readonly ["klonopin"];
        readonly oxazepam: readonly ["serax"];
        readonly chlordiazepoxide: readonly ["librium"];
        readonly clorazepate: readonly ["tranxene"];
        readonly hydroxyzine: readonly ["atarax", "vistaril"];
    };
    readonly antidepressant: {
        readonly sertraline: readonly ["zoloft"];
        readonly citalopram: readonly ["celexa"];
        readonly escitalopram: readonly ["lexapro"];
        readonly fluoxetine: readonly ["prozac"];
        readonly paroxetine: readonly ["paxil"];
        readonly fluvoxamine: readonly ["luvox"];
        readonly venlafaxine: readonly ["effexor"];
        readonly desvenlafaxine: readonly ["pristiq"];
        readonly duloxetine: readonly ["cymbalta"];
        readonly mirtazapine: readonly ["remeron"];
        readonly trazodone: readonly ["desyrel", "oleptro"];
        readonly bupropion: readonly ["wellbutrin", "zyban"];
        readonly amitriptyline: readonly ["elavil"];
        readonly nortriptyline: readonly ["pamelor"];
        readonly imipramine: readonly ["tofranil"];
        readonly desipramine: readonly ["norpramin"];
        readonly doxepin: readonly ["sinequan", "silenor"];
        readonly clomipramine: readonly ["anafranil"];
        readonly vortioxetine: readonly ["trintellix"];
        readonly vilazodone: readonly ["viibryd"];
        readonly phenelzine: readonly ["nardil"];
        readonly tranylcypromine: readonly ["parnate"];
        readonly selegiline: readonly ["emsam"];
    };
    readonly hypnotic: {
        readonly zolpidem: readonly ["ambien"];
        readonly eszopiclone: readonly ["lunesta"];
        readonly zaleplon: readonly ["sonata"];
        readonly temazepam: readonly ["restoril"];
        readonly triazolam: readonly ["halcion"];
        readonly flurazepam: readonly ["dalmane"];
        readonly estazolam: readonly ["prosom"];
        readonly quazepam: readonly ["doral"];
        readonly ramelteon: readonly ["rozerem"];
        readonly suvorexant: readonly ["belsomra"];
        readonly lemborexant: readonly ["dayvigo"];
        readonly daridorexant: readonly ["quviviq"];
    };
    readonly 'mood stabilizer': {
        readonly lithium: readonly ["lithobid"];
        readonly divalproex: readonly ["depakote"];
        readonly 'valproic acid': readonly [];
        readonly valproate: readonly [];
        readonly carbamazepine: readonly ["tegretol"];
        readonly lamotrigine: readonly ["lamictal"];
        readonly oxcarbazepine: readonly [];
    };
    readonly 'other psychotropic': {
        readonly 'dextromethorphan-quinidine': readonly ["nuedexta"];
    };
};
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
export declare function classifyPsychotropic(text: string): PsychotropicClass | '';
/** First printed strength anywhere in source order text, without dose inference. */
export declare function firstPrintedMedicationStrength(source: string): string;
/** Extract only printed name/strength/frequency. Empty means not printed or ambiguous. */
export declare function parseMedicationDetails(source: string): MedicationDetails;
/** Order Listing classification additionally needs its own printed medication evidence. */
export declare function parseOrderMedicationDetails(source: string, orderCategory?: string): MedicationDetails;
