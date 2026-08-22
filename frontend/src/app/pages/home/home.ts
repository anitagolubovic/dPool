import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { Address } from 'viem';
import { DPoolService, leadingProposal } from '../../services/dpool.service';
import { describeError } from '../../services/errors';
import { WalletService } from '../../services/wallet.service';
import { addressListValidator, listValidator, parseList, unique } from '../../shared/validators';
import {
  BallotState,
  BallotSummary,
  Leader,
  OrganizerStats,
  PastResult,
} from '../../models/contracts.model';
import { Maybe } from '../../shared/types';

@Component({
  selector: 'app-home',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './home.html',
})
export class Home {
  private readonly dpool = inject(DPoolService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  protected readonly wallet = inject(WalletService);

  protected readonly ballots = signal<BallotSummary[]>([]);
  protected readonly results = signal<PastResult[]>([]);
  protected readonly organizers = signal<OrganizerStats[]>([]);
  protected readonly myBallotAddresses = signal<Set<string>>(new Set());

  protected readonly leaders = signal<Record<string, Leader>>({});
  protected readonly error = signal<Maybe<string>>(null);
  protected readonly busy = signal(false);

  protected readonly form = this.fb.nonNullable.group({
    topic: ['', [Validators.required, Validators.maxLength(120)]],
    description: ['', [Validators.maxLength(1000)]],
    proposals: ['', [Validators.required, listValidator(2)]],
    durationDays: [7, [Validators.required, Validators.min(1), Validators.max(30)]],
    organizerCanVote: [true],
    voters: ['', [addressListValidator()]],
  });

  protected readonly active = computed(() =>
    this.ballots().filter((b) => b.state === BallotState.Active),
  );

  protected readonly past = computed(() =>
    this.ballots().filter((b) => b.state === BallotState.Ended),
  );

  protected readonly mine = computed(() =>
    this.ballots().filter((b) => this.myBallotAddresses().has(b.address.toLowerCase())),
  );

  constructor() {
    this.load();
    effect(() => this.loadMine(this.wallet.account()));
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    try {
      const ballots = await this.dpool.listBallots();
      const [results, organizers] = await Promise.all([
        this.dpool.listPastResults(),
        this.dpool.listOrganizers(ballots),
      ]);
      this.ballots.set(ballots);
      this.results.set(results);
      this.organizers.set(organizers);

      const entries = await Promise.all(
        ballots
          .filter((b) => b.state === BallotState.Active)
          .map(
            async (b) =>
              [
                b.address.toLowerCase(),
                leadingProposal(await this.dpool.getProposals(b.address)),
              ] as const,
          ),
      );
      this.leaders.set(Object.fromEntries(entries));
    } catch (e) {
      this.error.set(describeError(e));
    }
  }

  private async loadMine(account: Maybe<Address>): Promise<void> {
    if (!account) {
      this.myBallotAddresses.set(new Set());
      return;
    }

    try {
      const addresses = await this.dpool.getBallotsByVoter(account);
      this.myBallotAddresses.set(new Set(addresses.map((a) => a.toLowerCase())));
    } catch (e) {
      this.error.set(describeError(e));
    }
  }

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || !this.wallet.isConnected() || this.busy()) return;

    const value = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);

    try {
      const address = await this.dpool.createBallot({
        topic: value.topic.trim(),
        description: value.description.trim(),
        proposals: unique(parseList(value.proposals)),
        durationSeconds: BigInt(value.durationDays) * 86400n,
        organizerCanVote: value.organizerCanVote,
        voters: unique(parseList(value.voters)) as Address[],
      });
      await this.router.navigate(['/glasanje', address]);
    } catch (e) {
      this.error.set(describeError(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected messageFor(name: 'topic' | 'proposals' | 'durationDays' | 'voters'): Maybe<string> {
    const control = this.form.controls[name];
    if (!control.errors || !(control.touched || control.dirty)) return null;

    const e = control.errors;
    if (e['required']) return 'Obavezno polje.';
    if (e['tooFew']) return `Potrebno je najmanje ${e['tooFew'].required} različitih predloga.`;
    if (e['duplicates']) return `Ponavlja se: ${(e['duplicates'] as string[]).join(', ')}`;
    if (e['invalidAddresses'])
      return `Nije ispravna adresa: ${(e['invalidAddresses'] as string[]).join(', ')}`;
    if (e['min'] || e['max']) return 'Trajanje mora biti između 1 i 30 dana.';
    if (e['maxlength']) return 'Uneto je previše teksta.';
    return 'Neispravna vrednost.';
  }

  protected countOf(name: 'proposals' | 'voters'): number {
    return parseList(this.form.controls[name].value).length;
  }

  protected leaderFor(address: string): Leader | undefined {
    return this.leaders()[address.toLowerCase()];
  }

  protected resultFor(address: string): PastResult | undefined {
    return this.results().find((r) => r.address.toLowerCase() === address.toLowerCase());
  }

  protected date(timestamp: bigint): string {
    return new Date(Number(timestamp) * 1000).toLocaleString('sr-RS');
  }

  protected hasRatings(organizer: OrganizerStats): boolean {
    return organizer.totalRatings > 0n;
  }

  protected stateLabel(state: BallotState): string {
    return state === BallotState.Active ? 'aktivno' : 'završeno';
  }

  protected short(address: string): string {
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  }

  protected average(value: bigint): string {
    return (Number(value) / 100).toFixed(2);
  }
}
