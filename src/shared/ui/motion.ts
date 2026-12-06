export const springs = {
  press: { type: 'spring', stiffness: 460, damping: 30, mass: 0.6 },
  selection: { type: 'spring', stiffness: 420, damping: 34, mass: 0.85 },
  sheet: { type: 'spring', stiffness: 370, damping: 38, mass: 1 },
  page: { type: 'spring', stiffness: 320, damping: 34, mass: 0.9 },
} as const;
