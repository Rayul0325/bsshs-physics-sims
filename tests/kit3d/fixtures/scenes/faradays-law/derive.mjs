// Test fixture: one derived value, a pure function (a flux-like number that grows with the coil count).
/** @param {number} turns @param {number} field @returns {number} */
export function fluxScale( turns, field ) { return turns * field; }
