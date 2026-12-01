# EVE 反应排产分析

EVE Online 反应链的数据与排产分析项目。当前阶段先把**配方数据**从 CCP 官方 SDE 落成可复现的源文件，后续再在其上做中间体平衡、槽位排程、成本与运输分析。

## 目录

```text
EVE反应排产分析/
├── README.md
├── data/
│   └── recipes.source.json          # 配方源文件（由脚本生成）
└── .opencode/skills/
    └── eve-reaction-recipes/
        ├── SKILL.md                 # 项目技能：数据来源与抓取规则
        └── scripts/
            └── fetch-recipes.mjs    # SDE 抓取脚本（Node.js >= 18）
```

## 数据来源

- 官方 SDE API：<https://sde.evetech.net/tranquility/latest/>
- 当前文件记录的版本：见 `data/recipes.source.json` 的 `source.release` / `source.buildNumber`
- 已核对：release `20261127T110709Z`，build `3754864`

SDE 是官方静态数据，配方、物品名称、体积、分组都在里面；市场价格和系统成本指数不在 SDE，需要另接 ESI。

## 更新配方

在项目根目录执行：

```powershell
node .opencode/skills/eve-reaction-recipes/scripts/fetch-recipes.mjs
```

可选参数：

```powershell
node .opencode/skills/eve-reaction-recipes/scripts/fetch-recipes.mjs `
  --out data/recipes.source.json `
  --concurrency 8
```

脚本流程：

1. 从 `latest/` 解析出当前 release，并固定到该 release 的 URL，避免抓取过程中版本漂移。
2. 拉取 `blueprints.jsonl`，只保留存在 `activities.reaction` 的蓝图。
3. 用配方本体类型的 `published` 字段排除未发布的测试蓝图。
4. 按产物所在分组分类，再补齐所有输入/输出/技能物品的中英文名、体积、分组、市场分组。
5. 写出 `data/recipes.source.json` 并打印分类统计。

## 数据口径

当前 TQ 数据下共有 **119 条已发布反应配方**：

| category | SDE 分组 | 数量 |
|---|---|---:|
| `composite` | Composite | 17 |
| `intermediate` | Intermediate Materials | 41 |
| `hybrid-polymer` | Hybrid Polymers | 9 |
| `biochemical` | Biochemical Material | 32 |
| `molecular-forged` | Molecular-Forged Materials | 12 |
| `unrefined-mineral` | Unrefined Mineral | 8 |
| **合计** | | **119** |

说明：

- `intermediate` 里包含 21 条常规中间体、3 条特殊中间体（碳纤维、富氧有机溶剂、热固性聚合物）和 17 条 `Unrefined X` 换矿配方。
- `composite` 是月球反应主链的最终产物，共 17 种，包括 2023 年后加入的增压氧化剂、强化碳纤维。
- 只做 T2 月球主链时，应排除产物名以 `Unrefined` 开头的配方；`hybrid-polymer` / `biochemical` / `molecular-forged` 属于 T3、增效剂、神经链接增强剂线路。
- 数量会随 CCP 版本变化，脚本每次运行都会重新统计，不要把上表当常量写死。

## 源文件结构

`data/recipes.source.json` 顶层字段：

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-01T03:59:30.798Z",
  "source": {
    "release": "20261127T110709Z",
    "buildNumber": 3754864,
    "pinnedBase": "https://sde.evetech.net/tranquility/20261127T110709Z/"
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

- `items`：以 `typeID` 为键的物品表，包含 `name.en` / `name.zh`、`group`、`category`、`marketGroup`、`volume`、`portionSize`、`basePrice`、`published`。
- `recipes`：一条配方包含 `blueprintTypeID`、`category`、`timeSec`、`maxProductionLimit`、`inputs`、`outputs`、`skills`；`inputs` / `outputs` 使用 `{ "typeID": ..., "qty": ... }`。
- `timeSec` 是单次反应基础时间；材料量是 0% ME 的基础量。

示例（碳化钨）：

```json
{
  "blueprintTypeID": 46207,
  "category": "composite",
  "timeSec": 10800,
  "maxProductionLimit": 1000,
  "inputs": [
    { "typeID": 4051, "qty": 5 },
    { "typeID": 16657, "qty": 100 },
    { "typeID": 16661, "qty": 100 }
  ],
  "outputs": [{ "typeID": 16672, "qty": 10000 }],
  "skills": [{ "typeID": 45746, "level": 3 }]
}
```

即：100 轧制钨合金 + 100 硫酸 + 5 氮燃料块 → 10,000 碳化钨，基础 3 小时，反应理论 3 级。

## 重要说明

1. **SDE 不含 ME/TE**。建筑插槽、技能时间减免、建筑加成都要在排产层另外建模；SDE 给的是基础材料量和基础时间。
2. **价格和成本指数走 ESI**：
   - 参考价格：`GET /v1/markets/prices/`
   - 市场订单：`GET /v1/markets/{region_id}/orders/`
   - 系统成本指数：`GET /v3/industry/systems/`（`cost_indices` 里的 `reaction`）
3. **不要假设每条配方都有燃料块**。增压氧化剂、强化碳纤维没有燃料块，而是额外消耗 1 个富氧有机溶剂；输入数量也有 3～5 种不等。
4. **反应配方本体是物品**，但排产时通常视为一次性获得，不计入每轮材料消耗。
5. **中文名直接取 SDE** 的 `name.zh`，不需要额外维护汉化表。

## 后续排产方向

- 目标产物 → 中间体 → 月球矿 / 燃料块 / 矿物的递归展开
- 反应槽位、建筑数量、批次与交付周期排程
- ME/TE、系统成本指数、燃料、运输体积的成本模型
- 多产物共享中间体的平衡与瓶颈分析
- 从 ESI 刷新价格，输出每日/每周排产建议

## 备选数据源

- Fuzzwork SDE 镜像：<https://www.fuzzwork.co.uk/dump/latest/>（CSV / SQLite / MySQL / PostgreSQL）
- 官方整包 zip：`eve-online-static-data-latest-jsonl.zip` / `-yaml.zip`
- EVE University Wiki Reactions：<https://wiki.eveuniversity.org/Reactions>（人工核对用）
