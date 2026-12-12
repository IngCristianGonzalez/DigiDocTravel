import { Controller, Get } from '@nestjs/common';

// Healthcheck para Render (healthCheckPath: /api/health). Sin acceso a DB:
// basta con que el proceso HTTP esté arriba.
@Controller()
export class HealthController {
  @Get('health')
  health() {
    return { status: 'ok' };
  }
}
