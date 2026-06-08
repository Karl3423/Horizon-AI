import { loadConfig } from '@horizon/shared-config';
import { createApp } from './app.js';
import { createContainer } from './container.js';
import { createWebsocketGateway } from './ws/gateway.js';
import { createServer } from 'node:http';

async function main(): Promise<void> {
  const config = loadConfig();
  const container = await createContainer(config);
  const app = await createApp(container);
  const httpServer = createServer(app);
  createWebsocketGateway(httpServer, container);

  httpServer.listen(config.PORT_API, () => {
    container.logger.info({ port: config.PORT_API }, 'Horizon API listening');
  });

  const shutdown = async (signal: string) => {
    container.logger.info({ signal }, 'Graceful shutdown initiated');
    httpServer.close();
    await container.shutdown();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Fatal startup error:', err);
  process.exit(1);
});
