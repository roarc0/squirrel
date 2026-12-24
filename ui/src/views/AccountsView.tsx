import { useState } from 'react';
import { Button } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { updateAccount, deleteAccount, type Account, type ReferenceRate, type TaxRate } from '../api';
import { Empty } from '../components/Empty';
import { useConfirmDelete } from '../components/ConfirmDeleteModal';
import { SectionHeader } from '../components/SectionHeader';
import { ViewShell } from '../components/ViewShell';
import { AccountList } from './accounts/AccountList';
import { AccountModal } from './accounts/AccountModal';

export function AccountsView({ accounts, rates, taxRates, reload, onUpdateCash }: {
  accounts: Account[];
  rates: ReferenceRate[];
  taxRates: TaxRate[];
  reload: () => Promise<void>;
  onUpdateCash: () => void;
}) {
  const [editing, setEditing] = useState<Account | 'new'>();
  const { confirmDelete, modal: confirmDeleteModal } = useConfirmDelete();
  const active = accounts.filter(a => !a.archived).length;
  const remove = (account: Account) => {
    confirmDelete('account', account.name, async () => {
      await deleteAccount(account.id);
      await reload();
    }, 'Its current holdings will also be removed. Saved snapshots stay intact.');
  };
  const toggleArchived = async (account: Account) => {
    try {
      await updateAccount(account.id, { ...account, archived: !account.archived });
      await reload();
    } catch (cause) {
      notifications.show({ color: 'red', title: 'Failed to update account', message: cause instanceof Error ? cause.message : String(cause) });
    }
  };

  return (
    <ViewShell>
      <SectionHeader title="Accounts"
        subtitle={`${active} active · ${accounts.length - active} archived · Net interest includes taxes and fees`}
        actions={<>
          <Button size="xs" onClick={onUpdateCash} disabled={!active}>Update cash</Button>
          <Button size="xs" variant="default" onClick={() => setEditing('new')}>Add account</Button>
        </>} />
      {accounts.length === 0 ? <Empty title="No accounts" text="Add the places where you hold cash." /> :
        <AccountList accounts={accounts} rates={rates} reload={reload} edit={setEditing} remove={remove} toggleArchived={toggleArchived} />}
      {editing && <AccountModal close={() => setEditing(undefined)} account={editing === 'new' ? undefined : editing}
        rates={rates} taxRates={taxRates} saved={async () => { setEditing(undefined); await reload(); }} />}
      {confirmDeleteModal}
    </ViewShell>
  );
}
