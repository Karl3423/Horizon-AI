import type { Server as HttpServer } from 'node:http';
import { Server as IoServer, type Socket } from 'socket.io';
import type { TaskId } from '@horizon/shared-utils';
import type { Container } from '../container.js';

interface AuthData {
  readonly userId: string;
  readonly role: string;
  readonly sid: string;
}

/**
 * Socket.io gateway that:
 *  1. Authenticates clients with their JWT access token.
 *  2. Lets a client subscribe to a Task → bridges Redis Streams (log)
 *     and Pub/Sub (events) into client emissions.
 */
export function createWebsocketGateway(http: HttpServer, c: Container): IoServer {
  const io = new IoServer(http, {
    cors: { origin: [c.config.APP_URL, /^http:\/\/localhost:\d+$/], credentials: true },
    transports: ['websocket'],
    pingInterval: 25_000,
    pingTimeout: 60_000,
  });

  io.use(async (socket, next) => {
    try {
      const token = (socket.handshake.auth as { token?: string })?.token;
      if (!token) return next(new Error('missing token'));
      const claims = await c.tokens.verifyAccess(token);
      const auth: AuthData = { userId: claims.sub, role: claims.role, sid: claims.sid };
      (socket.data as { auth: AuthData }).auth = auth;
      next();
    } catch (e) {
      next(e as Error);
    }
  });

  io.on('connection', (socket) => onConnection(socket, c));
  return io;
}

function onConnection(socket: Socket, c: Container): void {
  const auth = (socket.data as { auth: AuthData }).auth;
  const logger = c.logger.child({ userId: auth.userId, socketId: socket.id });
  logger.debug('socket connected');

  const cancelControllers = new Map<TaskId, AbortController>();

  socket.on('task:subscribe', async (payload: { taskId: TaskId }) => {
    if (typeof payload?.taskId !== 'string') return;
    const result = await c.useCases.getTask.execute({
      actor: { userId: auth.userId, role: auth.role as 'user' | 'admin' | 'system' },
      taskId: payload.taskId,
    });
    if (!result.ok) {
      socket.emit('task:error', { taskId: payload.taskId, message: result.error.message });
      return;
    }
    socket.join(`task:${payload.taskId}`);
    socket.emit('task:update', {
      type: 'task:update',
      taskId: payload.taskId,
      status: result.value.status,
      at: new Date().toISOString(),
    });

    if (cancelControllers.has(payload.taskId)) return;
    const ctrl = new AbortController();
    cancelControllers.set(payload.taskId, ctrl);
    void (async () => {
      try {
        for await (const entry of c.logStream.tail(payload.taskId, { signal: ctrl.signal })) {
          socket.emit('task:log', {
            type: 'task:log',
            taskId: payload.taskId,
            stepId: entry.log.stepId,
            stream: entry.log.stream,
            chunk: entry.log.chunk,
            at: entry.log.at,
          });
        }
      } catch (e) {
        logger.warn({ err: String(e), taskId: payload.taskId }, 'log tail ended');
      }
    })();
  });

  socket.on('task:unsubscribe', (payload: { taskId: TaskId }) => {
    const ctrl = cancelControllers.get(payload.taskId);
    if (ctrl) {
      ctrl.abort();
      cancelControllers.delete(payload.taskId);
    }
    socket.leave(`task:${payload.taskId}`);
  });

  const unsubscribeEvents = c.eventBus.subscribe<{ taskId: TaskId; to?: string }>(
    'task.status_changed',
    (ev) => {
      const taskId = (ev.payload as { taskId: TaskId }).taskId;
      const room = `task:${taskId}`;
      const status = (ev.payload as { to?: string }).to ?? 'unknown';
      // NOTE: `socket.to(room)` would exclude THIS socket — but every
      // subscriber registers its own callback per-connection, so for a
      // single-user task room the only receiver is excluded and nobody gets
      // the event. We must broadcast via the namespace.
      socket.nsp.to(room).emit('task:update', {
        type: 'task:update',
        taskId,
        status,
        at: new Date(ev.occurredAt as unknown as string).toISOString(),
      });
    },
  );

  socket.on('disconnect', () => {
    for (const ctrl of cancelControllers.values()) ctrl.abort();
    cancelControllers.clear();
    unsubscribeEvents();
    logger.debug('socket disconnected');
  });
}
