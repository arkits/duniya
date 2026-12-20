// Replaced at build time (vite.config.js).
declare const __PUBLIC_ASSETS__: Record<string, string>;
declare const __RELEASE__: string;
declare const __DEPLOY_ENV__: string;

// Debug handles, only set in development or behind a query flag.
interface Window {
  __mill?: unknown;
  __tempest?: unknown;
}
declare var __temple: unknown;
declare var __gpu: Record<string, number> | undefined;
/** What ?bench has measured so far (bench/bench.ts). */
declare var __bench: import("../bench/bench.ts").BenchReport | undefined;

type Vec2 = [x: number, y: number];
type Vec3 = [x: number, y: number, z: number];
