import { BaseError, ContractFunctionRevertedError, ContractFunctionZeroDataError } from 'viem';
import { ACTIVE_CHAIN } from '../contracts/config';

const MESSAGES: Record<string, string> = {
  OnlyChairperson: 'Samo organizator glasanja moze da izvrsi ovu akciju.',
  VotingClosed: 'Glasanje je zatvoreno.',
  VotingStillActive: 'Glasanje jos traje.',
  AlreadyVoted: 'Glas je vec dat ili delegiran.',
  NoRightToVote: 'Ova adresa nema pravo glasa u ovom glasanju.',
  AlreadyHasRight: 'Ova adresa vec ima pravo glasa.',
  SelfDelegation: 'Ne mozes delegirati glas samom sebi.',
  DelegateLoop: 'Delegiranje pravi petlju.',
  DelegateHasNoRight: 'Adresa kojoj delegiras nema pravo glasa.',
  InvalidProposal: 'Nepostojeci predlog.',
  InvalidRating: 'Ocena mora biti izmedju 1 i 5.',
  AlreadyRated: 'Vec si ocenio ovog organizatora za ovo glasanje.',
  DidNotVote: 'Ocenjivanje je dozvoljeno samo onima koji su glasali.',
  NotEnoughProposals: 'Potrebna su najmanje dva predloga.',
  InvalidDuration: 'Trajanje mora biti izmedju 1 sekunde i 30 dana.',
  OrganizerRightIsFixed:
    'Pravo glasa organizatora se odredjuje pri kreiranju i ne moze se menjati.',
  CannotRateSelf: 'Organizator ne moze da oceni samog sebe.',
  NotRegisteredBallot: 'Ugovor nije kreiran kroz dPool faktori.',
};

export function describeError(error: unknown): string {
  if (error instanceof BaseError) {
    const noCode = error.walk((e) => e instanceof ContractFunctionZeroDataError);
    if (noCode instanceof ContractFunctionZeroDataError) {
      return `Na toj adresi nema ugovora (mreža ${ACTIVE_CHAIN.name}). `;
    }

    const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);

    if (reverted instanceof ContractFunctionRevertedError) {
      const name = reverted.data?.errorName;
      if (name && MESSAGES[name]) return MESSAGES[name];
      if (name) return `Ugovor je odbio poziv: ${name}`;
      if (reverted.reason) return reverted.reason;
    }

    if (error.shortMessage?.includes('User rejected')) {
      return 'Transakcija je otkazana u novcaniku.';
    }

    return error.shortMessage ?? error.message;
  }

  if (error instanceof Error) return error.message;
  return 'Nepoznata greska.';
}
