import {
    SYNCED_OPS_MAX,
    canonicalJson,
    contentFingerprint,
    deduplicatesByContent,
    queueOp
} from './sync-idempotency';

describe('sync-idempotency', () => {
    describe('canonicalJson', () => {
        it('ordena las claves para que el mismo objeto produzca el mismo texto', () => {
            expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }));
        });

        it('serializa primitivas y null', () => {
            expect(canonicalJson('hola')).toBe('"hola"');
            expect(canonicalJson(42)).toBe('42');
            expect(canonicalJson(true)).toBe('true');
            expect(canonicalJson(null)).toBe('null');
        });

        it('serializa arreglos anidados manteniendo el orden', () => {
            expect(canonicalJson([1, 'dos', { x: 1, y: 2 }]))
                .toBe('[1,"dos",{"x":1,"y":2}]');
        });

        it('ordena las claves de objetos anidados', () => {
            expect(canonicalJson({ z: { b: 1, a: 2 }, a: 3 }))
                .toBe('{"a":3,"z":{"a":2,"b":1}}');
        });
    });

    describe('contentFingerprint', () => {
        const survey = { respuesta1: 'si', respuesta2: 'si' };

        it('genera la misma huella para el mismo contenido y usuario', () => {
            const first = contentFingerprint('survey', 'ana@example.com', survey);
            const second = contentFingerprint('survey', 'ana@example.com', { respuesta2: 'si', respuesta1: 'si' });

            expect(first).toBe(second);
        });

        it('genera huellas distintas para contenido distinto', () => {
            const other = contentFingerprint('survey', 'ana@example.com', { respuesta1: 'no', respuesta2: 'si' });

            expect(other).not.toBe(contentFingerprint('survey', 'ana@example.com', survey));
        });

        it('genera huellas distintas para usuarios distintos', () => {
            const other = contentFingerprint('survey', 'carlos@example.com', survey);

            expect(other).not.toBe(contentFingerprint('survey', 'ana@example.com', survey));
        });

        it('genera huellas distintas para tipos distintos', () => {
            const certificate = { nombre: 'Ana', fecha: '08/12/2026' };

            expect(contentFingerprint('certificate', 'ana@example.com', certificate))
                .not.toBe(contentFingerprint('survey', 'ana@example.com', certificate as never));
        });

        it('prefija la huella con el tipo para depurar en los logs', () => {
            expect(contentFingerprint('survey', 'ana@example.com', survey)).toMatch(/^fp:survey:[0-9a-f]{16}$/);
        });
    });

    describe('queueOp', () => {
        it('prefija el ID de la cola para distinguirlo de las huellas', () => {
            expect(queueOp('abc-123')).toBe('id:abc-123');
        });
    });

    describe('deduplicatesByContent', () => {
        it('deduplica encuestas y certificados', () => {
            expect(deduplicatesByContent('survey')).toBe(true);
            expect(deduplicatesByContent('certificate')).toBe(true);
        });

        it('no deduplica simulaciones (son historial)', () => {
            expect(deduplicatesByContent('simulation')).toBe(false);
        });
    });

    describe('SYNCED_OPS_MAX', () => {
        it('acota el registro para que no crezca sin límite', () => {
            expect(SYNCED_OPS_MAX).toBeGreaterThan(0);
            expect(SYNCED_OPS_MAX).toBeLessThanOrEqual(500);
        });
    });
});
