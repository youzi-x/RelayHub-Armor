import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promptOptions } from "./personas.mjs";
import { onRequest as overridePrompt } from "./prompt-override.middleware.js";

const savedConfigs = new Map();

function readConfig(options) {
  const configuredHome = options?.rewriter?.home;
  const home = typeof configuredHome === "string" && configuredHome.trim()
    ? configuredHome
    : process.env.ARMOR_REWRITE_HOME || join(process.env.HOME || tmpdir(), ".local/share/magpie-armor");
  try {
    const config = JSON.parse(readFileSync(join(home, "config.json"), "utf8"));
    if (config && typeof config === "object" && !Array.isArray(config)) savedConfigs.set(home, config);
  } catch {
    // Keep the last valid settings while a config file is unavailable.
  }
  return savedConfigs.get(home) || {};
}

// Magpie runs this hook before routing the client's request to its provider.
// Read the workbench settings for every request so autosave needs no host restart.
export function onRequest(body, ctx = {}) {
  const providerId = typeof ctx.options?.providerId === "string" && ctx.options.providerId.trim()
    ? ctx.options.providerId.trim() : "armor";
  // The Armor provider forwards these requests back through the local gateway
  // with the real upstream model. Apply the prompt on that inner request once.
  const prefix = `${providerId}/`;
  if ([ctx.model, body?.model].some(model => typeof model === "string" && model.startsWith(prefix))) return;
  return overridePrompt(body, { ...ctx, options: promptOptions(readConfig(ctx.options)) });
}
