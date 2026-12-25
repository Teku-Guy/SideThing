/**
 * When this build was made, in milliseconds since 1970 UTC. Vite puts the number in (`define` in
 * vite.config.ts). It is not there in a test, which may set it as a global. Read it only through
 * `builtAt()` in state/standinClock.ts.
 */
declare const __BUILD_TIME__: number | undefined;
