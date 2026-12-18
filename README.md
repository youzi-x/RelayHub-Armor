# RelayHub-破甲

适用于 Magpie 的 RelayHub 定制插件，提供人格选择、配置管理、运行状态查看和 RelayHub工作台。

**当前版本 1.2.32-relayhub**

[访问 RelayHub 中转站](https://relayhubcn.com/) · [加入游子Ai (RelayHub) QQ群](https://qm.qq.com/q/TEnvpsDDWM) · [下载更新包](https://github.com/youzi-x/RelayHub-Armor/releases/latest) · [安装教程](./安装教程.md)

本仓库提供版本增量更新，安装目标为完整的 RelayHub-破甲 0.3.32-rela.6 插件目录。

## RelayHub 模型 API 中转服务

访问 RelayHub 官网，查看模型 API 中转服务与接入信息。欢迎加入「游子Ai (RelayHub)」QQ群，交流使用体验、反馈问题。

- **中转站官网** [前往 RelayHub](https://relayhubcn.com/)
- **QQ 交流群** [加入游子Ai (RelayHub)](https://qm.qq.com/q/TEnvpsDDWM)

## 功能概览

| 功能 | 说明 |
| --- | --- |
| RelayHub 品牌界面 | Magpie 左侧菜单显示「RelayHub-破甲」，工作台显示「RelayHub工作台」。 |
| 单卡片双链接 | 同一张 RelayHub 卡片内提供「访问主页」和「加入QQ群」两个独立入口。 |
| 人格选择 | 支持自动、通用助手、编程工程师、代码审查、技术写作、自定义及导入的人格选项。 |
| 自定义人格 | 编辑提示词并自动保存，支持切换后继续使用自定义内容。 |
| 运行状态 | 在插件页面查看配置、模型列表、记录与性能信息。 |

## 安装

### 环境要求

- Windows。
- Magpie 0.1.5918 或更高版本。
- Node.js，安装脚本已在 24.14.1 环境验证。[下载 Node.js](https://nodejs.org/zh-cn/download)

### 首次安装

首次安装需要先准备完整基础包，再下载本仓库发布的版本更新包。

| 文件 | 用途 |
| --- | --- |
| 已有的 RelayHub-armor-0.3.32-rela.6.zip 完整基础包 | 提供插件主体，需另行准备。 |
| 本仓库发布的 1.2.32-relayhub 版本更新包 | 应用当前版本的品牌界面和双链接。具体文件名见安装教程。 |

退出 Magpie，将基础包解压到 D:\RelayHub\base，将增量包解压到 D:\RelayHub\brand-update，然后在 PowerShell 中执行以下命令。

~~~powershell
Set-Location -LiteralPath 'D:\RelayHub\brand-update'
node .\apply-brand.mjs 'D:\RelayHub\base\rela-armor'
magpie plugin add 'D:\RelayHub\base\rela-armor'
~~~

安装成功后重新打开 Magpie，进入「RelayHub-破甲」页面。使用其他解压位置时，请替换命令中的路径。解压、版本核对和常见报错处理见完整教程。[查看安装教程](./安装教程.md)

### 已有插件更新

增量安装脚本会校验完整基础包中 package.json、service.mjs 和 page/ui.html 的文件内容。基准版本为 0.3.32-rela.6。

已经应用过较早品牌增量包时，先使用上一包的安装脚本和备份回退，再从独立解压目录应用新版。安装后请保存增量包解压目录、backup-* 备份目录和插件路径，供后续回退使用。

## 使用

1. 打开 Magpie 左侧的「RelayHub-破甲」。
2. 在「设置」页面选择人格，或填写自定义内容。
3. 在插件页面查看模型、配置和运行状态。
4. 点击顶部卡片的「访问主页」或「加入QQ群」，通过系统浏览器打开对应页面。

## 回退

退出 Magpie，在安装本次增量包时使用的原解压目录执行以下命令。

~~~powershell
node .\apply-brand.mjs 'D:\RelayHub\base\rela-armor' --restore
~~~

脚本会从对应 backup-* 目录恢复三个文件，并移除本次添加的品牌模块。回退步骤与文件匹配要求见安装教程。[查看回退说明](./安装教程.md)

