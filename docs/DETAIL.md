# 模拟人生4 存档读取（sims4_*）

给 DSH 增加 4 个只读工具，让聊天里的助手能直接读本机《模拟人生4》的存档数据，而不是靠翻文件。

## 它回答什么

- 本机有哪些存档、哪个最新（`sims4_saves`）
- 存档里有哪些家庭、各自多少钱、谁是玩家家庭、家里都有谁（`sims4_households`）
- 所有模拟市民的姓名、年龄、性别、家庭、职业、特质/技能/关系数量（`sims4_sims`）
- 某个模拟市民的完整档案：特质、喜好、职业、技能等级、心情条、资金、和别人的关系（好感 / 浪漫 / 情感），以及已故/幽灵状态（`sims4_sim`）

## 数据从哪来

| 数据 | 来源 |
|---|---|
| 存档文件 | `文档\Electronic Arts\The Sims 4\saves\Slot_*.save`，默认取修改时间最新的一个 |
| 解析 | 随插件打包的 [sims4mcp](https://github.com/FelixInBytes/sims4mcp) 解析器（MIT）+ 纯 Python protobuf，跑在 DSH 自带的 Python 上，不装任何东西 |
| 名字索引 | `%LOCALAPPDATA%\sims4mcp\names.json`（可选；由 sims4mcp 的 `build-names` 从游戏目录生成） |

整个过程只读，不写存档、不发网络请求、不改游戏配置。

## 怎么用

装好后直接问助手，例如：

- 「我模拟人生4现在有几个家庭？」
- 「小雪 温现在是什么情况？」
- 「存档里有哪些人？列一下」
- 「看看最新存档里各个家庭多少钱」

也可以直接调工具：先 `sims4_saves` 看存档，再 `sims4_households` / `sims4_sims` / `sims4_sim`。

## 限制

- **特质、技能、职业等显示为十六进制 tuning ID**，除非本机已生成名字索引（`%LOCALAPPDATA%\sims4mcp\names.json`）。索引可以从游戏安装目录运行 sims4mcp 的 `build-names` 生成；没生成时数据本身仍然完整可读。
- 只解析存档本体（.save），不含 Mod 自定义内容的名字。
- 只支持《模拟人生4》本地存档；不连网、不做云端存档。
- 存档越大解析越慢（首次读约 1–2 秒），每次工具调用都会重新解析当前存档。
