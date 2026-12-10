import { compilePine } from '@screener/pine-engine';

export interface PineValidation {
  ok: boolean;
  error: string | null;
}

/** Compile a library source with the same engine the chart and scanner run. */
export function validatePineSource(source: string): PineValidation {
  if (!source.trim()) return { ok: false, error: 'The script is empty' };
  const program = compilePine({ source, id: 'library-validate' });
  if (program.ok) return { ok: true, error: null };
  return { ok: false, error: program.error ?? 'The script could not be compiled' };
}
