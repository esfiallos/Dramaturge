// src/modules/stage/camera.ts — la cámara: qué parte del escenario se ve.

export interface CameraState {
    /** 1 = plano general. */
    zoom: number;
    /** Punto al que mira, en fracciones de la pantalla. */
    x: number;
    y: number;
    /** Inclinación en grados. */
    roll: number;
}

export const CAMERA_HOME: Readonly<CameraState> = Object.freeze({ zoom: 1, x: 0.5, y: 0.5, roll: 0 });

export interface CameraView {
    scale: number;
    rotation: number;
    /** Punto del escenario, en píxeles, que queda en el centro de la pantalla. */
    pivotX: number;
    pivotY: number;
}

/**
 * Calcula la vista sin enseñar nunca los bordes del fondo: al inclinarse se
 * acerca lo justo, y el punto de mira se detiene al llegar al borde.
 */
export function cameraView(camera: CameraState, width: number, height: number): CameraView {
    const rotation = camera.roll * Math.PI / 180;
    const cos = Math.abs(Math.cos(rotation));
    const sin = Math.abs(Math.sin(rotation));
    const cover = Math.max(cos + sin * height / width, cos + sin * width / height);
    const scale = Math.max(camera.zoom, 1) * cover;

    const halfWidth  = (width * cos + height * sin) / 2 / scale;
    const halfHeight = (height * cos + width * sin) / 2 / scale;
    const clamp = (value: number, half: number, size: number) =>
        Math.min(Math.max(value, half), Math.max(size - half, half));

    return {
        scale,
        rotation,
        pivotX: clamp(camera.x * width, halfWidth, width),
        pivotY: clamp(camera.y * height, halfHeight, height),
    };
}
