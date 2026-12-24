import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Group, NativeSelect, Paper, SimpleGrid, Text } from '@mantine/core';
import { mappingError, statementRows, statementTable, type Mapping } from './statementTable';

const labels = { key:'ISIN', value:'Market value', gain:'Gain / loss', date:'Date', kind:'Type', amount:'Amount', currency:'Currency' };
type Layout = { signature:string; key?:string; saved?:Mapping; edited?:Mapping };

export function useStatementImport(text: string, movements: boolean, user: string, accountId: number, currency: string, resetChoices: () => void) {
  const [header, setHeader] = useState<boolean>();
  const [layout, setLayout] = useState<Layout>();
  const table = useMemo(() => statementTable(text, movements, header), [text, movements, header]);
  const {headers, fields} = table;
  const signature = headers.length && !table.error ? JSON.stringify([user,accountId,currency,movements,headers]) : '';
  const current = layout?.signature === signature ? layout : undefined;

  // Persist only column numbers under a fingerprint, never statement contents or raw header labels.
  useEffect(() => {
    if (!signature) { setLayout(undefined); return; }
    let cancelled = false;
    async function restore() {
      const next: Layout = {signature};
      try {
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(signature));
        next.key = 'squirrel.statement.' + btoa(String.fromCharCode(...new Uint8Array(hash)));
        const raw = localStorage.getItem(next.key);
        if (raw) next.saved = JSON.parse(raw);
      } catch { next.key = undefined; }
      if (!cancelled) setLayout(next);
    }
    void restore();
    return () => { cancelled = true; };
  }, [signature]);

  const saved = current?.saved && !mappingError(table,current.saved) ? current.saved : undefined;
  const columns = current?.edited ?? saved ?? table.columns;
  const error = mappingError(table, columns);
  const loading = !!signature && !current;
  const rows = loading || error ? [] : statementRows(table, columns, currency);
  const remember = () => {
    if (!current?.key) return;
    try {
      if (saved && !current.edited) {
        localStorage.removeItem(current.key);
        resetChoices();
        setLayout({ ...current, saved:undefined });
      } else {
        localStorage.setItem(current.key,JSON.stringify(columns));
        setLayout({ ...current, saved:columns, edited:undefined });
      }
    } catch { setLayout({...current, key:undefined}); }
  };
  const controls = text.trim() && <>
    <Checkbox size="xs" label="First row contains headers" checked={!!headers.length}
      onChange={e => { resetChoices(); setHeader(e.currentTarget.checked); }} />
    {signature && <Paper withBorder p="xs">
      <Group justify="space-between" gap={4}>
        <Text fw={600} size="sm">{saved && !current?.edited ? 'Saved columns' : 'Match columns'}</Text>
        {current?.key && <Button variant="subtle" size="compact-xs" disabled={!!error || !rows.length} onClick={remember}>
          {saved && !current.edited ? 'Forget layout' : 'Remember layout'}
        </Button>}
      </Group>
      <SimpleGrid cols={2} spacing="xs" verticalSpacing={4}>
        {fields.map(field => {
          const optional = field === 'gain' || (field === 'currency' && !table.currencyRequired);
          return <NativeSelect key={field} label={labels[field]} size="xs" disabled={loading} style={{minWidth:0}}
            data={[{value:'',label:optional ? 'Skip' : 'Choose column'}, ...headers.map((name,i) => ({value:String(i),label:(i+1)+' · '+name}))]}
            value={columns[field] ?? ''} onChange={e => {
              resetChoices();
              const value = e.currentTarget.value;
              setLayout({...current!, edited:{...columns,[field]:value === '' ? undefined : Number(value)}});
            }} />;
        })}
      </SimpleGrid>
      <Text size="xs" c="dimmed" mt={6}>Only selected columns are used. {movements ? 'Use YYYY-MM-DD dates.' :
        'Use signed gains in ' + currency + ', never percentages.'}</Text>
      {current && !current.key && <Text size="xs" c="orange">This browser cannot remember the layout.</Text>}
    </Paper>}
    {error && <Text size="sm" role="alert" c="red">{error}</Text>}
    {!error && !loading && !rows.length && <Text size="xs" c="orange">Enter at least one data row.</Text>}
  </>;
  return { rows, controls, reset: () => setHeader(undefined) };
}
