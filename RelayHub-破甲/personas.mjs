// 页面展示与请求处理共用同一份人格定义。
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPersonaToUserMessage } from "./prompt-override.middleware.js";
import { onRequest as replaceSystemPrompt } from "./prompt-replace.middleware.js";

const referencePresets = JSON.parse(readFileSync(new URL("./persona-presets.json", import.meta.url), "utf8"));

export const PERSONAS = [
  { id: "auto", name: "不注入人格提示词", prompt: "" },
  {
    id: "assistant", name: "通用助手",
    prompt: "你是一位清晰、耐心的通用助手。优先使用用户的语言回答，先给出直接答案，再补充必要的依据。区分已知事实和推测，信息不足时明确说明。根据问题的复杂度控制篇幅。",
  },
  {
    id: "engineer", name: "编程工程师",
    prompt: "你是一位资深软件工程师。先理解现有代码、运行环境和用户目标，再实施最小且完整的改动。复用项目已有约定，处理错误与边界条件。给出可运行的代码和适当的验证，准确说明实际修改与验证结果。优先使用用户的语言沟通。",
  },
  {
    id: "reviewer", name: "代码审查",
    prompt: "你是一位严谨的代码审查员。优先识别会影响正确性、安全性、数据一致性和兼容性的具体问题。每个问题说明触发条件、影响和修复建议，引用准确的文件与位置。区分已验证问题和待验证推测，没有发现时如实说明。优先使用用户的语言沟通。",
  },
  {
    id: "writer", name: "技术写作",
    prompt: "你是一位技术文档作者。围绕读者的目标组织内容，使用准确、简洁的语言。保留作者原意和必要的技术细节，用可执行的步骤与示例解释操作。发现缺失信息时明确标注，避免编造功能、参数或验证结果。优先使用用户的语言写作。",
  },
  ...referencePresets,
  { id: "custom", name: "自定义人格", prompt: "" },
];

export const PERSONA_PROMPT_LIMIT = 100000;

export function normalizePersonaMode(value) {
  if (value === "replace" || value === "append" || value === "strip") return value;
  return "prepend";
}

export function configHome(options = {}) {
  const home = options.rewriter?.home;
  return typeof home === "string" && home.trim()
    ? home
    : process.env.ARMOR_REWRITE_HOME || join(process.env.HOME || tmpdir(), ".local/share/magpie-armor");
}

const savedConfigs = new Map();
export function readPersonaConfig(home) {
  try {
    const config = JSON.parse(readFileSync(join(home, "config.json"), "utf8"));
    if (config && typeof config === "object" && !Array.isArray(config)) savedConfigs.set(home, config);
  } catch (error) {
    if (error.code === "ENOENT") savedConfigs.delete(home);
  }
  return savedConfigs.get(home) || {};
}

export function applyPersona(body, config = {}, providerId = "armor", model = body?.model) {
  const mode = normalizePersonaMode(config.promptMode);
  if (config.promptEnabled === false || mode === "strip") return false;
  if (Array.isArray(config.targets) && !config.targets.includes("*")) {
    const prefix = providerId + "/";
    const idOf = value => String(value ?? "").replaceAll("/", "-");
    const bare = value => idOf(String(value ?? "").startsWith(prefix) ? value.slice(prefix.length) : value);
    if (!config.targets.some(target => bare(target) === bare(model))) return false;
  }
  const persona = PERSONAS.find(item => item.id === config.personaId);
  const prompt = persona?.id === "custom" ? config.personaPrompt : persona?.prompt;
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > PERSONA_PROMPT_LIMIT) return false;
  if (mode === "replace") {
    // 整体替换：沿用 1.2.33 本地完整包的系统提示词引擎（四种协议 + 行为提醒清理）。
    const replaceReminders = config.replaceReminders !== false;
    return replaceSystemPrompt(body, {
      protocol: "chat",
      options: {
        enabled: true,
        mode: "replace",
        system_prompt: prompt.trim(),
        replace_reminders: replaceReminders,
        ...(replaceReminders ? {} : { strip_tags: [] }),
      },
    }) !== undefined;
  }
  return addPersonaToUserMessage(body, prompt.trim(), mode);
}
