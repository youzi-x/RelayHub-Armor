// 带路页：整页跳到本机 3438 的 Armor 服务（页面 CSP 是 connect-src 'none'，不能 fetch 探测，只能整页跳）。
(async () => {
  let port = 3438;
  let service = "";
  let theme = null;
  try {
    const ready = window.magpie?.ready;
    if (ready && typeof ready.then === "function") {
      // 等主题，但不能因为宿主 bridge 异常把带路页永远卡住。
      theme = await Promise.race([
        ready,
        new Promise((resolve) => setTimeout(() => resolve(window.magpie?.theme || null), 1200)),
      ]);
    } else {
      theme = ready || window.magpie?.theme || null;
    }
  } catch {
    try { theme = window.magpie?.theme || null; } catch {}
  }
  // 老版宿主只推 event:"theme" 消息、不保证 ready 带主题：顺手记下。
  try {
    window.addEventListener("message", (event) => {
      if (event.source !== window.parent) return;
      const message = event.data;
      if (message && message.magpie === 1 && message.event === "theme" && message.data) theme = message.data;
    });
  } catch {}
  try {
    const s = window.magpie?.service;
    if (typeof s === "string" && /^https?:\/\//.test(s)) service = s;
  } catch {}
  try {
    const o = await window.magpie?.options?.get?.();
    const p0 = o && Number.isFinite(Number(o.servicePort ?? o.port)) && Number(o.servicePort ?? o.port) > 0 ? Number(o.servicePort ?? o.port) : 0;
    if (p0) port = p0;
  } catch {}
  const base = (service || `http://127.0.0.1:${port}`).replace(/\/+$/, "");
  const hash = theme ? "#theme=" + encodeURIComponent(JSON.stringify(theme)) : "";
  try {
    const said = document.getElementById("said");
    if (said) said.textContent = "正在连接 " + base + " …";
  } catch {}
  let tries = 0;
  const said = document.getElementById("said");
  const go = () => { try { location.replace(base + "/" + hash); } catch {} };
  // 宿主还没起好时，WebKit 会静默停在带路页；隔 1.5s 再跳。
  // macOS 首次安装可能先下载 Bun，30 秒不够；超过一轮后重新加载本页，
  // 让 Magpie 再次触发插件宿主启动，而不是永远停在 20/20。
  const timer = setInterval(() => {
    tries += 1;
    if (tries > 20) {
      clearInterval(timer);
      if (said) said.textContent = "本地服务暂未就绪，正在重新触发插件宿主启动…";
      setTimeout(() => { try { location.reload(); } catch { go(); } }, 1500);
      return;
    }
    if (said) said.textContent = "正在等待插件宿主启动… (" + tries + "/20)";
    go();
  }, 1500);
  go();
})();
