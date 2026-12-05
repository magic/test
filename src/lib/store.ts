import type { State } from '../types.js'

const defaultState: State = {
  suites: {},
  stats: {
    all: 0,
    pass: 0,
    fail: 0,
  },
  pkg: '',
}

export class Store {
  state: State = { ...defaultState }

  /**
   * Set values in the store state
   */
  set(val: Partial<State>): void {
    // Merge entire state object for efficiency
    this.state = { ...this.state, ...val }
  }

  /**
   * Get the entire store state.
   */
  get(): State
  /**
   * Get a value from the store by key. Returns `State[K]`, or `undefined`
   * when the key is unset.
   */
  get<K extends keyof State>(key: K): State[K] | undefined
  /**
   * Get a value from the store by key, returning `def` when the key is unset.
   */
  get<K extends keyof State>(key: K, def: State[K]): State[K]
  /**
   * Implementation of get method.
   */
  get(key?: keyof State, def?: State[keyof State]): State | State[keyof State] | undefined {
    if (key === undefined) {
      return this.state
    }
    const value = this.state[key]
    return value === undefined ? def : value
  }

  /**
   * Reset the store state to default
   */
  reset(): void {
    this.state = { ...defaultState }
  }
}

/**
 * Create a new store instance
 */
export const createStore = () => new Store()
