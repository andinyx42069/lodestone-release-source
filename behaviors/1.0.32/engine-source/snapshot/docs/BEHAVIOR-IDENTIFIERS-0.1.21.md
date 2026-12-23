# Behavior source identifiers in 0.1.21

The existing full 65-column Behavior grid and its separate positioned unit/room
extractor accept an identifier whose first character is an ASCII letter or
digit, followed by ASCII letters, digits, periods, underscores or hyphens.
Leading zeros, exact case and punctuation remain source facts. Empty tokens,
internal spaces, slash characters and tokens beginning with punctuation are
outside this supported header grammar.

The resident identifier is the final parenthesized token at the end of its
source item. Parenthetical text earlier in the name remains part of the name.
Location belongs to its separate positioned cell; trailing extra metadata in
the resident item does not satisfy this header contract.

This fixes a numeric-only resident-header restriction exposed by an authored
TESTRES identifier in a complete synthetic report. Continuation pages inherit
the preceding recognized source identity as before. The full grid, canonical
neutral projection and condensed CSV projection retain their existing behavior;
the regression checks source identifiers and positioned locations through the
actual PDF reader as well as direct geometry.

The change is limited to the two resident-header recognition sites. Medication,
clinical, geometry, report-family, PDF reader, network, authentication and
persistence behavior are unchanged. Existing recovery versions are immutable.
No original report or person supplies the regression data. The engine adds no
license grant, registry publication or product adoption by verification.
