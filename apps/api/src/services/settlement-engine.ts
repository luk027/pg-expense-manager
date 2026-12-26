/**
 * Settlement calculation. Pure functions, no database access.
 *
 * All money is integer paise. Every split is deterministic and always adds up to the exact total.
 *
 * A settlement for month M contains the rent for M plus the expenses, water and cleaning of M-1.
 * Which items belong to M is decided by each item's settlementPeriod; this file only does the maths.
 */
import { lastDateOf } from '../lib/dates';

export interface SettlementMemberInput {
  userId: string;
  name: string;
  joinedAt: string; // YYYY-MM-DD
  departedAt?: string | null;
  status: 'active' | 'departed';
}

export interface SettlementExpenseInput {
  id: string;
  name: string;
  amountPaise: number;
  paidByUserId: string;
  expenseDate: string; // YYYY-MM-DD
  expensePeriod: string; // YYYY-MM
  settlementPeriod?: string | null; // defaults to expensePeriod
  billingPeriodStart?: string | null;
  billingPeriodEnd?: string | null;
  settlementPreference: 'monthly' | 'immediate';
  shares?: MemberShare[];
  deletedAt?: Date | string | null;
}

/** Water and cleaning: a shared cost collected with the rent, not paid upfront by a roommate. */
export interface ServiceChargeInput {
  id: string;
  name: string;
  amountPaise: number;
  expensePeriod: string;
}

export interface CarriedForwardItem {
  id: string;
  description: string;
  amountPaise: number; // positive = owes, negative = credit
  userId: string;
  originalPeriod: string;
}

export type PostFinalizationAdjustment = CarriedForwardItem;

export interface SettlementCalculationInput {
  roomId: string;
  period: string; // YYYY-MM
  monthlyRentPaise: number;
  members: SettlementMemberInput[];
  expenses: SettlementExpenseInput[];
  serviceCharges?: ServiceChargeInput[];
  carriedForwardItems?: CarriedForwardItem[];
  postFinalizationAdjustments?: PostFinalizationAdjustment[];
}

export interface MemberShare {
  userId: string;
  sharePaise: number;
}

export interface SettlementLineItem {
  id: string;
  type: 'rent' | 'expense' | 'service' | 'carried_forward' | 'adjustment';
  name: string;
  totalAmountPaise: number;
  expensePeriod?: string;
  paidByUserId?: string;
  paidByName?: string;
  billingPeriod?: string;
  memberShares: MemberShare[];
}

export interface SettlementMemberStatement {
  userId: string;
  name: string;
  status: 'active' | 'departed';
  rentSharePaise: number;
  expenseSharePaise: number; // includes water and cleaning
  expensePaidPaise: number;
  carriedForwardPaise: number;
  adjustmentPaise: number;
  totalSharePaise: number;
  netAmountOwedPaise: number; // positive = owes the collector, negative = credit
}

export interface SettlementStatement {
  roomId: string;
  period: string;
  totalRentPaise: number;
  totalExpensesPaise: number; // includes totalServicesPaise
  totalServicesPaise: number;
  totalCarriedForwardPaise: number;
  totalAdjustmentsPaise: number;
  grandTotalPaise: number;
  memberCount: number;
  lineItems: SettlementLineItem[];
  memberStatements: SettlementMemberStatement[];
}

/**
 * Splits totalPaise equally. Leftover paise go one each to the first members by sorted id,
 * so the result is reproducible and the shares always sum to the total.
 */
export function calculateEqualPaiseShares(totalPaise: number, memberUserIds: string[]): MemberShare[] {
  const sortedIds = [...memberUserIds].sort();
  if (sortedIds.length === 0) return [];
  if (totalPaise <= 0) return sortedIds.map((userId) => ({ userId, sharePaise: 0 }));

  const base = Math.floor(totalPaise / sortedIds.length);
  const remainder = totalPaise % sortedIds.length;
  return sortedIds.map((userId, index) => ({ userId, sharePaise: base + (index < remainder ? 1 : 0) }));
}

/** A bill covering several months belongs to the last month of its billing period. */
export function deriveExpensePeriod(expenseDate: string, billingPeriodEnd?: string | null): string {
  return (billingPeriodEnd || expenseDate).slice(0, 7);
}

/** Rent: a full share for anyone who lived in the room at any point in the month. */
export function rentMemberIds(members: SettlementMemberInput[], period: string): string[] {
  const start = `${period}-01`;
  const end = lastDateOf(period);
  return uniqueIds(members.filter((m) => m.joinedAt <= end && (!m.departedAt || m.departedAt >= start)));
}

/**
 * Expenses: shared by whoever lives in the room at the end of the expense month.
 * If nobody did (a bill dated before the room existed), the current roommates share it.
 */
export function expenseMemberIds(members: SettlementMemberInput[], expensePeriod: string): string[] {
  const end = lastDateOf(expensePeriod);
  const present = members.filter((m) => m.joinedAt <= end && (!m.departedAt || m.departedAt >= end));
  return uniqueIds(present.length > 0 ? present : members.filter((m) => m.status === 'active'));
}

// Someone who left and came back has two membership rows but must only be charged once.
function uniqueIds(members: SettlementMemberInput[]): string[] {
  return [...new Set(members.map((m) => m.userId))];
}

export function calculateSettlement(input: SettlementCalculationInput): SettlementStatement {
  const { roomId, period, members } = input;
  const lineItems: SettlementLineItem[] = [];

  const people = new Map<string, SettlementMemberStatement>();
  for (const m of members) {
    if (people.has(m.userId) && m.status !== 'active') continue;
    people.set(m.userId, {
      userId: m.userId,
      name: m.name,
      status: m.status,
      rentSharePaise: 0,
      expenseSharePaise: 0,
      expensePaidPaise: 0,
      carriedForwardPaise: 0,
      adjustmentPaise: 0,
      totalSharePaise: 0,
      netAmountOwedPaise: 0,
    });
  }

  type AmountField = 'rentSharePaise' | 'expenseSharePaise' | 'expensePaidPaise' | 'carriedForwardPaise' | 'adjustmentPaise';
  const add = (userId: string, field: AmountField, paise: number) => {
    const person = people.get(userId);
    if (!person) throw new Error(`Settlement refers to unknown member ${userId}`);
    person[field] += paise;
  };

  // Rent
  const rentIds = rentMemberIds(members, period);
  const totalRentPaise = rentIds.length > 0 ? input.monthlyRentPaise : 0;
  if (totalRentPaise > 0) {
    const shares = calculateEqualPaiseShares(totalRentPaise, rentIds);
    shares.forEach((s) => add(s.userId, 'rentSharePaise', s.sharePaise));
    lineItems.push({ id: `rent-${period}`, type: 'rent', name: 'Room rent', totalAmountPaise: totalRentPaise, expensePeriod: period, memberShares: shares });
  }

  // Expenses paid upfront by a roommate
  let totalExpensesPaise = 0;
  for (const e of input.expenses) {
    if (e.deletedAt || e.settlementPreference === 'immediate') continue;
    if ((e.settlementPeriod ?? e.expensePeriod) !== period) continue;

    const shares = e.shares?.length
      ? e.shares
      : calculateEqualPaiseShares(e.amountPaise, expenseMemberIds(members, e.expensePeriod));
    shares.forEach((s) => add(s.userId, 'expenseSharePaise', s.sharePaise));
    add(e.paidByUserId, 'expensePaidPaise', e.amountPaise);
    totalExpensesPaise += e.amountPaise;
    lineItems.push({
      id: e.id,
      type: 'expense',
      name: e.name,
      totalAmountPaise: e.amountPaise,
      expensePeriod: e.expensePeriod,
      paidByUserId: e.paidByUserId,
      paidByName: people.get(e.paidByUserId)?.name,
      billingPeriod: e.billingPeriodStart && e.billingPeriodEnd ? `${e.billingPeriodStart} to ${e.billingPeriodEnd}` : undefined,
      memberShares: shares,
    });
  }

  // Water and cleaning
  let totalServicesPaise = 0;
  for (const charge of input.serviceCharges ?? []) {
    const shares = calculateEqualPaiseShares(charge.amountPaise, expenseMemberIds(members, charge.expensePeriod));
    shares.forEach((s) => add(s.userId, 'expenseSharePaise', s.sharePaise));
    totalServicesPaise += charge.amountPaise;
    lineItems.push({ id: charge.id, type: 'service', name: charge.name, totalAmountPaise: charge.amountPaise, expensePeriod: charge.expensePeriod, memberShares: shares });
  }
  totalExpensesPaise += totalServicesPaise;

  // Balances and corrections from earlier settlements
  const addPersonalItems = (items: CarriedForwardItem[], type: 'carried_forward' | 'adjustment', field: AmountField) => {
    let total = 0;
    for (const item of items) {
      add(item.userId, field, item.amountPaise);
      total += item.amountPaise;
      lineItems.push({
        id: item.id,
        type,
        name: item.description,
        totalAmountPaise: item.amountPaise,
        expensePeriod: item.originalPeriod,
        memberShares: [{ userId: item.userId, sharePaise: item.amountPaise }],
      });
    }
    return total;
  };
  const totalCarriedForwardPaise = addPersonalItems(input.carriedForwardItems ?? [], 'carried_forward', 'carriedForwardPaise');
  const totalAdjustmentsPaise = addPersonalItems(input.postFinalizationAdjustments ?? [], 'adjustment', 'adjustmentPaise');

  const involved = new Set(rentIds);
  for (const item of lineItems) {
    item.memberShares.forEach((s) => involved.add(s.userId));
    if (item.paidByUserId) involved.add(item.paidByUserId);
  }

  const memberStatements = [...people.values()]
    .filter((p) => involved.has(p.userId))
    .map((p) => {
      const totalSharePaise = p.rentSharePaise + p.expenseSharePaise + p.carriedForwardPaise + p.adjustmentPaise;
      return { ...p, totalSharePaise, netAmountOwedPaise: totalSharePaise - p.expensePaidPaise };
    });

  return {
    roomId,
    period,
    totalRentPaise,
    totalExpensesPaise,
    totalServicesPaise,
    totalCarriedForwardPaise,
    totalAdjustmentsPaise,
    grandTotalPaise: totalRentPaise + totalExpensesPaise + totalCarriedForwardPaise + totalAdjustmentsPaise,
    memberCount: memberStatements.length,
    lineItems,
    memberStatements,
  };
}
