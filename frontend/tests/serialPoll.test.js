import { afterEach, describe, expect, it, vi } from 'vitest';
import { startSerialPoll } from '../src/utils/serialPoll';

describe('startSerialPoll', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not overlap callbacks and stops scheduling after cleanup', async () => {
    vi.useFakeTimers();
    let resolveFirst;
    const callback = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValue(undefined);

    const stop = startSerialPoll(callback, 2500);
    expect(callback).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(7500);
    expect(callback).toHaveBeenCalledTimes(1);

    resolveFirst();
    await vi.advanceTimersByTimeAsync(2500);
    expect(callback).toHaveBeenCalledTimes(2);

    stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(callback).toHaveBeenCalledTimes(2);
  });
});
