// Gestos con el dedo sobre la escena. El ratón no cuenta: ya tiene la rueda y los botones.

export type Swipe = 'left' | 'right' | 'up' | 'down';

const MIN_DISTANCE = 40;

/** Hacia dónde fue el dedo. Null si apenas se movió o fue en diagonal. */
export function swipeOf(x: number, y: number): Swipe | null {
    const [long, short] = [Math.max(Math.abs(x), Math.abs(y)), Math.min(Math.abs(x), Math.abs(y))];
    if (long < MIN_DISTANCE || long < short * 1.5) return null;
    if (long === Math.abs(x)) return x < 0 ? 'left' : 'right';
    return y < 0 ? 'up' : 'down';
}

export function onSwipe(element: HTMLElement, act: (swipe: Swipe) => void): void {
    let start: PointerEvent | null = null;
    element.addEventListener('pointerdown', (event) => {
        // Con dos dedos no es un deslizamiento.
        start = event.pointerType === 'touch' && event.isPrimary ? event : null;
    });
    element.addEventListener('pointercancel', () => { start = null; });
    element.addEventListener('pointerup', (event) => {
        const swipe = start && event.pointerId === start.pointerId
            && swipeOf(event.clientX - start.clientX, event.clientY - start.clientY);
        start = null;
        if (swipe) act(swipe);
    });
}
