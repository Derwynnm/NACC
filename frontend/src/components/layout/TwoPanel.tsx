import { ReactNode } from 'react';

interface TwoPanelProps {
  left: ReactNode;
  right: ReactNode;
}

export default function TwoPanel({ left, right }: TwoPanelProps) {
  return (
    <div className="flex flex-1 overflow-hidden">
      {/* Left Panel — dark navy Meraki-style nav */}
      <aside className="w-72 flex-shrink-0 flex flex-col overflow-hidden"
        style={{ background: '#0f172a', borderRight: '1px solid rgba(51,65,85,0.5)' }}>
        {left}
      </aside>

      {/* Right Panel — light content area */}
      <main className="flex-1 overflow-y-auto bg-slate-50 light-scroll">
        {right}
      </main>
    </div>
  );
}
