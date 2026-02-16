import { ReactNode } from 'react';

interface TwoPanelProps {
  left: ReactNode;
  right: ReactNode;
}

export default function TwoPanel({ left, right }: TwoPanelProps) {
  return (
    <div className="flex flex-1 overflow-hidden">
      {/* Left Panel - Navigation */}
      <aside className="w-80 bg-white border-r border-slate-200 flex flex-col overflow-hidden">
        {left}
      </aside>

      {/* Right Panel - Details */}
      <main className="flex-1 overflow-y-auto bg-slate-50">
        {right}
      </main>
    </div>
  );
}
