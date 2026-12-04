import { useState, type ReactNode } from 'react';
import { PanelLeft } from 'lucide-react';

export default function TwoPanel({ left, right }: { left: ReactNode; right: ReactNode }) {
  const [showInventory, setShowInventory] = useState(false);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex justify-end border-b border-slate-200 bg-white px-4 py-2 md:hidden">
        <button aria-controls="nacc-inventory" aria-expanded={showInventory} onClick={() => setShowInventory(!showInventory)}
          className="flex items-center gap-2 rounded px-2 py-1 text-sm font-medium text-slate-700">
          <PanelLeft size={16} /> {showInventory ? 'Close inventory' : 'Inventory'}
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <aside id="nacc-inventory"
          className={`absolute inset-y-0 left-0 z-10 w-64 overflow-hidden border-r border-slate-200 bg-white shadow-lg md:static md:block md:shrink-0 md:shadow-none lg:w-72 ${showInventory ? 'block' : 'hidden'}`}>
          <div className="h-full" onClick={event => {
            if ((event.target as Element).closest('button[data-device]')) setShowInventory(false);
          }}>{left}</div>
        </aside>
        <main className="min-w-0 flex-1 overflow-y-auto bg-slate-50">{right}</main>
      </div>
    </div>
  );
}
