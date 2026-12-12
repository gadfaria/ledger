/** Category groups, in the order lists show them. */
export const CATEGORY_GROUPS = {
  housing: 'Moradia',
  food: 'Alimentação',
  transport: 'Transporte',
  health: 'Saúde',
  education: 'Educação',
  leisure: 'Lazer e viagem',
  shopping: 'Compras',
  subscriptions: 'Assinaturas',
  financial: 'Financeiro',
  other: 'Outros',
  income: 'Entradas',
} as const

export type CategoryGroup = keyof typeof CATEGORY_GROUPS

/**
 * The one category list, used by transactions, bills and subscriptions.
 * Ids are stored, so never rename one: add a new one instead.
 */
export const CATEGORIES = {
  rent: { label: 'Aluguel', group: 'housing' },
  condo: { label: 'Condomínio', group: 'housing' },
  electricity: { label: 'Luz', group: 'housing' },
  water: { label: 'Água', group: 'housing' },
  gas: { label: 'Gás', group: 'housing' },
  internet: { label: 'Internet e celular', group: 'housing' },
  home: { label: 'Casa e manutenção', group: 'housing' },
  groceries: { label: 'Supermercado', group: 'food' },
  restaurants: { label: 'Restaurantes e delivery', group: 'food' },
  fuel: { label: 'Combustível', group: 'transport' },
  car: { label: 'Carro', group: 'transport' },
  rides: { label: 'Apps e transporte público', group: 'transport' },
  health: { label: 'Saúde e farmácia', group: 'health' },
  fitness: { label: 'Academia e esportes', group: 'health' },
  education: { label: 'Educação', group: 'education' },
  leisure: { label: 'Lazer', group: 'leisure' },
  travel: { label: 'Viagem', group: 'leisure' },
  shopping: { label: 'Compras', group: 'shopping' },
  clothing: { label: 'Roupas', group: 'shopping' },
  beauty: { label: 'Beleza e cuidados', group: 'shopping' },
  gifts: { label: 'Presentes', group: 'shopping' },
  pet: { label: 'Pet', group: 'shopping' },
  streaming: { label: 'Streaming', group: 'subscriptions' },
  software: { label: 'Apps e software', group: 'subscriptions' },
  taxes: { label: 'Impostos e taxas', group: 'financial' },
  insurance: { label: 'Seguros', group: 'financial' },
  fees: { label: 'Tarifas, juros e IOF', group: 'financial' },
  services: { label: 'Serviços', group: 'other' },
  other: { label: 'Outros', group: 'other' },
  salary: { label: 'Salário', group: 'income' },
  investmentIncome: { label: 'Rendimentos', group: 'income' },
  refund: { label: 'Reembolsos e estornos', group: 'income' },
  otherIncome: { label: 'Outras entradas', group: 'income' },
} as const satisfies Record<string, { label: string; group: CategoryGroup }>

export type CategoryId = keyof typeof CATEGORIES

/** Label for a stored category; unknown ids show as "Outros". */
export function categoryLabel(id: string | undefined): string {
  return CATEGORIES[id as CategoryId]?.label ?? CATEGORIES.other.label
}

export function categoryGroup(id: string | undefined): CategoryGroup {
  return CATEGORIES[id as CategoryId]?.group ?? 'other'
}

export function isIncomeCategory(id: string | undefined): boolean {
  return categoryGroup(id) === 'income'
}

/** Categories grouped for a picker: spending ones, or only income ones. */
export function categoryOptions(kind: 'expense' | 'income'): { group: string; items: { id: CategoryId; label: string }[] }[] {
  const groups = new Map<CategoryGroup, { id: CategoryId; label: string }[]>()
  for (const [id, { label, group }] of Object.entries(CATEGORIES) as [CategoryId, (typeof CATEGORIES)[CategoryId]][]) {
    if ((group === 'income') !== (kind === 'income')) continue
    groups.set(group, [...(groups.get(group) ?? []), { id, label }])
  }
  return [...groups].map(([group, items]) => ({ group: CATEGORY_GROUPS[group], items }))
}
