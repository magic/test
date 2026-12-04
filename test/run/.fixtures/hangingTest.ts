export default [
  {
    fn: () => new Promise(() => {}),
    timeout: 600_000,
    info: 'intentionally hangs forever (for round-trip timeout tests)',
  },
]
