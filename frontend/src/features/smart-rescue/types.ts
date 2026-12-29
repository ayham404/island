export type RescueStep = 'waiting' | 'selected' | 'reserved' | 'sending' | 'received' | 'served' | 'refused'

/** One right that belongs to Desk B at the start, in a stable drawing order. */
export interface RescueCell {
  readonly rightId: string
  readonly phase: 'free' | 'selected' | 'reserved' | 'sending' | 'received' | 'used'
}

/** Everything the stage draws. Always a simulation: nothing here describes real devices. */
export interface RescueView {
  readonly mode: 'simulation'
  readonly step: RescueStep
  readonly localLink: boolean
  readonly capacity: number
  readonly receiver: {
    readonly name: string
    /** Rights used before the rescue. */
    readonly soldBefore: number
    readonly available: number
    readonly waiting: number
    readonly served: number
  }
  readonly giver: { readonly name: string; readonly available: number }
  readonly cells: readonly RescueCell[]
  /** Rights counted again after the last step, minus the starting capacity. */
  readonly capacityCreated: number
}
