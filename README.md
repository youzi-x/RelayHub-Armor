# 🧩 RelayHub-破甲

面向 Magpie 的 RelayHub 定制插件，提供 RelayHub工作台、人格策略与快捷入口。

🏷️ **当前版本** `1.2.32-relayhub`

🌐 [RelayHub 中转站](https://relayhubcn.com/) · 💬 [加入游子Ai (RelayHub) QQ群](https://qm.qq.com/q/TEnvpsDDWM) · 📦 [下载完整安装包](https://github.com/youzi-x/RelayHub-Armor/releases/latest) · 📘 [安装教程](./安装教程.md)

## ✨ 功能

- Magpie 左侧菜单显示「RelayHub-破甲」，工作台显示「RelayHub工作台」。
- 工作台顶部提供一张含中转站主页和 QQ 群入口的 RelayHub 卡片。
- 支持选择内置人格策略、编辑和保存自定义人格。
- 可在插件页面查看模型、配置和运行状态。

## 📥 安装

适用于 Windows、Magpie 0.1.5918 或更高版本，以及 Node.js 24.14.1。

从 GitHub Releases 下载完整包 RelayHub-1.2.32-relayhub.zip，解压后将生成 RelayHub-破甲 文件夹。添加到 Magpie 时选择这个文件夹，或运行以下命令。

~~~powershell
magpie plugin add 'D:\RelayHub\RelayHub-破甲'
~~~

如果列表中已有旧目录注册的 RelayHub 插件，请先在 Magpie 的已安装页面移除旧注册，再添加解压后的新目录。

### 🔑 密钥配置

安装后直接打开工作台，无需在本插件填写密钥。工作台、人格设置和卡片链接可直接使用。模型请求默认走本机 Magpie 网关，插件预设密钥为 armor-local。实际调用需由网关接受该密钥。目标服务所需密钥在对应服务商或网关中配置。

## 🔄 更新

RelayHub-1.2.32-relayhub.zip 包含完整插件，可独立安装。RelayHub-update-1.2.32-relayhub.zip 用于更新 0.3.32-rela.6 基础版，使用时先运行包内的安装脚本。完整步骤见文末安装教程。[安装教程](./安装教程.md)
