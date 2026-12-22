import is from '@magic/types'

import { initGlobals } from '#lib/dom/globals.js'

// Node's MessagePort has unref(); the DOM lib type used in tests doesn't.
const unref = (port: MessagePort) => {
  ;(port as { unref?: () => void }).unref?.()
}

// Every channel in this suite must have BOTH ports unref()'d before the test
// returns: an open, ref'd MessagePort keeps the runner's event loop alive,
// and the ports are garbage right after the test - the process would then
// linger until a major GC collects them (seconds of dead time after the
// final "Ran ..." line, worse under coverage's bigger heap).
export default {
  beforeAll: initGlobals,
  tests: [
    {
      fn: () => {
        const { port1, port2 } = new MessageChannel()
        unref(port1)
        unref(port2)
        return port1
      },
      expect: is.object,
      info: 'MessageChannel.port1 is accessible',
    },
    {
      fn: () => {
        const { port1, port2 } = new MessageChannel()
        unref(port1)
        unref(port2)
        return port2
      },
      expect: is.object,
      info: 'MessageChannel.port2 is accessible',
    },
    {
      fn: () => {
        const { port1, port2 } = new MessageChannel()
        unref(port1)
        unref(port2)
        return port1.postMessage
      },
      expect: is.fn,
      info: 'MessagePort has postMessage method',
    },
    {
      fn: () => {
        const { port1, port2 } = new MessageChannel()
        unref(port1)
        unref(port2)
        return port1.start
      },
      expect: is.fn,
      info: 'MessagePort has start method',
    },
    {
      fn: () => {
        const { port1, port2 } = new MessageChannel()
        unref(port1)
        unref(port2)
        return port1.close
      },
      expect: is.fn,
      info: 'MessagePort has close method',
    },
  ],
}
