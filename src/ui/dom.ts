// src/ui/dom.ts — ayudante mínimo para construir DOM sin frameworks.

type Props = {
    class?: string;
    /** HTML propio y de confianza (iconos, ilustraciones). Nunca texto del usuario. */
    html?: string;
    on?: Partial<{ [E in keyof HTMLElementEventMap]: (event: HTMLElementEventMap[E]) => void }>;
    [attribute: string]: unknown;
};

/**
 * Crea un elemento. Los hijos de tipo string se insertan como texto, no como HTML.
 *
 * @example h('button', { class: 'btn', on: { click: save } }, 'Guardar')
 */
export function h<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    props: Props = {},
    ...children: (Node | string | null)[]
): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
        if (value === undefined || value === null || value === false) continue;
        if (name === 'html') element.innerHTML = String(value);
        else if (name === 'on') {
            for (const [event, listener] of Object.entries(value as object)) {
                element.addEventListener(event, listener as EventListener);
            }
        }
        else element.setAttribute(name, value === true ? '' : String(value));
    }
    element.append(...children.filter((child) => child !== null));
    return element;
}
