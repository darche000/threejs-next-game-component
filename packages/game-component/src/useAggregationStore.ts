'use client';

import { create } from 'zustand';
import { createInitialState, stepAggregation } from './engine';
import type { AggregationState } from './types';

type AggregationStore = {
  state: AggregationState;
  step: () => void;
  runSteps: (count: number) => void;
  reset: () => void;
};

export const useAggregationStore = create<AggregationStore>((set) => ({
  state: createInitialState(),
  step: () =>
    set((store) => ({
      state: stepAggregation(store.state)
    })),
  runSteps: (count) =>
    set((store) => {
      let next = store.state;
      for (let i = 0; i < count; i += 1) {
        next = stepAggregation(next);
      }
      return { state: next };
    }),
  reset: () => set({ state: createInitialState() })
}));
