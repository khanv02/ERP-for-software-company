import { monitorEventLoopDelay, type IntervalHistogram } from 'node:perf_hooks';
import {
  type BeforeApplicationShutdown,
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { logInfo } from './logger.js';

export type LifecycleState = 'starting' | 'ready' | 'draining';

@Injectable()
export class LifecycleService
  implements OnApplicationBootstrap, BeforeApplicationShutdown, OnModuleDestroy
{
  private state: LifecycleState = 'starting';
  private readonly startedAtMs = Date.now();
  private loopHistogram: IntervalHistogram | null = null;

  onApplicationBootstrap(): void {
    this.state = 'ready';
    if (!this.loopHistogram) {
      this.loopHistogram = monitorEventLoopDelay({ resolution: 20 });
      this.loopHistogram.enable();
    }
    logInfo('lifecycle.ready');
  }

  beforeApplicationShutdown(signal?: string): void {
    if (this.state !== 'draining') {
      this.state = 'draining';
      logInfo('lifecycle.draining', { signal: signal ?? 'unknown' });
    }
  }

  onModuleDestroy(): void {
    if (this.loopHistogram) {
      this.loopHistogram.disable();
      this.loopHistogram = null;
    }
  }

  isDraining(): boolean {
    return this.state === 'draining';
  }

  getState(): LifecycleState {
    return this.state;
  }

  getUptimeSec(): number {
    return Math.max(0, Math.floor((Date.now() - this.startedAtMs) / 1000));
  }

  getEventLoopLagMs(): number {
    if (!this.loopHistogram) return 0;
    const meanMs = this.loopHistogram.mean / 1_000_000;
    return Number.isFinite(meanMs) ? Math.round(meanMs * 100) / 100 : 0;
  }
}
