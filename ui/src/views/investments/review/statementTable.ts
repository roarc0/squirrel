import type { InputRow } from './statement.ts';

const aliases = {
  key: ['isin', 'codice isin'],
  value: ['value', 'market value', 'valore', 'controvalore', 'valore di mercato'],
  gain: ['gain', 'gain/loss', 'guadagno', 'plus/minus'],
  date: ['date', 'data'],
  kind: ['type', 'tipo'],
  amount: ['amount', 'importo'],
  currency: ['currency', 'ccy', 'valuta', 'divisa'],
};
type Field = keyof typeof aliases;
export type Mapping = Partial<Record<Field, number>>;
const kinds = new Map([
  ['buy','contribution'], ['purchase','contribution'], ['contribution','contribution'], ['acquisto','contribution'],
  ['sell','withdrawal'], ['sale','withdrawal'], ['withdrawal','withdrawal'], ['vendita','withdrawal'],
  ['dividend','dividend'], ['dividendo','dividend'], ['fee','fee'], ['commissione','fee'],
]);

// Quoted separators and doubled quotes are valid. Reject broken or multiline fields.
function splitRow(line: string, separator: string) {
  if (!separator) return line.trim().split(/\s+/);
  const cells: string[] = [];
  let cell = '', quoted = false, closed = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (line[i+1] === '"') { cell += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (char === separator) {
      cells.push(cell.trim());
      cell = ''; closed = false;
    } else if (char === '"' && !cell.trim() && !closed) quoted = true;
    else if (char === '"' || (closed && char.trim())) return;
    else cell += char;
  }
  if (!quoted) return [...cells, cell.trim()];
}

export function statementTable(text: string, movements: boolean, firstIsHeader?: boolean) {
  const fields: Field[] = movements ? ['key','date','kind','amount','currency'] : ['key','value','gain','currency'];
  const lines = text.length > 100000 ? [] : text.replace(/^\uFEFF/, '').split(/\r\n?|\n/).filter(line => line.trim());
  const first = lines[0] ?? '';
  const separator = ['\t',';',','].find(s => first.includes(s) && (splitRow(first,s)?.length ?? 0) > 1) ?? '';
  const cells = lines.slice(0,502).map(line => splitRow(line, separator));
  const names = cells[0] ?? [];
  const recognized = names.map(name => fields.find(f => aliases[f].includes(name.toLowerCase())));
  const hasHeader = firstIsHeader ?? ((recognized.includes('key') || recognized.filter(Boolean).length > 1) && !names.some(n => /^(cash|[a-z]{2}[a-z0-9]{9}\d)$/i.test(n)));
  const headers = hasHeader ? names : [];
  const columns: Mapping = {};
  if (hasHeader) {
    cells.shift();
    for (const field of fields) {
      const index = recognized.indexOf(field);
      if (index >= 0 && index === recognized.lastIndexOf(field)) columns[field] = index;
    }
  }
  const error = text.length > 100000 ? 'Paste a smaller batch of rows.'
    : cells.length > 500 ? 'Use up to 500 rows at a time.'
    : names.length > 100 ? 'Use up to 100 columns.'
    : lines.length && (!names.length || cells.some(row => !row)) ? 'Check quotes. Each entry must fit on one line.' : '';
  return { headers, columns, fields, movements, cells, error, currencyRequired: hasHeader && recognized.includes('currency') };
}

export function mappingError(table: ReturnType<typeof statementTable>, columns: Mapping) {
  if (table.error || !table.headers.length) return table.error;
  const used = new Set<number>();
  for (const field of table.fields) {
    const index = columns[field];
    if (index === undefined) {
      if (field === 'gain' || (field === 'currency' && !table.currencyRequired)) continue;
      return 'Choose the required columns to preview your statement.';
    }
    if (!Number.isInteger(index) || index < 0 || index >= table.headers.length) return 'Choose a valid column.';
    if (used.has(index)) return 'Use each column only once.';
    used.add(index);
  }
  return '';
}

export function statementRows(table: ReturnType<typeof statementTable>, columns: Mapping, currency: string): InputRow[] {
  const { headers, movements } = table;
  const error = mappingError(table, columns);
  if (error) return [{key:'', value:'', error}];
  const map: Mapping = headers.length ? columns : movements ? {key:0,date:1,kind:2,amount:3} : {key:0,value:1};
  return table.cells.map(cells => {
    if (!cells || cells.length !== (headers.length || (movements ? 4 : 2))) {
      return {key:'', value:cells?.join(' · ') ?? '', error:'Check column count and separator.'};
    }
    const key = cells[map.key!].toUpperCase();
    const value = cells[movements ? map.amount! : map.value!];
    if (map.currency !== undefined && cells[map.currency].toUpperCase() !== currency) {
      return {key, value, error:'Expected ' + currency + '. Check the statement currency.'};
    }
    if (!movements) return {key, value, gain:map.gain === undefined ? undefined : cells[map.gain]};
    const kind = kinds.get(cells[map.kind!].toLowerCase());
    return {key, date:cells[map.date!], kind, value, error:kind ? undefined : 'Use buy, sell, dividend or fee.'};
  });
}
