import type { PineBar, PineInput, PineRunResult } from '@screener/pine-engine';
import type {
  PineMarket,
  PineSeriesReply,
  PineSeriesRequest,
  PineVisibleRange,
} from './session';

export interface PineToken {
  source: string;
  instanceId: string;
  overlay: boolean;
  shortName?: string;
}

/** The input/meta schema Vela needs before it can mount a script. */
export interface PinePrepared {
  inputs: PineInput[];
  meta: { name: string; shortName?: string; overlay: boolean };
  reactsToViewport: boolean;
}

export interface PineRunState {
  bars: PineBar[];
  inputs: Record<string, string | number | boolean>;
  visibleRange?: PineVisibleRange;
  mode?: string;
}

export type MainToWorker =
  | { kind: 'prepare'; requestId: number; source: string; instanceId: string }
  | {
      kind: 'run';
      sessionId: number;
      runId: number;
      token: PineToken;
      market: PineMarket;
      state: PineRunState;
    }
  | {
      kind: 'resume';
      sessionId: number;
      runId: number;
      series: PineSeriesReply[];
    }
  | { kind: 'stop'; sessionId: number };

export type WorkerToMain =
  | { kind: 'prepared'; requestId: number; prepared: PinePrepared }
  | { kind: 'prepare-error'; requestId: number; message: string }
  | {
      kind: 'needs';
      sessionId: number;
      runId: number;
      needs: PineSeriesRequest[];
      provisional?: PineRunResult;
      durationMs: number;
    }
  | {
      kind: 'result';
      sessionId: number;
      runId: number;
      result: PineRunResult;
      durationMs: number;
    }
  | {
      kind: 'error';
      sessionId: number;
      runId: number;
      message: string;
      durationMs: number;
    };

export type WorkerReply = Extract<
  WorkerToMain,
  { kind: 'needs' } | { kind: 'result' } | { kind: 'error' }
>;
