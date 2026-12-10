export interface InitMaplibreOptions {
    /**
     * Absolute path to the maplibre-gl worker bundle, e.g.
     * `require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs')`.
     */
    workerBundle: string;
}
export declare const initMaplibre: ({ workerBundle }: InitMaplibreOptions) => void;
