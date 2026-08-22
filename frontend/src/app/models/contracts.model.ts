import { Address } from 'viem';
import { Maybe } from '../shared/types';

export enum BallotState {
  Active = 0,
  Ended = 1,
}

export interface BallotSummary {
  address: Address;
  organizer: Address;
  topic: string;
  deadline: bigint;
  totalVotes: bigint;
  state: BallotState;
}

export interface Proposal {
  index: number;
  name: string;
  voteCount: bigint;
}

export interface BallotDetails {
  address: Address;
  organizer: Address;
  topic: string;
  description: string;
  deadline: bigint;
  state: BallotState;
  proposalsCount: bigint;
  votersCount: bigint;
  votedCount: bigint;
  totalVotes: bigint;
  winningProposal: bigint;
  winnerName: string;
  organizerCanVote: boolean;
  finalized: boolean;
  hasWinner: boolean;
  isTied: boolean;
  remainingTime: bigint;
  ratingSum: bigint;
  totalRatings: bigint;
  averageRating: bigint;
}

export interface Leader {
  proposal: Maybe<Proposal>;
  tied: boolean;
}

export interface VoterInfo {
  weight: bigint;
  voted: boolean;
  delegateTo: Address;
  votedFor: bigint;
  canVote: boolean;
  canRate: boolean;
  hasRated: boolean;
  myRating: number;
}

export interface OrganizerStats {
  address: Address;
  totalRatings: bigint;
  ratingSum: bigint;
  ballotsCount: bigint;
  averageRating: bigint;
}

export interface VoterGrant {
  address: Address;
  timestamp: bigint;
}

export interface PastResult {
  address: Address;
  topic: string;
  winner: string;
  winningVotes: bigint;
  totalVotes: bigint;
}
