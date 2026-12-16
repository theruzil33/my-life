const TYPE_ORDER = { EXPENSE: 0, INCOME: 1 }

function orderCategories(categories) {
  return [...categories].sort(
    (first, second) => (TYPE_ORDER[first.type] ?? 2) - (TYPE_ORDER[second.type] ?? 2),
  )
}

export function buildBlocks(categories) {
  const blocks = []
  const groupIndex = new Map()
  for (const category of orderCategories(categories)) {
    if (category.group) {
      const key = `${category.type}-${category.group}`
      let block = groupIndex.get(key)
      if (!block) {
        block = { key, type: category.type, group: category.group, categories: [] }
        groupIndex.set(key, block)
        blocks.push(block)
      }
      block.categories.push(category)
    } else {
      blocks.push({ key: `category-${category.id}`, type: category.type, group: null, categories: [category] })
    }
  }
  return blocks
}

