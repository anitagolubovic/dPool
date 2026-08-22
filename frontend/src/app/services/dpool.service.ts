import { Injectable, inject } from '@angular/core';
import { parseAbiItem, type Abi, type Address } from 'viem';
import { BALLOT_ABI, FACTORY_ABI } from '../contracts/abi';
import { ACTIVE_CHAIN, FACTORY_ADDRESS, FROM_BLOCK } from '../contracts/config';
import { WalletService } from './wallet.service';
import {
  BallotDetails,
  BallotState,
  BallotSummary,
  Leader,
  OrganizerStats,
  PastResult,
  Proposal,
  VoterGrant,
  VoterInfo,
} from '../models/contracts.model';
import { Maybe } from '../shared/types';

export function leadingProposal(proposals: Proposal[]): Leader {
  let best: Maybe<Proposal> = null;
  let tied = false;

  for (const p of proposals) {
    if (!best || p.voteCount > best.voteCount) {
      best = p;
      tied = false;
    } else if (p.voteCount === best.voteCount) {
      tied = true;
    }
  }

  if (!best || best.voteCount === 0n) return { proposal: null, tied: false };
  return { proposal: best, tied };
}

const RIGHT_GRANTED = parseAbiItem('event RightGranted(address indexed voter)');

const MAX_BLOCK_RANGE = 9_000n;

@Injectable({ providedIn: 'root' })
export class DPoolService {
  private readonly wallet = inject(WalletService);

  private get client() {
    return this.wallet.publicClient;
  }

  async listBallots(): Promise<BallotSummary[]> {
    const [addresses, organizers, topics, deadlines, totalVotes, states] =
      (await this.client.readContract({
        address: FACTORY_ADDRESS,
        abi: FACTORY_ABI as Abi,
        functionName: 'getAllBallotDetails',
      })) as [
        readonly Address[],
        readonly Address[],
        readonly string[],
        readonly bigint[],
        readonly bigint[],
        readonly number[],
      ];

    return addresses
      .map((address, i) => ({
        address,
        organizer: organizers[i],
        topic: topics[i],
        deadline: deadlines[i],
        totalVotes: totalVotes[i],
        state: states[i] as BallotState,
      }))
      .reverse();
  }

  async listPastResults(): Promise<PastResult[]> {
    const [addresses, topics, winners, winningVotes, totalVotes] = (await this.client.readContract({
      address: FACTORY_ADDRESS,
      abi: FACTORY_ABI as Abi,
      functionName: 'getPastBallotResults',
    })) as [
      readonly Address[],
      readonly string[],
      readonly string[],
      readonly bigint[],
      readonly bigint[],
    ];

    return addresses
      .map((address, i) => ({
        address,
        topic: topics[i],
        winner: winners[i],
        winningVotes: winningVotes[i],
        totalVotes: totalVotes[i],
      }))
      .reverse();
  }

  async getOrganizerStats(organizer: Address): Promise<OrganizerStats> {
    const [totalRatings, ratingSum, ballotsCount, averageRating] = (await this.client.readContract({
      address: FACTORY_ADDRESS,
      abi: FACTORY_ABI as Abi,
      functionName: 'getOrganizerStats',
      args: [organizer],
    })) as [bigint, bigint, bigint, bigint];

    return { address: organizer, totalRatings, ratingSum, ballotsCount, averageRating };
  }

  async listOrganizers(ballots: BallotSummary[]): Promise<OrganizerStats[]> {
    const unique = [...new Set(ballots.map((b) => b.organizer.toLowerCase()))];

    const stats = await Promise.all(
      unique.map((address) => this.getOrganizerStats(address as Address)),
    );

    return stats.sort((a, b) => Number(b.averageRating - a.averageRating));
  }

  async getBallotsByVoter(voter: Address): Promise<Address[]> {
    return (await this.client.readContract({
      address: FACTORY_ADDRESS,
      abi: FACTORY_ABI as Abi,
      functionName: 'getBallotsByVoter',
      args: [voter],
    })) as Address[];
  }

  async getBallot(address: Address): Promise<BallotDetails> {
    const read = (functionName: string, args: unknown[] = []) =>
      this.client.readContract({
        address,
        abi: BALLOT_ABI as Abi,
        functionName,
        args,
      });

    const [
      details,
      organizerCanVote,
      finalized,
      hasWinner,
      isTied,
      remainingTime,
      votedCount,
      ratingSum,
      totalRatings,
      averageRating,
    ] = await Promise.all([
      read('getDetails'),
      read('organizerCanVote'),
      read('finalized'),
      read('hasWinner'),
      read('isTied'),
      read('remainingTime'),
      read('votedCount'),
      read('ratingSum'),
      read('totalRatings'),
      read('averageRating'),
    ]);

    const d = details as [
      Address,
      string,
      string,
      bigint,
      number,
      bigint,
      bigint,
      bigint,
      bigint,
      string,
    ];

    return {
      address,
      organizer: d[0],
      topic: d[1],
      description: d[2],
      deadline: d[3],
      state: d[4] as BallotState,
      proposalsCount: d[5],
      votersCount: d[6],
      votedCount: votedCount as bigint,
      totalVotes: d[7],
      winningProposal: d[8],
      winnerName: d[9],
      organizerCanVote: organizerCanVote as boolean,
      finalized: finalized as boolean,
      hasWinner: hasWinner as boolean,
      isTied: isTied as boolean,
      remainingTime: remainingTime as bigint,
      ratingSum: ratingSum as bigint,
      totalRatings: totalRatings as bigint,
      averageRating: averageRating as bigint,
    };
  }

  async getProposals(address: Address): Promise<Proposal[]> {
    const [names, voteCounts] = (await this.client.readContract({
      address,
      abi: BALLOT_ABI as Abi,
      functionName: 'getProposals',
    })) as [readonly string[], readonly bigint[]];

    return names.map((name, index) => ({ index, name, voteCount: voteCounts[index] }));
  }

  async getVoterInfo(ballot: Address, voter: Address): Promise<VoterInfo> {
    const read = (functionName: string, args: unknown[] = []) =>
      this.client.readContract({
        address: ballot,
        abi: BALLOT_ABI as Abi,
        functionName,
        args,
      });

    const [info, canVote, canRate, hasRated, myRating] = await Promise.all([
      read('getVoter', [voter]),
      read('canVote', [voter]),
      read('canRate', [voter]),
      read('hasRated', [voter]),
      read('ratingOf', [voter]),
    ]);

    const [weight, voted, delegateTo, votedFor] = info as [bigint, boolean, Address, bigint];

    return {
      weight,
      voted,
      delegateTo,
      votedFor,
      canVote: canVote as boolean,
      canRate: canRate as boolean,
      hasRated: hasRated as boolean,
      myRating: Number(myRating),
    };
  }

  async listVoters(ballot: Address): Promise<VoterGrant[]> {
    const latest = await this.client.getBlockNumber();

    const ranges: Array<{ fromBlock: bigint; toBlock: bigint }> = [];
    for (let from = FROM_BLOCK; from <= latest; from += MAX_BLOCK_RANGE) {
      const to = from + MAX_BLOCK_RANGE - 1n;
      ranges.push({ fromBlock: from, toBlock: to > latest ? latest : to });
    }

    const logs = (
      await Promise.all(
        ranges.map(({ fromBlock, toBlock }) =>
          this.client.getLogs({ address: ballot, event: RIGHT_GRANTED, fromBlock, toBlock }),
        ),
      )
    ).flat();

    const timestamps = new Map<bigint, bigint>();
    await Promise.all(
      [...new Set(logs.map((log) => log.blockNumber))].map(async (blockNumber) => {
        const block = await this.client.getBlock({ blockNumber });
        timestamps.set(blockNumber, block.timestamp);
      }),
    );

    const seen = new Set<string>();
    const grants: VoterGrant[] = [];

    for (const log of logs) {
      const address = log.args.voter;
      if (!address || seen.has(address.toLowerCase())) continue;
      seen.add(address.toLowerCase());

      grants.push({
        address,
        timestamp: timestamps.get(log.blockNumber) ?? 0n,
      });
    }

    return grants;
  }

  async createBallot(input: {
    topic: string;
    description: string;
    proposals: string[];
    durationSeconds: bigint;
    organizerCanVote: boolean;
    voters: Address[];
  }): Promise<Address> {
    const useVoters = input.voters.length > 0;

    const hash = await this.send(
      FACTORY_ADDRESS,
      FACTORY_ABI as Abi,
      useVoters ? 'createBallotWithVoters' : 'createBallot',
      useVoters
        ? [
            input.topic,
            input.description,
            input.proposals,
            input.durationSeconds,
            input.organizerCanVote,
            input.voters,
          ]
        : [
            input.topic,
            input.description,
            input.proposals,
            input.durationSeconds,
            input.organizerCanVote,
          ],
    );

    const receipt = await this.client.waitForTransactionReceipt({ hash });

    const created = receipt.logs.find(
      (log) => log.address.toLowerCase() === FACTORY_ADDRESS.toLowerCase(),
    );
    return (
      created?.topics[1]
        ? (`0x${created.topics[1].slice(26)}` as Address)
        : (await this.listBallots())[0].address
    ) as Address;
  }

  giveRightToVote(ballot: Address, voter: Address) {
    return this.sendAndWait(ballot, 'giveRightToVote', [voter]);
  }

  giveRightToVoteBatch(ballot: Address, voters: Address[]) {
    return this.sendAndWait(ballot, 'giveRightToVoteBatch', [voters]);
  }

  vote(ballot: Address, proposalIndex: number) {
    return this.sendAndWait(ballot, 'vote', [BigInt(proposalIndex)]);
  }

  delegate(ballot: Address, to: Address) {
    return this.sendAndWait(ballot, 'delegate', [to]);
  }

  endVoting(ballot: Address) {
    return this.sendAndWait(ballot, 'endVoting');
  }

  finalize(ballot: Address) {
    return this.sendAndWait(ballot, 'finalize');
  }

  rateOrganizer(ballot: Address, rating: number) {
    return this.sendAndWait(ballot, 'rateOrganizer', [rating]);
  }

  private async sendAndWait(address: Address, functionName: string, args: unknown[] = []) {
    const hash = await this.send(address, BALLOT_ABI as Abi, functionName, args);
    return this.client.waitForTransactionReceipt({ hash });
  }

  private async send(address: Address, abi: Abi, functionName: string, args: unknown[]) {
    const account = this.wallet.requireAccount();

    const { request } = await this.client.simulateContract({
      address,
      abi,
      functionName,
      args,
      account,
      chain: ACTIVE_CHAIN,
    });

    return this.wallet.walletClient().writeContract(request as any);
  }
}
