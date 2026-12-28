// dev/shared/drop.ts — soltar archivos del ordenador sobre un elemento.

export function onDropFiles(target: HTMLElement, take: (files: File[]) => void): void {
    const over = (event: DragEvent, active: boolean) => {
        if (!event.dataTransfer?.types.includes('Files')) return;
        event.preventDefault();
        event.stopPropagation();
        target.classList.toggle('is-over', active);
    };
    target.addEventListener('dragover', (event) => over(event, true));
    target.addEventListener('dragleave', (event) => over(event, false));
    target.addEventListener('drop', (event) => {
        over(event, false);
        if (event.dataTransfer?.files.length) take([...event.dataTransfer.files]);
    });
}

/** El `<input type="file">` de una zona `.drop`: elegir o soltar es lo mismo. */
export function onChooseFiles(zone: HTMLElement, take: (files: File[]) => void): void {
    const input = zone.querySelector<HTMLInputElement>('input[type="file"]')!;
    input.addEventListener('change', () => {
        const files = [...input.files!];
        input.value = ''; // permite volver a elegir el mismo archivo
        if (files.length) take(files);
    });
    onDropFiles(zone, take);
}

/** `Llave Maestra` → `llave_maestra`: nombres que acepta Koedan. */
export const toName = (value: string, allowed = /[^\w]/g) =>
    value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, '_').replace(allowed, '');
