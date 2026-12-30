// src/modules/puzzle/ciphers.ts — cifrados clásicos sobre el alfabeto español.

import type { Cipher } from './types.ts';

export const ALPHABET = [...'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'];
const SIZE = ALPHABET.length;
export const POLYBIUS_COLUMNS = 6;

/** Mayúsculas y sin tildes, pero con Ñ. */
export const plain = (text: string) => text.normalize('NFC').toLocaleUpperCase('es').replace(/[^Ñ]/g, (char) =>
    char.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));

export const isLetter = (char: string) => ALPHABET.includes(char);
const onlyLetters = (text = '') => [...plain(text)].filter(isLetter);
const shift = (key = '') => ((Number(key) || 0) % SIZE + SIZE) % SIZE;

/** Alfabeto cifrado, letra a letra, de los métodos que cambian unas por otras. `null` en los que no. */
export function substitution({ method, key }: Cipher): string[] | null {
    switch (method) {
        case 'caesar':   return ALPHABET.map((_, i) => ALPHABET[(i + shift(key)) % SIZE]);
        case 'atbash':   return [...ALPHABET].reverse();
        case 'keyword':  return [...new Set([...onlyLetters(key), ...ALPHABET])];
        // La letra no cambia: se dibuja con su símbolo.
        case 'symbols':  return [...ALPHABET];
        case 'polybius': return ALPHABET.map((_, i) => `${Math.floor(i / POLYBIUS_COLUMNS) + 1}${i % POLYBIUS_COLUMNS + 1}`);
        case 'reverse':
        case 'columns':  return null;
    }
}

/** Columnas en el orden alfabético de la clave: `LUNA` → [3, 0, 2, 1]. */
const columnOrder = (key?: string) => onlyLetters(key)
    .map((letter, column) => ({ rank: ALPHABET.indexOf(letter), column }))
    .sort((a, b) => a.rank - b.rank || a.column - b.column).map(({ column }) => column);

const reverseWords = (text: string) => text.replace(/[A-ZÑ]+/g, (word) => [...word].reverse().join(''));

export function encrypt(message: string, cipher: Cipher): string {
    const text = plain(message);
    if (cipher.method === 'reverse') return reverseWords(text);
    if (cipher.method === 'columns') {
        const order = columnOrder(cipher.key);
        if (!order.length) return text;
        const letters = onlyLetters(text);
        while (letters.length % order.length) letters.push('X');
        return order.map((column) => letters.filter((_, i) => i % order.length === column).join('')).join(' ');
    }
    const table = substitution(cipher)!;
    if (cipher.method === 'polybius') {
        return text.split(/\s+/).map((word) =>
            [...word].map((char) => table[ALPHABET.indexOf(char)] ?? char).join(' ')).join(' / ');
    }
    return [...text].map((char) => table[ALPHABET.indexOf(char)] ?? char).join('');
}

/** Deshace `encrypt`. En `columns` vuelve sin espacios y con el relleno final. */
export function decrypt(secret: string, cipher: Cipher): string {
    if (cipher.method === 'reverse') return reverseWords(secret);
    if (cipher.method === 'columns') {
        const order = columnOrder(cipher.key);
        const groups = secret.split(' ');
        if (!order.length) return secret;
        return [...groups[0]].map((_, row) => order.map((_, column) => groups[order.indexOf(column)][row]).join('')).join('');
    }
    const table = substitution(cipher)!;
    const back = (token: string) => ALPHABET[table.indexOf(token)] ?? token;
    if (cipher.method === 'polybius') return secret.split(' / ').map((word) => word.split(' ').map(back).join('')).join(' ');
    return [...secret].map(back).join('');
}

/** Por qué ese cifrado no sirve, o null. */
export function cipherProblem({ method, key }: Cipher, message?: string): string | null {
    if (method === 'caesar') {
        if (!/^-?\d+$/.test(key ?? '')) return 'César necesita un número de posiciones, por ejemplo 3.';
        if (shift(key) === 0) return 'Con ese desplazamiento el mensaje queda igual.';
    }
    if (method === 'keyword' && !onlyLetters(key).length) return 'Falta la palabra clave.';
    if (method === 'columns' && new Set(onlyLetters(key)).size < 2) return 'La palabra clave necesita al menos dos letras distintas.';
    if (method === 'polybius' && /\d/.test(message ?? '')) return 'El mensaje lleva cifras y se confundirían con las del código.';
    if (message !== undefined && method !== 'symbols' && onlyLetters(message).length
        && encrypt(message, { method, key }) === plain(message)) return 'Cifrado así, el mensaje queda igual.';
    return null;
}

/** Un signo del mensaje cifrado; `isCode`: oculta una letra. */
export interface Sign { text: string; isCode: boolean }

/** El mensaje cifrado, signo a signo: líneas → palabras → signos. En coordenadas, cada signo son dos cifras. */
export function codeLines(message: string, cipher: Cipher): Sign[][][] {
    const isPair = cipher.method === 'polybius';
    return encrypt(message, cipher).split('\n').map((line) => {
        const words = isPair ? line.split(/ (?=\/ )/).map((word) => word.split(' ')) : line.split(' ').map((word) => [...word]);
        return words.map((word) => word.map((text) => ({ text, isCode: isPair ? /^\d\d$/.test(text) : isLetter(text) })));
    });
}

/** Cuántas veces sale cada signo, de más a menos. */
export function countCodes(message: string, cipher: Cipher): [code: string, count: number][] {
    const counts = new Map<string, number>();
    for (const { text, isCode } of codeLines(message, cipher).flat(2)) if (isCode) counts.set(text, (counts.get(text) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
}

/**
 * Símbolo de una letra en una caja de 24×24: los lados de su casilla en una cuadrícula de 3×3,
 * vacía para las nueve primeras, con punto para las siguientes y con aro para el resto.
 */
export function symbolSvg(letter: string): string {
    const index = ALPHABET.indexOf(letter);
    if (index < 0) return '';
    const row = Math.floor(index % 9 / 3), column = index % 3, mark = Math.floor(index / 9);
    const sides = [
        row > 0 && 'M4 4H20', row < 2 && 'M4 20H20', column > 0 && 'M4 4V20', column < 2 && 'M20 4V20',
    ].filter(Boolean).join('');
    return `<path d="${sides}"/>${mark ? `<circle cx="12" cy="12" r="${mark === 1 ? 1.4 : 3.6}"/>` : ''}`;
}
