import mod from 'node:module';
try {
    const { href } = new URL('./loader.js', import.meta.url);
    const parentURL = new URL(import.meta.url);
    mod.register(href, { parentURL });
}
catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[registerLoader] ERROR: ${msg}\n`);
}
//# sourceMappingURL=registerLoader.js.map