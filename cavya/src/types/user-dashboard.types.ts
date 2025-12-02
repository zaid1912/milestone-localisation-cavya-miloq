export interface Payment {
  date: string;
  amount: number;
  description: string;
}

export interface User {
  first_name: string;
  last_name?: string;
  id: string;
  isAdmin?: boolean;
  email: string;
  credits: number;
  ip?: string;
  status: "paid" | "free";
  signUpDate: string;
  emailVerified: boolean;
  authProvider: string;
  amountSpent: number;
  marketingEnabled: boolean;
  userRoleLabel?: "linguist" | "project_manager" | "lsp_owner" | "translation_manager" | "other";
  paymentHistory: Payment[];
}
