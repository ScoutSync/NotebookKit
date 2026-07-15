import {
  readExampleRuntimeConfig,
  validateExampleRuntimeConfig,
  type ExampleRuntimeConfig
} from "@notebook/examples-shared";

export function requireLiveConfig(env: NodeJS.ProcessEnv = process.env): ExampleRuntimeConfig {
  const config = readExampleRuntimeConfig(env);
  const errors = validateExampleRuntimeConfig(config);
  if (errors.length > 0) {
    throw new Error(`Invalid live harness environment: ${errors.join(", ")}`);
  }

  return config;
}

export function isLiveEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return readExampleRuntimeConfig(env).liveEnabled;
}
