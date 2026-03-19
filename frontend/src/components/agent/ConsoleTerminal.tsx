/**
 * ConsoleTerminal — xterm.js browser terminal wired to a Field Agent session.
 *
 * Renders an interactive terminal that displays serial console output in real-time
 * and relays keyboard input back to the switch via the NACC WebSocket pipe.
 *
 * Props:
 *   agentId — the session to display; must match an active AgentSession on the backend
 */
import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { io } from 'socket.io-client';
import '@xterm/xterm/css/xterm.css';

interface ConsoleTerminalProps {
  agentId: string;
}

export default function ConsoleTerminal({ agentId }: ConsoleTerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef      = useRef<Terminal | null>(null);
  const fitRef       = useRef<FitAddon | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // Create terminal — dark theme to match NACC UI palette
    const term = new Terminal({
      theme: {
        background:    '#0f172a',
        foreground:    '#e2e8f0',
        cursor:        '#7dd3fc',
        cursorAccent:  '#0f172a',
        black:         '#1e293b',
        brightBlack:   '#475569',
        red:           '#f87171',
        brightRed:     '#fca5a5',
        green:         '#4ade80',
        brightGreen:   '#86efac',
        yellow:        '#facc15',
        brightYellow:  '#fde047',
        blue:          '#60a5fa',
        brightBlue:    '#93c5fd',
        magenta:       '#c084fc',
        brightMagenta: '#d8b4fe',
        cyan:          '#22d3ee',
        brightCyan:    '#67e8f9',
        white:         '#cbd5e1',
        brightWhite:   '#f1f5f9',
      },
      fontFamily: '"JetBrains Mono", "Cascadia Code", "Fira Code", monospace',
      fontSize:   13,
      lineHeight: 1.2,
      cursorBlink: true,
      scrollback:  5000,
      allowProposedApi: true,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    termRef.current = term;
    fitRef.current  = fitAddon;

    // Welcome banner
    term.writeln('\x1b[36m╔══════════════════════════════════════════════════════════╗\x1b[0m');
    term.writeln('\x1b[36m║           NACC Field Agent — Console Bridge              ║\x1b[0m');
    term.writeln('\x1b[36m╚══════════════════════════════════════════════════════════╝\x1b[0m');
    term.writeln('');

    // Reuse the existing socket.io-client connection (singleton — same URL/path)
    const socket = io('/', { path: '/socket.io' });

    // Relay incoming serial output to the terminal
    const handleOutput = ({ agentId: id, data }: { agentId: string; data: string }) => {
      if (id === agentId) {
        term.write(data);
      }
    };
    socket.on('agent:output', handleOutput);

    // Send keyboard input through the WebSocket pipe to the agent
    term.onData((data) => {
      socket.emit('agent:keypress', { agentId, data });
    });

    // Resize terminal when its container changes size
    const resizeObserver = new ResizeObserver(() => {
      try { fitAddon.fit(); } catch { /* ignore during unmount */ }
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      socket.off('agent:output', handleOutput);
      term.dispose();
    };
  }, [agentId]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full rounded-lg overflow-hidden"
      style={{ background: '#0f172a', minHeight: 0 }}
    />
  );
}
