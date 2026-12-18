import type { NavigatorScreenParams } from "@react-navigation/native";

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

export type MainTabParamList = {
  Overview: undefined;
  Transactions: undefined;
  Accounts: undefined;
  Imports: undefined;
  Settings: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  AccountDetail: { accountId: string };
  TransactionDetail: { transactionId: string };
  TransactionForm: { editTransactionId?: string };
  BudgetsAndInsights: undefined;
  Copilot: undefined;
};
