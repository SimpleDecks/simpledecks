export class MetricsRegistry {
  private readonly httpRequests = new Map<string, number>();
  private readonly httpDurationsMs: number[] = [];
  private aiRequestsTotal = 0;
  private validationErrorsTotal = 0;

  public recordHttpRequest(method: string, route: string, status: number, durationMs: number): void {
    const key = `${method.toUpperCase()}|${route}|${status}`;
    this.httpRequests.set(key, (this.httpRequests.get(key) ?? 0) + 1);
    this.httpDurationsMs.push(durationMs);
    if (this.httpDurationsMs.length > 1000) {
      this.httpDurationsMs.shift();
    }
  }

  public recordAiRequest(): void {
    this.aiRequestsTotal += 1;
  }

  public recordValidationError(): void {
    this.validationErrorsTotal += 1;
  }

  public formatPrometheus(): string {
    const lines: string[] = [
      '# HELP simpledeck_http_requests_total Total de requisicoes HTTP por rota e status.',
      '# TYPE simpledeck_http_requests_total counter',
    ];

    for (const [key, count] of this.httpRequests.entries()) {
      const [method, route, status] = key.split('|');
      lines.push(
        `simpledeck_http_requests_total{method="${method}",route="${route}",status="${status}"} ${count}`,
      );
    }

    const sorted = [...this.httpDurationsMs].sort((a, b) => a - b);
    const p50 = sorted.length > 0 ? (sorted[Math.floor(sorted.length * 0.5)] ?? 0) : 0;
    const p95 = sorted.length > 0 ? (sorted[Math.floor(sorted.length * 0.95)] ?? 0) : 0;

    lines.push(
      '# HELP simpledeck_http_duration_ms_p50 Latencia p50 recente em ms.',
      '# TYPE simpledeck_http_duration_ms_p50 gauge',
      `simpledeck_http_duration_ms_p50 ${p50}`,
      '# HELP simpledeck_http_duration_ms_p95 Latencia p95 recente em ms.',
      '# TYPE simpledeck_http_duration_ms_p95 gauge',
      `simpledeck_http_duration_ms_p95 ${p95}`,
      '# HELP simpledeck_ai_requests_total Total de requisicoes ao AI Gateway.',
      '# TYPE simpledeck_ai_requests_total counter',
      `simpledeck_ai_requests_total ${this.aiRequestsTotal}`,
      '# HELP simpledeck_validation_errors_total Total de erros de validacao de entrada.',
      '# TYPE simpledeck_validation_errors_total counter',
      `simpledeck_validation_errors_total ${this.validationErrorsTotal}`,
    );

    return `${lines.join('\n')}\n`;
  }
}
