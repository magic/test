export declare const DDL_FILE_ENV = "MAGIC_TEST_DDL_FILE";
export declare const DEFAULT_DDL_FILE: string;
/** The file ddl() appends to: MAGIC_TEST_DDL_FILE, else <cwd>/node_modules/.magic-test-ddl.log */
export declare const ddlFile: () => string;
export declare const ddl: (msg: string) => void;
export declare const ddlHold: (key: string, waiter: string) => void;
export declare const ddlRelease: (key: string, waiter: string) => void;
