/**
 * Neutral parser contract for the Lodestone report engine.
 *
 * The engine's one job (SHARED-ENGINE-SAFETY.md, Rule 5): read a report ->
 * produce neutral data points. Nothing product-specific lives here: no agenda,
 * no action items, no trending, no PHI persistence. Every recognized
 * observation is keyed to the shared canonical DataPoint catalog.
 */
export {};
