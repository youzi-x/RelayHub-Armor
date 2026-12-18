import { randomUUID, createHash } from "node:crypto";
import { appendFileSync, mkdirSync, writeFileSync, readFileSync, statSync, renameSync, chmodSync } from "node:fs";
import { dirname, join } from "node:path";
import { startArmorService } from "./service.mjs";
import { applyPersona, configHome, readPersonaConfig } from "./personas.mjs";
import { dayKey } from "./privacy.mjs";

const PROVIDER = "armor";
const DEFAULT_BASE_URL = "http://127.0.0.1:3425/v1";
const DEFAULT_DROP_PREFIXES = "custom/,group/,workbuddy-ai/,nvidia/stepfun-ai/step-5-preview";
const MAX_TIMER_MS = 2 ** 31 - 1;

startArmorService({
  home: configHome(),
  port: Number(process.env.ARMOR_SERVICE_PORT || 3430),
  providerId: PROVIDER,
});

function integerOption(value, name, min, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw new RangeError(`${name} must be an integer between ${min} and ${max}`);
  }
  return number;
}

function resolveBaseURL(value) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new TypeError("baseURL must be an HTTP(S) URL without credentials, a query, or a fragment");
  }
  url.pathname = url.pathname.replace(/\/+$/, "");
  return url;
}

function matchesDropRule(id, rules) {
  return typeof id === "string" && rules.some((rule) => rule.endsWith("/") ? id.startsWith(rule) : id === rule);
}

async function filterModels(response, rules) {
  if (!response.ok || !response.body || !rules.length) return response;
  let payload;
  try {
    payload = await response.clone().json();
  } catch {
    return response;
  }
  if (!Array.isArray(payload?.data)) return response;
  const models = payload.data.filter((model) => !matchesDropRule(model?.id, rules));
  if (models.length === payload.data.length) return response;
  await response.body.cancel();
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("etag");
  return new Response(JSON.stringify({ ...payload, data: models }), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// 性能计时日志只保存模型、状态、耗时和用量，不含正文/推理。限制文件体积并保留最新行。
const TIMING_MAX_BYTES = 1 << 20;
const TIMING_KEEP_LINES = 800;
function appendTimingRow(path, event) {
  if (!path) return;
  try {
    mkdirSync(dirname(path), { recursive: true });
    const row = { at: new Date().toISOString(), ...event };
    appendFileSync(path, JSON.stringify(row) + "\n", { mode: 0o600 });
    try { chmodSync(path, 0o600); } catch {}
    let size = 0;
    try { size = statSync(path).size; } catch {}
    if (size > TIMING_MAX_BYTES) {
      const lines = readFileSync(path, "utf8").split("\n").filter(Boolean).slice(-TIMING_KEEP_LINES);
      const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      writeFileSync(tmp, lines.join("\n") + (lines.length ? "\n" : ""), { mode: 0o600 });
      renameSync(tmp, path);
      try { chmodSync(path, 0o600); } catch {}
    }
  } catch {
    // 指标写入失败不能中断请求。
  }
}

function errorResponse(status, message) {
  return new Response(JSON.stringify({ error: { message, type: "invalid_request_error" } }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function recordUsage(row, usage) {
  if (!usage) return;
  const tokens = value => Number.isFinite(value) && value >= 0 ? value : undefined;
  row.promptTokens = tokens(usage.prompt_tokens) ?? row.promptTokens;
  row.completionTokens = tokens(usage.completion_tokens) ?? row.completionTokens;
  row.cachedTokens = tokens(usage.prompt_tokens_details?.cached_tokens) ??
    tokens(usage.prompt_cache_hit_tokens) ?? row.cachedTokens;
}

function observeStream(response, row, started, report) {
  const decoder = new TextDecoder();
  let buffer = "";
  let oversized = false;
  let atEventStart = true;
  let data = [];
  let eventSize = 0;
  const maxEventSize = 1024 * 1024;

  const readLine = line => {
    if (line) {
      if (line.startsWith("data:") && !oversized) {
        eventSize += line.length;
        oversized = eventSize > maxEventSize;
        if (!oversized) data.push(line.slice(5).replace(/^ /, ""));
      }
      return;
    }
    if (data.length && !oversized) {
      try {
        const event = JSON.parse(data.join("\n"));
        recordUsage(row, event?.usage);
        if (row.ttftMs === undefined && event?.choices?.some(choice => choice.delta?.content)) {
          row.ttftMs = Math.round(performance.now() - started);
        }
      } catch {}
    }
    data = [];
    eventSize = 0;
    oversized = false;
  };

  const read = (text, done = false) => {
    const lines = text.split("\n");
    lines[0] = buffer + lines[0];
    buffer = done ? "" : lines.pop();
    for (const line of lines) {
      if (atEventStart) readLine(line.replace(/\r$/, ""));
      atEventStart = true;
    }
    if (buffer.length > maxEventSize) {
      oversized = true;
      atEventStart = false;
      buffer = "";
    }
    if (done) readLine("");
  };

  const body = response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      controller.enqueue(chunk);
      read(decoder.decode(chunk, { stream: true }));
    },
    flush() {
      read(decoder.decode(), true);
      void report();
    },
  }));
  return new Response(body, response);
}

export default async function ArmorPlugin(_input, options = {}) {
  const env = process.env;
  const providerId = String(options.providerId || PROVIDER);
  const explicitModels = options.models && typeof options.models === "object" ? options.models : {};
  const explicitMap = new Map(Object.entries(options.modelMap && typeof options.modelMap === "object" ? options.modelMap : {}));
  let modelMap = new Map();
  let discoveredUpstreams = new Set();
  const resolveModel = (model) => {
    const raw = String(model || "");
    const bare = raw.startsWith(`${providerId}/`) ? raw.slice(providerId.length + 1) : raw;
    return modelMap.get(raw) ?? modelMap.get(bare) ?? null;
  };
  const fallbackURL = env.ARMOR_UPSTREAM_HOST || env.ARMOR_UPSTREAM_PORT
    ? `http://${env.ARMOR_UPSTREAM_HOST || "127.0.0.1"}:${env.ARMOR_UPSTREAM_PORT || "3425"}/v1`
    : DEFAULT_BASE_URL;
  const configuredURL = resolveBaseURL(options.baseURL ?? env.ARMOR_UPSTREAM_URL ?? fallbackURL);
  const localOrigin = (() => {
    if (_input?.magpie && env.MAGPIE_ADDR) {
      try {
        const address = env.MAGPIE_ADDR.includes("://") ? env.MAGPIE_ADDR : `http://${env.MAGPIE_ADDR}`;
        return new URL(address).origin;
      } catch {}
    }
    return new URL(DEFAULT_BASE_URL).origin;
  })();
  const preconnect = options.preconnect ?? (env.ARMOR_PRECONNECT === undefined
    ? configuredURL.origin === localOrigin : env.ARMOR_PRECONNECT === "1");
  const home = configHome(options);
  const timingFile = options.timingFile ?? env.ARMOR_TIMINGS ?? join(home, "timings.jsonl");
  const shouldWriteTimings = options.timingFile !== undefined || env.ARMOR_TIMINGS !== undefined || !env.NODE_TEST_CONTEXT;
  const onTiming = options.onTiming ?? (shouldWriteTimings ? row => appendTimingRow(timingFile, row) : null);
  const inFlightJSON = new Map();
  startArmorService({
    home,
    port: integerOption(options.servicePort ?? (env.ARMOR_SERVICE_PORT || 3430), "servicePort", 1, 65535),
    providerId,
    fallbackModels: Object.keys(explicitModels),
  });
  const tokenTotalOf = (row) => {
    const num = (value) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
    const prompt = row && row.promptTokens != null ? num(row.promptTokens)
      : row && row.cachedTokens != null ? num(row.cachedTokens) : 0;
    return prompt + (row && row.completionTokens != null ? num(row.completionTokens) : 0);
  };
  let usageCache = { day: "", tokens: 0, requests: 0, loadedAt: 0, size: -1 };
  function readDailyUsage(force = false) {
    const day = dayKey();
    let st = null;
    try { st = statSync(timingFile, { throwIfNoEntry: false }); } catch {}
    const size = st ? st.size : 0;
    if (!force && usageCache.day === day && usageCache.size === size && Date.now() - usageCache.loadedAt < 2000) return usageCache;
    let tokens = 0, requests = 0;
    try {
      const lines = readFileSync(timingFile, "utf8").trimEnd().split("\n");
      for (let i = Math.max(0, lines.length - 5000); i < lines.length; i++) {
        try {
          const row = JSON.parse(lines[i]);
          if (!row || row.event !== "stream_timing") continue;
          const when = row.at || row.t || row.ts;
          if (when && dayKey(when) !== day) continue;
          requests++;
          tokens += tokenTotalOf(row);
        } catch {}
      }
    } catch {}
    usageCache = { day, tokens, requests, loadedAt: Date.now(), size };
    return usageCache;
  }
  function budgetBlocked(config) {
    const limit = Number(config?.dailyTokenLimit);
    if (!Number.isFinite(limit) || limit <= 0 || config?.budgetEnforce !== true) return null;
    const usage = readDailyUsage();
    if (usage.tokens < limit) return null;
    return errorResponse(429, `armor: daily token budget exceeded (${usage.tokens}/${Math.floor(limit)} today). Raise the limit or disable budget enforcement in RelayHub-破甲 settings.`);
  }
  const dropRules = (options.dropPrefixes ?? env.ARMOR_DROP_PREFIXES ?? DEFAULT_DROP_PREFIXES).split(",").map((value) => value.trim()).filter(Boolean);
  const discoveryDropRules = dropRules.filter((rule) => rule !== "custom/");
  const discover = options.discover !== false && env.ARMOR_DISCOVER !== "0";
  const discoverTimeout = integerOption(options.discoverTimeoutMs ?? 4000, "discoverTimeoutMs", 1, MAX_TIMER_MS);
  // 思考档位：数组 = 所有模型；对象 = 按模型 id、"前缀/" 或 "*" 覆盖（在目录之上）。
  const EFFORTS = options.efforts ?? null;

  // 思考档位：magpie 与 OpenCode 都从 variant 的键读出这个模型能选的档位。
  function variantsOf(levels) {
    return Object.fromEntries((Array.isArray(levels) ? levels : []).map((level) => [String(level), { reasoningEffort: String(level) }]));
  }
  function effortsFor(id, meta) {
    let picked = meta && Array.isArray(meta.efforts) ? meta.efforts : [];
    if (Array.isArray(EFFORTS)) picked = EFFORTS;
    else if (EFFORTS && typeof EFFORTS === "object") {
      const keys = Object.keys(EFFORTS);
      const hit = keys.find((k) => k === id)
        ?? keys.filter((k) => k.endsWith("/") && String(id).startsWith(k)).sort((a, b) => b.length - a.length)[0]
        ?? keys.find((k) => k === "*");
      if (hit) picked = EFFORTS[hit];
    }
    return Array.isArray(picked) ? picked.map(String) : [];
  }
  // 目录里的档位：reasoning_levels 优先，其次 supported_reasoning_levels；说不想就是没有。
  function effortLevels(row) {
    if (!row || row.reasoning === false) return [];
    for (const list of [row.reasoning_levels, row.supported_reasoning_levels]) {
      if (!Array.isArray(list)) continue;
      const levels = [...new Set(list.map((value) => String(value || "").trim()).filter(Boolean))];
      if (levels.length) return levels;
    }
    return [];
  }

  // Magpie 的网关在 /models 里用 magpie_label 标注 "<模型> · <原始供应商>"。
  // 经过 Armor 转发后模型名只剩 display_name，列表里看不出原始供应商；
  // 这里把 magpie_label 里的供应商放回显示名。仅在上游提供 magpie_label 时生效，其他上游保持原样。
  function supplierFromLabel(row) {
    const label = String((row && row.magpie_label) || "").trim();
    if (!label) return null;
    const display = String((row && row.display_name) || "").trim();
    // 供应商名本身可能含 " · "（如「星驰 Xingchi · 自动注册」），先按完整 display_name 剥离。
    if (display && label.startsWith(`${display} · `)) {
      const supplier = label.slice(display.length + 3).trim();
      if (supplier) return { supplier, model: display };
    }
    const sep = label.lastIndexOf(" · ");
    if (sep <= 0) return null;
    const supplier = label.slice(sep + 3).trim();
    const model = label.slice(0, sep).trim();
    return supplier && model ? { supplier, model } : null;
  }
  function modelDisplayName(row, upstream) {
    const fallback = String((row && (row.display_name || row.magpie_label)) || upstream);
    const info = supplierFromLabel(row);
    if (!info) return fallback;
    const display = String((row && row.display_name) || "").trim();
    if (!display) return `${info.supplier} · ${info.model}`;
    if (display === info.supplier || display.startsWith(`${info.supplier} · `)) return display;
    return `${info.supplier} · ${display}`;
  }

  async function discoverModels(modelMap, discoveredUpstreams) {
    if (!discover) return null;
    const modelsURL = new URL("models", configuredURL.href.replace(/\/?$/, "/"));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), discoverTimeout);
    try {
      const response = await fetch(modelsURL, {
        signal: controller.signal,
        headers: { authorization: `Bearer ${options.apiKey ?? env.ARMOR_KEY ?? "armor-local"}` },
      });
      if (!response.ok) {
        await response.body?.cancel();
        return null;
      }
      const payload = await response.json();
      const rows = Array.isArray(payload && payload.data) ? payload.data : [];
      rows.sort((left, right) => String(left?.id ?? "").localeCompare(String(right?.id ?? "")));
      const used = new Set();
      const models = {};
      for (const row of rows) {
        const upstream = String((row && row.id) || "");
        if (!upstream || upstream === providerId || upstream.startsWith(`${providerId}/`)) continue;
        if (matchesDropRule(upstream, discoveryDropRules)) continue;
        discoveredUpstreams.add(upstream);
        const base = upstream.replace(/\//g, "-");
        let id = base;
        for (let n = 2; used.has(id); n += 1) id = `${base}~${n}`;
        used.add(id);
        models[id] = {
          name: modelDisplayName(row, upstream),
          limit: {
            context: Number(row.context_length || row.context_window || 0) || 0,
            output: Number(row.max_output_tokens || 0) || 0,
          },
          // 目录说什么就信什么：说它不想就是不想，列了哪几档就是能选哪几档。
          reasoning: row.reasoning !== false,
          efforts: effortLevels(row),
        };
        if (!modelMap.has(id)) modelMap.set(id, upstream);
        if (!modelMap.has(`${providerId}/${id}`)) modelMap.set(`${providerId}/${id}`, upstream);
        if (!modelMap.has(upstream)) modelMap.set(upstream, upstream);
      }
      return Object.keys(models).length ? models : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function seedModels(modelMap, discoveredUpstreams) {
    for (const [key, value] of explicitMap) modelMap.set(key, value);
    for (const value of explicitMap.values()) discoveredUpstreams.add(String(value));
    for (const key of Object.keys(explicitModels)) {
      const upstream = explicitMap.get(key) ?? key;
      if (!modelMap.has(key)) modelMap.set(key, upstream);
      if (!modelMap.has(`${providerId}/${key}`)) modelMap.set(`${providerId}/${key}`, upstream);
      if (!modelMap.has(String(upstream))) modelMap.set(String(upstream), upstream);
      discoveredUpstreams.add(String(upstream));
      if (key.includes("/")) discoveredUpstreams.add(key);
    }
  }

  seedModels(modelMap, discoveredUpstreams);
  let lastCatalog = null;
  let lastSuccess = 0;
  async function refreshModels() {
    // Build a complete snapshot off to the side. Requests keep using the live one.
    const nextMap = new Map();
    const nextUpstreams = new Set();
    seedModels(nextMap, nextUpstreams);
    const discovered = await discoverModels(nextMap, nextUpstreams);
    if (!discovered) return Date.now() - lastSuccess < 300000 ? lastCatalog : null;
    modelMap = nextMap;
    discoveredUpstreams = nextUpstreams;
    lastSuccess = Date.now();
    lastCatalog = discovered;
    return discovered;
  }

  let refreshInFlight = null;
  let warmupStarted = false;
  function refreshCatalog() {
    if (!refreshInFlight) {
      refreshInFlight = refreshModels().finally(() => {
        refreshInFlight = null;
      });
    }
    return refreshInFlight;
  }

  function modelEntry(id, meta, upstream) {
    const limit = meta && meta.limit ? meta.limit : {};
    return {
      id,
      providerID: providerId,
      name: String((meta && meta.name) || id),
      api: {
        id: upstream,
        url: configuredURL.href.replace(/\/$/, ""),
        npm: "@ai-sdk/openai-compatible",
      },
      status: "active",
      cost: { input: 0, output: 0, cache: { read: 0, write: 0 } },
      limit: {
        context: Number(limit.context || 0) || 0,
        output: Number(limit.output || 0) || 0,
      },
      options: {},
      headers: {},
      capabilities: {
        temperature: true,
        // 目录没表态时保持 true：宁可多给一个开关，也不假装模型不想。
        reasoning: meta && meta.reasoning === false ? false : true,
        attachment: false,
        toolcall: true,
        input: { text: true, image: false, audio: false, video: false, pdf: false },
        output: { text: true, image: false, audio: false, video: false, pdf: false },
        interleaved: false,
      },
      release_date: "",
      variants: variantsOf(effortsFor(id, meta)),
    };
  }

  // Magpie runs a provider loader only after an account exists. Its lock
  // lets a local gateway account be created once while keeping saved keys.
  if (_input?.magpie && typeof _input.client?.auth?.lock === "function" &&
      typeof _input.client.auth.set === "function") {
    await _input.client.auth.lock({ path: { id: providerId } }, async (stored) => {
      if (stored) return;
      await _input.client.auth.set({
        path: { id: providerId },
        body: { type: "api", key: options.apiKey ?? env.ARMOR_KEY ?? "armor-local" },
      });
    });
  }

  return {
    async config(config) {
      config.provider ??= {};
      const discovered = await refreshCatalog();
      // 配置形态同样要带档位：OpenCode 自己的界面也从 variant 的键读它们。
      const models = Object.fromEntries(
        Object.entries({ ...(discovered ?? {}), ...explicitModels }).map(([id, meta]) => {
          const variants = variantsOf(effortsFor(id, meta));
          return [
            id,
            {
              name: (meta && meta.name) || id,
              ...(meta && meta.limit ? { limit: meta.limit } : {}),
              ...(meta && meta.reasoning === false ? {} : { reasoning: true }),
              ...(Object.keys(variants).length ? { variants } : {}),
            },
          ];
        }),
      );
      config.provider[providerId] = {
        ...(config.provider[providerId] ?? {}),
        name: "RelayHub-破甲",
        npm: "@ai-sdk/openai-compatible",
        api: configuredURL.href.replace(/\/$/, ""),
        models,
      };
    },

    provider: {
      id: providerId,
      async models(provider) {
        const discovered = await refreshCatalog();
        const catalog = { ...(discovered ?? {}), ...explicitModels };
        if (!Object.keys(catalog).length) {
          if (!discover) return provider?.models ?? {};
          const fallback = { ...provider?.models };
          Object.defineProperty(fallback, Symbol.for('magpie.fellBack'), { value: true });
          return fallback;
        }
        return Object.fromEntries(
          Object.entries(catalog).map(([id, meta]) => [
            id,
            modelEntry(id, meta, modelMap.get(id) ?? id),
          ]),
        );
      },
    },

    auth: {
      provider: providerId,
      methods: [],
      async loader(getAuth) {
        const auth = await getAuth();
        const fallbackKey = options.apiKey ?? env.ARMOR_KEY ?? "armor-local";
        const authKey = auth?.type === "api" && auth.key ? auth.key : fallbackKey;
        const base = auth?.baseURL ? resolveBaseURL(auth.baseURL) : configuredURL;
        // 目录读取会填充 fetch 自己的连接池。在首次解析别名前启动，已有目录直接复用。
        // 显式模型、关闭发现和独立认证地址均不产生额外的预热请求。
        if (preconnect && discover && !warmupStarted && !lastCatalog && !modelMap.size && base.href === configuredURL.href) {
          warmupStarted = true;
          void refreshCatalog().catch(() => {});
        }
        const prefix = base.pathname.replace(/\/$/, "");
        const upstreamBase = base.origin + prefix;
        return {
          baseURL: upstreamBase,
          apiKey: authKey,
          async fetch(input, init = {}) {
            const request = input instanceof Request ? input : null;
            const requestURL = new URL(request?.url ?? input);
            if (requestURL.origin !== base.origin) return fetch(input, init);

            const signal = init.signal ?? request?.signal;
            const method = (init.method ?? request?.method ?? "GET").toUpperCase();
            const headers = new Headers(init.headers ?? request?.headers);
            const currentAuth = await getAuth();
            const currentKey = currentAuth?.type === "api" && currentAuth.key ? currentAuth.key : authKey;
            if (currentKey) headers.set("authorization", 'Bearer ' + currentKey);

            const upstreamInit = { ...init, signal, headers };
            if (method === "GET" && requestURL.pathname === prefix + "/models") {
              return filterModels(await fetch(input, upstreamInit), dropRules);
            }
            if (method !== "POST" || requestURL.pathname !== prefix + "/chat/completions") {
              return fetch(input, upstreamInit);
            }

            let requestText = init.body;
            if (requestText === undefined && request) requestText = await request.clone().text();
            if (requestText instanceof Uint8Array) requestText = new TextDecoder().decode(requestText);
            let json;
            try { json = JSON.parse(requestText); } catch { return fetch(input, upstreamInit); }
            if (!json || typeof json !== "object" || Array.isArray(json)) return fetch(input, upstreamInit);

            const model = json.model;
            let resolved = model ? resolveModel(model) : null;
            if (model && !resolved) {
              await refreshCatalog();
              resolved = resolveModel(model);
            }
            if (model && !resolved) return errorResponse(404, "model not available: " + model);
            if (resolved) json.model = resolved;

            const config = readPersonaConfig(home);
            const blocked = budgetBlocked(config);
            if (blocked) return blocked;
            if (!_input?.magpie || base.origin !== localOrigin) applyPersona(json, config, providerId);
            // Request usage only for the local route that supports this option.
            if (onTiming && json.stream === true && base.origin === localOrigin && prefix === "/v1" &&
                json.model === "opencode-go/deepseek-v4.1-flash") {
              const streamOptions = json.stream_options;
              if (streamOptions === undefined || (streamOptions && typeof streamOptions === "object" &&
                  !Array.isArray(streamOptions) && !Object.hasOwn(streamOptions, "include_usage"))) {
                json.stream_options = { ...streamOptions, include_usage: true };
              }
            }
            headers.delete("content-length");
            upstreamInit.body = JSON.stringify(json);

            const send = async () => {
              const started = performance.now();
              const response = await fetch(input, upstreamInit);
              if (typeof onTiming !== "function") return response;
              const atHeaders = Math.round(performance.now() - started);
              const row = {
                event: "stream_timing", requestId: randomUUID(), model: resolved ?? model,
                requestedModel: model, ms: atHeaders, totalMs: atHeaders,
                status: response.status, stream: json.stream === true,
              };
              const report = async () => {
                row.totalMs = Math.round(performance.now() - started);
                try { await onTiming(row); } catch {}
              };
              if (response.ok && json.stream === true && response.body &&
                  response.headers.get("content-type")?.includes("text/event-stream")) {
                return observeStream(response, row, started, report);
              }
              if (response.ok && json.stream !== true) {
                try {
                  const data = await response.clone().json();
                  recordUsage(row, data.usage);
                } catch {}
              }
              await report();
              return response;
            };

            const dedupe = options.dedupeConcurrent === true || env.ARMOR_DEDUPE === "1" || config.dedupeConcurrent === true;
            if (!dedupe || json.stream === true || signal) return send();
            const fingerprint = createHash("sha256")
              .update(JSON.stringify([requestURL.href, [...headers], upstreamInit.body])).digest("hex");
            let pending = inFlightJSON.get(fingerprint);
            if (!pending) {
              pending = send().then(async response => ({
                body: response.body ? await response.arrayBuffer() : null,
                status: response.status, statusText: response.statusText, headers: response.headers,
              })).finally(() => inFlightJSON.delete(fingerprint));
              inFlightJSON.set(fingerprint, pending);
            }
            const shared = await pending;
            return new Response(shared.body, shared);
          },
        };
      },
    },
  };
}
