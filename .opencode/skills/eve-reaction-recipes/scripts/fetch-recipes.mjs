#!/usr/bin/env node
/**
 * Fetch EVE Online reaction recipes from the official SDE API and write a
 * scheduling-friendly source file.
 *
 * Usage (run from the project root):
 *   node .opencode/skills/eve-reaction-recipes/scripts/fetch-recipes.mjs
 *   node .opencode/skills/eve-reaction-recipes/scripts/fetch-recipes.mjs --out data/recipes.source.json
 *   node .opencode/skills/eve-reaction-recipes/scripts/fetch-recipes.mjs --base https://sde.evetech.net/tranquility/20261127T110709Z/
 *
 * Requires Node.js >= 18 (global fetch).
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const INDEX_URL = opt('--base', process.env.SDE_BASE || 'https://sde.evetech.net/tranquility/latest/');
const OUT_PATH = resolve(process.cwd(), opt('--out', 'data/recipes.source.json'));
const CONCURRENCY = Math.max(1, Number(opt('--concurrency', '8')) || 8);
const USER_AGENT = 'eve-reaction-recipes/1.0 (local SDE extractor)';

const GROUP_TO_CATEGORY = {
  Composite: 'composite',
  'Intermediate Materials': 'intermediate',
  'Hybrid Polymers': 'hybrid-polymer',
  'Biochemical Material': 'biochemical',
  'Molecular-Forged Materials': 'molecular-forged',
  'Unrefined Mineral': 'unrefined-mineral',
};

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

async function fetchText(url, label = url) {
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': USER_AGENT } });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get('retry-after'));
        const waitSec = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : attempt * 2;
        lastError = new Error(`HTTP ${res.status}`);
        await sleep(waitSec * 1000);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      return await res.text();
    } catch (err) {
      lastError = err;
      if (attempt < 4) await sleep(attempt * 1000);
    }
  }
  throw new Error(`Fetch failed: ${label}: ${lastError?.message || lastError}`);
}

async function fetchJson(url, label = url) {
  const text = await fetchText(url, label);
  return text == null ? null : JSON.parse(text);
}

function parseJsonl(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed) out.push(JSON.parse(trimmed));
  }
  return out;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

function nameOf(obj) {
  return { en: obj?.name?.en ?? null, zh: obj?.name?.zh ?? null };
}

function groupRef(id, groups) {
  const group = groups.get(id);
  return { groupID: id ?? null, ...nameOf(group) };
}

function categoryRef(id, categories) {
  const category = categories.get(id);
  return { categoryID: id ?? null, ...nameOf(category) };
}

function marketGroupRef(id, marketGroups) {
  if (id == null) return null;
  const marketGroup = marketGroups.get(id);
  return { marketGroupID: id, ...nameOf(marketGroup) };
}

async function main() {
  const index = await fetchJson(INDEX_URL, 'SDE index');
  if (!index?.tables?.blueprints) {
    throw new Error('Unexpected SDE index response: missing tables.blueprints');
  }

  const tableUrl = (name, file) => index.tables?.[name]?.jsonl?.url ?? new URL(file, INDEX_URL).href;
  const blueprintsUrl = tableUrl('blueprints', 'blueprints.jsonl');
  const typesUrl = tableUrl('types', 'types.jsonl');
  const groupsUrl = tableUrl('groups', 'groups.jsonl');
  const categoriesUrl = tableUrl('categories', 'categories.jsonl');
  const marketGroupsUrl = tableUrl('marketGroups', 'marketGroups.jsonl');
  const industryActivitiesUrl = tableUrl('industryActivities', 'industryActivities.jsonl');
  const pinnedBase = new URL('.', typesUrl).href;

  const [blueprintsText, groupsText, categoriesText, marketGroupsText] = await Promise.all([
    fetchText(blueprintsUrl, 'blueprints.jsonl'),
    fetchText(groupsUrl, 'groups.jsonl'),
    fetchText(categoriesUrl, 'categories.jsonl'),
    fetchText(marketGroupsUrl, 'marketGroups.jsonl'),
  ]);

  const groups = new Map(parseJsonl(groupsText).map((group) => [group.groupID, group]));
  const categories = new Map(parseJsonl(categoriesText).map((category) => [category.categoryID, category]));
  const marketGroups = new Map(parseJsonl(marketGroupsText).map((marketGroup) => [marketGroup.marketGroupID, marketGroup]));

  const allBlueprints = parseJsonl(blueprintsText);
  const reactionBlueprints = allBlueprints.filter((blueprint) => blueprint.activities?.reaction);
  if (reactionBlueprints.length === 0) throw new Error('No blueprints with activities.reaction found');

  const typeById = new Map();
  const blueprintIds = [...new Set(reactionBlueprints.map((blueprint) => blueprint.blueprintTypeID))];
  await mapLimit(blueprintIds, CONCURRENCY, async (id) => {
    const type = await fetchJson(new URL(`types/${id}.json`, pinnedBase).href, `type ${id}`);
    if (type) typeById.set(id, type);
  });

  // The SDE contains legacy/unpublished test blueprints. Keep only published formulas.
  const publishedBlueprints = reactionBlueprints.filter(
    (blueprint) => typeById.get(blueprint.blueprintTypeID)?.published !== false,
  );

  const wantedTypeIds = new Set();
  for (const blueprint of publishedBlueprints) {
    const activity = blueprint.activities.reaction;
    wantedTypeIds.add(blueprint.blueprintTypeID);
    for (const material of activity.materials ?? []) wantedTypeIds.add(material.typeID);
    for (const product of activity.products ?? []) wantedTypeIds.add(product.typeID);
    for (const skill of activity.skills ?? []) wantedTypeIds.add(skill.typeID);
  }

  const missingTypeIds = [...wantedTypeIds].filter((id) => !typeById.has(id));
  await mapLimit(missingTypeIds, CONCURRENCY, async (id) => {
    const type = await fetchJson(new URL(`types/${id}.json`, pinnedBase).href, `type ${id}`);
    if (type) typeById.set(id, type);
  });

  const items = {};
  for (const id of [...wantedTypeIds].sort((a, b) => a - b)) {
    const type = typeById.get(id);
    if (!type) continue;
    const group = type.groupID == null ? null : groups.get(type.groupID);
    items[id] = {
      name: nameOf(type),
      group: groupRef(type.groupID, groups),
      category: categoryRef(group?.categoryID, categories),
      marketGroup: marketGroupRef(type.marketGroupID, marketGroups),
      volume: type.volume ?? null,
      portionSize: type.portionSize ?? null,
      basePrice: type.basePrice ?? null,
      published: type.published !== false,
    };
  }

  const categoryCounts = {};
  const recipes = publishedBlueprints.map((blueprint) => {
    const activity = blueprint.activities.reaction;
    const primaryProduct = activity.products?.[0];
    const productType = primaryProduct ? typeById.get(primaryProduct.typeID) : null;
    const productGroup = productType ? groups.get(productType.groupID) : null;
    const category = GROUP_TO_CATEGORY[productGroup?.name?.en] ?? 'unknown';

    categoryCounts[category] = (categoryCounts[category] ?? 0) + 1;

    return {
      blueprintTypeID: blueprint.blueprintTypeID,
      category,
      timeSec: activity.time ?? null,
      maxProductionLimit: blueprint.maxProductionLimit ?? null,
      inputs: [...(activity.materials ?? [])]
        .map((material) => ({ typeID: material.typeID, qty: material.quantity }))
        .sort((a, b) => a.typeID - b.typeID),
      outputs: [...(activity.products ?? [])]
        .map((product) => ({ typeID: product.typeID, qty: product.quantity }))
        .sort((a, b) => a.typeID - b.typeID),
      skills: [...(activity.skills ?? [])]
        .map((skill) => ({ typeID: skill.typeID, level: skill.level }))
        .sort((a, b) => a.typeID - b.typeID),
    };
  });

  recipes.sort((a, b) => {
    if (a.category !== b.category) return a.category.localeCompare(b.category);
    const nameA = items[a.outputs[0]?.typeID]?.name?.en ?? '';
    const nameB = items[b.outputs[0]?.typeID]?.name?.en ?? '';
    return nameA.localeCompare(nameB);
  });

  const categoryInfo = {};
  for (const [category, recipeCount] of Object.entries(categoryCounts).sort(([a], [b]) => a.localeCompare(b))) {
    const exampleRecipe = recipes.find((recipe) => recipe.category === category);
    const exampleProduct = exampleRecipe ? typeById.get(exampleRecipe.outputs[0]?.typeID) : null;
    const productGroup = exampleProduct ? groups.get(exampleProduct.groupID) : null;
    categoryInfo[category] = {
      groupID: productGroup?.groupID ?? null,
      ...nameOf(productGroup),
      recipeCount,
    };
  }

  const document = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    source: {
      name: 'CCP EVE Online Static Data Export (SDE)',
      indexUrl: INDEX_URL,
      release: index.release ?? null,
      buildNumber: index.buildNumber ?? null,
      releaseDate: index.releaseDate ?? null,
      pinnedBase,
      tables: {
        blueprints: blueprintsUrl,
        types: typesUrl,
        groups: groupsUrl,
        categories: categoriesUrl,
        marketGroups: marketGroupsUrl,
        industryActivities: industryActivitiesUrl,
      },
    },
    counts: {
      reactionBlueprints: recipes.length,
      items: Object.keys(items).length,
      byCategory: Object.fromEntries(
        Object.entries(categoryInfo).map(([category, info]) => [category, info.recipeCount]),
      ),
    },
    categories: categoryInfo,
    items,
    recipes,
  };

  await mkdir(dirname(OUT_PATH), { recursive: true });
  await writeFile(OUT_PATH, `${JSON.stringify(document, null, 2)}\n`, 'utf8');

  if (recipes.length === 0) throw new Error('No published reaction recipes found');
  if (categoryCounts.unknown) {
    console.warn(`Warning: ${categoryCounts.unknown} recipe(s) have an unknown product group.`);
  }

  console.log(`SDE release: ${index.release} (build ${index.buildNumber})`);
  console.log(`Wrote ${recipes.length} published reaction recipes, ${Object.keys(items).length} items`);
  console.log(`Output: ${OUT_PATH}`);
  console.log(`By category: ${JSON.stringify(document.counts.byCategory)}`);
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
