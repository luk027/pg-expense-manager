import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type { CurrentRoom } from '../lib/types';

/** The signed-in person's room, and what they may do in it. */
export function useRoom() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['current-room', user?.id],
    queryFn: () => api.get<CurrentRoom>('/rooms/current'),
    enabled: user !== null,
    // Someone waiting for approval should get in without reopening the app.
    refetchInterval: ({ state }) => (state.data?.pendingRequest && !state.data.hasRoom ? 10_000 : false),
  });
  const data = query.data;
  const room = data?.room ?? null;
  return {
    query,
    room,
    hasRoom: data?.hasRoom ?? false,
    pendingRequest: data?.pendingRequest ?? null,
    members: data?.activeMembers ?? [],
    pendingMembers: data?.pendingMembers ?? [],
    departedMembers: data?.departedMembers ?? [],
    categories: data?.categories ?? [],
    isAdmin: data?.isAdmin ?? false,
    isCollector: data?.isCollector ?? false,
    isClosed: room?.status === 'closed',
    collector: data?.activeMembers?.find((m) => m.userId === room?.collectorId) ?? null,
  };
}
