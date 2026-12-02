# EVE 反应排产分析

EVE Online 反应链的数据与排产分析项目。已完成 **CCP SDE 配方数据落库** + **8 艘船的 v2 反应排产**（克洛诺斯、海神、海军凤凰、盖亚、狂徒、埃拉兹、夜神、俄洛巴斯），覆盖建筑布局、每日登录产能、EIV/作业税、运输趟数与成本。

## 目录

```text
EVE反应排产分析/
├── README.md
├── data/
│   └── recipes.source.json          # 配方源文件（由脚本生成）
├── docs/
│   ├── 反应成本与时间模型.md          # 时间 / EIV / 税率 / 运输公式
│   ├── 反应排产方法总结与评估.md      # 方法、优点、局限、改进优先级
│   ├── 物流优化排产总纲.md            # 布局、体积、逐船趟数
│   ├── 单星系单阿塔诺产线分配.md      # 1+n 角色、10N 线的产线分配
│   ├── 多星系多角色排产公式.md        # M 星系 × N 角色 × 10 线的公式
│   ├── 合成物中间产物分析.md
│   ├── 混合聚合物反应分析.md
│   └── 排产/
│       ├── 克洛诺斯级反应排产方案.md
│       ├── 海神级混合聚合物排产.md
│       ├── 海军凤凰级反应排产.md
│       ├── 盖亚级反应排产.md
│       ├── 狂徒级反应排产.md
│       ├── 埃拉兹级反应排产.md
│       ├── 夜神级反应排产.md
│       └── 俄洛巴斯级反应排产.md
└── .opencode/skills/
    └── eve-reaction-recipes/
        ├── SKILL.md                 # 项目技能：数据来源与抓取规则
        └── scripts/
            └── fetch-recipes.mjs    # SDE 抓取脚本（Node.js >= 18）
```

## 文档导航

| 文档 | 内容 |
|---|---|
| `docs/反应成本与时间模型.md` | 单批时间、日产能、天数、EIV、作业税、0.1% 敏感性、运输趟数与 2e/趟 |
| `docs/反应排产方法总结与评估.md` | 两套布局口径、9 个对象结果、总成本对比、优点/局限/成熟度/改进优先级 |
| `docs/物流优化排产总纲.md` | 体积原则、各船实际物流流、逐船趟数、可优化项 |
| `docs/单星系单阿塔诺产线分配.md` | 1+n 角色、10N 线池化；单族/双族分配规则；N=1–6 结果 |
| `docs/多星系多角色排产公式.md` | M 星系 × N 角色 × 10 线：聚合层天数、装线规则、SCI/运输成本公式 |
| `docs/排产/*.md` | 每艘船的 v2 正式排产 + v1 对照 |
| `docs/合成物中间产物分析.md` | 合成物/中间体基础数据 |
| `docs/混合聚合物反应分析.md` | 混合聚合物单级反应与气体体积 |

## v2 排产口径（摘要）

**低安三系统 Athanor**（克洛诺斯、海神、海军凤凰、盖亚、狂徒、埃拉兹）：

- 候选星系由用户给定，**高安（`sec≥0.5`）不能反应，直接排除**；
- 示例 3 个星系：Composite / Hybrid / Biochemical 各 1 座 Athanor；
- 每座 1 角色 10 线，T1 时间效率插 → **TE 38%（低安）/ 42%（00·WH），ME 0**；
- 登录间隔 20h、2h/天、4h 窗口；按配方最小技能。

**00 两系统 Tatara**（夜神、俄洛巴斯）：

- 候选集同样由用户给定，排除高安；
- 示例 2 个星系各 1 座 Tatara，三个反应服务模块都装；
- 每座 1 件 T1 L-Set Reactor Efficiency I → **TE 56.5%，ME 4.2%**；
- 3 角色按 2+1 分配：A 20 线、B 10 线，共 30 线。

> 另一种布局：**单星系单 Athanor + 10N 线**（N=1+n 角色），三族产线池化，无跨系统转运。  
> 分配规则与 N=1–6 结果见 `docs/单星系单阿塔诺产线分配.md`。
>
> 多星系版本：**M 个星系、N 个角色（总 10N 线）**，天数按 10N 池算，多一层装线和跨系统运输；公式见 `docs/多星系多角色排产公式.md`。

**成本与目标：**

> **本模型只算反应段**：反应作业税 + 运输 + 人工小时；材料成本、制造环节作业税、T1 船体/BPC、市场摩擦、资金占用、风险不计，由其他模型处理。

```text
每个星系 `s_s` 从 ESI 取（示例 0.41%），SCC 4%，f = 0 → `k_s = s_s + 0.04 + f_s`
EIV_s = Σ（该星系反应作业的 ME0 基础材料 × ESI adjusted_price）
C_job = Σ_s EIV_s × k_s
运输费 = 趟数 × 2e
1 趟   = 一次单向满仓运输（1,000,000 m³）
趟数   = Σ_leg ceil(航段体积 / 1,000,000)
人工   = 只计小时，不折 ISK
目标   = 先最小化 H，再最小化（C_job + 运输费）
```

> 运输按航段分别取整：供应点→Composite、供应点→Hybrid、Hybrid→Composite 不能合并。

## 排产结果速览

| 船型 | 批次 | 天数 | 人工 H | 运输趟数 | 运输费 | 作业税 | 合计 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 克洛诺斯 | 818 | 8 | 16.0h | 1 | 2e | 0.26e | 2.26e |
| 海神（4 子系统） | 42 | 1 | 2.0h | 2 | 4e | 0.05e | 4.05e |
| 海神（12 子系统） | 74 | 1 | 2.0h | 2 | 4e | 0.09e | 4.09e |
| 海军凤凰 | 830 | 8 | 16.0h | 3 | 6e | 0.34e | 6.34e |
| 盖亚 | 3,634 | 33 | 66.0h | 1 | 2e | 1.48e | 3.48e |
| 狂徒 | 5,331 | 48 | 96.0h | 1 | 2e | 2.27e | 4.27e |
| 埃拉兹 | 133 | 3 | 6.0h | 1 | 2e | 0.05e | 2.05e |
| 夜神 | 10,478 | 22 | 44.0h | 4 | 8e | 6.02e | 14.02e |
| 俄洛巴斯 | 27,978 | 59 | 118.0h | 6 | 12e | 10.72e | 22.72e |

> 低安小船运输费占总成本 89–99%；00 大船作业税仍占 47–53%。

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
   - 参考价格：`GET /v1/markets/prices/`；EIV 用其中的 `adjusted_price`，不是市场买入价
   - 市场订单：`GET /v1/markets/{region_id}/orders/`
   - 系统成本指数：`GET /v3/industry/systems/`（`cost_indices` 里的 `reaction`）
3. **不要假设每条配方都有燃料块**。增压氧化剂、强化碳纤维没有燃料块，而是额外消耗 1 个富氧有机溶剂；输入数量也有 3～5 种不等。
4. **反应配方本体是物品**，但排产时通常视为一次性获得，不计入每轮材料消耗。
5. **中文名直接取 SDE** 的 `name.zh`，不需要额外维护汉化表。

## 已完成 / 待办

**已完成：**

- 配方数据从 SDE 落库并可复现（119 条反应配方、307 个物品）；
- 8 艘船的 v2 反应排产：批次、line-days、天数、人工 H、EIV、作业税、运输趟数；
- 统一成本与时间模型（`docs/反应成本与时间模型.md`）；
- 方法总结与成熟度评估（`docs/反应排产方法总结与评估.md`）；
- 物流布局与逐船趟数（`docs/物流优化排产总纲.md`）；
- 单星系单 Athanor、1+n 角色 / 10N 线的产线分配（`docs/单星系单阿塔诺产线分配.md`）；
- 多星系多角色（M 星系 × N 角色）的聚合/装线/成本公式（`docs/多星系多角色排产公式.md`）。

**待办：**

- **材料成本**：月球矿、气体、燃料块、商品按实际买入/自采成本；
- **市场费用**：broker fee、sales tax、买卖价差；
- **供应约束**：气体/矿物/燃料上限，采气/采矿时间；
- **运输市场价/风险**：`2e/趟` 是固定假设，后续按合同市场价、体积、距离、风险浮动；
- **流水线调度与自动求解**：按 line-days / 配方数 / 税 / 运输做多目标分配；
- **滚动更新**：从 ESI 刷新 adjusted_price 和 SCI，按周更新长工期项目。

## 备选数据源

- Fuzzwork SDE 镜像：<https://www.fuzzwork.co.uk/dump/latest/>（CSV / SQLite / MySQL / PostgreSQL）
- 官方整包 zip：`eve-online-static-data-latest-jsonl.zip` / `-yaml.zip`
- EVE University Wiki Reactions：<https://wiki.eveuniversity.org/Reactions>（人工核对用）
