import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [...next, ...typescript, { ignores: [".next/**", "public/duckdb/**", "next-env.d.ts", "playwright-report/**", "test-results/**", "video/.build/**", "video/.samples/**", "video/out/**"] }];
export default config;
