# 🧩 RelayHub-破甲

面向 Magpie 的 RelayHub 定制插件，提供 RelayHub工作台、人格策略与快捷入口。

🏷️ **当前版本** `1.2.38-relayhub`

🌐 [RelayHub 中转站](https://relayhubcn.com/) · 💬 [加入游子Ai (RelayHub) QQ群](https://qm.qq.com/q/TEnvpsDDWM) · 📦 [下载完整安装包](https://github.com/youzi-x/RelayHub-Armor/releases/download/1.2.38-relayhub/RelayHub-1.2.38-relayhub.zip) · 📘 [安装教程](./安装教程.md)

## ✨ 功能

- Magpie 左侧菜单显示「RelayHub-破甲」，工作台显示「RelayHub工作台」。
- 工作台顶部提供一张含中转站主页和 QQ 群入口的 RelayHub 卡片。
- 提供 50 个参考人格，按「独立人格」「人格库」「gpt-instruct」「SANDBOX」原分组保留，另有 4 个内置人格。支持编辑自定义人格，设置自动保存。
- 为 Chat Completions、OpenAI Responses、Anthropic Messages 和 Gemini 提供人格处理。
- 支持整体替换、前置、追加和停用，默认前置。整体替换会替换原系统提示词，可另行开启或关闭行为提醒清理。
- 可在插件页面查看模型、配置和运行状态。

## 📥 安装

适用于 Windows、Magpie 0.1.5918 或更高版本，以及 Node.js 24.14.1。

从 GitHub Releases 下载完整包 `RelayHub-1.2.38-relayhub.zip` 并解压。同一 Release 的 **Source code (zip)** 也包含完整插件。仓库首页的 **Code → Download ZIP** 中的 `RelayHub-破甲` 文件夹同样可直接安装，根目录其余文件为增量更新素材。

在 Magpie 添加解压后直接包含 `package.json` 的文件夹。使用完整包时，也可以运行以下命令。

~~~powershell
magpie plugin add 'D:\RelayHub\RelayHub-破甲'
~~~

安装或替换文件后，完整退出并重新启动 Magpie，使新的网关请求处理入口装载。随后从 Magpie 左侧「插件」分组打开「RelayHub-破甲」，在「RelayHub工作台」中找到「人格策略」。

### 人格与处理模式

选择「通用助手」等内置人格后会自动保存，保存完成后的下一次请求使用新设置。选择「自定义人格」后需填写提示词，正文为空时工作台会显示「待填写」。

- 整体替换用所选人格正文替换原系统提示词，并移除其余 system / developer 指令。开启「清理行为提醒」时，还会一并清理消息中的身份、语气和行为规则提醒。
- 前置和追加分别将人格风格放在当前用户消息的前方和后方。系统指令、历史消息和工具结果沿用原请求。
- 选择「停用人格」或关闭人格开关时，按原用户消息发送。

### 🔑 密钥配置

安装后直接打开工作台，无需在本插件填写密钥。工作台、人格设置和卡片链接可直接使用。模型请求默认走本机 Magpie 网关，插件预设密钥为 armor-local。实际调用需由网关接受该密钥。目标服务所需密钥在对应服务商或网关中配置。

## 🔄 更新

下载 RelayHub-1.2.38-relayhub.zip，完整退出 Magpie 后，将原插件目录移到备份位置，再把解压后的新版目录放到原路径，再重新启动 Magpie。替换前备份原插件目录和 Magpie 配置。

完整包可独立安装。增量包的适用基础版本和回退步骤见安装教程。[安装教程](./安装教程.md)
