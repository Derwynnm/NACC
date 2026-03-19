/**
 * Field Agent session store.
 *
 * Tracks active nacc-agent.py connections (laptop-side serial bridging sessions).
 * Each session maps one Socket.io connection (in the /agent namespace) to a serial
 * port on a field tech's laptop, and buffers all console output for Gitea logging
 * on disconnect.
 *
 * Lives in memory only — sessions are transient by nature. Gitea receives the
 * complete session log when the agent disconnects.
 */

export interface AgentSession {
  agentId:     string;
  techName:    string;
  serialPort:  string;
  baudRate:    number;
  socketId:    string;   // Socket.io socket ID — used to route push commands back to agent
  connectedAt: Date;
  outputLog:   string[]; // Accumulated serial output chunks for Gitea commit on disconnect
}

class AgentService {
  private sessions = new Map<string, AgentSession>();

  addSession(session: AgentSession): void {
    this.sessions.set(session.agentId, session);
  }

  removeSession(agentId: string): AgentSession | undefined {
    const session = this.sessions.get(agentId);
    this.sessions.delete(agentId);
    return session;
  }

  getSession(agentId: string): AgentSession | undefined {
    return this.sessions.get(agentId);
  }

  getSessionBySocketId(socketId: string): AgentSession | undefined {
    for (const session of this.sessions.values()) {
      if (session.socketId === socketId) return session;
    }
    return undefined;
  }

  getAllSessions(): AgentSession[] {
    return [...this.sessions.values()];
  }

  appendLog(agentId: string, data: string): void {
    const session = this.sessions.get(agentId);
    if (session) session.outputLog.push(data);
  }

  getFullLog(agentId: string): string {
    return this.sessions.get(agentId)?.outputLog.join('') ?? '';
  }

  generateAgentId(): string {
    return `agent-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }
}

export const agentService = new AgentService();
