// dev/places/rules.ts — qué fondos tiene cada lugar. Puro: sin DOM ni red.

import type { PlaceData } from '../../src/core/content.ts';

/** Grupo de fondos. `place` null: los que aún no tienen lugar. */
export interface BackgroundGroup {
    place: PlaceData | null;
    /** `missing`: el lugar lo nombra, pero su imagen ya no está. */
    backgrounds: { name: string; missing: boolean }[];
}

/** Todos los fondos repartidos: cada lugar, y al final los que no tienen. */
export function groupBackgrounds(places: PlaceData[], backgrounds: string[]): BackgroundGroup[] {
    const placed = new Set(places.flatMap((place) => place.backgrounds ?? []));
    return [
        ...places.map((place) => ({
            place,
            backgrounds: (place.backgrounds ?? []).map((name) => ({ name, missing: !backgrounds.includes(name) })),
        })),
        { place: null, backgrounds: backgrounds.filter((name) => !placed.has(name)).map((name) => ({ name, missing: false })) },
    ];
}

/** Lleva un fondo a un lugar, o a ninguno con null. Un fondo está como mucho en uno. */
export function moveBackground(places: PlaceData[], name: string, target: string | null): PlaceData[] {
    return places.map((place) => {
        const has = place.backgrounds?.includes(name);
        if (place.id === target) return has ? place : { ...place, backgrounds: [...(place.backgrounds ?? []), name] };
        if (!has) return place;
        const { backgrounds, ...rest } = place;
        const kept = backgrounds!.filter((other) => other !== name);
        return kept.length ? { ...rest, backgrounds: kept } : rest;
    });
}
