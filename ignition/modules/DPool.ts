import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

/**
 * Deployuje glavni ugovor aplikacije. Pojedinacna glasanja (Ballot) se ne
 * deployuju odavde - njih kreira sam faktori kada korisnik napravi glasanje.
 */
export default buildModule("DPoolModule", (m) => {
  const factory = m.contract("DPoolFactory");

  return { factory };
});
