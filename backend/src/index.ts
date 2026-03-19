/**
 * Express API server entry point.
 *
 * Sets up the HTTP server with:
 *  - CORS middleware (origins from .env CORS_ORIGINS)
 *  - JSON body parsing and request logging
 *  - Public auth routes (login/logout/me) and health check
 *  - Protected API routes behind requireAuth middleware
 *  - Socket.io WebSocket server for real-time status updates
 *  - Status monitor that polls SolarWinds and emits device change events
 */
import express from 'express';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import { config, validateConfig } from './config/env';
import routes from './routes';
import { login, logout, getCurrentUser, requireAuth, validateToken } from './middleware/auth';
import { statusMonitorService } from './services/statusMonitor.service';
import { agentService } from './services/agent.service';
import { giteaService } from './services/gitea.service';

// Validate configuration on startup
validateConfig();

const app = express();

// Middleware — CORS origins loaded from config (see .env CORS_ORIGINS)
app.use(cors({
  origin: config.corsOrigins,
  credentials: true,
}));
app.use(express.json());

// Request logging — timestamp, method, and path for every incoming request
app.use((req, _res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
  next();
});

// Auth routes (public — no requireAuth)
app.post('/api/auth/login', login);
app.post('/api/auth/logout', logout);
app.get('/api/auth/me', getCurrentUser);

// Health check (public) — tests connectivity to NetBox, SolarWinds, and Ansible
app.get('/api/health', async (_req, res) => {
  const { netboxService } = await import('./services/netbox.service');
  const { solarwindsService } = await import('./services/solarwinds.service');
  const { ansibleService } = await import('./services/ansible.service');

  const [netboxOk, solarwindsOk, ansibleOk] = await Promise.all([
    netboxService.testConnection().catch(() => false),
    solarwindsService.testConnection().catch(() => false),
    ansibleService.testConnection().catch(() => false),
  ]);

  const allHealthy = netboxOk && solarwindsOk && ansibleOk;

  res.status(allHealthy ? 200 : 503).json({
    success: allHealthy,
    services: {
      netbox: { status: netboxOk ? 'healthy' : 'unhealthy' },
      solarwinds: { status: solarwindsOk ? 'healthy' : 'unhealthy' },
      ansible: { status: ansibleOk ? 'healthy' : 'unhealthy' },
    },
    timestamp: new Date().toISOString(),
  });
});

// Protected API routes — everything under /api requires a valid auth token
app.use('/api', requireAuth, routes);

// Root endpoint — API info and available endpoints
app.get('/', (_req, res) => {
  res.json({
    name: `${config.app.name} API`,
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      dashboard: '/api/dashboard',
      netbox: '/api/netbox/*',
      solarwinds: '/api/solarwinds/*',
      automation: '/api/automation/*',
    },
  });
});

// Global error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error',
  });
});

// Create HTTP server and attach Socket.io for real-time device status updates
const httpServer = createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: config.corsOrigins,
    credentials: true,
  },
});

io.on('connection', (socket) => {
  console.log(`[WebSocket] Client connected: ${socket.id}`);

  // Relay browser keystrokes to the correct agent's serial port
  socket.on('agent:keypress', ({ agentId, data }: { agentId: string; data: string }) => {
    const session = agentService.getSession(agentId);
    if (!session) return;
    agentNs.to(session.socketId).emit('agent:input', { data });
  });

  socket.on('disconnect', () => {
    console.log(`[WebSocket] Client disconnected: ${socket.id}`);
  });
});

// ── Field Agent namespace (/agent) ────────────────────────────────────────────
// Python nacc-agent.py clients connect here, authenticate via Bearer token in
// the Socket.io handshake auth field, and bridge a serial console session.

const agentNs = io.of('/agent');

// Inject agentNs into Express requests so agent routes can emit to it
app.use((req, _res, next) => {
  (req as any).agentNamespace = agentNs;
  next();
});

// Authenticate agent connections using the same in-memory session tokens
agentNs.use((socket, next) => {
  const token = socket.handshake.auth?.token as string | undefined;
  if (!token || !validateToken(token)) {
    return next(new Error('Unauthorized'));
  }
  next();
});

agentNs.on('connection', (socket) => {
  let agentId: string | undefined;

  socket.on('agent:register', ({ techName, serialPort, baudRate }:
    { techName: string; serialPort: string; baudRate: number }) => {
    agentId = agentService.generateAgentId();
    const session = {
      agentId,
      techName:    techName    || 'Unknown Tech',
      serialPort:  serialPort  || 'unknown',
      baudRate:    baudRate    || 9600,
      socketId:    socket.id,
      connectedAt: new Date(),
      outputLog:   [] as string[],
    };
    agentService.addSession(session);
    // Notify all browser clients that a new session is available
    io.emit('agent:session-new', {
      agentId:     session.agentId,
      techName:    session.techName,
      serialPort:  session.serialPort,
      baudRate:    session.baudRate,
      connectedAt: session.connectedAt.toISOString(),
    });
    console.log(`[Agent] ${session.techName} connected on ${session.serialPort} (${agentId})`);
  });

  socket.on('agent:data', ({ data }: { data: string }) => {
    if (!agentId) return;
    agentService.appendLog(agentId, data);
    // Relay serial output to all browser terminals
    io.emit('agent:output', { agentId, data });
  });

  socket.on('disconnect', async () => {
    if (!agentId) return;
    const session = agentService.removeSession(agentId);
    io.emit('agent:session-end', { agentId });

    // Commit full session log to Gitea for the audit trail
    if (session && session.outputLog.length > 0) {
      const logText = session.outputLog.join('');
      const date    = new Date().toISOString().slice(0, 10);
      const path    = `field-agent-sessions/${date}/${agentId}.log`;
      const message = `Field agent session: ${session.techName} on ${session.serialPort}`;
      await giteaService.commitLog(path, logText, message).catch(err =>
        console.error(`[Agent] Failed to commit session log to Gitea: ${err?.message}`)
      );
    }
    console.log(`[Agent] Session ${agentId} disconnected`);
  });
});

// Start status monitor — polls SolarWinds every 30s and emits WebSocket events on changes
statusMonitorService.start(30000, (event) => {
  io.emit(event.type, event);
  if (event.currentStatus === 'down') {
    io.emit('device:critical', {
      deviceIp: event.deviceIp,
      deviceName: event.deviceName,
      status: event.currentStatus,
      timestamp: new Date().toISOString(),
    });
  }
});

// Start server
httpServer.listen(config.port, () => {
  console.log(`
  ============================================================
    ${config.app.name} API Server
  ============================================================
    Server:    http://localhost:${config.port}
    WebSocket: enabled on same port

    Endpoints:
      GET  /api/health          - Service health check
      GET  /api/dashboard       - Dashboard summary
      GET  /api/netbox/sites    - List sites
      GET  /api/netbox/devices  - List devices
      GET  /api/solarwinds/...  - SolarWinds device data
      POST /api/automation/run  - Trigger playbook
  ============================================================
  `);
});

export { io };
export default app;
