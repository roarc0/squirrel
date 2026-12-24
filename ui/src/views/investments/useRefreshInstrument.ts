import { useState } from 'react';
import { notifications } from '@mantine/notifications';
import { importInstruments } from '../../api';

export function useRefreshInstrument(reload: (opts?: { refreshInstruments?: boolean }) => Promise<void>) {
  const [refreshingISIN, setRefreshingISIN] = useState<string | null>(null);
  const refreshInstrument = async (isin: string) => {
    setRefreshingISIN(isin);
    try {
      const { failedIsins } = await importInstruments([isin]);
      if (failedIsins.length) throw new Error(`Could not import ${isin}`);
      await reload({ refreshInstruments: true });
      notifications.show({ color: 'teal', message: `${isin} profile refreshed` });
    } catch (cause) {
      notifications.show({ color: 'red', message: `Failed to refresh ${isin}: ${cause instanceof Error ? cause.message : String(cause)}` });
    } finally {
      setRefreshingISIN(null);
    }
  };

  return { refreshingISIN, refreshInstrument };
}
