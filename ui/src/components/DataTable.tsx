import './dataTable.css';
import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { ActionIcon, Group, Paper, Table, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { IconArrowUp, IconArrowDown } from '@tabler/icons-react';

export type SortDirection = 'asc' | 'desc';

export type DataColumn<T> = {
  key: string;
  label?: ReactNode;
  render: (row: T) => ReactNode;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  width?: string | number;
  minWidth?: string | number;
  maxWidth?: string | number;
  wrap?: boolean;
  pinned?: boolean;
};

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  minWidth = 800,
  toolbar,
  sort,
  direction = 'asc',
  onSort,
  rowStyle,
  rowClassName,
  expandedRow,
  compact,
  stickyHeader,
  stickyHeaderOffset,
}: {
  rows: T[];
  columns: DataColumn<T>[];
  rowKey: (row: T) => string | number;
  minWidth?: number;
  toolbar?: ReactNode;
  sort?: string;
  direction?: SortDirection;
  onSort?: (key: string, direction: SortDirection) => void;
  rowStyle?: (row: T) => CSSProperties | undefined;
  expandedRow?: (row: T) => ReactNode;
  rowClassName?: (row: T) => string | undefined;
  compact?: boolean;
  stickyHeader?: boolean;
  stickyHeaderOffset?: number | string;
}) {
  return (
    <Paper className="data-table-card" radius="md" withBorder style={{ padding: 0 }}>
      {toolbar && <div className="table-toolbar">{toolbar}</div>}
      <Table.ScrollContainer minWidth={minWidth}>
        <Table
          tabularNums
          stickyHeader={stickyHeader}
          stickyHeaderOffset={stickyHeaderOffset}
          verticalSpacing={compact ? 'xs' : 'sm'}
          horizontalSpacing={compact ? 'xs' : 'md'}
          highlightOnHover
          className={`data-table${compact ? ' compact' : ''}`}
        >
          <Table.Thead>
            <Table.Tr>
              {columns.map(column => (
                <Table.Th
                  key={column.key}
                  data-column={column.key}
                  data-pinned={column.pinned || undefined}
                  scope="col"
                  aria-sort={sort === column.key ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}
                  style={{
                    textAlign: column.align ?? 'left',
                    width: column.width ?? (column.key === 'actions' ? '1%' : undefined),
                    minWidth: column.minWidth,
                    maxWidth: column.maxWidth,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {column.sortable && onSort ? (
                    <UnstyledButton
                      style={{ width: '100%', textAlign: 'inherit' }}
                      onClick={() => {
                        if (sort !== column.key) {
                          onSort(column.key, 'asc');
                        } else if (direction === 'asc') {
                          onSort(column.key, 'desc');
                        } else {
                          onSort('', 'asc');
                        }
                      }}
                    >
                      <Group gap={3} justify={column.align === 'center' ? 'center' : column.align === 'right' ? 'flex-end' : 'flex-start'} display="inline-flex" align="center">
                        <Text size="xs" fw={700} c="dimmed" tt="uppercase" style={{ letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
                          {column.label}
                        </Text>
                        {sort === column.key ? (
                          direction === 'asc' ? <IconArrowUp size={12} color="var(--mantine-color-teal-6)" /> : <IconArrowDown size={12} color="var(--mantine-color-teal-6)" />
                        ) : null}
                      </Group>
                    </UnstyledButton>
                  ) : (
                    <Text size="xs" fw={700} c="dimmed" tt="uppercase" style={{ letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
                      {column.label}
                    </Text>
                  )}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map(row => {
              const rStyle = rowStyle?.(row);
              const rClass = rowClassName?.(row);
              const expanded = expandedRow?.(row);
              return (
                <Fragment key={rowKey(row)}>
                  <Table.Tr style={rStyle} className={rClass}>
                    {columns.map((column, colIdx) => (
                      <Table.Td
                        key={column.key}
                        data-column={column.key}
                        data-pinned={column.pinned || undefined}
                        style={{
                          textAlign: column.align ?? 'left',
                          width: column.width ?? (column.key === 'actions' ? '1%' : undefined),
                          minWidth: column.minWidth,
                          maxWidth: column.maxWidth,
                          whiteSpace: column.wrap ? 'normal' : (column.width || column.minWidth || column.key === 'actions' || column.align === 'right' ? 'nowrap' : undefined),
                          ...(column.wrap ? { wordBreak: 'break-word' } : {}),
                          ...(rStyle?.backgroundColor ? { backgroundColor: rStyle.backgroundColor } : {}),
                          ...(colIdx === 0 && rStyle?.borderLeft ? { borderLeft: rStyle.borderLeft } : {}),
                        }}
                      >
                        {column.render(row)}
                      </Table.Td>
                    ))}
                  </Table.Tr>
                  {expanded && <Table.Tr><Table.Td colSpan={columns.length}>{expanded}</Table.Td></Table.Tr>}
                </Fragment>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Paper>
  );
}

export function TableActions({ children }: { children: ReactNode }) {
  return (
    <Group gap={3} justify="end" wrap="nowrap" className="table-actions" style={{ width: 'max-content', minWidth: 'max-content', marginLeft: 'auto' }}>
      {children}
    </Group>
  );
}

export function TableAction({ label, children, color, disabled, href, onClick, variant = 'light' }: {
  label: string;
  children: ReactNode;
  color?: string;
  disabled?: boolean;
  href?: string;
  onClick?: () => void;
  variant?: 'light' | 'subtle';
}) {
  if (href && !disabled) {
    return (
      <Tooltip label={label} events={{ hover: true, focus: true, touch: false }}>
        <ActionIcon component="a" href={href} target="_blank" rel="noreferrer" aria-label={label} size="sm" color={color} variant={variant}>
          {children}
        </ActionIcon>
      </Tooltip>
    );
  }
  return (
    <Tooltip label={label} events={{ hover: true, focus: true, touch: false }}>
      <ActionIcon aria-label={label} size="sm" color={color} variant={variant} disabled={disabled} onClick={onClick}>
        {children}
      </ActionIcon>
    </Tooltip>
  );
}
