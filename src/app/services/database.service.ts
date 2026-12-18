import { inject, Injectable } from '@angular/core';

import {
  CapacitorSQLite,
  SQLiteConnection,
  SQLiteDBConnection
} from '@capacitor-community/sqlite';

@Injectable({
  providedIn: 'root'
})
export class DatabaseService {

  private sqlite =
    inject(SQLiteConnection, { optional: true }) ??
    new SQLiteConnection(CapacitorSQLite);

  private db!: SQLiteDBConnection;

  constructor() {}

  async initDB() {

    // Reutilizar la conexión si ya existe: la WebView puede recargarse sin que
    // muera el proceso (por ejemplo al actualizar la APK) y un segundo
    // createConnection falla con "Connection ova_nequi_db already exists".
    if (!this.db) {
      const alreadyExists = (await this.sqlite.isConnection('ova_nequi_db', false)).result;

      if (alreadyExists) {
        this.db = await this.sqlite.retrieveConnection('ova_nequi_db', false);
      } else {
        try {
          this.db = await this.sqlite.createConnection(
            'ova_nequi_db',
            false,
            'no-encryption',
            1,
            false
          );
        } catch (error) {
          // isConnection/retrieveConnection solo miran el diccionario del lado
          // JS: tras recargar la WebView (p. ej. al actualizar la APK) la
          // conexión vive solo en el lado nativo. Se cierra la nativa (el
          // archivo y sus datos se conservan) y se vuelve a crear.
          try {
            await this.sqlite.closeConnection('ova_nequi_db', false);
            this.db = await this.sqlite.createConnection(
              'ova_nequi_db',
              false,
              'no-encryption',
              1,
              false
            );
          } catch {
            throw error;
          }
        }
      }
    }

    // Abrir base de datos solo si no está abierta ya
    if (!(await this.db.isDBOpen()).result) {
      await this.db.open();
    }

    // Crear tabla progreso
    await this.db.execute(`
      CREATE TABLE IF NOT EXISTS progreso (
        id INTEGER PRIMARY KEY,
        porcentaje INTEGER
      );
    `);

    // Crear tabla de almacenamiento genérico
    await this.db.execute(`
      CREATE TABLE IF NOT EXISTS storage (
        key TEXT PRIMARY KEY,
        value TEXT
      );
    `);

    console.log('✅ Base de datos inicializada');
  }

  // ✅ Guardar progreso
  async guardarProgreso(porcentaje: number) {

    await this.db.run(
      `INSERT OR REPLACE INTO progreso
       (id, porcentaje)
       VALUES (1, ?);`,
      [porcentaje]
    );

    console.log('✅ Progreso guardado');
  }

  // ✅ Leer progreso
  async obtenerProgreso(): Promise<number> {

    const result = await this.db.query(
      `SELECT porcentaje
       FROM progreso
       WHERE id = 1;`
    );

    if (
      result.values &&
      result.values.length > 0
    ) {

      return result.values[0].porcentaje;

    }

    return 0;
  }

  async setItem(key: string, value: string) {
    await this.db.run(
      `INSERT OR REPLACE INTO storage
       (key, value)
       VALUES (?, ?);`,
      [key, value]
    );
  }

  async getItem(key: string): Promise<string | null> {
    const result = await this.db.query(
      `SELECT value
       FROM storage
       WHERE key = ?;`,
      [key]
    );

    if (
      result.values &&
      result.values.length > 0
    ) {
      return result.values[0].value;
    }

    return null;
  }

  async removeItem(key: string) {
    await this.db.run(
      `DELETE FROM storage
       WHERE key = ?;`,
      [key]
    );
  }

}