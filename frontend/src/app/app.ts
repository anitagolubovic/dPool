import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { ACTIVE_CHAIN } from './contracts/config';
import { WalletService } from './services/wallet.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink],
  templateUrl: './app.html',
})
export class App {
  protected readonly wallet = inject(WalletService);
  protected readonly chainName = ACTIVE_CHAIN.name;

  protected readonly shortAccount = computed(() => {
    const account = this.wallet.account();
    return account ? `${account.slice(0, 6)}...${account.slice(-4)}` : '';
  });
}
