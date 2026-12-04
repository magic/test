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
    fn: () => {
      // Verify exports are functions
      const exports = {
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
      }
      Object.entries(exports).forEach(([name, fn]) => {
        if (typeof fn !== 'function') {
          throw new Error(`${name} is not a function`)
        }
      })
      return true
    },
    info: 'timing exports are functions',
  },
  {
    fn: () => {
      // Basic sync calls
      enableTracing()
      if (!isTracingEnabled()) throw new Error('tracing not enabled')
      const id = traceStart('test')
      if (typeof id !== 'string') throw new Error('traceStart did not return string')
      const duration = traceEnd(id)
      if (typeof duration !== 'number' && duration !== undefined)
        throw new Error('traceEnd did not return number or undefined')
      printTraceSummary()
      const summary = getTraceSummary()
      if (typeof summary !== 'object') throw new Error('getTraceSummary not object')
      const data = getTraceData()
      if (typeof data !== 'object') throw new Error('getTraceData not object')
      disableTracing()
      if (isTracingEnabled()) throw new Error('tracing still enabled')
      resetTraces()
      return true
    },
    info: 'timing sync functions work',
  },
]
