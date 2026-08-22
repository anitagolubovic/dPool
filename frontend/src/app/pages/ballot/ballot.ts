import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { zeroAddress, type Address } from 'viem';
import { DPoolService, leadingProposal } from '../../services/dpool.service';
import { describeError } from '../../services/errors';
import { WalletService } from '../../services/wallet.service';
import { addressValidator } from '../../shared/validators';
import {
  BallotDetails,
  BallotState,
  OrganizerStats,
  Proposal,
  VoterGrant,
  VoterInfo,
} from '../../models/contracts.model';
import { Maybe } from '../../shared/types';

@Component({
  selector: 'app-ballot',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './ballot.html',
})
export class BallotPage {
  private readonly route = inject(ActivatedRoute);
  private readonly dpool = inject(DPoolService);
  private readonly fb = inject(FormBuilder);
  protected readonly wallet = inject(WalletService);

  private readonly address = this.route.snapshot.paramMap.get('address') as Address;

  protected readonly ballot = signal<Maybe<BallotDetails>>(null);
  protected readonly proposals = signal<Proposal[]>([]);
  protected readonly voter = signal<Maybe<VoterInfo>>(null);
  protected readonly organizer = signal<Maybe<OrganizerStats>>(null);

  protected readonly grants = signal<VoterGrant[]>([]);
  protected readonly grantsError = signal<Maybe<string>>(null);

  protected readonly error = signal<Maybe<string>>(null);
  protected readonly notice = signal<Maybe<string>>(null);
  protected readonly busy = signal(false);

  protected readonly voteForm = this.fb.nonNullable.group({
    proposal: [null as number | null, [Validators.required]],
  });

  protected readonly delegateForm = this.fb.nonNullable.group({
    to: ['', [Validators.required, addressValidator()]],
  });

  protected readonly voterForm = this.fb.nonNullable.group({
    address: ['', [Validators.required, addressValidator()]],
  });

  protected readonly ratingForm = this.fb.nonNullable.group({
    rating: [5, [Validators.required, Validators.min(1), Validators.max(5)]],
  });

  protected readonly isOrganizer = computed(() =>
    this.wallet.isMe(this.ballot()?.organizer ?? null),
  );

  protected readonly isEnded = computed(() => this.ballot()?.state === BallotState.Ended);

  protected get hasRightToVote(): boolean {
    return (this.voter()?.weight ?? 0n) > 0n;
  }

  protected get hasVoted(): boolean {
    return this.voter()?.voted === true;
  }

  protected get hasDelegated(): boolean {
    return (this.voter()?.delegateTo ?? zeroAddress) !== zeroAddress;
  }

  protected get hasAnyVote(): boolean {
    return (this.ballot()?.totalVotes ?? 0n) > 0n;
  }

  protected get hasDelegatedWeight(): boolean {
    return (this.voter()?.weight ?? 0n) > 1n;
  }

  protected get organizerHasRatings(): boolean {
    return (this.organizer()?.totalRatings ?? 0n) > 0n;
  }

  protected readonly myChoice = computed(() => {
    const v = this.voter();
    if (!v?.voted || this.hasDelegated) return null;
    return this.proposals()[Number(v.votedFor)] ?? null;
  });

  protected readonly leader = computed(() => leadingProposal(this.proposals()));

  protected get isTied(): boolean {
    if (this.isEnded()) return this.ballot()?.isTied === true;
    return this.leader().tied;
  }

  protected isLeading(proposal: Proposal): boolean {
    if (this.isEnded() || this.isTied) return false;
    return this.leader().proposal?.index === proposal.index;
  }

  protected percentage(proposal: Proposal): number {
    const total = this.ballot()?.totalVotes ?? 0n;
    if (total === 0n) return 0;
    return Number((proposal.voteCount * 1000n) / total) / 10;
  }

  constructor() {
    this.load();
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    try {
      const [ballot, proposals] = await Promise.all([
        this.dpool.getBallot(this.address),
        this.dpool.getProposals(this.address),
      ]);
      this.ballot.set(ballot);
      this.proposals.set(proposals);
      this.organizer.set(await this.dpool.getOrganizerStats(ballot.organizer));

      const account = this.wallet.account();
      this.voter.set(account ? await this.dpool.getVoterInfo(this.address, account) : null);
    } catch (e) {
      this.error.set(describeError(e));
    }

    try {
      this.grantsError.set(null);
      this.grants.set(await this.dpool.listVoters(this.address));
    } catch (e) {
      this.grantsError.set(describeError(e));
    }
  }

  protected vote(): void {
    this.voteForm.markAllAsTouched();
    const index = this.voteForm.controls.proposal.value;
    if (this.voteForm.invalid || index === null) return;

    this.run(() => this.dpool.vote(this.address, index), 'Glas je zabeležen.');
  }

  protected delegate(): void {
    this.delegateForm.markAllAsTouched();
    if (this.delegateForm.invalid) return;

    const to = this.delegateForm.controls.to.value.trim() as Address;
    this.run(
      () => this.dpool.delegate(this.address, to),
      'Glas je delegiran.',
      () => this.delegateForm.reset(),
    );
  }

  protected giveRight(): void {
    this.voterForm.markAllAsTouched();
    if (this.voterForm.invalid) return;

    const to = this.voterForm.controls.address.value.trim() as Address;
    this.run(
      () => this.dpool.giveRightToVote(this.address, to),
      'Pravo glasa je dodeljeno.',
      () => this.voterForm.reset(),
    );
  }

  protected finalize(): void {
    this.run(() => this.dpool.finalize(this.address), 'Rezultat je upisan u ugovor.');
  }

  protected rate(): void {
    this.ratingForm.markAllAsTouched();
    if (this.ratingForm.invalid) return;

    const rating = this.ratingForm.controls.rating.value;
    this.run(() => this.dpool.rateOrganizer(this.address, rating), 'Ocena je poslata.');
  }

  protected messageFor(control: {
    errors: Maybe<Record<string, unknown>>;
    touched: boolean;
    dirty: boolean;
  }): Maybe<string> {
    if (!control.errors || !(control.touched || control.dirty)) return null;

    if (control.errors['required']) return 'Obavezno polje.';
    if (control.errors['invalidAddress']) return 'Nije ispravna Ethereum adresa.';
    if (control.errors['min'] || control.errors['max']) return 'Ocena mora biti od 1 do 5.';
    return 'Neispravna vrednost.';
  }

  private noticeTimeout?: ReturnType<typeof setTimeout>;

  private showNotice(message: string): void {
    clearTimeout(this.noticeTimeout);
    this.notice.set(message);
    this.noticeTimeout = setTimeout(() => this.notice.set(null), 4000);
  }

  private async run(
    action: () => Promise<unknown>,
    message: string,
    onSuccess?: () => void,
  ): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await action();
      this.showNotice(message);
      onSuccess?.();
      await this.load();
    } catch (e) {
      this.error.set(describeError(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected date(timestamp: bigint): string {
    return new Date(Number(timestamp) * 1000).toLocaleString('sr-RS');
  }

  protected average(value: bigint): string {
    return (Number(value) / 100).toFixed(2);
  }

  protected isWinner(proposal: Proposal): boolean {
    const ballot = this.ballot();
    return (
      !!ballot &&
      this.isEnded() &&
      ballot.hasWinner &&
      BigInt(proposal.index) === ballot.winningProposal
    );
  }

  protected isTiedFor(proposal: Proposal): boolean {
    if (!this.isTied) return false;
    const top = this.leader().proposal?.voteCount ?? 0n;
    return proposal.voteCount === top && top > 0n;
  }
}
