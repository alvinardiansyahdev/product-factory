import { configDefaults, defineConfig } from "vitest/config";

// Agent-made Tools (toolbox/<tool>/v<N>/) are untrusted and run only in the Podman sandbox.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, "**/toolbox/*/v*/**", "**/toolbox/shared/*/v*/**", "**/toolbox/.staging/**"] },
});
