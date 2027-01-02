import type { DrizzleDb } from '../../src/database/database.types.js';

/**
 * Doble de la base de datos para pruebas unitarias. Cada consulta encadenada
 * (select().from().where()...) que se espera con `await` consume el siguiente
 * resultado de la cola. `calls` registra las cadenas de métodos usadas y
 * `argsOf` entrega los argumentos con que se invocó un método.
 */
export function fakeDb(...results: unknown[]) {
  const queue = [...results];
  const calls: string[][] = [];
  const invocations: { method: string; args: unknown[] }[] = [];
  let chain: string[] = [];

  const db: unknown = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') {
          return (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
            calls.push(chain);
            chain = [];
            const next = queue.length > 0 ? queue.shift() : [];
            if (next instanceof Error) reject(next);
            else resolve(next);
          };
        }
        if (prop === 'transaction') return async (callback: (tx: unknown) => unknown) => callback(db);
        return (...args: unknown[]) => {
          chain.push(String(prop));
          invocations.push({ method: String(prop), args });
          return db;
        };
      },
    },
  );

  return {
    db: db as DrizzleDb,
    calls,
    pending: () => queue.length,
    argsOf: (method: string, nth = 0) => invocations.filter((i) => i.method === method)[nth]?.args,
  };
}
