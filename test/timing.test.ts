import type { TestCase } from '#src/types.js'

import { has } from '#lib/has.js'
import { is } from '#src/index.js'
import {
  enableTracing,
  disableTracing,
  isTracingEnabled,
  resetTraces,
  traceStart,
  traceEnd,
  traceAsync,
  printTraceSummary,
  isTraceEnabled,
  getTraceSummary,
  getTraceData,
} from '#src/lib/trace/timing.js'

export default [
  {
    fn: () => ({
      enableTracing,
      disableTracing,
      isTracingEnabled,
      resetTraces,
      traceStart,
      traceEnd,
      traceAsync,
      printTraceSummary,
      isTraceEnabled,
      getTraceSummary,
      getTraceData,
    }),
    expect: has.properties({
      enableTracing: is.fn,
      disableTracing: is.fn,
      isTracingEnabled: is.fn,
      resetTraces: is.fn,
      traceStart: is.fn,
      traceEnd: is.fn,
      traceAsync: is.fn,
      printTraceSummary: is.fn,
      isTraceEnabled: is.fn,
      getTraceSummary: is.fn,
      getTraceData: is.fn,
    }),
    info: 'timing exports are functions',
  },
  {
    fn: () => {
      enableTracing()
      const enabled = isTracingEnabled()
      const id = traceStart('test')
      const duration = traceEnd(id)
      printTraceSummary()
      const summary = getTraceSummary()
      const data = getTraceData()
      disableTracing()
      const disabled = isTracingEnabled()
      resetTraces()
      return { enabled, id, duration, summary, data, disabled }
    },
    expect: has.properties({
      enabled: true,
      id: is.str,
      duration: is.num,
      summary: is.arr,
      data: is.arr,
      disabled: false,
    }),
    info: 'timing sync functions work',
  },
] satisfies TestCase[]
