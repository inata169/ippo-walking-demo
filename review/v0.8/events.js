import { PHASES } from '../v0.7/analysis.js';
export function events({ detail: d }) {
  return { otherOff: d.otherOff / 100, otherContact: d.otherContact / 100, toeOff: d.toeOff / 100 };
}
export function timingFor(c) {
  const { toeOff, otherContact, otherOff } = events(c);
  return { affected: toeOff, oppositeOffset: 1 - otherContact, opposite: 1 - otherContact + otherOff };
}
export function stages(c) {
  const { toeOff: t, otherContact: b, otherOff: a } = events(c);
  const starts = [0, 0.02, a, a + 0.63 * (b - a), b, t, t + (1 - t) / 3, t + ((1 - t) * 2) / 3, 1];
  return PHASES.map((label, i) => ({
    label,
    start: starts[i],
    end: starts[i + 1],
    at: i ? (starts[i] + starts[i + 1]) / 2 : 0,
  }));
}

// The first marked video frame can be the contralateral initial contact.
// Remap all three intermediate events, not just a 50% phase offset.
export function videoCycle(c, reference) {
  const e = events(c);
  if (reference === 'selected' || c.side === reference) {
    return { events: e, toVideo: (f) => f, toModel: (f) => f };
  }
  const b = e.otherContact;
  return {
    events: { otherOff: e.toeOff - b, otherContact: 1 - b, toeOff: 1 - b + e.otherOff },
    toVideo: (f) => (f >= b ? f - b : f + 1 - b),
    toModel: (f) => (f + b >= 1 ? f + b - 1 : f + b),
  };
}
