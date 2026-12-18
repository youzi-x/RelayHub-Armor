// Apply a style preference within the current user turn. Provider instructions,
// previous messages, tool results, and non-text content retain their original form.
export function addPersonaToUserMessage(body, prompt, mode) {
  if (!body || typeof body !== "object") return false;
  const note = "回答风格偏好\n" + prompt;
  const withNote = text => mode === "append" ? text + "\n\n" + note : note + "\n\n" + text;

  if (typeof body.input === "string") {
    if (!body.input.trim()) return false;
    body.input = withNote(body.input);
    return true;
  }

  const isGemini = Array.isArray(body.contents);
  const messages = isGemini ? body.contents : Array.isArray(body.input) ? body.input : body.messages;
  const current = Array.isArray(messages) ? messages.at(-1) : null;
  if (current?.role !== "user" || (current.type && current.type !== "message")) return false;

  const field = isGemini ? "parts" : "content";
  const content = current[field];
  if (typeof content === "string" && !isGemini && content.trim()) {
    current[field] = withNote(content);
    return true;
  }
  if (!Array.isArray(content)) return false;

  const isText = part => typeof part?.text === "string" && part.text.trim() && (
    isGemini ? !part.thought && !part.functionResponse
      : part.type === (Array.isArray(body.input) ? "input_text" : "text")
  );
  const original = mode === "append" ? content.findLast(isText) : content.find(isText);
  if (!original) return false;
  original.text = withNote(original.text);
  return true;
}
