import { MAP_COLORS, salesmanMapColor } from './charts';
import type { Salesman } from '../types';

export function SalesMapLegend({ salesmen }: { salesmen: Salesman[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-xs text-slate-600">
      <span className="font-semibold text-slate-700">● Sales &nbsp; ▼ Outlet</span>
      {salesmen.filter((salesman) => salesman.active).map((salesman) => (
        <span key={salesman.id} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: MAP_COLORS[salesmanMapColor(salesman.id, salesmen)] }} />
          {salesman.name}
        </span>
      ))}
    </div>
  );
}
