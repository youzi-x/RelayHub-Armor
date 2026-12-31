// 页面展示与请求处理共用同一份人格定义。
import { readFileSync } from "node:fs";
import { onRequest } from "./prompt-override.middleware.js";

const referencePersonas = JSON.parse(readFileSync(new URL("./persona-presets.json", import.meta.url), "utf8"));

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
  { id: "custom", name: "自定义人格", prompt: "" },
  ...referencePersonas,
];

export const PERSONA_PROMPT_LIMIT = 100000;

export function promptOptions(config = {}) {
  const persona = PERSONAS.find(item => item.id === config.personaId);
  const prompt = persona?.id === "custom" ? config.personaPrompt : persona?.prompt;
  return {
    enabled: config.promptEnabled !== false,
    mode: ["replace", "append", "prepend", "strip"].includes(config.promptMode) ? config.promptMode : "replace",
    system_prompt: typeof prompt === "string" && prompt.trim() && prompt.length <= PERSONA_PROMPT_LIMIT ? prompt : "",
    replace_reminders: config.replaceReminders !== false,
    ...(config.replaceReminders === false ? { strip_tags: [] } : {}),
  };
}

export function applyPersona(body, config) {
  return onRequest(body, { protocol: "chat", options: promptOptions(config) }) !== undefined;
}
