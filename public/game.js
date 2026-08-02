/* =================================================================
   Luna — motor de escena, comportamiento autónomo e interfaz
   Coordenadas siempre en el sistema del dibujo original: 1536 × 1024
   ================================================================= */

const W = 1536, H = 1024;

/* --- Puntos de interés del salón (x, y = donde apoya las patas) --- */
/* Taburete bajo la ventana: Luna salta al asiento para asomarse */
const SILLA = { x: 838, yAsiento: 514, ySuelo: 690 };

const LUGARES = {
  cuenco:   { x: 1345, y: 808 },
  cama:     { x: 1300, y: 664 },
  rascador: { x: 325,  y: 690 },
  ventana:  { x: SILLA.x, y: SILLA.ySuelo },
  centro:   { x: 720,  y: 768 },
};
const SUELO = { min: 660, max: 846, izq: 190, der: 1400 };



/* --- Sprites: anclados por el centro inferior. `cuadros` = fotogramas
       en horizontal dentro de la hoja (ver tools/anim.py) --- */
/* Todas las hojas salen del mismo lote de dibujos, pero venian a escalas
   distintas (la oreja media de 9,5 a 15 px segun la hoja). Cada una se escalo
   comparando el area de su mascara contra la pose equivalente de la hoja de
   poses, que es la unica comparacion valida entre posturas distintas.
   `base` = fila que apoya en el suelo. `anclaX` = columna que se alinea con
   luna.x, para las hojas que traen cuenco o poste dibujado dentro. */
const SPRITES = {
  lado:     { src: 'assets/luna_lado.png',      cuadros: 12, base: 298 },
  frente:   { src: 'assets/luna_frente.png',    cuadros: 12, base: 296 },
  espalda:  { src: 'assets/luna_espalda.png',   cuadros: 12, base: 284 },
  depie:    { src: 'assets/luna_depie.png',     cuadros: 1,  base: 226 },
  sentada:  { src: 'assets/luna_sentada.png',   cuadros: 10, base: 249, seg: 0.42 },
  aseo:     { src: 'assets/luna_aseo.png',      cuadros: 12, base: 257, seg: 0.16 },
  durmiendo:{ src: 'assets/luna_durmiendo.png', cuadros: 12, base: 166, seg: 0.55 },
  comiendo: { src: 'assets/luna_comiendo.png',  cuadros: 11, base: 268, seg: 0.16,
              anclaX: 216, sinSombra: true },
  rascando: { src: 'assets/luna_rascando.png',  cuadros: 12, base: 382, seg: 0.14,
              anclaX: 315, sinSombra: true },
  espaldas: { src: 'assets/luna_espaldas.png',  cuadros: 1,  base: 243 },
  fumando:  { src: 'assets/luna_fumando.png',   cuadros: 6,  base: 339, seg: 0.30 },
  beso:     { src: 'assets/luna_beso.png',      cuadros: 12, base: 239, seg: 0.30 },
  pelota:   { src: 'assets/ball.png',           cuadros: 1 },
  sala:     { src: 'assets/room.png',           cuadros: 1 },
  noche:    { src: 'assets/ventana_noche.png',  cuadros: 1 },
};
for (const k in SPRITES) if (SPRITES[k].escala == null) SPRITES[k].escala = 1.00;


/* La pata de este sprite solo puede recorrer unos 12 px. Si el cuerpo avanza
   mucho más que eso en un ciclo, el pie patina sobre el suelo. Por eso la
   zancada es corta y Luna camina despacio: es lo que la mantiene pegada al
   suelo. Ajustables desde /animacion.html */
/* La pata dibujada solo recorre 31,7 px, un 10% del largo de Luna, cuando un
   gato real ronda el 30%. Respetarla al milimetro la deja andando como en una
   cinta. Alargo la zancada a 50 px: 19 px de deslizamiento por ciclo, que a
   esta velocidad no se aprecia, y avanza al doble. Ajustable aqui mismo. */
const PASO_PX = 15.00;   // 12 fotogramas -> zancada de 180 px
const VELOCIDAD = 105;   // px/s caminando normal
/* Se deriva de VELOCIDAD: antes era un numero suelto y al subir la velocidad
   Luna seguia arrastrandose si tenia poca energia, sin motivo aparente. */
const VELOCIDAD_CANSADA = Math.round(VELOCIDAD * 0.7);
const QUIETA_S = 1.15;   // segundos por fotograma del meneo de cola en reposo

const HOJAS_MARCHA = ['lado', 'frente', 'espalda'];
/* Easter egg: el cuadro del pez de la pared. Medido sobre el dibujo original. */
const PEZ = { x0: 1184, y0: 213, x1: 1344, y1: 352 };

// Estas no se voltean nunca: o son de frente/espaldas, o llevan un objeto
// dibujado dentro que debe caer siempre del mismo lado.
const SIN_VOLTEO = ['frente', 'espalda', 'espaldas', 'sentada', 'rascando', 'comiendo', 'fumando', 'beso'];

const BOTONES = [
  { id: 'comer',    et: 'COMER',    icono: 'assets/icon_comer.png' },
  { id: 'jugar',    et: 'JUGAR',    icono: 'assets/icon_jugar.png' },
  { id: 'dormir',   et: 'DORMIR',   icono: 'assets/icon_dormir.png' },
  { id: 'acicalar', et: 'ACICALAR', icono: 'assets/icon_acicalar.png' },
  { id: 'mirar',    et: 'MIRAR',    icono: 'assets/icon_mirar.png' },
  { id: 'rascar',   et: 'RASCAR',   icono: 'assets/icon_rascar.png' },
];

/* Ritmos de desgaste: copia de src/sim.js para que las barras se muevan
   suaves entre sincronizaciones. El servidor sigue siendo la verdad. */
const RITMO = {
  hambreDespierta: -7, hambreDormida: -3,
  energiaDespierta: -6.5, energiaDormida: 22,
  animoBase: -5, animoDormida: 1.5,
};

/* ================================================================= */
/*  Estado                                                            */
/* ================================================================= */

const estado = {
  hambre: 70, energia: 60, animo: 80, vinculo: 10,
  durmiendo: false,
  pesos: { pasear: 10, sentarse: 12, ventana: 6, acicalarse: 7, rascador: 4, pelota: 5, cuenco: 2, siesta: 3 },
  cooldowns: {},
};

const luna = {
  x: 700, y: 762,      // patas
  yProf: 762,          // altura del suelo bajo ella (para la escala)
  salto: null, enSilla: false,
  destino: null,
  mirando: 1,          // 1 derecha, -1 izquierda
  pose: 'andar',
  andando: false,
  fase: 0,
};

const pelota = { x: 985, y: 738, vx: 0, vy: 0 };
const emotes = [];

let conducta = { nombre: 'sentarse', resta: 4, forzada: false };
let img = {};
let reducirMovimiento = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ================================================================= */
/*  Carga de recursos                                                 */
/* ================================================================= */

function cargar(src) {
  return new Promise((ok, err) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => err(new Error('No se ha podido cargar ' + src));
    i.src = src;
  });
}

async function cargarTodo() {
  const claves = Object.keys(SPRITES);
  const imgs = await Promise.all(claves.map((k) => cargar(SPRITES[k].src)));
  claves.forEach((k, i) => { img[k] = imgs[i]; });

  // Opcional: en cuanto exista este fichero, Luna fuma de verdad.
  // Mientras no este, la accion CINE la hace sentada y no se rompe nada.
  try {
    const f = await cargar('assets/luna_fumando.png');
    img.fumando = f;
    SPRITES.fumando = { src: 'assets/luna_fumando.png', escala: 1.00,
                        cuadros: 6, base: f.height, seg: 0.30 };
  } catch { /* todavia no hay sprite de fumar */ }
}

/* ================================================================= */
/*  Red                                                               */
/* ================================================================= */

async function pedir(url, opciones) {
  const r = await fetch(url, opciones);
  const cuerpo = await r.json().catch(() => ({}));
  return { ok: r.ok, ...cuerpo };
}

async function sincronizar() {
  try {
    const r = await pedir('/api/estado');
    if (!r.estado) return;
    aplicarEstado(r.estado);
    if (r.nuevos?.length) {
      const ultimo = r.nuevos[r.nuevos.length - 1];
      if (Date.now() - ultimo.ts < 5 * 60 * 1000) mostrarAviso(ultimo.text);
      if (diarioAbierto()) cargarDiario();
    }
  } catch (e) {
    mostrarAviso('Sin conexión con el servidor de Luna.');
  }
}

async function ejecutar(accion) {
  if (accion !== 'acariciar') cancelarCaricia();
  const r = await pedir('/api/accion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accion }),
  });
  if (r.estado) aplicarEstado(r.estado);
  if (r.mensaje) mostrarAviso(r.mensaje);
  if (r.ok) {
    planificar(accion, true);
    if (accion === 'cine') decir('Es cine.');
    if (diarioAbierto()) cargarDiario();
  }
  return r.ok;
}

function aplicarEstado(e) {
  Object.assign(estado, {
    hambre: e.hambre, energia: e.energia, animo: e.animo, vinculo: e.vinculo,
    durmiendo: e.durmiendo, pesos: e.pesos, cooldowns: e.cooldowns || {},
  });
  pintarPanel();
}

/* ================================================================= */
/*  Comportamiento autónomo                                           */
/* ================================================================= */

const PLANES = {
  pasear:     () => ({ destino: puntoAlAzar(),    pose: 'depie',   dur: azar(4, 9) }),
  sentarse:   () => ({ destino: null,             pose: 'sentada',  dur: azar(8, 16) }),
  ventana:    () => ({ destino: LUGARES.ventana,  pose: 'espaldas', dur: azar(14, 26), emote: '♪', silla: true }),
  acicalarse: () => ({ destino: null,             pose: 'aseo',     dur: azar(9, 15) }),
  rascador:   () => ({ destino: LUGARES.rascador, pose: 'rascando', dur: azar(7, 12) }),
  pelota:     () => ({ destino: 'pelota',         pose: 'depie',   dur: azar(10, 20), emote: '♥' }),
  cuenco:     () => ({ destino: LUGARES.cuenco,   pose: 'comiendo', dur: azar(6, 11), mirando: 1 }),
  siesta:     () => ({ destino: LUGARES.cama,     pose: 'durmiendo',   dur: 999 }),
  cine:       () => ({ destino: null, pose: img.fumando ? 'fumando' : 'sentada', dur: azar(11, 15) }),
  beso:       () => ({ destino: null, pose: 'beso', dur: 8 }),
};

/* Traducción de los botones a conductas */
const DE_ACCION = {
  comer: 'cuenco', jugar: 'pelota', dormir: 'siesta',
  acicalar: 'acicalarse', mirar: 'ventana', rascar: 'rascador',
  acariciar: 'sentarse', cine: 'cine',
};

const azar = (a, b) => a + Math.random() * (b - a);
const puntoAlAzar = () => ({
  x: azar(SUELO.izq + 60, SUELO.der - 120),
  y: azar(SUELO.min + 45, SUELO.max),
});

function elegirConducta() {
  if (estado.durmiendo) return 'siesta';
  const pesos = estado.pesos || {};
  const total = Object.values(pesos).reduce((a, b) => a + b, 0);
  if (!total) return 'sentarse';
  let r = Math.random() * total;
  for (const [k, v] of Object.entries(pesos)) {
    r -= v;
    if (r <= 0) return k;
  }
  return 'sentarse';
}

function planificar(nombre, forzada = false) {
  const clave = DE_ACCION[nombre] || nombre;
  if (luna.enSilla && clave !== 'ventana' && !luna.salto) iniciarSalto(SILLA.ySuelo, false);
  const gen = PLANES[clave] || PLANES.sentarse;
  const plan = gen();
  conducta = { nombre: clave, resta: plan.dur, forzada, plan };

  if (plan.destino === 'pelota') {
    luna.destino = { x: pelota.x - 110, y: Math.min(SUELO.max, pelota.y + 44) };
  } else if (plan.destino) {
    luna.destino = { ...plan.destino };
  } else {
    luna.destino = null;
  }
  if (clave === 'beso' && !forzada) {      // el espontaneo trae su mensaje
    decir(MENSAJE_AMOR, 9);
    lluviaDeCorazones();
  }
  if (clave === 'cuenco' && estado.hambre < 30) soltarEmote('!');
  if (plan.emote) soltarEmote(plan.emote);
}

function actualizarConducta(dt) {
  // El servidor manda sobre dormir/despertar
  if (estado.durmiendo && conducta.nombre !== 'siesta') planificar('siesta');
  if (!estado.durmiendo && conducta.nombre === 'siesta') planificar('pasear');

  // El tiempo de la conducta solo corre cuando ya ha llegado: "sentarse 9 s
  // en la ventana" son 9 s EN la ventana, no 9 s contando el viaje. Sin esto,
  // a la velocidad actual caducaria siempre a mitad de camino.
  if (!luna.destino) {
    conducta.resta -= dt;
  } else {
    conducta.viaje = (conducta.viaje || 0) + dt;
    if (conducta.viaje > 45) luna.destino = null;   // se ha entretenido, lo deja
  }
  if (conducta.resta <= 0) planificar(elegirConducta());

  const p = conducta.plan || {};
  const enDestino = !luna.destino;

  // Mientras camina siempre manda la hoja de marcha
  luna.pose = luna.salto ? 'depie' : (enDestino ? (p.pose || 'depie') : hojaMarcha());

  // Al llegar bajo la ventana, sube al taburete
  if (p.silla && enDestino && !luna.enSilla && !luna.salto) iniciarSalto(SILLA.yAsiento, true);
  if (conducta.nombre === 'pelota') jugarConPelota(dt, enDestino);
  if (conducta.nombre === 'siesta' && enDestino) luna.pose = 'durmiendo';
  if (enDestino && p.mirando) luna.mirando = p.mirando;

  // Subida al mueble: siempre de cara a la ventana, no dando vueltas
  if (luna.enSilla) luna.mirando = 1;   // de espaldas, sin voltear
  else if (enDestino && !estado.durmiendo && Math.random() < dt * 0.05) {
    luna.mirando = Math.random() < 0.5 ? 1 : -1;
  }
  if (estado.durmiendo && Math.random() < dt * 0.55) soltarEmote('z', 0.9);
  if (conducta.nombre === 'ventana' && enDestino && Math.random() < dt * 0.12) soltarEmote('♪');
  if (conducta.nombre === 'acicalarse' && enDestino && Math.random() < dt * 0.25) soltarEmote('✦', 0.7);
  if (conducta.nombre === 'cuenco' && enDestino && Math.random() < dt * 0.3) soltarEmote('✦', 0.6);
  if (conducta.nombre === 'rascador' && enDestino && Math.random() < dt * 0.2) soltarEmote('✦', 0.6);
}

let golpe = 0;
function jugarConPelota(dt, enDestino) {
  golpe -= dt;
  const v = Math.hypot(pelota.vx, pelota.vy);
  if (enDestino && v < 40 && golpe <= 0) {
    const dir = Math.random() < 0.5 ? -1 : 1;
    pelota.vx = dir * azar(180, 380);
    pelota.vy = azar(-70, 70);
    golpe = azar(0.9, 1.8);
    soltarEmote('♥', 0.8);
  }
  luna.destino = { x: pelota.x - 110 * Math.sign(pelota.vx || 1), y: Math.min(SUELO.max, pelota.y + 44) };
}

function moverPelota(dt) {
  pelota.x += pelota.vx * dt;
  pelota.y += pelota.vy * dt;
  pelota.vx *= Math.pow(0.28, dt);
  pelota.vy *= Math.pow(0.28, dt);
  if (pelota.x < 330) { pelota.x = 330; pelota.vx = Math.abs(pelota.vx) * 0.7; }
  if (pelota.x > 1180) { pelota.x = 1180; pelota.vx = -Math.abs(pelota.vx) * 0.7; }
  if (pelota.y < 700) { pelota.y = 700; pelota.vy = Math.abs(pelota.vy) * 0.7; }
  if (pelota.y > 812) { pelota.y = 812; pelota.vy = -Math.abs(pelota.vy) * 0.7; }
}

/* Salto al taburete y de vuelta al suelo, en arco */
function iniciarSalto(y1, arriba) {
  luna.salto = { y0: luna.y, y1: y1, t: 0, dur: 0.5, arriba: arriba };
}

function actualizarSalto(dt) {
  const s = luna.salto;
  if (!s) return true;                       // no esta saltando: puede caminar
  s.t += dt;
  const p = Math.min(1, s.t / s.dur);
  luna.y = s.y0 + (s.y1 - s.y0) * p - Math.sin(Math.PI * p) * 38;
  if (p >= 1) { luna.y = s.y1; luna.enSilla = s.arriba; luna.salto = null; }
  return false;
}

/* Con cuatro hojas ya no se voltea el sprite: se elige la del sentido real */
function hojaMarcha() {
  const dx = luna.dirX || 1, dy = luna.dirY || 0;
  if (Math.abs(dx) >= Math.abs(dy) * 1.2) return 'lado';   // se voltea con mirando
  return dy > 0 ? 'frente' : 'espalda';
}

function moverLuna(dt) {
  if (!luna.destino) {
    luna.andando = false;
    const sp = SPRITES[luna.pose];
    luna.fase += dt / ((sp && sp.seg) || QUIETA_S);
    return;
  }
  const dx = luna.destino.x - luna.x;
  const dy = luna.destino.y - luna.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 8) { luna.destino = null; luna.andando = false; return; }

  const vel = (estado.energia < 25 ? VELOCIDAD_CANSADA : VELOCIDAD) * escalaEn(luna.y);
  const paso = Math.min(dist, vel * dt);
  luna.x += (dx / dist) * paso;
  luna.y += (dy / dist) * paso;
  luna.y = Math.max(SUELO.min, Math.min(SUELO.max, luna.y));
  if (Math.abs(dx) > 4) luna.mirando = dx > 0 ? 1 : -1;
  luna.dirX = dx; luna.dirY = dy;
  luna.andando = true;
  luna.fase += paso / PASO_PX;   // un fotograma cada PASO_PX recorridos
}

/* roundRect no existe antes de Chrome 99, y la tablet va por debajo */
function rectRedondo(x, y, an, al, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + an, y, x + an, y + al, r);
  ctx.arcTo(x + an, y + al, x, y + al, r);
  ctx.arcTo(x, y + al, x, y, r);
  ctx.arcTo(x, y, x + an, y, r);
  ctx.closePath();
}

/* Secuencia de caricia: 3 s de espera, el mensaje, y 2 s despues del mensaje
   el beso. Se guarda para poder cancelarla si mientras tanto pasa otra cosa. */
const MENSAJE_AMOR = 'Te amo Lissette, gracias por tu amor.';
const DUR_MENSAJE = 4.5;
let relojesCaricia = [];

function cancelarCaricia() {
  relojesCaricia.forEach(clearTimeout);
  relojesCaricia = [];
}

function lluviaDeCorazones() {
  for (let i = 0; i < 6; i++) relojesCaricia.push(setTimeout(() => soltarEmote('\u2665'), i * 450));
}

function secuenciaAmor() {
  cancelarCaricia();
  relojesCaricia.push(setTimeout(() => decir(MENSAJE_AMOR, DUR_MENSAJE), 3000));
  relojesCaricia.push(setTimeout(() => {
    planificar('beso', true);
    lluviaDeCorazones();
  }, 3000 + DUR_MENSAJE * 1000 + 2000));
}

let bocadillo = null;
function decir(texto, dur = 4.5) { bocadillo = { texto: texto, t: 0, dur: dur }; }

function dibujarBocadillo(dt) {
  if (!bocadillo) return;
  bocadillo.t += dt;
  if (bocadillo.t > bocadillo.dur) { bocadillo = null; return; }
  const { h } = medidasLuna();
  const px = luna.x, py = luna.y - h - 34;
  ctx.save();
  ctx.font = '30px ui-monospace, monospace';
  const an = ctx.measureText(bocadillo.texto).width + 40;
  const al = 54;
  ctx.globalAlpha = Math.min(1, (bocadillo.dur - bocadillo.t) * 2);
  ctx.fillStyle = '#f5f0e2'; ctx.strokeStyle = '#191a1a'; ctx.lineWidth = 5;
  rectRedondo(px - an / 2, py - al, an, al, 12);
  ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px - 12, py - 2); ctx.lineTo(px + 12, py - 2); ctx.lineTo(px, py + 16);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#191a1a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(bocadillo.texto, px, py - al / 2);
  ctx.restore();
}

function soltarEmote(char, escala = 1) {
  if (emotes.length > 8) return;
  emotes.push({ char, x: luna.x + azar(-25, 25), y: luna.y - 200, t: 0, dur: 1.6, escala });
}

/* ================================================================= */
/*  Desgaste local entre sincronizaciones                             */
/* ================================================================= */

function desgastar(dt) {
  const h = dt / 3600;
  const cl = (v) => Math.max(0, Math.min(100, v));
  if (estado.durmiendo) {
    estado.hambre = cl(estado.hambre + RITMO.hambreDormida * h);
    estado.energia = cl(estado.energia + RITMO.energiaDormida * h);
    estado.animo = cl(estado.animo + RITMO.animoDormida * h);
  } else {
    estado.hambre = cl(estado.hambre + RITMO.hambreDespierta * h);
    estado.energia = cl(estado.energia + RITMO.energiaDespierta * h);
    let a = RITMO.animoBase;
    if (estado.hambre < 25) a -= 4;
    if (estado.energia < 20) a -= 4;
    estado.animo = cl(estado.animo + a * h);
  }
}

/* ================================================================= */
/*  Dibujo                                                            */
/* ================================================================= */

const lienzo = document.getElementById('lienzo');
const ctx = lienzo.getContext('2d');
ctx.imageSmoothingEnabled = false;

const escalaEn = (y) => 1 + (y - 755) / 160 * 0.22;

let dtActual = 0;
function dibujar(t) {
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(img.sala, 0, 0, W, H);

  // Pelota
  const bp = img.pelota;
  ctx.drawImage(bp, pelota.x - bp.width / 2, pelota.y - bp.height / 2);

  dibujarLuna(t);
  tintarSegunHora();
  dibujarEmotes();
  dibujarBocadillo(dtActual);
}

function medidasLuna() {
  const sp = SPRITES[luna.pose] || SPRITES.depie;
  const im = img[luna.pose] || img.depie;
  const cuadros = sp.cuadros || 1;
  const anchoCuadro = im.width / cuadros;
  const esc = escalaEn(luna.yProf || luna.y) * sp.escala;
  const cuadro = cuadros > 1 ? ((Math.floor(luna.fase) % cuadros) + cuadros) % cuadros : 0;
  const base = (sp.base || im.height) * esc;
  const anclaX = (sp.anclaX != null ? sp.anclaX : anchoCuadro / 2) * esc;
  return { im, esc, cuadro, anchoCuadro, base, anclaX, sp,
           w: anchoCuadro * esc, h: im.height * esc };
}

function dibujarLuna(t) {
  const { im, cuadro, anchoCuadro, w, h, base, anclaX, sp } = medidasLuna();

  // Sombra (algunos sprites ya traen la suya dibujada)
  if (!sp.sinSombra) {
    ctx.save();
    ctx.fillStyle = 'rgba(58, 34, 14, 0.20)';
    ctx.beginPath();
    ctx.ellipse(luna.x, luna.y - 2, w * 0.34, w * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Bote del cuerpo sincronizado con los fotogramas de apoyo
  let bote = 0, estiron = 1;
  if (!reducirMovimiento) {
    if (luna.andando) bote = cuadro % 2 === 1 ? -3 : 0;
    else if (luna.pose === 'durmiendo') estiron = 1 + Math.sin(t * 1.6) * 0.012;
    else if (conducta.nombre === 'acicalarse') {
      // se asea: cabecea despacio hacia el costado
      bote = Math.sin(t * 3.4) * 4;
      estiron = 1 + Math.sin(t * 3.4) * 0.02;
    } else estiron = 1 + Math.sin(t * 2.2) * 0.005;
  }

  // Ya no hace falta inclinar el sprite: comer, rascar y asomarse tienen
  // dibujo propio. Solo queda el gesto del salto.
  let giro = luna.salto ? (luna.salto.arriba ? -0.10 : 0.10) : 0;


  ctx.save();
  ctx.translate(luna.x, luna.y + bote);
  ctx.scale(SIN_VOLTEO.includes(luna.pose) ? 1 : luna.mirando, 1);
  if (giro) ctx.rotate(giro);
  ctx.drawImage(im, cuadro * anchoCuadro, 0, anchoCuadro, im.height,
                -anclaX, -base * estiron, w, h * estiron);
  ctx.restore();
}

function dibujarEmotes() {
  ctx.save();
  ctx.textAlign = 'center';
  for (let i = emotes.length - 1; i >= 0; i--) {
    const e = emotes[i];
    const k = e.t / e.dur;
    ctx.globalAlpha = Math.max(0, 1 - k);
    ctx.font = `${Math.round(46 * e.escala)}px ui-monospace, monospace`;
    ctx.fillStyle = e.char === '♥' ? '#d94a3d' : e.char === '!' ? '#d9534a' : '#2b2723';
    ctx.fillText(e.char, e.x, e.y - k * 70);
  }
  ctx.restore();
}

const VENTANA = { x: 645, y: 25 };

function tintarSegunHora() {
  const hora = new Date().getHours() + new Date().getMinutes() / 60;
  let oscuridad = 0;
  if (hora >= 21 || hora < 6) oscuridad = 0.34;
  else if (hora >= 19.5) oscuridad = (hora - 19.5) / 1.5 * 0.34;
  else if (hora < 7.5) oscuridad = (7.5 - hora) / 1.5 * 0.34;
  if (oscuridad <= 0.005) return;
  // Cielo nocturno con estrellas y luna, solo dentro del hueco de la ventana
  if (img.noche) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, oscuridad / 0.30);
    ctx.drawImage(img.noche, VENTANA.x, VENTANA.y);
    ctx.restore();
  }
  ctx.save();
  ctx.fillStyle = `rgba(22, 30, 74, ${oscuridad})`;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/* ================================================================= */
/*  Interfaz                                                          */
/* ================================================================= */

const $ = (id) => document.getElementById(id);

function pintarPanel() {
  for (const [id, valor] of [['bHambre', estado.hambre], ['bEnergia', estado.energia], ['bAnimo', estado.animo]]) {
    const el = $(id);
    el.style.width = Math.round(valor) + '%';
    el.classList.toggle('medio', valor <= 50 && valor > 22);
    el.classList.toggle('bajo', valor <= 22);
  }
  $('corazonRelleno').style.height = Math.round(estado.vinculo) + '%';
}

function pintarReloj() {
  const d = new Date();
  $('hora').textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const h = d.getHours();
  $('astro').textContent = (h >= 20 || h < 7) ? '☾' : '☀';
}

let avisoTimer;
function mostrarAviso(texto) {
  const el = $('aviso');
  el.textContent = texto;
  el.classList.add('visible');
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => el.classList.remove('visible'), 4200);
}

function construirBotones() {
  const nav = $('acciones');
  const plantilla = $('plantillaBoton');
  for (const b of BOTONES) {
    const nodo = plantilla.content.cloneNode(true);
    const btn = nodo.querySelector('button');
    btn.querySelector('img').src = b.icono;
    btn.querySelector('span').textContent = b.et;
    btn.dataset.accion = b.id;
    btn.setAttribute('aria-label', b.et);
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      await ejecutar(b.id);
      setTimeout(() => { btn.disabled = false; }, 200);
    });
    nav.appendChild(btn);
  }
}

const diarioAbierto = () => !$('diario').hidden;

async function cargarDiario() {
  const r = await pedir('/api/diario?limite=25');
  const ul = $('diarioLista');
  ul.innerHTML = '';
  if (!r.eventos?.length) {
    ul.innerHTML = '<li>Todavía no ha pasado nada digno de contar.</li>';
    return;
  }
  for (const e of r.eventos) {
    const li = document.createElement('li');
    const time = document.createElement('time');
    time.dateTime = new Date(e.ts).toISOString();
    time.textContent = haceCuanto(e.ts);
    li.appendChild(time);
    li.appendChild(document.createTextNode(e.text));
    ul.appendChild(li);
  }
}

function haceCuanto(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 90) return 'hace un momento';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} días`;
}

/* Clics sobre la escena: acariciar a Luna o darle a la pelota */
function coordenadasEscena(ev) {
  const r = lienzo.getBoundingClientRect();
  return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H };
}

lienzo.addEventListener('click', async (ev) => {
  const p = coordenadasEscena(ev);

  // Prioridad absoluta: interrumpe lo que sea, incluso durmiendo, y sin espera
  if (p.x >= PEZ.x0 && p.x <= PEZ.x1 && p.y >= PEZ.y0 && p.y <= PEZ.y1) {
    cancelarCaricia();
    decir('Es cine.', 5);
    soltarEmote('♥');
    estado.durmiendo = false;   // la despierta ya, sin esperar a la respuesta
    const r = await pedir('/api/accion', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'cine' }),
    });
    if (r.estado) aplicarEstado(r.estado);
    planificar('cine', true);
    if (diarioAbierto()) cargarDiario();
    return;
  }

  const { w: anchoGata, h: altoGata } = medidasLuna();

  if (Math.abs(p.x - luna.x) < anchoGata / 2 && p.y > luna.y - altoGata && p.y < luna.y + 20) {
    soltarEmote('♥');
    const dormia = estado.durmiendo;
    await ejecutar('acariciar');
    // Si estaba dormida solo ronronea; la secuencia de amor pide estar despierta.
    if (!dormia) secuenciaAmor();
    return;
  }
  if (Math.hypot(p.x - pelota.x, p.y - pelota.y) < 70) {
    pelota.vx = (Math.random() < 0.5 ? -1 : 1) * azar(250, 450);
    pelota.vy = azar(-80, 80);
    if (conducta.nombre !== 'pelota' && !estado.durmiendo) planificar('pelota', true);
  }
});

/* Pantalla completa: en tablet o monitor dedicado quita el cromo del navegador */
const btnPantalla = $('pantalla');
const pedirPantalla = (el) =>
  (el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen)?.call(el);
const salirPantalla = () =>
  (document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen)?.call(document);

btnPantalla.addEventListener('click', async () => {
  try {
    const activa = document.fullscreenElement || document.webkitFullscreenElement;
    await (activa ? salirPantalla() : pedirPantalla(document.documentElement));
  } catch {
    mostrarAviso('El navegador no ha dejado activar la pantalla completa.');
  }
});
document.addEventListener('fullscreenchange', () => {
  const activa = !!document.fullscreenElement;
  btnPantalla.title = activa ? 'Salir de pantalla completa' : 'Pantalla completa';
  btnPantalla.setAttribute('aria-label', btnPantalla.title);
});

$('abrirDiario').addEventListener('click', () => {
  const d = $('diario');
  d.hidden = !d.hidden;
  $('abrirDiario').setAttribute('aria-expanded', String(!d.hidden));
  if (!d.hidden) cargarDiario();
});

document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });

/* ================================================================= */
/*  Bucle principal                                                   */
/* ================================================================= */

let anterior = performance.now();
function bucle(ahora) {
  const dt = Math.min(0.1, (ahora - anterior) / 1000);
  anterior = ahora;
  const t = ahora / 1000;

  actualizarConducta(dt);
  if (actualizarSalto(dt)) moverLuna(dt);
  // La profundidad se mide siempre desde el suelo, no desde las patas:
  // subida al taburete Luna no esta mas lejos, esta mas alta.
  luna.yProf = (luna.enSilla || luna.salto) ? SILLA.ySuelo : luna.y;
  moverPelota(dt);
  desgastar(dt);

  for (let i = emotes.length - 1; i >= 0; i--) {
    emotes[i].t += dt;
    if (emotes[i].t > emotes[i].dur) emotes.splice(i, 1);
  }

  dtActual = dt;
  dibujar(t);
  requestAnimationFrame(bucle);
}

/* ================================================================= */
/*  Arranque                                                          */
/* ================================================================= */

(async function iniciar() {
  construirBotones();
  pintarReloj();
  setInterval(pintarReloj, 15000);

  await cargarTodo();
  await sincronizar();
  setInterval(sincronizar, 30000);
  setInterval(pintarPanel, 5000);

  planificar(estado.durmiendo ? 'siesta' : 'pasear');
  requestAnimationFrame(bucle);
})();
