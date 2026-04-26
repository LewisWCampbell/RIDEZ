import { describe, expect, it, vi } from 'vitest';
import { createObservable } from '@/lib/observable';

describe('createObservable', () => {
  it('emits values to subscribers', () => {
    const obs = createObservable<number>();
    const cb = vi.fn();
    obs.subscribe(cb);
    obs.emit(1);
    obs.emit(2);
    expect(cb).toHaveBeenCalledTimes(2);
    expect(cb).toHaveBeenNthCalledWith(1, 1);
    expect(cb).toHaveBeenNthCalledWith(2, 2);
  });

  it('returns an unsubscribe function', () => {
    const obs = createObservable<number>();
    const cb = vi.fn();
    const off = obs.subscribe(cb);
    obs.emit(1);
    off();
    obs.emit(2);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('exposes the latest value', () => {
    const obs = createObservable<number>();
    expect(obs.last()).toBeUndefined();
    obs.emit(7);
    expect(obs.last()).toBe(7);
  });
});
