'use strict';

const path = require('path');
const express = require('express');
const sim = require('./src/sim');
const store = require('./src/db');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

app.disable('x-powered-by');
app.use(express.json({ limit: '8kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

/** Lee, pone al día, persiste y registra lo que haya pasado. */
function sincronizar(ahora = Date.now()) {
  const s = store.leer();
  const eventos = sim.avanzar(s, ahora);
  if (eventos.length || ahora - s.ultimoTick < sim.MINUTE) {
    store.guardar(s);
    if (eventos.length) store.registrar(eventos);
  }
  return { s, eventos };
}

function vista(s) {
  return {
    nombre: s.nombre || 'LUNA',
    hambre: Math.round(s.hambre),
    energia: Math.round(s.energia),
    animo: Math.round(s.animo),
    vinculo: Math.round(s.vinculo),
    durmiendo: !!s.durmiendo,
    ultimoTick: s.ultimoTick,
    ahora: Date.now(),
    cooldowns: s.cooldowns || {},
    pesos: sim.pesosConducta(s),
  };
}

app.get('/api/estado', (req, res) => {
  const { s, eventos } = sincronizar();
  res.json({ estado: vista(s), nuevos: eventos.slice(-6) });
});

app.post('/api/accion', (req, res) => {
  const nombre = String(req.body?.accion || '');
  const ahora = Date.now();
  const { s } = sincronizar(ahora);
  const r = sim.aplicarAccion(s, nombre, ahora);
  if (r.ok) {
    store.guardar(s);
    if (r.evento) store.registrar([r.evento]);
  }
  res.status(r.ok ? 200 : 409).json({ ok: r.ok, mensaje: r.mensaje, estado: vista(s) });
});

app.get('/api/diario', (req, res) => {
  const limite = Math.min(parseInt(req.query.limite, 10) || 25, 100);
  res.json({ eventos: store.eventos(limite) });
});

app.post('/api/reiniciar', (req, res) => {
  const s = store.reiniciar();
  res.json({ ok: true, estado: vista(s) });
});

app.get('/api/salud', (req, res) => res.json({ ok: true, uptime: process.uptime() }));

app.listen(PORT, HOST, () => {
  console.log(`Luna escuchando en http://${HOST}:${PORT}  ·  base de datos: ${store.DB_PATH}`);
});
