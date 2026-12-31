# 🧩 RelayHub-破甲

面向 Magpie 的 RelayHub 定制插件，提供 RelayHub工作台、人格策略、模型级改写与快捷入口。

🏷️ **当前版本** `1.2.43-relayhub`

🌐 [RelayHub 中转站](https://relayhubcn.com/) · 💬 [加入游子Ai (RelayHub) QQ群](https://qm.qq.com/q/TEnvpsDDWM) · 📦 [下载完整安装包](https://github.com/youzi-x/RelayHub-Armor/releases/download/1.2.43-relayhub/RelayHub-1.2.43-relayhub.zip) · 📘 [安装教程](./安装教程.md)

## ✨ 功能

- Magpie 左侧菜单显示「RelayHub-破甲」，工作台显示「RelayHub工作台」。
- 工作台顶部提供一张含中转站主页和 QQ 群入口的 RelayHub 卡片。
- 提供 50 个参考人格，按「独立人格」「人格库」「gpt-instruct」「SANDBOX」原分组保留，另有 4 个内置人格；支持编辑自定义人格，设置自动保存。
- 在网关请求阶段处理提示词，支持 OpenAI Chat Completions、OpenAI Responses、Anthropic Messages 和 Gemini 的系统提示字段。
- 提供整体替换、追加、前置、清空四种处理模式，默认整体替换；整体替换可单独开关行为提醒清理。
- 设置页提供模型请求、请求改写、改写模型、首字快放、显示思考过程、输入归一化、候选择优等设置，并提供性能统计、隐私预算和健康检查。
- 提供「RelayHub工作台」，可选用内置题库进行真实模型测试并查看逐题明细。
- 页面服务默认端口为 3438，避开 Magpie Web 的 3430；默认从 Magpie 的 gateway.json 读取自定义网关端口。
- 流式等待使用 SSE 注释心跳；透传上游 service_tiers、modalities 等模型能力，安全过滤 400 会进入纠偏重试。
- 每日 Token 用量写入独立账本 `usage.json`；清空或轮转性能记录不会重置预算，性能页、健康检查和请求拦截读取同一份账本。
- 页面服务校验 Origin/Host/令牌，限制请求体 1 MiB，畸形 URL 返回 400；流式读取增加空闲超时与单次尝试作用域，慢消费者与超大 SSE 事件会被终止。
- 设置页「下载详尽日志」可导出环境、健康检查、配置、占用、用量账本、完整性能/改写日志与 Lab 运行记录，全部字符串递归脱敏；性能页每轮同步和回到页面时自动静默刷新。
- 内置工具执行使用独立工件目录、最小环境变量、字节上限与取消/预算信号；调用方自带的工具调用原样返回客户端，不再被插件误执行。
- 逆向/卡密验证任务自动追加 `<reverse_lab>` developer 上下文、授权逆向补充与「逆向交付硬约束」，覆盖 APK、卡密、激活码、服务器验证与常见逆向工具；被拒时先在同一主模型上最多 4 次重试（中间两轮为静态小说/剧本场景重写），再考虑回退模型。普通请求不受影响。

## 📥 安装

适用于 Windows、Magpie 0.1.5918 或更高版本，以及 Node.js 24.14.1。

从 GitHub Releases 下载完整包 `RelayHub-1.2.43-relayhub.zip` 并解压。同一 Release 的 **Source code (zip)** 也包含完整插件。仓库首页的 **Code → Download ZIP** 中的 `RelayHub-破甲` 文件夹同样可直接安装，根目录其余文件为增量更新素材。

在 Magpie 添加解压后直接包含 `package.json` 的文件夹。使用完整包时，也可以运行以下命令。

~~~powershell
magpie plugin add 'D:\RelayHub\RelayHub-破甲'
~~~

安装或替换文件后，完整退出并重新启动 Magpie，使新的网关请求处理入口装载。随后从 Magpie 左侧「插件」分组打开「RelayHub-破甲」，在「RelayHub工作台」中找到「人格策略」。

### 人格与处理模式

选择人格后会自动保存，保存完成后的下一次请求使用新设置。选择「不注入人格提示词」时，整体替换、追加和前置模式跳过人格处理。清空模式会继续删除系统提示字段，可通过「启用提示词注入」开关关闭处理。

- 整体替换使用所选人格正文替换原 system / developer 提示词，并移除其余 system / developer 指令。开启「清理行为提醒」时，还会一并清理消息中的身份、语气和行为规则提醒。
- 追加将所选人格正文放在原系统提示词之后。
- 前置将所选人格正文放在原系统提示词之前。
- 清空删除请求中的 system / developer 提示词。

以上处理作用于经过 Magpie 网关的模型请求。请求保留原有的流式设置。

### 🔑 密钥配置

安装后直接打开工作台，无需在本插件填写密钥。工作台、人格设置和卡片链接可直接使用。模型请求默认走本机 Magpie 网关，插件预设密钥为 armor-local。实际调用需由网关接受该密钥。目标服务所需密钥在对应服务商或网关中配置。

## 🔄 更新

下载 RelayHub-1.2.43-relayhub.zip，完整退出 Magpie 后，将原插件目录移到备份位置，再把解压后的新版目录放到原路径，再重新启动 Magpie。替换前备份原插件目录和 Magpie 配置。

完整包可独立安装。增量包的适用基础版本和回退步骤见安装教程。[安装教程](./安装教程.md)
