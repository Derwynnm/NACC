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
import { login, logout, getCurrentUser, requireAuth } from './middleware/auth';
import { statusMonitorService } from './services/statusMonitor.service';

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
  socket.on('disconnect', () => {
    console.log(`[WebSocket] Client disconnected: ${socket.id}`);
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
