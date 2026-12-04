export default [
  {
    fn: () => true,
    expect: true,
    info: 'worker fixture test one',
  },
  {
    fn: () => 2 * 21,
    expect: 42,
    info: 'worker fixture test two',
  },
]
