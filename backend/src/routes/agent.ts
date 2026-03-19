/**
 * Field Agent REST routes.
 *
 * All routes require authentication (enforced by the parent router in routes/index.ts).
 * WebSocket events live in index.ts under the /agent Socket.io namespace.
 *
 * GET  /api/agent/sessions              — list active agent sessions
 * POST /api/agent/sessions/:id/push     — push config lines through a session's serial port
 * GET  /api/agent/sessions/:id/log      — replay the buffered console output for a session
 */
import { Router, Request, Response } from 'express';
import { agentService } from '../services/agent.service';

const router = Router();

/**
 * GET /api/agent/sessions
 * List all currently connected agent sessions (non-sensitive fields only).
 */
router.get('/sessions', (_req: Request, res: Response) => {
  const sessions = agentService.getAllSessions().map(s => ({
    agentId:     s.agentId,
    techName:    s.techName,
    serialPort:  s.serialPort,
    baudRate:    s.baudRate,
    connectedAt: s.connectedAt.toISOString(),
  }));
  res.json({ success: true, data: sessions });
});

/**
 * GET /api/agent/sessions/:id/log
 * Return the full buffered console output accumulated so far for this session.
 */
router.get('/sessions/:id/log', (req: Request, res: Response) => {
  const session = agentService.getSession(req.params.id);
  if (!session) {
    res.status(404).json({ success: false, error: 'Session not found' });
    return;
  }
  res.json({ success: true, data: { log: agentService.getFullLog(req.params.id) } });
});

/**
 * POST /api/agent/sessions/:id/push
 * Push an ordered list of IOS config lines through the agent's serial connection.
 * Body: { lines: string[], delayMs?: number }
 *
 * Lines are forwarded one at a time over Socket.io to the Python agent, which
 * writes each line to the serial port and waits delayMs before the next.
 * The /agent namespace socket instance is accessed via the app-level export.
 */
router.post('/sessions/:id/push', (req: Request, res: Response) => {
  const session = agentService.getSession(req.params.id);
  if (!session) {
    res.status(404).json({ success: false, error: 'Session not found' });
    return;
  }

  const { lines, delayMs = 200 } = req.body as { lines: string[]; delayMs?: number };
  if (!Array.isArray(lines) || lines.length === 0) {
    res.status(400).json({ success: false, error: 'lines must be a non-empty array' });
    return;
  }

  // Attach the agentNamespace emitter at request time (set by index.ts)
  const agentNs = (req as any).agentNamespace;
  if (!agentNs) {
    res.status(503).json({ success: false, error: 'Agent namespace not available' });
    return;
  }

  // Fire-and-forget push — lines are emitted asynchronously so the HTTP response
  // returns immediately while the agent processes them at the configured delay.
  (async () => {
    for (const line of lines) {
      agentNs.to(session.socketId).emit('agent:push-line', { line, delayMs });
      await new Promise(resolve => setTimeout(resolve, delayMs + 50)); // slight extra buffer
    }
    agentNs.to(session.socketId).emit('agent:push-done', {});
  })();

  res.json({ success: true, data: { lineCount: lines.length, agentId: session.agentId } });
});

export default router;
