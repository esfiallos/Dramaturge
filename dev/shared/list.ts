// dev/shared/list.ts — listas ordenadas de elementos con ID (portadas, galería). Puro: sin DOM ni red.

/** Cambia un elemento. Un campo vacío no se guarda. */
export function editItem<T extends { id: string }>(items: T[], id: string, changes: Partial<T>): T[] {
    return items.map((item) => (item.id === id
        ? Object.fromEntries(Object.entries({ ...item, ...changes }).filter(([, value]) => value !== undefined && value !== '')) as T
        : item));
}

/** Sube (-1) o baja (1) un elemento. */
export function moveItem<T extends { id: string }>(items: T[], id: string, step: -1 | 1): T[] {
    const from = items.findIndex((item) => item.id === id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= items.length) return items;
    const next = [...items];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
}
