// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "./Ballot.sol";

contract DPoolFactory {
    address[] public allBallots;

    mapping(address => address[]) public organizerBallots;
    mapping(address => address[]) public voterBallots;

    struct OrganizerStats {
        uint256 totalRatings;
        uint256 ratingSum;
        uint256 ballotsCount;
    }

    mapping(address => OrganizerStats) public organizerStats;
    mapping(address => bool) public isRegisteredBallot;

    event BallotCreated(
        address indexed ballotContract,
        address indexed organizer,
        string topic,
        uint256 deadline,
        uint256 proposalsCount
    );
    event RatingRecorded(address indexed organizer, uint8 rating);
    event VoterRegistered(
        address indexed ballotContract,
        address indexed voter
    );

    error NotRegisteredBallot();
    error NotEnoughProposals();

    function createBallot(
        string calldata _topic,
        string calldata _description,
        string[] calldata _proposalNames,
        uint256 _duration,
        bool _organizerCanVote
    ) external returns (address) {
        return
            _createBallot(
                _topic,
                _description,
                _proposalNames,
                _duration,
                _organizerCanVote,
                new address[](0)
            );
    }

    function createBallotWithVoters(
        string calldata _topic,
        string calldata _description,
        string[] calldata _proposalNames,
        uint256 _duration,
        bool _organizerCanVote,
        address[] calldata _voters
    ) external returns (address) {
        return
            _createBallot(
                _topic,
                _description,
                _proposalNames,
                _duration,
                _organizerCanVote,
                _voters
            );
    }

    function _createBallot(
        string calldata _topic,
        string calldata _description,
        string[] calldata _proposalNames,
        uint256 _duration,
        bool _organizerCanVote,
        address[] memory _voters
    ) internal returns (address) {
        if (_proposalNames.length < 2) revert NotEnoughProposals();

        Ballot ballot = new Ballot(
            msg.sender,
            _topic,
            _description,
            _proposalNames,
            _duration,
            _organizerCanVote,
            _voters
        );

        address ballotAddress = address(ballot);

        allBallots.push(ballotAddress);
        organizerBallots[msg.sender].push(ballotAddress);
        isRegisteredBallot[ballotAddress] = true;

        organizerStats[msg.sender].ballotsCount++;

        if (_organizerCanVote) {
            _registerVoter(ballotAddress, msg.sender);
        }

        for (uint256 i = 0; i < _voters.length; i++) {
            _registerVoter(ballotAddress, _voters[i]);
        }

        emit BallotCreated(
            ballotAddress,
            msg.sender,
            _topic,
            ballot.deadline(),
            _proposalNames.length
        );

        return ballotAddress;
    }

    function registerVoter(address _ballotContract, address _voter) external {
        if (!isRegisteredBallot[msg.sender] || msg.sender != _ballotContract)
            revert NotRegisteredBallot();

        _registerVoter(_ballotContract, _voter);
    }

    function _registerVoter(address _ballotContract, address _voter) internal {
        address[] storage ballots = voterBallots[_voter];
        for (uint256 i = 0; i < ballots.length; i++) {
            if (ballots[i] == _ballotContract) return;
        }
        ballots.push(_ballotContract);

        emit VoterRegistered(_ballotContract, _voter);
    }

    function recordRating(address _organizer, uint8 _rating) external {
        if (!isRegisteredBallot[msg.sender]) revert NotRegisteredBallot();

        organizerStats[_organizer].totalRatings++;
        organizerStats[_organizer].ratingSum += _rating;

        emit RatingRecorded(_organizer, _rating);
    }

    function getTotalBallots() external view returns (uint256) {
        return allBallots.length;
    }

    function getAllBallots() external view returns (address[] memory) {
        return allBallots;
    }

    function getActiveBallots() external view returns (address[] memory) {
        uint256 activeCount = 0;

        for (uint256 i = 0; i < allBallots.length; i++) {
            if (!Ballot(allBallots[i]).hasEnded()) {
                activeCount++;
            }
        }

        address[] memory activeBallots = new address[](activeCount);
        uint256 index = 0;

        for (uint256 i = 0; i < allBallots.length; i++) {
            if (!Ballot(allBallots[i]).hasEnded()) {
                activeBallots[index] = allBallots[i];
                index++;
            }
        }

        return activeBallots;
    }

    function getPastBallots() external view returns (address[] memory) {
        uint256 endedCount = 0;

        for (uint256 i = 0; i < allBallots.length; i++) {
            if (Ballot(allBallots[i]).hasEnded()) {
                endedCount++;
            }
        }

        address[] memory pastBallots = new address[](endedCount);
        uint256 index = 0;

        for (uint256 i = 0; i < allBallots.length; i++) {
            if (Ballot(allBallots[i]).hasEnded()) {
                pastBallots[index] = allBallots[i];
                index++;
            }
        }

        return pastBallots;
    }

    function getBallotsByOrganizer(
        address _organizer
    ) external view returns (address[] memory) {
        return organizerBallots[_organizer];
    }

    function getBallotsByVoter(
        address _voter
    ) external view returns (address[] memory) {
        return voterBallots[_voter];
    }

    function getAllBallotDetails()
        external
        view
        returns (
            address[] memory addresses,
            address[] memory organizers,
            string[] memory topics,
            uint256[] memory deadlines,
            uint256[] memory totalVotes,
            uint8[] memory states
        )
    {
        uint256 length = allBallots.length;

        addresses = new address[](length);
        organizers = new address[](length);
        topics = new string[](length);
        deadlines = new uint256[](length);
        totalVotes = new uint256[](length);
        states = new uint8[](length);

        for (uint256 i = 0; i < length; i++) {
            Ballot b = Ballot(allBallots[i]);
            addresses[i] = allBallots[i];
            organizers[i] = b.chairperson();
            topics[i] = b.topic();
            deadlines[i] = b.deadline();
            totalVotes[i] = b.totalVotes();
            states[i] = uint8(b.state());
        }
    }

    function getPastBallotResults()
        external
        view
        returns (
            address[] memory addresses,
            string[] memory topics,
            string[] memory winners,
            uint256[] memory winningVotes,
            uint256[] memory totalVotes
        )
    {
        uint256 endedCount = 0;
        for (uint256 i = 0; i < allBallots.length; i++) {
            if (Ballot(allBallots[i]).hasEnded()) endedCount++;
        }

        addresses = new address[](endedCount);
        topics = new string[](endedCount);
        winners = new string[](endedCount);
        winningVotes = new uint256[](endedCount);
        totalVotes = new uint256[](endedCount);

        uint256 index = 0;
        for (uint256 i = 0; i < allBallots.length; i++) {
            Ballot b = Ballot(allBallots[i]);
            if (!b.hasEnded()) continue;

            uint256 winner = b.winningProposal();
            (, uint256 voteCount) = b.proposals(winner);

            addresses[index] = allBallots[i];
            topics[index] = b.topic();
            winners[index] = b.winnerName();
            winningVotes[index] = voteCount;
            totalVotes[index] = b.totalVotes();
            index++;
        }
    }

    function getOrganizerAverageRating(
        address _organizer
    ) external view returns (uint256 averageRating, uint256 totalRatings) {
        OrganizerStats memory stats = organizerStats[_organizer];
        if (stats.totalRatings == 0) {
            return (0, 0);
        }

        averageRating = (stats.ratingSum * 100) / stats.totalRatings;
        totalRatings = stats.totalRatings;
    }

    function getOrganizerStats(
        address _organizer
    )
        external
        view
        returns (
            uint256 totalRatings,
            uint256 ratingSum,
            uint256 ballotsCount,
            uint256 averageRating
        )
    {
        OrganizerStats memory stats = organizerStats[_organizer];
        uint256 avg = stats.totalRatings > 0
            ? (stats.ratingSum * 100) / stats.totalRatings
            : 0;
        return (stats.totalRatings, stats.ratingSum, stats.ballotsCount, avg);
    }
}
