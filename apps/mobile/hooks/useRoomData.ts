import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type {
  Activity,
  ActivityFilter,
  AppNotification,
  Comparison,
  Expense,
  LandlordPayment,
  MemberBalance,
  MonthReport,
  Payment,
  RentChange,
  ServiceConfigs,
  Settlement,
  SettlementSummary,
  WaterDelivery,
} from '../lib/types';
import { useRoom } from './useRoom';

/** Reads something that belongs to the current room. Pass null to wait. */
function useRoomQuery<T>(path: string | null) {
  const { room } = useRoom();
  return useQuery({
    queryKey: ['room', room?.id, path],
    queryFn: () => api.get<T>(`/rooms/${room!.id}/${path}`),
    enabled: room !== null && path !== null,
  });
}

export const useExpenses = (period: string) =>
  useRoomQuery<{ expenses: Expense[]; totalCount: number; totalAmountPaise: number }>(`expenses?period=${period}&limit=500`);
export const useExpense = (id: string | undefined) => useRoomQuery<{ expense: Expense }>(id ? `expenses/${id}` : null);
export const useSettlement = (period: string | null) => useRoomQuery<Settlement>(period ? `settlements/${period}` : null);
export const useSettlementById = (id: string | null) => useRoomQuery<Settlement>(id ? `settlements/by-id/${id}` : null);
export const useSettlements = () => useRoomQuery<{ settlements: SettlementSummary[] }>('settlements');
export const useBalances = () => useRoomQuery<{ members: MemberBalance[] }>('balances');
export const usePayments = () => useRoomQuery<{ payments: Payment[]; landlordPayments: LandlordPayment[] }>('payments');
export const useWaterDeliveries = (period: string) =>
  useRoomQuery<{ deliveries: WaterDelivery[]; count: number; totalPaise: number }>(`water-deliveries?period=${period}`);
export const useServiceConfigs = () => useRoomQuery<ServiceConfigs>('services/configs');
export const useRentHistory = () => useRoomQuery<{ history: RentChange[] }>('rent/history');
export const useMonthReport = (period: string) => useRoomQuery<{ report: MonthReport }>(`reports/monthly?period=${period}`);
export const useComparison = (base: string, compare: string) =>
  useRoomQuery<Comparison>(`reports/comparison?basePeriod=${base}&comparePeriod=${compare}`);
export const useOverview = () => useRoomQuery<{ months: { period: string; rentPaise: number; spendingPaise: number }[] }>('reports/overview');
export const useNotifications = () => useRoomQuery<{ notifications: AppNotification[]; unreadCount: number }>('notifications');

export function useActivity(filter: ActivityFilter) {
  const { room } = useRoom();
  return useInfiniteQuery({
    queryKey: ['room', room?.id, 'activity', filter],
    queryFn: ({ pageParam }) =>
      api.get<{ activities: Activity[]; pagination: { page: number; hasMore: boolean }; filterCounts: Record<ActivityFilter, number> }>(
        `/rooms/${room!.id}/activity?page=${pageParam}&limit=25&filter=${filter}`
      ),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.pagination.hasMore ? last.pagination.page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled: room !== null,
  });
}
