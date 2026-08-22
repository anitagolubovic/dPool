import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { getAddress, zeroAddress } from "viem";

describe("DPool", async function () {
  const { viem, networkHelpers } = await network.create();

  const TOPIC = "Fasada zgrade";
  const DESCRIPTION = "Da li menjamo fasadu ove godine?";
  const PROPOSALS = ["Da, odmah", "Ne, sledece godine"];
  const DURATION = 3600n;

  async function deployFactory() {
    return viem.deployContract("DPoolFactory");
  }

  async function createBallot(
    factory: Awaited<ReturnType<typeof deployFactory>>,
    organizer: { account: { address: `0x${string}` } },
    overrides: {
      proposals?: string[];
      duration?: bigint;
      organizerCanVote?: boolean;
      voters?: `0x${string}`[];
    } = {},
  ) {
    const proposals = overrides.proposals ?? PROPOSALS;
    const duration = overrides.duration ?? DURATION;
    const organizerCanVote = overrides.organizerCanVote ?? true;
    const voters = overrides.voters ?? [];

    if (voters.length > 0) {
      await factory.write.createBallotWithVoters(
        [TOPIC, DESCRIPTION, proposals, duration, organizerCanVote, voters],
        { account: organizer.account },
      );
    } else {
      await factory.write.createBallot(
        [TOPIC, DESCRIPTION, proposals, duration, organizerCanVote],
        { account: organizer.account },
      );
    }

    const all = await factory.read.getAllBallots();
    const address = all[all.length - 1];
    return viem.getContractAt("Ballot", address);
  }

  describe("DPoolFactory - deployment", async function () {
    it("Should deploy successfully", async function () {
      const factory = await deployFactory();
      assert.ok(factory.address);
    });

    it("Should have zero ballots initially", async function () {
      const factory = await deployFactory();
      assert.equal(await factory.read.getTotalBallots(), 0n);
      assert.deepEqual(await factory.read.getAllBallots(), []);
    });
  });

  describe("DPoolFactory - createBallot", async function () {
    it("Should revert with NotEnoughProposals for fewer than two proposals", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();

      await viem.assertions.revertWithCustomError(
        factory.write.createBallot(
          [TOPIC, DESCRIPTION, ["Samo jedan"], DURATION, true],
          { account: organizer.account },
        ),
        factory,
        "NotEnoughProposals",
      );
    });

    it("Should emit BallotCreated with the correct args", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();

      await viem.assertions.emitWithArgs(
        factory.write.createBallot(
          [TOPIC, DESCRIPTION, PROPOSALS, DURATION, true],
          { account: organizer.account },
        ),
        factory,
        "BallotCreated",
        [
          (value: `0x${string}`) => getAddress(value) !== zeroAddress,
          getAddress(organizer.account.address),
          TOPIC,
          (value: bigint) => value > 0n,
          BigInt(PROPOSALS.length),
        ],
      );
    });

    it("Should register the ballot under the organizer", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();

      const ballot = await createBallot(factory, organizer);

      const byOrganizer = await factory.read.getBallotsByOrganizer([
        getAddress(organizer.account.address),
      ]);
      assert.deepEqual(byOrganizer, [getAddress(ballot.address)]);
      assert.equal(await factory.read.getTotalBallots(), 1n);
    });

    it("organizerCanVote=true should grant the organizer voting weight", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();

      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: true,
      });

      const [weight] = await ballot.read.getVoter([
        getAddress(organizer.account.address),
      ]);
      assert.equal(weight, 1n);
      assert.equal(await ballot.read.votersCount(), 1n);
    });

    it("organizerCanVote=false should leave the organizer without voting weight", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();

      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: false,
      });

      const [weight] = await ballot.read.getVoter([
        getAddress(organizer.account.address),
      ]);
      assert.equal(weight, 0n);
      assert.equal(await ballot.read.votersCount(), 0n);
    });

    it("createBallotWithVoters should grant the initial voters the right to vote", async function () {
      const factory = await deployFactory();
      const [organizer, v1, v2] = await viem.getWalletClients();

      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: false,
        voters: [
          getAddress(v1.account.address),
          getAddress(v2.account.address),
        ],
      });

      assert.equal(await ballot.read.votersCount(), 2n);
      const [w1] = await ballot.read.getVoter([getAddress(v1.account.address)]);
      const [w2] = await ballot.read.getVoter([getAddress(v2.account.address)]);
      assert.equal(w1, 1n);
      assert.equal(w2, 1n);
    });
  });

  describe("DPoolFactory - listing", async function () {
    it("getActiveBallots / getPastBallots should split by deadline", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();

      const short = await createBallot(factory, organizer, { duration: 10n });
      await createBallot(factory, organizer, { duration: DURATION });

      assert.equal((await factory.read.getActiveBallots()).length, 2);
      assert.equal((await factory.read.getPastBallots()).length, 0);

      await networkHelpers.time.increase(11);

      const active = await factory.read.getActiveBallots();
      const past = await factory.read.getPastBallots();
      assert.equal(active.length, 1);
      assert.equal(past.length, 1);
      assert.equal(getAddress(past[0]), getAddress(short.address));
    });

    it("getAllBallotDetails should mirror on-chain state", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();
      await createBallot(factory, organizer);

      const [addresses, organizers, topics, , , states] =
        await factory.read.getAllBallotDetails();

      assert.equal(addresses.length, 1);
      assert.equal(
        getAddress(organizers[0]),
        getAddress(organizer.account.address),
      );
      assert.equal(topics[0], TOPIC);
      assert.equal(states[0], 0); // State.Active
    });

    it("getBallotsByVoter should list ballots where the address can vote", async function () {
      const factory = await deployFactory();
      const [organizer, v1, stranger] = await viem.getWalletClients();

      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: false,
      });
      await ballot.write.giveRightToVote([getAddress(v1.account.address)], {
        account: organizer.account,
      });

      const forVoter = await factory.read.getBallotsByVoter([
        getAddress(v1.account.address),
      ]);
      assert.deepEqual(forVoter, [getAddress(ballot.address)]);

      const forStranger = await factory.read.getBallotsByVoter([
        getAddress(stranger.account.address),
      ]);
      assert.deepEqual(forStranger, []);
    });

    it("getPastBallotResults should report the winner only for finalized ballots", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();

      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: false,
        duration: 10n,
        voters: [getAddress(v1.account.address)],
      });

      await ballot.write.vote([0n], { account: v1.account });
      await networkHelpers.time.increase(11);
      await ballot.write.finalize();

      const [addresses, , winners, winningVotes, totalVotes] =
        await factory.read.getPastBallotResults();

      assert.equal(getAddress(addresses[0]), getAddress(ballot.address));
      assert.equal(winners[0], PROPOSALS[0]);
      assert.equal(winningVotes[0], 1n);
      assert.equal(totalVotes[0], 1n);
    });
  });

  describe("Ballot - giveRightToVote", async function () {
    it("Should revert with OnlyChairperson for a non-organizer caller", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer);

      await viem.assertions.revertWithCustomError(
        ballot.write.giveRightToVote([getAddress(v1.account.address)], {
          account: v1.account,
        }),
        ballot,
        "OnlyChairperson",
      );
    });

    it("Should revert with OrganizerRightIsFixed when granting the chairperson", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: false,
      });

      await viem.assertions.revertWithCustomError(
        ballot.write.giveRightToVote([getAddress(organizer.account.address)], {
          account: organizer.account,
        }),
        ballot,
        "OrganizerRightIsFixed",
      );
    });

    it("Should revert with AlreadyHasRight on a duplicate grant", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer);

      await ballot.write.giveRightToVote([getAddress(v1.account.address)], {
        account: organizer.account,
      });

      await viem.assertions.revertWithCustomError(
        ballot.write.giveRightToVote([getAddress(v1.account.address)], {
          account: organizer.account,
        }),
        ballot,
        "AlreadyHasRight",
      );
    });

    it("Should revert with VotingClosed once the deadline has passed", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, { duration: 10n });

      await networkHelpers.time.increase(11);

      await viem.assertions.revertWithCustomError(
        ballot.write.giveRightToVote([getAddress(v1.account.address)], {
          account: organizer.account,
        }),
        ballot,
        "VotingClosed",
      );
    });

    it("giveRightToVoteBatch should grant the right to every listed address", async function () {
      const factory = await deployFactory();
      const [organizer, v1, v2] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: false,
      });

      await ballot.write.giveRightToVoteBatch(
        [[getAddress(v1.account.address), getAddress(v2.account.address)]],
        { account: organizer.account },
      );

      assert.equal(await ballot.read.votersCount(), 2n);
    });

    it("Should register the voter with the factory (getBallotsByVoter)", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer);

      await viem.assertions.emitWithArgs(
        ballot.write.giveRightToVote([getAddress(v1.account.address)], {
          account: organizer.account,
        }),
        ballot,
        "RightGranted",
        [getAddress(v1.account.address)],
      );

      const ballots = await factory.read.getBallotsByVoter([
        getAddress(v1.account.address),
      ]);
      assert.deepEqual(ballots, [getAddress(ballot.address)]);
    });
  });

  describe("Ballot - vote", async function () {
    it("Should revert with NoRightToVote for an address without weight", async function () {
      const factory = await deployFactory();
      const [organizer, stranger] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer);

      await viem.assertions.revertWithCustomError(
        ballot.write.vote([0n], { account: stranger.account }),
        ballot,
        "NoRightToVote",
      );
    });

    it("Should revert with InvalidProposal for an out-of-range index", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer);

      await viem.assertions.revertWithCustomError(
        ballot.write.vote([99n], { account: organizer.account }),
        ballot,
        "InvalidProposal",
      );
    });

    it("Should record the vote and update totals", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer);

      await viem.assertions.emitWithArgs(
        ballot.write.vote([1n], { account: organizer.account }),
        ballot,
        "Voted",
        [getAddress(organizer.account.address), 1n, 1n],
      );

      const [, voteCounts] = await ballot.read.getProposals();
      assert.equal(voteCounts[1], 1n);
      assert.equal(await ballot.read.totalVotes(), 1n);
      assert.equal(await ballot.read.votedCount(), 1n);
    });

    it("Should revert with AlreadyVoted on a second vote", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        voters: [getAddress(v1.account.address)],
      });

      await ballot.write.vote([0n], { account: organizer.account });

      await viem.assertions.revertWithCustomError(
        ballot.write.vote([0n], { account: organizer.account }),
        ballot,
        "AlreadyVoted",
      );
    });

    it("Should close automatically once every voter has voted", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: false,
        voters: [getAddress(v1.account.address)],
      });

      assert.equal(await ballot.read.hasEnded(), false);

      await viem.assertions.emit(
        ballot.write.vote([0n], { account: v1.account }),
        ballot,
        "AllVoted",
      );

      assert.equal(await ballot.read.hasEnded(), true);
      assert.equal(await ballot.read.finalized(), true);
      assert.equal(await ballot.read.hasWinner(), true);
    });
  });

  describe("Ballot - delegate", async function () {
    it("Should revert with SelfDelegation", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer);

      await viem.assertions.revertWithCustomError(
        ballot.write.delegate([getAddress(organizer.account.address)], {
          account: organizer.account,
        }),
        ballot,
        "SelfDelegation",
      );
    });

    it("Should revert with DelegateHasNoRight", async function () {
      const factory = await deployFactory();
      const [organizer, stranger] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer);

      await viem.assertions.revertWithCustomError(
        ballot.write.delegate([getAddress(stranger.account.address)], {
          account: organizer.account,
        }),
        ballot,
        "DelegateHasNoRight",
      );
    });

    it("Should revert with DelegateLoop on a circular delegation", async function () {
      const factory = await deployFactory();
      const [organizer, v1, v2] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: false,
      });

      await ballot.write.giveRightToVoteBatch(
        [[getAddress(v1.account.address), getAddress(v2.account.address)]],
        { account: organizer.account },
      );

      await ballot.write.delegate([getAddress(v2.account.address)], {
        account: v1.account,
      });

      await viem.assertions.revertWithCustomError(
        ballot.write.delegate([getAddress(v1.account.address)], {
          account: v2.account,
        }),
        ballot,
        "DelegateLoop",
      );
    });

    it("Should add weight to a delegate who has not voted yet", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: true,
        voters: [getAddress(v1.account.address)],
      });

      await ballot.write.delegate([getAddress(organizer.account.address)], {
        account: v1.account,
      });
      await ballot.write.vote([0n], { account: organizer.account });

      const [, voteCounts] = await ballot.read.getProposals();
      assert.equal(voteCounts[0], 2n);
      assert.equal(await ballot.read.totalVotes(), 2n);
    });

    it("Should add votes directly when the delegate already voted", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: true,
        voters: [getAddress(v1.account.address)],
      });

      await ballot.write.vote([0n], { account: organizer.account });
      await ballot.write.delegate([getAddress(organizer.account.address)], {
        account: v1.account,
      });

      const [, voteCounts] = await ballot.read.getProposals();
      assert.equal(voteCounts[0], 2n);
      assert.equal(await ballot.read.totalVotes(), 2n);
    });
  });

  describe("Ballot - ending and finalizing", async function () {
    it("endVoting should revert with OnlyChairperson for other callers", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer);

      await viem.assertions.revertWithCustomError(
        ballot.write.endVoting({ account: v1.account }),
        ballot,
        "OnlyChairperson",
      );
    });

    it("finalize should revert with VotingStillActive before the deadline", async function () {
      const factory = await deployFactory();
      const [organizer] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer);

      await viem.assertions.revertWithCustomError(
        ballot.write.finalize(),
        ballot,
        "VotingStillActive",
      );
    });

    it("Should determine the winner once finalized", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        voters: [getAddress(v1.account.address)],
      });

      await ballot.write.vote([1n], { account: organizer.account });
      await ballot.write.endVoting({ account: organizer.account });

      assert.equal(await ballot.read.finalized(), true);
      assert.equal(await ballot.read.hasWinner(), true);
      assert.equal(await ballot.read.winnerName(), PROPOSALS[1]);
      assert.equal(await ballot.read.isTied(), false);
    });

    it("Should mark a tie and report no winner", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: true,
        voters: [getAddress(v1.account.address)],
      });

      await ballot.write.vote([0n], { account: organizer.account });
      await ballot.write.vote([1n], { account: v1.account });

      assert.equal(await ballot.read.finalized(), true);
      assert.equal(await ballot.read.isTied(), true);
      assert.equal(await ballot.read.hasWinner(), false);
      assert.equal(await ballot.read.winnerName(), "");
    });
  });

  describe("Ballot - rateOrganizer", async function () {
    async function endedBallotWithVoter() {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: false,
        duration: 10n,
        voters: [getAddress(v1.account.address)],
      });

      await ballot.write.vote([0n], { account: v1.account });
      await networkHelpers.time.increase(11);
      await ballot.write.finalize();

      return { factory, organizer, v1, ballot };
    }

    it("Should revert with CannotRateSelf for the organizer", async function () {
      const { ballot, organizer } = await endedBallotWithVoter();

      await viem.assertions.revertWithCustomError(
        ballot.write.rateOrganizer([5], { account: organizer.account }),
        ballot,
        "CannotRateSelf",
      );
    });

    it("Should revert with VotingStillActive before the ballot ends", async function () {
      const factory = await deployFactory();
      const [organizer, v1] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: false,
        voters: [getAddress(v1.account.address)],
      });

      await viem.assertions.revertWithCustomError(
        ballot.write.rateOrganizer([5], { account: v1.account }),
        ballot,
        "VotingStillActive",
      );
    });

    it("Should revert with DidNotVote for a caller who never voted", async function () {
      const factory = await deployFactory();
      const [organizer, v1, stranger] = await viem.getWalletClients();
      const ballot = await createBallot(factory, organizer, {
        organizerCanVote: false,
        duration: 10n,
        voters: [getAddress(v1.account.address)],
      });

      await ballot.write.vote([0n], { account: v1.account });
      await networkHelpers.time.increase(11);
      await ballot.write.finalize();

      await viem.assertions.revertWithCustomError(
        ballot.write.rateOrganizer([5], { account: stranger.account }),
        ballot,
        "DidNotVote",
      );
    });

    it("Should revert with InvalidRating outside the 1-5 range", async function () {
      const { ballot, v1 } = await endedBallotWithVoter();

      await viem.assertions.revertWithCustomError(
        ballot.write.rateOrganizer([0], { account: v1.account }),
        ballot,
        "InvalidRating",
      );
      await viem.assertions.revertWithCustomError(
        ballot.write.rateOrganizer([6], { account: v1.account }),
        ballot,
        "InvalidRating",
      );
    });

    it("Should record the rating and forward it to the factory", async function () {
      const { factory, organizer, v1, ballot } = await endedBallotWithVoter();

      await viem.assertions.emitWithArgs(
        ballot.write.rateOrganizer([4], { account: v1.account }),
        ballot,
        "OrganizerRated",
        [getAddress(v1.account.address), 4],
      );

      assert.equal(await ballot.read.ratingSum(), 4n);
      assert.equal(await ballot.read.totalRatings(), 1n);
      assert.equal(await ballot.read.averageRating(), 400n);

      const stats = await factory.read.getOrganizerStats([
        getAddress(organizer.account.address),
      ]);
      assert.equal(stats[0], 1n);
      assert.equal(stats[1], 4n);
      assert.equal(stats[2], 1n);
      assert.equal(stats[3], 400n);
    });

    it("Should revert with AlreadyRated on a second rating", async function () {
      const { ballot, v1 } = await endedBallotWithVoter();

      await ballot.write.rateOrganizer([5], { account: v1.account });

      await viem.assertions.revertWithCustomError(
        ballot.write.rateOrganizer([3], { account: v1.account }),
        ballot,
        "AlreadyRated",
      );
    });
  });
});
