'use strict';

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const { estadoInicial } = require('./sim');

const DB_PATH = process.env.LUNA_DB || path.join(__dirname, '..', 'data', 'luna.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS gata (
    id          INTEGER PRIMARY KEY CHECK (id = 1),
    nombre      TEXT    NOT NULL DEFAULT 'LUNA',
    hambre      REAL    NOT NULL,
    energia     REAL    NOT NULL,
    animo       REAL    NOT NULL,
    vinculo     REAL    NOT NULL,
    durmiendo   INTEGER NOT NULL DEFAULT 0,
    ultimo_tick INTEGER NOT NULL,
    extra       TEXT    NOT NULL DEFAULT '{}'
  );

  CREATE TABLE IF NOT EXISTS eventos (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    ts    INTEGER NOT NULL,
    kind  TEXT    NOT NULL,
    text  TEXT    NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_eventos_ts ON eventos (ts DESC);
`);

const existe = db.prepare('SELECT 1 FROM gata WHERE id = 1').get();
if (!existe) {
  const s = estadoInicial();
  db.prepare(`INSERT INTO gata (id, hambre, energia, animo, vinculo, durmiendo, ultimo_tick, extra)
              VALUES (1, ?, ?, ?, ?, ?, ?, '{}')`)
    .run(s.hambre, s.energia, s.animo, s.vinculo, s.durmiendo, s.ultimoTick);
}

const qLeer = db.prepare('SELECT * FROM gata WHERE id = 1');
const qGuardar = db.prepare(`UPDATE gata SET nombre=@nombre, hambre=@hambre, energia=@energia,
  animo=@animo, vinculo=@vinculo, durmiendo=@durmiendo, ultimo_tick=@ultimoTick, extra=@extra WHERE id = 1`);
const qEvento = db.prepare('INSERT INTO eventos (ts, kind, text) VALUES (?, ?, ?)');
const qEventos = db.prepare('SELECT ts, kind, text FROM eventos ORDER BY ts DESC, id DESC LIMIT ?');
const qPodar = db.prepare('DELETE FROM eventos WHERE id NOT IN (SELECT id FROM eventos ORDER BY ts DESC, id DESC LIMIT 300)');

function leer() {
  const r = qLeer.get();
  const extra = JSON.parse(r.extra || '{}');
  return {
    nombre: r.nombre,
    hambre: r.hambre,
    energia: r.energia,
    animo: r.animo,
    vinculo: r.vinculo,
    durmiendo: r.durmiendo,
    ultimoTick: r.ultimo_tick,
    cooldowns: extra.cooldowns || {},
    _avisoHambre: extra.avisoHambre || 0,
    _avisoAnimo: extra.avisoAnimo || 0,
  };
}

function guardar(s) {
  qGuardar.run({
    nombre: s.nombre || 'LUNA',
    hambre: s.hambre,
    energia: s.energia,
    animo: s.animo,
    vinculo: s.vinculo,
    durmiendo: s.durmiendo ? 1 : 0,
    ultimoTick: s.ultimoTick,
    extra: JSON.stringify({
      cooldowns: s.cooldowns || {},
      avisoHambre: s._avisoHambre || 0,
      avisoAnimo: s._avisoAnimo || 0,
    }),
  });
}

const registrar = db.transaction((eventos) => {
  for (const e of eventos) qEvento.run(e.ts, e.kind, e.text);
  if (eventos.length) qPodar.run();
});

function eventos(limite = 40) {
  return qEventos.all(limite);
}

function reiniciar() {
  const s = estadoInicial();
  s.nombre = 'LUNA';
  guardar(s);
  db.exec('DELETE FROM eventos');
  return s;
}

module.exports = { db, leer, guardar, registrar, eventos, reiniciar, DB_PATH };
