import type { State } from '../types.js';
export declare class Store {
    state: State;
    /**
     * Set values in the store state
     */
    set(val: Partial<State>): void;
    /**
     * Get the entire store state.
     */
    get(): State;
    /**
     * Get a value from the store by key. Returns `State[K]`, or `undefined`
     * when the key is unset.
     */
    get<K extends keyof State>(key: K): State[K] | undefined;
    /**
     * Get a value from the store by key, returning `def` when the key is unset.
     */
    get<K extends keyof State>(key: K, def: State[K]): State[K];
    /**
     * Reset the store state to default
     */
    reset(): void;
}
/**
 * Create a new store instance
 */
export declare const createStore: () => Store;
