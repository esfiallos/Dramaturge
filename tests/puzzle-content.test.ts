// @ts-expect-error — el proyecto no incluye los tipos de Node.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isCorrect, shuffled } from '../src/modules/puzzle/answers.ts';
import { ANSWERS, createPuzzle, PIECES, TEMPLATES } from '../src/modules/puzzle/catalog.ts';
import { ALPHABET, cipherProblem, codeLines, countCodes, decrypt, encrypt, symbolSvg } from '../src/modules/puzzle/ciphers.ts';
import { type AnswerSpec, type Cipher, type Piece, type PuzzleAnswer, type PuzzleFile, scoreWith } from '../src/modules/puzzle/types.ts';
import '../src/extensions/index.ts'; // E06 usa una respuesta propia
import { validatePuzzle } from '../src/modules/puzzle/validate.ts';

describe('Cifrados', () => {
    const MESSAGE = 'El niño halló un baúl';
    const PLAIN = 'EL NIÑO HALLO UN BAUL';

    it.each<[Cipher, string]>([
        [{ method: 'caesar', key: '3' }, 'HÑ PLQR KDÑÑR XP EDXÑ'],
        [{ method: 'atbash' }, 'VO NRML SZOOL FN YZFO'],
        [{ method: 'keyword', key: 'Luna' }, 'BI KFMÑ ELIIÑ TK ULTI'],
        [{ method: 'symbols' }, PLAIN],
        [{ method: 'polybius' }, '15 26 / 32 23 33 34 / 22 11 26 26 34 / 44 32 / 12 11 44 26'],
        [{ method: 'reverse' }, 'LE OÑIN OLLAH NU LUAB'],
    ])('%o cifra y se deshace', (cipher, secret) => {
        expect(encrypt(MESSAGE, cipher)).toBe(secret);
        expect(decrypt(secret, cipher)).toBe(PLAIN);
        expect(cipherProblem(cipher, MESSAGE)).toBeNull();
    });

    it('columnas: ordena por la clave y rellena la última fila', () => {
        const cipher: Cipher = { method: 'columns', key: 'sol' };
        // S O L        L < O < S
        // M A P / A Y / L L A / V E X
        expect(encrypt('Mapa y llave', cipher)).toBe('PLVX AYAX MALE');
        expect(decrypt('PLVX AYAX MALE', cipher)).toBe('MAPAYLLAVEXX');
    });

    it('César da la vuelta al alfabeto y admite retroceder', () => {
        expect(encrypt('Z', { method: 'caesar', key: '1' })).toBe('A');
        expect(encrypt('A', { method: 'caesar', key: '-1' })).toBe('Z');
    });

    it.each<[Cipher, string?]>([
        [{ method: 'caesar', key: '27' }], [{ method: 'caesar', key: 'x' }], [{ method: 'keyword', key: '' }],
        [{ method: 'columns', key: 'aa' }], [{ method: 'polybius' }, 'a las 3'], [{ method: 'reverse' }, 'oso'],
    ])('avisa si %o no sirve', (cipher, message) => expect(cipherProblem(cipher, message)).toBeTruthy());

    it('cada letra tiene un símbolo distinto', () => expect(new Set(ALPHABET.map(symbolSvg)).size).toBe(27));
    it('cuenta los signos de más a menos', () => {
        expect(countCodes('Banana, ñ', { method: 'symbols' })).toEqual([['A', 3], ['N', 2], ['B', 1], ['Ñ', 1]]);
        expect(countCodes('Ana', { method: 'polybius' })[0]).toEqual(['11', 2]);
    });
    it('separa el mensaje en signos y sabe cuáles ocultan una letra', () => {
        const shape = (message: string, method: 'symbols' | 'polybius') =>
            codeLines(message, { method }).map((line) => line.map((word) => word.map(({ text, isCode }) => (isCode ? text : `(${text})`)).join('')));
        expect(shape('Ve, ya.\nNo', 'symbols')).toEqual([['VE(,)', 'YA(.)'], ['NO']]);
        expect(shape('AB A', 'polybius')).toEqual([['1112', '(/)11']]);
    });
});

describe('Respuestas', () => {
    const cases: [AnswerSpec, PuzzleAnswer[], PuzzleAnswer[]][] = [
        [{ type: 'choice', options: ['a', 'b', 'c'], correct: [0, 2] }, [[0, 2], [2, 0]], [[0], [0, 1, 2], []]],
        [{ type: 'text', accept: ['La sombra', 'sombra'] }, ['sombra', '¡La  SOMBRA!'], ['luz', '']],
        [{ type: 'number', value: '1,5' }, ['1,5', '1.50'], ['15', '', '1,']],
        [{ type: 'number', value: '-3' }, ['-3'], ['3']],
        [{ type: 'letters', word: 'Niño azul' }, ['NIÑO AZUL'], ['NINO AZUL', 'NIÑO']],
        [{ type: 'lock', wheels: 'digits', code: '042' }, ['042'], ['42', '240']],
        [{ type: 'order', items: ['a', 'b', 'c'] }, [['a', 'b', 'c']], [['b', 'a', 'c'], ['a']]],
        [{ type: 'match', pairs: [{ left: '1', right: 'x' }, { left: '2', right: 'x' }] }, [['x', 'x']], [['x'], ['x', 'y']]],
        [{ type: 'grid', cells: [['1', '?2'], ['?3', '4']] }, [['2', '3']], [['3', '2'], ['2']]],
        [{ type: 'point', src: 'a.png', zones: [{ x: .1, y: .1, w: .2, h: .2 }] }, [{ x: .2, y: .3 }], [{ x: .5, y: .2 }]],
        [{ type: 'item', item: 'llave' }, ['llave'], ['carta']],
    ];
    it.each(cases)('%o', (spec, right, wrong) => {
        for (const answer of right) expect(isCorrect(spec, answer)).toBe(true);
        for (const answer of [...wrong, null]) expect(isCorrect(spec, answer)).toBe(false);
    });

    it('desordenar conserva todo, es estable y nunca lo deja igual', () => {
        for (const items of [['a', 'b'], ['a', 'b', 'c'], ['1', '2', '3', '4', '5']]) {
            const result = shuffled(items);
            expect(result).not.toEqual(items);
            expect([...result].sort()).toEqual(items);
            expect(shuffled(items)).toEqual(result);
        }
    });

    it('las pistas restan puntos sin bajar de cero', () => {
        const puzzle = { score: 10, hintCost: 4 } as PuzzleFile;
        expect([0, 1, 2, 3].map((hints) => scoreWith(puzzle, hints, 0))).toEqual([10, 6, 2, 0]);
    });
    it('cada fallo rebaja el premio hasta el mínimo, y el mínimo nunca lo sube', () => {
        const puzzle = { score: 30, failCost: 10, minScore: 15, hintCost: 1 } as PuzzleFile;
        expect([0, 1, 2, 9].map((fails) => scoreWith(puzzle, 0, fails))).toEqual([30, 20, 15, 15]);
        expect(scoreWith(puzzle, 2, 1)).toBe(18);
        expect(scoreWith({ score: 5, minScore: 20 } as PuzzleFile, 0, 3)).toBe(5);
        expect(scoreWith({} as PuzzleFile, 0, 3)).toBe(0);
    });
});

describe('Revisión', () => {
    const base = (answer: unknown, pieces: unknown[] = []) => ({ title: 'T', text: 'E', pieces, answer });
    const errors = (data: unknown) => validatePuzzle(data).filter(({ severity }) => severity === 'error').map(({ at }) => at);
    const OK = { type: 'number', value: '4' };

    it.each<[string, unknown]>([
        ['sin respuesta', { type: 'number', value: '' }], ['número con letras', { type: 'number', value: '4 kg' }],
        ['opciones repetidas', { type: 'choice', options: ['a', 'A'], correct: [0] }], ['sin opción correcta', { type: 'choice', options: ['a', 'b'], correct: [] }],
        ['letras que el teclado no tiene', { type: 'letters', word: 'sala 3' }], ['símbolo que no está en la rueda', { type: 'lock', wheels: 'custom', symbols: '☀☽', code: '★' }],
        ['candado ya abierto', { type: 'lock', wheels: 'digits', code: '000' }], ['sobra una correcta', { type: 'match', pairs: [{ left: '1', right: 'x' }, { left: '2', right: 'y' }], extra: ['X'] }],
        ['cuadrícula sin huecos', { type: 'grid', cells: [['1', '2']] }], ['filas desiguales', { type: 'grid', cells: [['1', '?2'], ['1']] }],
        ['imagen sin zona', { type: 'point', src: 'a.png', zones: [] }], ['tipo desconocido', { type: 'constructor' }], ['nada', null],
    ])('error en la respuesta: %s', (_name, answer) => expect(errors(base(answer))).toEqual(['answer']));

    it.each<[string, unknown[]]>([
        ['mensaje vacío', [{ type: 'cipher', message: '', method: 'atbash' }]], ['César sin número', [{ type: 'cipher', message: 'hola', method: 'caesar' }]],
        ['recuento sin mensaje', [{ type: 'count' }]], ['tabla de un cifrado sin tabla', [{ type: 'keytable', method: 'reverse' }]],
        ['imagen sin elegir', [{ type: 'image', src: '' }]], ['desconocida', [{ type: 'nada' }]], ['null', [null]],
    ])('error en una pieza: %s', (_name, pieces) => expect(errors(base(OK, pieces))).toEqual(['pieces.0']));

    it('una tabla de otro cifrado es solo un aviso', () => {
        const pieces: Piece[] = [{ type: 'cipher', message: 'hola', method: 'caesar', key: '3' }, { type: 'keytable', method: 'caesar', key: '4' }];
        expect(validatePuzzle(base(OK, pieces))).toMatchObject([{ severity: 'warning', at: 'pieces.1' }]);
    });
    it('un acertijo correcto no tiene avisos', () => expect(validatePuzzle(base(OK))).toEqual([]));
    it('un archivo que no es un acertijo no rompe la revisión', () => {
        for (const data of [null, [], 'x', {}, { pieces: 3 }, { answer: { type: 'match' } }, { answer: { type: 'point', zones: [{}] , src: 'a' } }]) expect(errors(data).length).toBeGreaterThan(0);
    });
});

describe('Catálogo', () => {
    it('cada entrada crea su propio tipo y sus campos existen', () => {
        for (const [type, { create }] of [...Object.entries(PIECES), ...Object.entries(ANSWERS)]) expect(create().type).toBe(type);
    });
    it('las plantillas se pueden revisar sin fallar', () => {
        for (const template of TEMPLATES) expect(() => validatePuzzle(createPuzzle(template))).not.toThrow();
    });
});

describe('Acertijos del proyecto', () => {
    const files = readdirSync('public/puzzles');
    it.each(files as string[])('%s no tiene errores', (name) => {
        expect(name).toMatch(/^\w+\.json$/);
        const problems = validatePuzzle(JSON.parse(readFileSync(`public/puzzles/${name}`, 'utf8')));
        // Los avisos son consejos de diseño: se ven en el editor.
        expect(problems.filter(({ severity }) => severity === 'error')).toEqual([]);
    });
});
