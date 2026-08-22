// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "hardhat/console.sol";

contract Ballot {
    struct Voter {
        uint256 weight;
        bool voted;
        address delegate;
        uint256 vote;
    }

    struct Proposal {
        string name;
        uint256 voteCount;
    }

    enum State {
        Active,
        Ended
    }

    address public factory;
    address public chairperson;

    string public topic;
    string public description;

    uint256 public deadline;
    bool public finalized;

    bool public organizerCanVote;

    uint256 public constant MAX_DURATION = 30 days;

    Proposal[] public proposals;
    mapping(address => Voter) public voters;

    uint256 public votersCount;
    uint256 public votedCount;
    uint256 public totalVotes;

    uint256 public winningProposalIndex;
    bool public hasWinner;
    bool private tiedResult;

    mapping(address => bool) public hasRated;
    mapping(address => uint8) public ratingOf;
    uint256 public ratingSum;
    uint256 public totalRatings;

    event RightGranted(address indexed voter);
    event Voted(
        address indexed voter,
        uint256 indexed proposal,
        uint256 weight
    );
    event Delegated(address indexed from, address indexed to);
    event BallotFinalized(
        uint256 winningProposal,
        uint256 voteCount,
        bool tied
    );
    event AllVoted(uint256 votersCount);
    event OrganizerRated(address indexed voter, uint8 rating);

    error OnlyChairperson();
    error VotingClosed();
    error VotingStillActive();
    error AlreadyVoted();
    error NoRightToVote();
    error AlreadyHasRight();
    error SelfDelegation();
    error DelegateLoop();
    error DelegateHasNoRight();
    error InvalidProposal();
    error InvalidRating();
    error AlreadyRated();
    error DidNotVote();
    error NotEnoughProposals();
    error InvalidDuration();
    error OrganizerRightIsFixed();
    error CannotRateSelf();

    modifier onlyChairperson() {
        if (msg.sender != chairperson) revert OnlyChairperson();
        _;
    }

    modifier whileActive() {
        if (hasEnded()) revert VotingClosed();
        _;
    }

    constructor(
        address _chairperson,
        string memory _topic,
        string memory _description,
        string[] memory _proposalNames,
        uint256 _duration,
        bool _organizerCanVote,
        address[] memory _initialVoters
    ) {
        if (_proposalNames.length < 2) revert NotEnoughProposals();
        if (_duration == 0 || _duration > MAX_DURATION)
            revert InvalidDuration();

        factory = msg.sender;
        chairperson = _chairperson;
        topic = _topic;
        description = _description;
        deadline = block.timestamp + _duration;
        organizerCanVote = _organizerCanVote;

        for (uint256 i = 0; i < _proposalNames.length; i++) {
            proposals.push(Proposal({name: _proposalNames[i], voteCount: 0}));
        }

        if (_organizerCanVote) {
            voters[_chairperson].weight = 1;
            votersCount = 1;
        }

        for (uint256 i = 0; i < _initialVoters.length; i++) {
            address voter = _initialVoters[i];
            if (voter == _chairperson || voters[voter].weight != 0) continue;

            voters[voter].weight = 1;
            votersCount++;

            emit RightGranted(voter);
        }
    }

    function giveRightToVote(
        address _voter
    ) public onlyChairperson whileActive {
        if (_voter == chairperson) revert OrganizerRightIsFixed();
        if (voters[_voter].voted) revert AlreadyVoted();
        if (voters[_voter].weight != 0) revert AlreadyHasRight();

        voters[_voter].weight = 1;
        votersCount++;

        emit RightGranted(_voter);
        IDPoolFactory(factory).registerVoter(address(this), _voter);
    }

    function giveRightToVoteBatch(address[] calldata _voters) external {
        for (uint256 i = 0; i < _voters.length; i++) {
            giveRightToVote(_voters[i]);
        }
    }

    function canVote(address _voter) external view returns (bool) {
        Voter storage sender = voters[_voter];
        return !hasEnded() && sender.weight != 0 && !sender.voted;
    }

    function delegate(address _to) external whileActive {
        Voter storage sender = voters[msg.sender];
        if (sender.weight == 0) revert NoRightToVote();
        if (sender.voted) revert AlreadyVoted();
        if (_to == msg.sender) revert SelfDelegation();

        while (voters[_to].delegate != address(0)) {
            _to = voters[_to].delegate;
            if (_to == msg.sender) revert DelegateLoop();
        }

        Voter storage delegate_ = voters[_to];
        if (delegate_.weight == 0) revert DelegateHasNoRight();

        sender.voted = true;
        sender.delegate = _to;
        votedCount++;

        emit Delegated(msg.sender, _to);

        if (delegate_.voted) {
            proposals[delegate_.vote].voteCount += sender.weight;
            totalVotes += sender.weight;
        } else {
            delegate_.weight += sender.weight;
        }

        _closeIfEveryoneVoted();
    }

    function vote(uint256 _proposal) external whileActive {
        Voter storage sender = voters[msg.sender];
        if (sender.weight == 0) revert NoRightToVote();
        if (sender.voted) revert AlreadyVoted();
        if (_proposal >= proposals.length) revert InvalidProposal();

        sender.voted = true;
        sender.vote = _proposal;
        votedCount++;

        proposals[_proposal].voteCount += sender.weight;
        totalVotes += sender.weight;

        emit Voted(msg.sender, _proposal, sender.weight);

        _closeIfEveryoneVoted();
    }

    function _closeIfEveryoneVoted() internal {
        if (votersCount == 0 || votedCount < votersCount) return;

        deadline = block.timestamp;
        emit AllVoted(votedCount);
        _finalize();
    }

    function hasEnded() public view returns (bool) {
        return finalized || block.timestamp >= deadline;
    }

    function remainingTime() external view returns (uint256) {
        if (hasEnded()) return 0;
        return deadline - block.timestamp;
    }

    function state() external view returns (State) {
        return hasEnded() ? State.Ended : State.Active;
    }

    function endVoting() external onlyChairperson whileActive {
        deadline = block.timestamp;
        _finalize();
    }

    function finalize() external {
        if (!hasEnded()) revert VotingStillActive();
        if (finalized) return;
        _finalize();
    }

    function _finalize() internal {
        finalized = true;

        (uint256 index, uint256 count, bool tie) = _computeWinner();
        winningProposalIndex = index;
        tiedResult = tie;
        hasWinner = count > 0 && !tie;

        emit BallotFinalized(index, count, tie);
    }

    function _computeWinner()
        internal
        view
        returns (uint256 index, uint256 count, bool tie)
    {
        for (uint256 i = 0; i < proposals.length; i++) {
            uint256 voteCount = proposals[i].voteCount;

            if (voteCount > count) {
                count = voteCount;
                index = i;
                tie = false;
            } else if (voteCount == count && voteCount > 0) {
                tie = true;
            }
        }
    }

    function winningProposal() public view returns (uint256) {
        if (finalized) return winningProposalIndex;
        (uint256 index, , ) = _computeWinner();
        return index;
    }

    function isTied() public view returns (bool) {
        if (finalized) return tiedResult;
        (, , bool tie) = _computeWinner();
        return tie;
    }

    function winnerName() external view returns (string memory) {
        return _currentWinnerName();
    }

    function _currentWinnerName() internal view returns (string memory) {
        if (finalized) {
            return hasWinner ? proposals[winningProposalIndex].name : "";
        }

        (uint256 index, uint256 count, bool tie) = _computeWinner();
        return count == 0 || tie ? "" : proposals[index].name;
    }

    function proposalsCount() external view returns (uint256) {
        return proposals.length;
    }

    function getProposals()
        external
        view
        returns (string[] memory names, uint256[] memory voteCounts)
    {
        uint256 length = proposals.length;
        names = new string[](length);
        voteCounts = new uint256[](length);

        for (uint256 i = 0; i < length; i++) {
            names[i] = proposals[i].name;
            voteCounts[i] = proposals[i].voteCount;
        }
    }

    function rateOrganizer(uint8 _rating) external {
        if (msg.sender == chairperson) revert CannotRateSelf();
        if (!hasEnded()) revert VotingStillActive();
        if (!voters[msg.sender].voted) revert DidNotVote();
        if (hasRated[msg.sender]) revert AlreadyRated();
        if (_rating < 1 || _rating > 5) revert InvalidRating();

        hasRated[msg.sender] = true;
        ratingOf[msg.sender] = _rating;
        ratingSum += _rating;
        totalRatings++;

        emit OrganizerRated(msg.sender, _rating);

        IDPoolFactory(factory).recordRating(chairperson, _rating);
    }

    function canRate(address _voter) external view returns (bool) {
        return
            _voter != chairperson &&
            hasEnded() &&
            voters[_voter].voted &&
            !hasRated[_voter];
    }

    function averageRating() external view returns (uint256) {
        if (totalRatings == 0) return 0;
        return (ratingSum * 100) / totalRatings;
    }

    function getDetails()
        external
        view
        returns (
            address _chairperson,
            string memory _topic,
            string memory _description,
            uint256 _deadline,
            State _state,
            uint256 _proposalsCount,
            uint256 _votersCount,
            uint256 _totalVotes,
            uint256 _winningProposal,
            string memory _winnerName
        )
    {
        return (
            chairperson,
            topic,
            description,
            deadline,
            hasEnded() ? State.Ended : State.Active,
            proposals.length,
            votersCount,
            totalVotes,
            winningProposal(),
            _currentWinnerName()
        );
    }

    function getVoter(
        address _voter
    )
        external
        view
        returns (
            uint256 weight,
            bool voted,
            address delegateTo,
            uint256 votedFor
        )
    {
        Voter memory v = voters[_voter];
        return (v.weight, v.voted, v.delegate, v.vote);
    }
}

interface IDPoolFactory {
    function recordRating(address organizer, uint8 rating) external;

    function registerVoter(address ballotContract, address voter) external;
}
