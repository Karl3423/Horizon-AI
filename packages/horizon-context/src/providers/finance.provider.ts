import { StubProvider } from './base-stub.js';

export class FinanceContextProvider extends StubProvider {
  readonly id = 'app.finance';
  readonly displayName = 'Finance';
  readonly description = 'Recent transactions, balances, and bills';
  readonly capabilities = ['transactions', 'budgets', 'bills'] as const;
}
