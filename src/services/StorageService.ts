import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Typed error thrown when a StorageService operation fails.
 */
export class StorageError extends Error {
  /** The storage key involved in the failed operation. */
  readonly key: string;
  /** The underlying error from AsyncStorage, if available. */
  readonly cause?: unknown;

  constructor(message: string, key: string, cause?: unknown) {
    super(message);
    this.name = 'StorageError';
    this.key = key;
    this.cause = cause;
  }
}

/**
 * Thin wrapper around AsyncStorage that provides typed, JSON-serialised
 * read/write/remove operations with structured error propagation.
 *
 * All Zustand stores consume this through the `persist` middleware rather
 * than calling AsyncStorage directly.
 */
export interface StorageService {
  /**
   * Reads and deserialises the value stored under `key`.
   * Returns `null` when the key does not exist.
   * @throws {StorageError} if the read or JSON parse fails.
   */
  read<T>(key: string): Promise<T | null>;

  /**
   * Serialises `value` to JSON and writes it under `key`.
   * @throws {StorageError} if the serialisation or write fails.
   */
  write<T>(key: string, value: T): Promise<void>;

  /**
   * Removes the entry stored under `key`.
   * A no-op when the key does not exist.
   * @throws {StorageError} if the remove operation fails.
   */
  remove(key: string): Promise<void>;
}

/**
 * Default implementation of StorageService backed by AsyncStorage.
 *
 * @example
 * ```ts
 * import { storageService } from './StorageService';
 *
 * await storageService.write('@rwit/plans', myPlans);
 * const plans = await storageService.read<WorkoutPlan[]>('@rwit/plans');
 * await storageService.remove('@rwit/plans');
 * ```
 */
class AsyncStorageService implements StorageService {
  async read<T>(key: string): Promise<T | null> {
    let raw: string | null;
    try {
      raw = await AsyncStorage.getItem(key);
    } catch (cause) {
      throw new StorageError(
        `Failed to read key "${key}" from storage`,
        key,
        cause,
      );
    }

    if (raw === null) {
      return null;
    }

    try {
      return JSON.parse(raw) as T;
    } catch (cause) {
      throw new StorageError(
        `Failed to deserialise value for key "${key}"`,
        key,
        cause,
      );
    }
  }

  async write<T>(key: string, value: T): Promise<void> {
    let serialised: string;
    try {
      serialised = JSON.stringify(value);
    } catch (cause) {
      throw new StorageError(
        `Failed to serialise value for key "${key}"`,
        key,
        cause,
      );
    }

    try {
      await AsyncStorage.setItem(key, serialised);
    } catch (cause) {
      throw new StorageError(
        `Failed to write key "${key}" to storage`,
        key,
        cause,
      );
    }
  }

  async remove(key: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(key);
    } catch (cause) {
      throw new StorageError(
        `Failed to remove key "${key}" from storage`,
        key,
        cause,
      );
    }
  }
}

/**
 * Singleton instance ready for import throughout the app.
 */
export const storageService: StorageService = new AsyncStorageService();
