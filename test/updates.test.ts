import { describe, expect, it } from 'vitest';
import { applyStatus, updateAction } from '../src/lib/updates';

const idle = { state: 'idle', available: false } as const;
const available = { state: 'idle', available: true } as const;

describe('updateAction', () => {
  it('keeps the check action available in browser builds', () => {
    expect(updateAction(idle)).toEqual({
      label: 'Check now',
      run: 'check',
      description: 'Updates are available in the desktop build.',
    });
  });

  it('reports a check in progress', () => {
    expect(updateAction({ state: 'checking', available: true })).toEqual({
      label: 'Check now',
      run: 'check',
      description: 'Checking for updates…',
    });
  });

  it('reports a download with its percent', () => {
    expect(
      updateAction({ state: 'downloading', available: true, percent: 42.4 }),
    ).toMatchObject({
      label: 'Check now',
      run: 'check',
      description: 'Downloading 42%',
    });
  });

  it('reports an available update without a percent', () => {
    const action = updateAction({ state: 'available', available: true, version: '0.4.6' });
    expect(action.label).toBe('Check now');
    expect(action.run).toBe('check');
    expect(action.description).toBe('Downloading the update…');
  });

  it('installs a downloaded update', () => {
    expect(updateAction({ state: 'downloaded', available: true })).toMatchObject({
      label: 'Install and restart',
      run: 'install',
    });
  });

  it('offers a retry after an error and shows the message', () => {
    expect(
      updateAction({ state: 'error', available: true, message: 'offline' }),
    ).toMatchObject({
      label: 'Check now',
      run: 'check',
      description: 'offline',
    });
  });

  it('checks from idle', () => {
    expect(updateAction(available)).toMatchObject({ label: 'Check now', run: 'check' });
  });
});

describe('applyStatus', () => {
  const downloaded = { state: 'downloaded', available: true, version: '0.4.5' } as const;

  it('keeps a downloaded update through same-version background states', () => {
    expect(applyStatus(downloaded, { state: 'checking', available: true, version: '0.4.5' })).toBe(
      downloaded,
    );
    expect(applyStatus(downloaded, { state: 'idle', available: true })).toBe(downloaded);
    expect(
      applyStatus(downloaded, { state: 'available', available: true, version: '0.4.5' }),
    ).toBe(downloaded);
    expect(
      applyStatus(downloaded, {
        state: 'downloading',
        available: true,
        version: '0.4.5',
        percent: 90,
      }),
    ).toBe(downloaded);
  });

  it('accepts another version or an error', () => {
    const other = { state: 'available', available: true, version: '0.4.6' } as const;
    expect(applyStatus(downloaded, other)).toBe(other);

    const error = { state: 'error', available: true, message: 'offline' } as const;
    expect(applyStatus(downloaded, error)).toBe(error);
  });

  it('passes through when nothing was downloaded', () => {
    const next = { state: 'error', available: true, message: 'offline' } as const;
    expect(applyStatus(idle, next)).toBe(next);
  });
});
