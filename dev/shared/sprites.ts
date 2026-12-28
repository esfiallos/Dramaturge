// dev/shared/sprites.ts — miniaturas de personajes: buscan solas la extensión del archivo.

import { createFormatResolver } from '../../src/modules/imageFormats.ts';
import { h } from '../../src/ui/dom.ts';

/** Cada llamada empieza de cero: una imagen recién subida no estaba al buscarla antes. */
export function createSprites(): (path: string) => HTMLImageElement {
    const findImage = createFormatResolver((url) => new Promise<string>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(url);
        image.onerror = reject;
        image.src = url;
    }));
    return (path) => {
        const image = h('img', { alt: '' });
        image.style.visibility = 'hidden'; // no `hidden`: la columna no debe encoger
        void findImage(path).then((url) => {
            if (!url) return;
            image.src = url;
            image.style.visibility = 'visible';
        });
        return image;
    };
}
