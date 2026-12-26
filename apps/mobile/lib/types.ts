/** Shapes returned by the API. See docs/API_DOCUMENTATION.md. */

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface Room {
  id: string;
  name: string;
  adminId: string;
  collectorId: string;
  /** This month's rent. */
  monthlyRentPaise: number;
  settlementDay: number;
  notificationsEnabled: boolean;
  status: 'active' | 'closed';
  closedAt: string | null;
  createdAt: string;
}

export interface Member {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: 'admin' | 'member';
  status: 'pending' | 'active' | 'departed' | 'archived';
  joinedAt: string | null;
  departedAt: string | null;
}

export interface Category {
  id: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  /** Rent is charged automatically, so it can't be used for an expense. */
  isRent: boolean;
}

export interface CurrentRoom {
  hasRoom: boolean;
  pendingRequest: { roomId: string; roomName: string } | null;
  room?: Room;
  activeMembers?: Member[];
  pendingMembers?: Member[];
  departedMembers?: Member[];
  categories?: Category[];
  isAdmin?: boolean;
  isCollector?: boolean;
}

export type SettlementPreference = 'monthly' | 'immediate';

export interface Expense {
  id: string;
  name: string;
  amountPaise: number;
  categoryId: string;
  categoryName: string;
  paidByUserId: string;
  paidByName: string;
  createdByName: string;
  expenseDate: string;
  expensePeriod: string;
  settlementPeriod: string | null;
  billingPeriodStart: string | null;
  billingPeriodEnd: string | null;
  settlementPreference: SettlementPreference;
  settlementId: string | null;
  isSettled: boolean;
  shares: { userId: string; userName: string; sharePaise: number }[];
}

export interface ExpenseInput {
  name: string;
  amountPaise: number;
  categoryId: string;
  paidByUserId: string;
  expenseDate: string;
  settlementPreference: SettlementPreference;
  billingPeriodStart: string | null;
  billingPeriodEnd: string | null;
}

export interface SettlementSummary {
  id: string | null;
  type: 'monthly' | 'immediate';
  title: string;
  period: string;
  status: 'draft' | 'finalized';
  finalizedAt: string | null;
  finalizedByName: string | null;
  expenseId: string | null;
  totalRentPaise: number;
  totalExpensesPaise: number;
  totalServicesPaise: number;
  totalCarriedForwardPaise: number;
  totalAdjustmentsPaise: number;
  grandTotalPaise: number;
}

export type ShareStatus = 'estimate' | 'due' | 'awaiting' | 'paid' | 'settled' | 'credit' | 'carried';

export interface MemberShare {
  userId: string;
  userName: string;
  rentSharePaise: number;
  expenseSharePaise: number;
  carriedForwardPaise: number;
  adjustmentPaise: number;
  totalSharePaise: number;
  expensePaidPaise: number;
  /** Positive = owes, negative = gets back. */
  amountOwedPaise: number;
  amountPaidPaise: number;
  remainingPaise: number;
  status: ShareStatus;
}

export interface LineItem {
  id: string;
  type: 'rent' | 'expense' | 'service' | 'carried_forward' | 'adjustment';
  name: string;
  totalAmountPaise: number;
  expensePeriod?: string;
  paidByName?: string;
  memberShares: { userId: string; sharePaise: number }[];
}

export interface Settlement {
  settlement: SettlementSummary;
  isFinalized: boolean;
  canFinalize: boolean;
  memberShares: MemberShare[];
  statement: { lineItems: LineItem[]; memberCount: number };
  collection: { duePaise: number; collectedPaise: number; pendingPaise: number };
  landlord: { rentPaise: number; paidPaise: number; remainingPaise: number };
}

export interface BalanceItem {
  settlementId: string;
  type: 'monthly' | 'immediate';
  period: string;
  title: string;
  remainingPaise: number;
  pendingPaymentId: string | null;
}

export interface MemberBalance {
  userId: string;
  name: string;
  isActive: boolean;
  owedPaise: number;
  creditPaise: number;
  items: BalanceItem[];
}

export type PaymentMethod = 'upi' | 'cash';

export interface Payment {
  id: string;
  settlementId: string;
  settlementTitle: string;
  period: string;
  payerUserId: string;
  payerName: string;
  collectorName: string;
  amountPaise: number;
  method: PaymentMethod;
  status: 'sent' | 'confirmed' | 'cancelled' | 'reversed';
  sentAt: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  reversedAt: string | null;
  reversalReason: string | null;
}

export interface LandlordPayment {
  id: string;
  period: string | null;
  paidByName: string;
  amountPaise: number;
  method: PaymentMethod;
  paidAt: string;
}

export interface WaterDelivery {
  id: string;
  deliveryDate: string;
  deliveryTime: string;
  pricePaise: number;
  recordedByName: string;
  expensePeriod: string;
  isSettled: boolean;
}

export interface ServiceConfigs {
  activePrices: { waterPricePaise: number | null; cleanerPricePaise: number | null };
  configs: { id: string; serviceType: 'water' | 'cleaner'; pricePaise: number; effectiveFrom: string; setByName: string }[];
}

export interface RentChange {
  id: string;
  previousRentPaise: number;
  newRentPaise: number;
  effectivePeriod: string;
  reason: string | null;
  changedByName: string;
}

export interface MonthReport {
  period: string;
  rentPaise: number;
  spendingPaise: number;
  waterCount: number;
  expenseCount: number;
  categories: { name: string; amountPaise: number; count: number; percentage: number }[];
  paidBy: { userId: string; name: string; amountPaise: number }[];
}

interface Change {
  differencePaise: number;
  percentage: number | null;
}

export interface Comparison {
  base: MonthReport;
  compare: MonthReport;
  spending: Change;
  rent: Change;
  total: Change;
  categories: ({ name: string; basePaise: number; comparePaise: number } & Change)[];
}

export type ActivityFilter = 'all' | 'expenses' | 'payments' | 'settlements' | 'water' | 'room';

export interface Activity {
  id: string;
  userName: string;
  action: string;
  entityType: 'expense' | 'payment' | 'settlement' | 'water' | 'room' | 'member';
  title: string;
  description: string;
  deepLink?: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  eventType: string;
  title: string;
  body: string;
  url: string;
  read: boolean;
  createdAt: string;
}
