/**
 * Unit tests for StorageService (AsyncStorageService implementation).
 *
 * AsyncStorage is mocked with an in-memory map so tests run without a
 * native module environment.
 */

import { storageService, StorageError } from '../../../src/services/StorageService';

// ---------------------------------------------------------------------------
// In-memory AsyncStorage mock
// ---------------------------------------------------------------------------

const store: Record<string, string> = {};

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => store[key] ?? null),
  setItem: jest.fn(async (key: string, value: string) => {
    store[key] = value;
  }),
  removeItem: jest.fn(async (key: string) => {
    delete store[key];
  }),
}));

// Pull the mock so we can control rejection behaviour in error-path tests.
import AsyncStorage from '@react-native-async-storage/async-storage';
const mockGetItem    = AsyncStorage.getItem    as jest.MockedFunction<typeof AsyncStorage.getItem>;
const mockSetItem    = AsyncStorage.setItem    as jest.MockedFunction<typeof AsyncStorage.setItem>;
const mockRemoveItem = AsyncStorage.removeItem as jest.MockedFunction<typeof AsyncStorage.removeItem>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

beforeEach(() => {
  // Reset the in-memory store and restore default mock implementations.
  for (const k of Object.keys(store)) delete store[k];
  mockGetItem.mockImplementation(async (key) => store[key] ?? null);
  mockSetItem.mockImplementation(async (key, value) => { store[key] = value; });
  mockRemoveItem.mockImplementation(async (key) => { delete store[key]; });
});

// ---------------------------------------------------------------------------
// read<T>
// ---------------------------------------------------------------------------

describe('StorageService.read', () => {
  it('returns null when the key does not exist', async () => {
    const result = await storageService.read<string>('@rwit/missing');
    expect(result).toBeNull();
  });

  it('deserialises a previously written string value', async () => {
    store['@rwit/str'] = JSON.stringify('hello');
    const result = await storageService.read<string>('@rwit/str');
    expect(result).toBe('hello');
  });

  it('deserialises a previously written object value', async () => {
    const obj = { id: '1', name: 'Test Plan', cycleRepetitions: 3 };
    store['@rwit/obj'] = JSON.stringify(obj);
    const result = await storageService.read<typeof obj>('@rwit/obj');
    expect(result).toEqual(obj);
  });

  it('deserialises an array value', async () => {
    const arr = [1, 2, 3];
    store['@rwit/arr'] = JSON.stringify(arr);
    const result = await storageService.read<number[]>('@rwit/arr');
    expect(result).toEqual(arr);
  });

  it('throws StorageError when AsyncStorage.getItem rejects', async () => {
    mockGetItem.mockRejectedValueOnce(new Error('disk error'));
    await expect(storageService.read('@rwit/key')).rejects.toBeInstanceOf(StorageError);
  });

  it('throws StorageError with the correct key when read fails', async () => {
    mockGetItem.mockRejectedValueOnce(new Error('disk error'));
    const err = await storageService.read('@rwit/key').catch(e => e);
    expect(err).toBeInstanceOf(StorageError);
    expect((err as StorageError).key).toBe('@rwit/key');
  });

  it('throws StorageError when the stored value is not valid JSON', async () => {
    store['@rwit/corrupt'] = 'not-json{{{';
    await expect(storageService.read('@rwit/corrupt')).rejects.toBeInstanceOf(StorageError);
  });
});

// ---------------------------------------------------------------------------
// write<T>
// ---------------------------------------------------------------------------

describe('StorageService.write', () => {
  it('persists a string value retrievable via read', async () => {
    await storageService.write('@rwit/str', 'world');
    const result = await storageService.read<string>('@rwit/str');
    expect(result).toBe('world');
  });

  it('persists a complex object retrievable via read', async () => {
    const plan = { id: 'abc', name: 'My Plan', steps: [], cycleRepetitions: 1 };
    await storageService.write('@rwit/plan', plan);
    const result = await storageService.read<typeof plan>('@rwit/plan');
    expect(result).toEqual(plan);
  });

  it('overwrites an existing key with a new value', async () => {
    await storageService.write('@rwit/x', 'v1');
    await storageService.write('@rwit/x', 'v2');
    const result = await storageService.read<string>('@rwit/x');
    expect(result).toBe('v2');
  });

  it('persists a boolean false value correctly', async () => {
    await storageService.write('@rwit/flag', false);
    const result = await storageService.read<boolean>('@rwit/flag');
    expect(result).toBe(false);
  });

  it('persists a numeric 0 value correctly', async () => {
    await storageService.write('@rwit/num', 0);
    const result = await storageService.read<number>('@rwit/num');
    expect(result).toBe(0);
  });

  it('persists a null value correctly', async () => {
    await storageService.write('@rwit/nil', null);
    const result = await storageService.read<null>('@rwit/nil');
    expect(result).toBeNull();
  });

  it('throws StorageError when AsyncStorage.setItem rejects', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('quota exceeded'));
    await expect(storageService.write('@rwit/key', 'val')).rejects.toBeInstanceOf(StorageError);
  });

  it('throws StorageError with the correct key when write fails', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('quota exceeded'));
    const err = await storageService.write('@rwit/key', 'val').catch(e => e);
    expect((err as StorageError).key).toBe('@rwit/key');
  });
});

// ---------------------------------------------------------------------------
// remove
// ---------------------------------------------------------------------------

describe('StorageService.remove', () => {
  it('removes an existing key so subsequent reads return null', async () => {
    await storageService.write('@rwit/del', 'value');
    await storageService.remove('@rwit/del');
    const result = await storageService.read<string>('@rwit/del');
    expect(result).toBeNull();
  });

  it('is a no-op when the key does not exist (no error thrown)', async () => {
    await expect(storageService.remove('@rwit/nonexistent')).resolves.toBeUndefined();
  });

  it('throws StorageError when AsyncStorage.removeItem rejects', async () => {
    mockRemoveItem.mockRejectedValueOnce(new Error('io error'));
    await expect(storageService.remove('@rwit/key')).rejects.toBeInstanceOf(StorageError);
  });

  it('throws StorageError with the correct key when remove fails', async () => {
    mockRemoveItem.mockRejectedValueOnce(new Error('io error'));
    const err = await storageService.remove('@rwit/key').catch(e => e);
    expect((err as StorageError).key).toBe('@rwit/key');
  });
});

// ---------------------------------------------------------------------------
// StorageError shape
// ---------------------------------------------------------------------------

describe('StorageError', () => {
  it('carries the cause of the underlying error', async () => {
    const underlying = new Error('native crash');
    mockGetItem.mockRejectedValueOnce(underlying);
    const err = await storageService.read('@rwit/key').catch(e => e) as StorageError;
    expect(err.cause).toBe(underlying);
  });

  it('has name "StorageError"', async () => {
    mockGetItem.mockRejectedValueOnce(new Error('x'));
    const err = await storageService.read('@rwit/key').catch(e => e) as StorageError;
    expect(err.name).toBe('StorageError');
  });
});
