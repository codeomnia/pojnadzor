import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ExportButton } from '@/components/ExportButton';
import { StatusBadge, ActDeadlineBadge } from '@/components/layout';
import { formatDate } from '@/types';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export interface DataRow {
  [key: string]: string | number | null | undefined;
}

interface DataTableProps<T extends DataRow> {
  title: string;
  columns: { key: keyof T; label: string; render?: (val: any, row: T) => React.ReactNode }[];
  data: T[];
  exportFilename?: string;
  emptyMessage?: string;
  rowLink?: (row: T) => string;
  showExport?: boolean;
}

export function DataTable<T extends DataRow>({
  title,
  columns,
  data,
  exportFilename = 'export',
  emptyMessage = 'Нет данных',
  rowLink,
  showExport = true,
}: DataTableProps<T>) {
  if (data.length === 0) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-900 mb-3">{title}</h2>
        <p className="text-sm text-gray-500">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-200 bg-gray-50 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        {showExport && (
          <ExportButton
            data={data}
            filename={exportFilename}
            columns={columns as { key: string; label: string }[]}
          />
        )}
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((col) => (
                <TableHead key={String(col.key)} className="table-header">
                  {col.label}
                </TableHead>
              ))}
              {rowLink && <TableHead className="table-header">Действия</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((row, i) => (
              <TableRow key={i} className="hover:bg-gray-50/50">
                {columns.map((col) => (
                  <TableCell key={String(col.key)} className="table-cell">
                    {col.render ? col.render(col.key in row ? row[col.key] : null, row) : (
                      <span className="text-gray-900">
                        {String(col.key in row ? row[col.key] : null ?? '—')}
                      </span>
                    )}
                  </TableCell>
                ))}
                {rowLink && (
                  <TableCell className="table-cell">
                    <Link to={rowLink(row)} className="text-sm text-red-600 hover:underline">
                      Открыть <ArrowRight className="ml-1 h-3 w-3" />
                    </Link>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export default DataTable;
