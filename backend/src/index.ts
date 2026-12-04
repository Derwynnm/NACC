import express from 'express';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import { config, validateConfig } from './config/env';
import routes from './routes';
import { handleErrors, ApiError, sendError } from './lib/api';
import { login, mockLogin, logout, getCurrentUser, requireAuth, requireWriteOrigin, getSession, sessionToken, isAllowedOrigin } from './middleware/auth';
import { startStatusMonitor } from './services/statusMonitor.service';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    const id = randomUUID();
    res.locals.requestId = id;
    res.set({
      'X-Request-ID': id,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });

  app.use('/api', cors({ origin: config.corsOrigins, credentials: true }), (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', requireWriteOrigin, express.json({ limit: '16kb' }));
  app.get('/api/health', (_req, res) => res.json({ success: true, ...(config.mockGuest ? { mockGuest: true } : {}) }));
  app.post('/api/auth/demo', mockLogin);
  app.post('/api/auth/login', login);
  app.post('/api/auth/logout', logout);
  app.get('/api/auth/me', requireAuth, getCurrentUser);
  app.use('/api', requireAuth, routes);
  app.use('/api', (_req, res) => sendError(res, new ApiError(404, 'NOT_FOUND', 'Endpoint not found')));
  if (process.env.NACC_SERVE_FRONTEND === 'true') {
    app.use(express.static(path.resolve(__dirname, '../../frontend/dist'), { dotfiles: 'deny' }));
  } else {
    app.get('/', (_req, res) => res.json({ name: 'NACC API', version: '2.0.0' }));
  }
  app.use(handleErrors);

  const httpServer = createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: config.corsOrigins, credentials: true },
    maxHttpBufferSize: 8192,
    allowRequest: (req, callback) => callback(null, isAllowedOrigin(req.headers.origin) &&
      req.headers['sec-fetch-site'] !== 'cross-site' && Boolean(getSession(sessionToken(req.headers.cookie)))),
  });
  io.use((socket, next) => {
    const token = sessionToken(socket.request.headers.cookie);
    if (!getSession(token)) return next(new Error('Authentication required'));
    socket.data.sessionToken = token;
    next();
  });
  const authorized = () => [...io.sockets.sockets.values()].filter(socket => {
    if (getSession(socket.data.sessionToken)) return true;
    socket.disconnect(true);
    return false;
  });
  const sweep = setInterval(authorized, 5000);
  sweep.unref();
  const stop = startStatusMonitor(event => {
    for (const socket of authorized()) {
      socket.emit('device:status-change', event);
      if (event.currentStatus === 'critical') socket.emit('device:critical', event);
    }
  });
  httpServer.on('close', () => {
    clearInterval(sweep);
    stop();
  });

  return { app, httpServer, io };
}

if (require.main === module) {
  validateConfig();
  const { httpServer } = createApp();
  httpServer.listen(config.port, config.host, () => {
    console.info(JSON.stringify({ event: 'server_started', port: config.port, mode: config.mock ? 'mock' : 'live' }));
  });
}
