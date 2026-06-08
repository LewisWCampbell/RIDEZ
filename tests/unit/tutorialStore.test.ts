import { describe, expect, it, beforeEach } from 'vitest';
import { useTutorial } from '@/stores/tutorialStore';

/**
 * Tutorial store tests — verify step navigation, source tracking, and
 * the two close paths (skip vs complete). The store is global Zustand,
 * so every test resets it via skip() first.
 */
describe('tutorialStore', () => {
  beforeEach(() => {
    useTutorial.getState().skip();
  });

  it('starts hidden with no step or source', () => {
    const s = useTutorial.getState();
    expect(s.visible).toBe(false);
    expect(s.stepIndex).toBe(0);
    expect(s.source).toBeNull();
  });

  it('open() flips visible + sets source + resets to step 0', () => {
    useTutorial.getState().open('first-run', 7);
    const s = useTutorial.getState();
    expect(s.visible).toBe(true);
    expect(s.stepIndex).toBe(0);
    expect(s.source).toBe('first-run');
    expect(s.totalSteps).toBe(7);
  });

  it('next() advances stepIndex', () => {
    useTutorial.getState().open('first-run', 7);
    useTutorial.getState().next();
    expect(useTutorial.getState().stepIndex).toBe(1);
    useTutorial.getState().next();
    expect(useTutorial.getState().stepIndex).toBe(2);
  });

  it('next() at the last step calls complete() — visible flips false', () => {
    useTutorial.getState().open('first-run', 3);
    useTutorial.getState().next(); // 0 → 1
    useTutorial.getState().next(); // 1 → 2 (last)
    useTutorial.getState().next(); // 2 → complete
    const s = useTutorial.getState();
    expect(s.visible).toBe(false);
    expect(s.source).toBeNull();
    expect(s.stepIndex).toBe(0);
  });

  it('back() decrements stepIndex but clamps at 0', () => {
    useTutorial.getState().open('first-run', 7);
    useTutorial.getState().next();
    useTutorial.getState().next();
    expect(useTutorial.getState().stepIndex).toBe(2);
    useTutorial.getState().back();
    expect(useTutorial.getState().stepIndex).toBe(1);
    useTutorial.getState().back();
    expect(useTutorial.getState().stepIndex).toBe(0);
    useTutorial.getState().back();
    expect(useTutorial.getState().stepIndex).toBe(0);
  });

  it('skip() closes the tour and clears source', () => {
    useTutorial.getState().open('first-run', 7);
    useTutorial.getState().next();
    useTutorial.getState().skip();
    const s = useTutorial.getState();
    expect(s.visible).toBe(false);
    expect(s.source).toBeNull();
    expect(s.stepIndex).toBe(0);
  });

  it('opening with source=replay sets the replay source', () => {
    useTutorial.getState().open('replay', 7);
    expect(useTutorial.getState().source).toBe('replay');
  });

  it('re-opening while visible resets to step 0 with new source', () => {
    useTutorial.getState().open('first-run', 7);
    useTutorial.getState().next();
    useTutorial.getState().next();
    expect(useTutorial.getState().stepIndex).toBe(2);
    useTutorial.getState().open('replay', 7);
    expect(useTutorial.getState().stepIndex).toBe(0);
    expect(useTutorial.getState().source).toBe('replay');
  });
});
