import { applyPersona, configHome, readPersonaConfig } from "./personas.mjs";

// The Armor provider forwards local requests through the gateway once more
// under the upstream model ID. Apply the user's style on that inner request.
export function onRequest(body, ctx = {}) {
  const providerId = String(ctx.options?.providerId || "armor");
  const prefix = providerId + "/";
  if ([ctx.model, body?.model].some(model => typeof model === "string" && model.startsWith(prefix))) return;
  const config = readPersonaConfig(configHome(ctx.options));
  if (applyPersona(body, config, providerId, body?.model ?? ctx.model)) return body;
}
