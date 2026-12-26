import { useCallback, useRef, useState } from 'react';
import { useFeedback } from '../context/FeedbackContext';
import { errorMessage } from '../lib/api';
import { haptics } from '../lib/haptics';
import { queryClient } from '../lib/query-client';

/**
 * Runs something that changes data on the server. Success is only reported after the server
 * has saved it. Then everything on screen reloads, since one change can affect many totals.
 */
export function useAction<Args extends unknown[], Result>(
  work: (...args: Args) => Promise<Result>,
  options: { success?: string; onSuccess?: (result: Result) => void } = {}
) {
  const { showSnackbar } = useFeedback();
  const [isPending, setIsPending] = useState(false);
  const running = useRef(false);
  const latest = useRef({ work, options });
  latest.current = { work, options };

  const run = useCallback(
    async (...args: Args): Promise<boolean> => {
      if (running.current) return false; // a second tap while the first is still saving
      running.current = true;
      setIsPending(true);
      try {
        const result = await latest.current.work(...args);
        haptics.success();
        void queryClient.invalidateQueries();
        if (latest.current.options.success) showSnackbar(latest.current.options.success);
        latest.current.options.onSuccess?.(result);
        return true;
      } catch (error) {
        haptics.error();
        showSnackbar(errorMessage(error));
        // The usual cause is that a roommate changed something, so show what is true now.
        void queryClient.invalidateQueries();
        return false;
      } finally {
        running.current = false;
        setIsPending(false);
      }
    },
    [showSnackbar]
  );

  return { run, isPending };
}
