import {
  validateIntervalStep,
  validatePlanName,
} from '../../../src/utils/validation';

// ─── validateIntervalStep ────────────────────────────────────────────────────

describe('validateIntervalStep', () => {
  // Happy path
  it('accepts a fully valid step', () => {
    const result = validateIntervalStep('Run', 120, 3);
    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('accepts boundary label length of 1', () => {
    expect(validateIntervalStep('A', 60, 1).valid).toBe(true);
  });

  it('accepts boundary label length of 30', () => {
    expect(validateIntervalStep('A'.repeat(30), 60, 1).valid).toBe(true);
  });

  it('accepts minimum duration of 1 second', () => {
    expect(validateIntervalStep('Run', 1, 1).valid).toBe(true);
  });

  it('accepts maximum duration of 5999 seconds', () => {
    expect(validateIntervalStep('Run', 5999, 1).valid).toBe(true);
  });

  it('accepts minimum stepRepetitions of 1', () => {
    expect(validateIntervalStep('Run', 60, 1).valid).toBe(true);
  });

  it('accepts maximum stepRepetitions of 99', () => {
    expect(validateIntervalStep('Run', 60, 99).valid).toBe(true);
  });

  // Label failures
  it('rejects an empty label', () => {
    const result = validateIntervalStep('', 60, 1);
    expect(result.valid).toBe(false);
    expect(result.error).toBeDefined();
  });

  it('rejects a label longer than 30 characters', () => {
    const result = validateIntervalStep('A'.repeat(31), 60, 1);
    expect(result.valid).toBe(false);
  });

  // Duration failures
  it('rejects durationSeconds of 0', () => {
    const result = validateIntervalStep('Run', 0, 1);
    expect(result.valid).toBe(false);
  });

  it('rejects negative durationSeconds', () => {
    const result = validateIntervalStep('Run', -1, 1);
    expect(result.valid).toBe(false);
  });

  it('rejects durationSeconds above 5999', () => {
    const result = validateIntervalStep('Run', 6000, 1);
    expect(result.valid).toBe(false);
  });

  it('rejects a fractional durationSeconds', () => {
    const result = validateIntervalStep('Run', 60.5, 1);
    expect(result.valid).toBe(false);
  });

  // Step repetition failures
  it('rejects stepRepetitions of 0', () => {
    const result = validateIntervalStep('Run', 60, 0);
    expect(result.valid).toBe(false);
  });

  it('rejects stepRepetitions above 99', () => {
    const result = validateIntervalStep('Run', 60, 100);
    expect(result.valid).toBe(false);
  });

  it('rejects a fractional stepRepetitions', () => {
    const result = validateIntervalStep('Run', 60, 1.5);
    expect(result.valid).toBe(false);
  });
});

// ─── validatePlanName ────────────────────────────────────────────────────────

describe('validatePlanName', () => {
  // Happy path
  it('accepts a unique name with no existing plans', () => {
    const result = validatePlanName('Morning Run', []);
    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('accepts a unique name when other plans exist', () => {
    const result = validatePlanName('Morning Run', ['Evening Walk', 'Interval Sprint']);
    expect(result.valid).toBe(true);
  });

  it('accepts a name of exactly 1 character', () => {
    expect(validatePlanName('A', []).valid).toBe(true);
  });

  it('accepts a name of exactly 50 characters', () => {
    expect(validatePlanName('A'.repeat(50), []).valid).toBe(true);
  });

  // Length failures
  it('rejects an empty name', () => {
    const result = validatePlanName('', []);
    expect(result.valid).toBe(false);
    expect(result.error).toBeDefined();
  });

  it('rejects a name longer than 50 characters', () => {
    const result = validatePlanName('A'.repeat(51), []);
    expect(result.valid).toBe(false);
  });

  // Uniqueness failures
  it('rejects a duplicate name (exact match)', () => {
    const result = validatePlanName('Morning Run', ['Morning Run']);
    expect(result.valid).toBe(false);
    expect(result.error).toBeDefined();
  });

  it('treats names as case-sensitive (different case is accepted)', () => {
    const result = validatePlanName('morning run', ['Morning Run']);
    expect(result.valid).toBe(true);
  });

  it('rejects a name that matches one entry in a longer list', () => {
    const result = validatePlanName('Plan B', ['Plan A', 'Plan B', 'Plan C']);
    expect(result.valid).toBe(false);
  });
});
