import { Injectable, computed, signal } from '@angular/core';
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  type Address,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { ACTIVE_CHAIN, RPC_URL } from '../contracts/config';
import { Maybe } from '../shared/types';

declare global {
  interface Window {
    ethereum?: any;
  }
}

@Injectable({ providedIn: 'root' })
export class WalletService {
  readonly account = signal<Maybe<Address>>(null);
  readonly chainId = signal<Maybe<number>>(null);
  readonly error = signal<Maybe<string>>(null);

  readonly isConnected = computed(() => this.account() !== null);
  readonly isWrongNetwork = computed(
    () => this.isConnected() && this.chainId() !== ACTIVE_CHAIN.id,
  );

  readonly publicClient: PublicClient = createPublicClient({
    chain: ACTIVE_CHAIN,
    transport: http(RPC_URL),
  }) as PublicClient;

  constructor() {
    if (this.hasWallet()) {
      this.restoreConnection();
      this.listenToWallet();
    }
  }

  hasWallet(): boolean {
    return typeof window !== 'undefined' && !!window.ethereum;
  }

  async connect(): Promise<void> {
    if (!this.hasWallet()) {
      return;
    }

    try {
      const accounts: Address[] = await window.ethereum.request({
        method: 'eth_requestAccounts',
      });
      this.account.set(accounts[0] ?? null);
      await this.refreshChain();
    } catch (e: any) {
      this.error.set(e?.shortMessage ?? e?.message ?? 'Povezivanje nije uspelo.');
    }
  }

  disconnect(): void {
    this.account.set(null);
    this.error.set(null);
  }

  async switchNetwork(): Promise<void> {
    if (!this.hasWallet()) return;

    const hexId = `0x${ACTIVE_CHAIN.id.toString(16)}`;
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: hexId }],
      });
    } catch (e: any) {
      if (e?.code === 4902) {
        await window.ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: hexId,
              chainName: ACTIVE_CHAIN.name,
              nativeCurrency: ACTIVE_CHAIN.nativeCurrency,
              rpcUrls: ACTIVE_CHAIN.rpcUrls.default.http,
            },
          ],
        });
      } else {
        this.error.set(e?.shortMessage ?? e?.message ?? 'Promena mreze nije uspela.');
      }
    }
    await this.refreshChain();
  }

  walletClient(): WalletClient {
    const account = this.account();
    if (!account) throw new Error('Novcanik nije povezan.');

    return createWalletClient({
      account,
      chain: ACTIVE_CHAIN,
      transport: custom(window.ethereum),
    });
  }

  requireAccount(): Address {
    const account = this.account();
    if (!account) throw new Error('Novcanik nije povezan.');
    return account;
  }

  isMe(address: Maybe<Address | string>): boolean {
    const account = this.account();
    if (!account || !address) return false;
    return account.toLowerCase() === String(address).toLowerCase();
  }

  private async restoreConnection(): Promise<void> {
    try {
      const accounts: Address[] = await window.ethereum.request({
        method: 'eth_accounts',
      });
      if (accounts.length > 0) {
        this.account.set(accounts[0]);
        await this.refreshChain();
      }
    } catch {}
  }

  private async refreshChain(): Promise<void> {
    const hexId: string = await window.ethereum.request({ method: 'eth_chainId' });
    this.chainId.set(Number.parseInt(hexId, 16));
  }

  private listenToWallet(): void {
    window.ethereum.on('accountsChanged', (accounts: Address[]) => {
      this.account.set(accounts[0] ?? null);
    });
    window.ethereum.on('chainChanged', (hexId: string) => {
      this.chainId.set(Number.parseInt(hexId, 16));
    });
  }
}
