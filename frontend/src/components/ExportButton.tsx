import * as XLSX from 'xlsx';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatIsoDateValue } from '@/lib/format';

interface ExportButtonProps {
  data: any[];
  filename: string;
  columns?: {
    key: string;
    label: string;
    exportValue?: (row: any) => string | number | null | undefined;
  }[];
  disabled?: boolean;
}

export function ExportButton({
  data,
  filename,
  columns,
  disabled = false,
}: ExportButtonProps) {
  const handleExport = () => {
    if (!data || data.length === 0) return;

    const wsData: any[][] = [];

    // Заголовки
    const headers = columns
      ? columns.map((c) => c.label)
      : Object.keys(data[0]);
    wsData.push(headers);

    // Данные
    data.forEach((row) => {
      const rowData: any[] = (columns || Object.keys(row)).map((col) => {
        const key = typeof col === 'string' ? col : col.key;
        let val =
          typeof col !== 'string' && typeof col.exportValue === 'function'
            ? col.exportValue(row)
            : row[key];
        if (val === null || val === undefined) val = '';
        if (typeof val === 'string') val = formatIsoDateValue(val) ?? val;
        if (typeof val === 'object') val = JSON.stringify(val);
        return val;
      });
      wsData.push(rowData);
    });

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Экспорт');

    const now = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `${filename}_${now}.xlsx`);
  };

  return (
    <Button
      onClick={handleExport}
      disabled={disabled}
      variant="secondary"
      size="sm"
    >
      <Download className="h-4 w-4 mr-2" /> Экспорт в Excel
    </Button>
  );
}
