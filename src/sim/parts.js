// Parts library. Values are approximate published specs, tuned for this simulation.
export const MOTORS = {
  krakenX60: { name: 'Kraken X60', freeRpm: 6000, stallNm: 7.09, stallA: 366, massLb: 1.2 },
  krakenX44: { name: 'Kraken X44', freeRpm: 7530, stallNm: 4.05, stallA: 275, massLb: 0.75 },
  neoVortex: { name: 'NEO Vortex', freeRpm: 6784, stallNm: 3.6, stallA: 211, massLb: 1.3 },
  neo: { name: 'NEO V1.1', freeRpm: 5676, stallNm: 2.6, stallA: 105, massLb: 0.94 },
  neo550: { name: 'NEO 550', freeRpm: 11000, stallNm: 0.97, stallA: 100, massLb: 0.31 },
};
// Swerve module mass excludes the two motors.
export const SWERVE_MODULES = {
  mk4i: { name: 'SDS MK4i', massLb: 5.4 },
  mk5n: { name: 'SDS MK5n', massLb: 5.0 },
  x2s: { name: 'WCP Swerve X2S', massLb: 4.3 },
  maxswerve: { name: 'REV MAXSwerve', massLb: 4.2 },
  thrifty: { name: 'Thrifty Swerve', massLb: 4.5 },
};
export const WHEELS = {
  nitrile: { name: 'Nitrile tread', mu: 1.25 },
  colson: { name: 'Colson', mu: 1.0 },
  hex_grip: { name: 'HiGrip', mu: 1.15 },
  omni: { name: 'Omni corners (tank only)', mu: 0.85 },
};
