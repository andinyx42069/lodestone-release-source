export type BehaviorCategory = 'Physical toward others' | 'Verbal toward others' | 'Socially inappropriate' | 'Other';
/** Category follows the PCC heading that precedes the actual selectable column. */
export declare function behaviorCategory(name: string): BehaviorCategory | '';
