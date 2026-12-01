---
name: EVE 反应配方数据
description: 从 CCP 官方 SDE API 获取 EVE Online 反应配方（复合反应、中间体、混合聚合物、生化、分子锻造），生成排产用的配方源文件。当用户提到 "EVE 反应配方"、"月球反应"、"复合反应"、"反应排产"、"更新配方数据"、"SDE 配方" 时使用。
---

# EVE 反应配方数据（eve-reaction-recipes）

本技能负责维护项目根目录的 `data/recipes.source.json`，数据来自 CCP 官方 SDE API，供排产分析读取。

## 快速使用

在项目根目录执行：

```powershell
node .opencode/skills/eve-reaction-recipes/scripts/fetch-recipes.mjs
```

默认输出 `data/recipes.source.json`。可选参数：

```powershell
node .opencode/skills/eve-reaction-recipes/scripts/fetch-recipes.mjs --out data/recipes.source.json --concurrency 8
node .opencode/skills/eve-reaction-recipes/scripts/fetch-recipes.mjs --base https://sde.evetech.net/tranquility/20261127T110709Z/
```

要求 Node.js ≥ 18（使用全局 `fetch`）。脚本只依赖标准库和网络，不需要 `npm install`。

## 数据源

官方 SDE API 入口：

```text
https://sde.evetech.net/tranquility/latest/
```

入口返回 `release`、`buildNumber` 和每张表的 URL。脚本会固定到入口返回的 release URL 再抓取，避免 `latest` 在运行过程中滚动导致版本混用。

需要的表：

| 表 | 用途 |
|---|---|
| `blueprints.jsonl` | 所有蓝图/配方，反应在 `activities.reaction` |
| `types.jsonl` / `types/{typeID}.json` | 物品中英文名、体积、`groupID`、`marketGroupID`、`published` |
| `groups.jsonl` | 分组名（`Composite`、`Intermediate Materials` 等）及 `categoryID` |
| `categories.jsonl` | 分类名（`Material`、`Ship` 等） |
| `marketGroups.jsonl` | 市场分组名 |
| `industryActivities.jsonl` | 活动定义；`activityID = 9` 为 Reactions |

单条物品示例：

```text
https://sde.evetech.net/tranquility/latest/types/16672.json
```

`types` 里自带 `name.zh`，中文名直接用官方字段，不要另建汉化表。

## 抓取规则（硬性）

1. **只取反应活动**：筛选 `blueprints` 中存在 `activities.reaction` 的记录。
2. **排除未发布测试蓝图**：配方本体类型必须满足 `published !== false`。SDE 中存在 `Test Reaction Blueprint`（typeID `45732`，产出 20 碳化钨），不排除会多算一条。
3. **按产物分组分类**，映射如下：

   | 产物分组（`groups.name.en`） | category |
   |---|---|
   | `Composite` | `composite` |
   | `Intermediate Materials` | `intermediate` |
   | `Hybrid Polymers` | `hybrid-polymer` |
   | `Biochemical Material` | `biochemical` |
   | `Molecular-Forged Materials` | `molecular-forged` |
   | `Unrefined Mineral` | `unrefined-mineral` |

4. **不要假设配方形状**：
   - 输入可能有 3～5 种；
   - 不是所有配方都有燃料块；增压氧化剂、强化碳纤维没有燃料块，额外消耗 1 个富氧有机溶剂；
   - 产出数量从 10 到 10,000 不等；
   - 反应时间以 `timeSec` 字段为准，不要按产物类别猜。
5. **材料量是 0% ME 的基础量**，不要把建筑插槽加成写进源文件。
6. **源文件保持可复现**：保留 `source.release`、`source.buildNumber`、`source.pinnedBase` 和六张表的 pinned URL。

## 输出契约

`data/recipes.source.json`：

```json
{
  "schemaVersion": 1,
  "generatedAt": "<ISO 时间>",
  "source": {
    "name": "CCP EVE Online Static Data Export (SDE)",
    "indexUrl": "https://sde.evetech.net/tranquility/latest/",
    "release": "20261127T110709Z",
    "buildNumber": 3754864,
    "releaseDate": "2026-11-27T11:07:09Z",
    "pinnedBase": "https://sde.evetech.net/tranquility/20261127T110709Z/",
    "tables": {}
  },
  "counts": {
    "reactionBlueprints": 119,
    "items": 307,
    "byCategory": {}
  },
  "categories": {},
  "items": {},
  "recipes": []
}
```

- `items[typeID]`：`name.en` / `name.zh`、`group`、`category`、`marketGroup`、`volume`、`portionSize`、`basePrice`、`published`。
- `recipes[]`：`blueprintTypeID`、`category`、`timeSec`、`maxProductionLimit`、`inputs`、`outputs`、`skills`。
- `inputs` / `outputs` 元素：`{ "typeID": number, "qty": number }`。
- `skills` 元素：`{ "typeID": number, "level": number }`。

## 更新后校验

脚本会打印 release、配方数、物品数和分类统计。至少检查：

- `recipes.length` 与 `counts.reactionBlueprints` 一致；
- 每条配方都有非空 `inputs`、`outputs`、`timeSec`；
- `category` 不为 `unknown`（脚本会对 unknown 发警告）；
- 分类统计与当前版本一致。当前已核对数据（release `20261127T110709Z` / build `3754864`）：

  | category | 数量 |
  |---|---:|
  | `composite` | 17 |
  | `intermediate` | 41 |
  | `hybrid-polymer` | 9 |
  | `biochemical` | 32 |
  | `molecular-forged` | 12 |
  | `unrefined-mineral` | 8 |
  | 合计 | 119 |

  CCP 更新后数量可能变化，以上仅作为回归基线，不要写进业务代码当常量。

快速抽查：

```powershell
node -e "const d=require('./data/recipes.source.json');console.log(d.source.release,d.counts);console.log(d.recipes.find(r=>d.items[r.outputs[0].typeID].name.zh==='碳化钨'))"
```

## 常见坑

- **`latest` 会滚动**：需要复现时用 `pinnedBase`，或显式传 `--base <release URL>`。
- **测试蓝图**：`Test Reaction Blueprint`（45732）未发布，必须过滤。
- **Unrefined 配方**：`Unrefined X` 是换矿配方，不属于 T2 月球主链；需要主链时按产物英文名前缀过滤。
- **特殊复合材料**：增压氧化剂、强化碳纤维没有燃料块。
- **ME/TE 不在 SDE**：建筑插槽、技能、建筑加成在排产层计算。
- **价格不在 SDE**：走 ESI：
  - `GET /v1/markets/prices/`
  - `GET /v1/markets/{region_id}/orders/`
  - `GET /v3/industry/systems/`（`cost_indices` 的 `reaction`）
- **不要爬游戏客户端或第三方页面替代 SDE**：SDE 是官方权威源；第三方只用于人工核对。

## 备选来源

如果 SDE API 不可用：

- 官方整包：`eve-online-static-data-latest-jsonl.zip` / `-yaml.zip`。YAML 版本看 `fsd/blueprints.yaml`（旧版为 `industryActivityProducts.yaml` + `industryActivityMaterials.yaml` + `invTypes.yaml` + `invGroups.yaml`）。
- Fuzzwork 镜像：<https://www.fuzzwork.co.uk/dump/latest/>，提供 CSV、SQLite、MySQL、PostgreSQL 整包，适合用 SQL 连表。
- 人工核对：<https://wiki.eveuniversity.org/Reactions>。

切到备选源时，仍需保持本技能的输出契约（`items` + `recipes` + `source` 元数据），不要把上游表结构直接暴露给排产代码。

## 排产层扩展建议

- 递归展开：目标产物 → 中间体 → 月球矿 / 燃料块 / 矿物。
- 槽位模型：反应槽位、建筑数量、批次时间、交付周期。
- 成本模型：ME/TE、系统成本指数、燃料、运输体积、税费。
- 多产物共享中间体时的平衡与瓶颈。
- 用 ESI 定时刷新价格，和本文件分离（源文件只存静态配方）。
