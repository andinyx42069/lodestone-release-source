export function normalizeBehaviorUnit(value) {
  return normalizeWhitespace(value);
}

export function normalizeBehaviorRoom(value) {
  return normalizeWhitespace(value);
}

export function splitBehaviorLocation(rawLocation, canonicalUnits) {
  const raw = normalizeWhitespace(rawLocation);
  const value = raw.replace(/^Location\s*:\s*/i, '');

  const units = [...new Set(canonicalUnits.map(normalizeBehaviorUnit).filter(Boolean))]
    .sort((left, right) => right.length - left.length || left.localeCompare(right));
  const unit = units.find((candidate) => value === candidate || value.startsWith(`${candidate} `)) || '';
  const room = unit ? value.slice(unit.length).trimStart() : '';

  return {
    rawLocation: raw,
    unit: normalizeBehaviorUnit(unit),
    room: normalizeBehaviorRoom(room),
  };
}

function normalizeWhitespace(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}
