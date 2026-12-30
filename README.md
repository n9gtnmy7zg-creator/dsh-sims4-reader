# dsh-sims4-reader

[![GitHub](https://img.shields.io/badge/GitHub-dsh--sims4--reader-181717?logo=github)](https://github.com/n9gtnmy7zg-creator/dsh-sims4-reader)

给 [DeepSeek Harness](https://github.com/deepseek-ai) 用的《模拟人生4》存档读取插件：让聊天里的助手直接读你本机《模拟人生4》的存档——有几个家庭、各自多少钱、家里都有谁、某个小人现在什么心情、什么特质、什么职业、跟谁关系好。

**全程只读**：不写存档、不改游戏配置、不发网络请求。

## 功能

四个只读工具，装好后助手可以自己调用：

| 工具 | 说明 |
|---|---|
| `sims4_saves` | 列出本机所有《模拟人生4》存档（文件名、大小、修改时间） |
| `sims4_households` | 列出存档里的家庭：家庭名、资金、是否玩家家庭、成员列表 |
| `sims4_sims` | 列出模拟市民：姓名、年龄、性别、家庭、职业、特质/技能/关系数量；可按家庭筛选 |
| `sims4_sim` | 读某个模拟市民的完整档案：年龄、性别、心情、特质、喜好、职业、技能等级、心情条、资金、关系（好感 / 浪漫 / 情感）、已故/幽灵状态 |

默认读修改时间最新的存档；也可以指定存档文件。

## 安装

适用于 DeepSeek Harness 桌面版/Web 版（已在 **0.2.2-rc.5** 验证）。

1. 克隆或下载本仓库。
2. 在 DeepSeek Harness 里把插件目录作为 bundle 安装：
   - 让 agent 调用：`plugin_manager install_bundle <本仓库目录的绝对路径>`
   - 或在 **插件管理** 界面选择本地目录安装。
3. 确认插件已启用（`sims4-reader`），四个 `sims4_*` 工具就位。

```bash
git clone https://github.com/n9gtnmy7zg-creator/dsh-sims4-reader.git
```

> 实现说明：插件通过 `package.json` 的 `peerDependencies` 引用 DSH 的 `@deepseek-ai/dsh-tools`，并以 `dsh.bundle.patch` / `cordis.patch.yml` 注入一个 cordis 插件；解析逻辑跑在 DSH 自带的 Python 上，不需要额外安装依赖。

## 数据与解析

| 数据 | 来源 |
|---|---|
| 存档文件 | `文档\Electronic Arts\The Sims 4\saves\Slot_*.save`（默认取最新） |
| 解析 | 随插件打包的 [sims4mcp](https://github.com/FelixInBytes/sims4mcp) 解析器 + 纯 Python protobuf，跑在 DSH 自带的 Python 上 |
| 名字索引 | `%LOCALAPPDATA%\sims4mcp\names.json`（可选；中文名字与特质/技能/职业名靠它） |

没有名字索引时数据仍然完整可读，只是特质、技能、职业、心情等显示为十六进制 tuning ID。

## 名字索引（显示中文名字）

本机装了游戏的话，用 DSH 自带的 Python 运行一次 `sims4mcp build-names` 即可：

```powershell
$py  = "$env:USERPROFILE\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
$env:PYTHONPATH = "<本仓库目录>\py"
$game = "D:\Steam\steamapps\common\The Sims 4"   # 改成你的游戏安装目录

& $py -m sims4mcp build-names $game `
  (Get-ChildItem "$game\Data\Client", "$game\Delta" -Recurse -Filter "Strings_CHS_CN.package" -ErrorAction SilentlyContinue | ForEach-Object FullName)
```

会写入 `%LOCALAPPDATA%\sims4mcp\names.json`（约 1 MB）。之后 `sims4_sim` 等工具就会显示中文名。

> 说明：中文串包在 `Data\Client` 和 `Delta\<资料片>` 下，上面的命令会一并收集；`sims4mcp` 自带的 `simulation_packages()` 已在本仓库中打过补丁，能覆盖 `Delta` 下的资料片调优包。

## 已知限制

- 只解析存档本体（`.save`），不含 Mod 自定义内容的名字。
- 只支持《模拟人生4》本地存档；不连网、不做云存档。
- 存档越大解析越慢（首次约 1–2 秒）；每次工具调用都会重新解析当前存档。
- 只显示存档里已有的数据，不包含游戏运行时状态（如正在进行的动作）。

## 目录结构

```
dsh-sims4-reader/
  index.js            Host 插件入口（4 个 sims4_* 工具）
  cordis.patch.yml    bundle patch
  package.json
  locale/             界面文案
  docs/DETAIL.md      详细说明
  icon.svg
  py/
    sims4mcp/         存档解析器
    google/protobuf/  纯 Python protobuf
```

## 许可

本仓库插件部分采用 MIT License（见 `LICENSE`）。随插件打包的第三方代码见 `NOTICE`。

## 致谢

- [sims4mcp](https://github.com/FelixInBytes/sims4mcp)：存档解析器
- [Llama Logic](https://github.com/Llama-Logic/LlamaLogic)：`.proto` 定义（MIT）
- [protobuf](https://github.com/protocolbuffers/protobuf)：纯 Python 运行时（BSD-3-Clause）
- [DeepSeek Harness](https://github.com/deepseek-ai)：宿主与工具框架
