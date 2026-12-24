import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Button, Group, Loader, NativeSelect, Stack, Text } from '@mantine/core';
import { holdingClient, type Account } from '../../api';
import type { ListInvestmentRecordsResponse } from '../../pb/v1/holding_pb.js';

type Props = {
  accounts: Account[];
  resetOnRefresh?: boolean;
  children: (account: Account, records: ListInvestmentRecordsResponse, refresh: () => void) => ReactNode;
};

export function AccountRecords({ accounts, children, resetOnRefresh }: Props) {
  const [picked, setPicked] = useState('');
  const account = accounts.find(a => String(a.id) === picked) ?? accounts.find(a => a.holding_count) ?? accounts[0];
  if (!account) return <Text c="dimmed">No active account in this selection.</Text>;
  return <Stack gap="sm">
    {accounts.length > 1 ? <Group>
      <NativeSelect aria-label="Investment account" value={String(account.id)} onChange={e => setPicked(e.currentTarget.value)}
        data={accounts.map(a => ({value:String(a.id), label:a.name + ' · ' + a.currency}))} />
      <Text size="xs" c="dimmed">One account at a time</Text>
    </Group> : <Text size="sm" fw={600}>{account.name} · {account.currency}</Text>}
    <Records resetOnRefresh={resetOnRefresh} key={account.id + account.currency} account={account}>{children}</Records>
  </Stack>;
}

function Records({ account, children, resetOnRefresh }: Pick<Props, 'children' | 'resetOnRefresh'> & {account: Account}) {
  const [records, setRecords] = useState<ListInvestmentRecordsResponse>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = () => { setError(''); if (resetOnRefresh) setRecords(undefined); setRevision(n => n + 1); };
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    holdingClient.listInvestmentRecords({ accountId: BigInt(account.id), currency: account.currency }, { signal })
      .then(data => { if (!signal.aborted) setRecords(data); })
      .catch(cause => { if (!signal.aborted) setError(cause instanceof Error ? cause.message : String(cause)); });
    return () => controller.abort();
  }, [account.id, account.currency, revision]);
  if (error) return <Alert color="red">{error} <Button size="compact-xs" onClick={refresh}>Retry</Button></Alert>;
  if (!records) return <Loader size="sm" />;
  return children(account, records, refresh);
}
