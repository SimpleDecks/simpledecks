import { createSimpleDeckServer } from './app.js';
import { parseServerConfig } from './modules/core/config.js';

const config = parseServerConfig(process.env);
const server = createSimpleDeckServer({ config });

server.listen(config.port, config.host, () => {
  process.stdout.write(
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'info',
      event: 'server_started',
      mode: config.appMode,
      host: config.host,
      port: config.port,
      ai_enabled: config.aiEnabled,
    })}\n`,
  );
});
