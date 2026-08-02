'use strict';

/**
 * Motor de simulación de Luna.
 *
 * Todas las barras van de 0 a 100 y MÁS ALTO = MEJOR:
 *   hambre  -> 100 = saciada, 0 = famélica
 *   energia -> 100 = descansada, 0 = agotada
 *   animo   -> 100 = feliz, 0 = deprimida
 *   vinculo -> cariño acumulado contigo (el corazón del panel)
 *
 * El estado NO se recalcula con un temporizador. Se guarda el instante de la
 * última actualización y se avanza bajo demanda en pasos de un minuto cuando
 * alguien pide el estado. Así el contenedor está al 0 % de CPU mientras nadie
 * mira, y Luna sigue teniendo hambre igualmente.
 */

const MINUTE = 60 * 1000;
const MAX_CATCHUP_MIN = 60 * 24 * 3; // como mucho recuperamos 3 días de simulación

// Ritmos por hora real
/* Ritmos pensados para que se parezca a una gata de verdad: duerme muchisimo
   (unas 15 h al dia) y come varias veces. La energia SOLO se recupera de
   verdad durmiendo; ninguna accion la regala. */
const RATE = {
  hambreDespierta: -11,     // de saciada a famelica en ~9 h despierta
  hambreDormida: -3,        // durmiendo gasta poco
  energiaDespierta: -9,     // se cansa en ~11 h
  energiaDormida: 30,       // y se repone en poco mas de 3 h de sueno
  animoBase: -3.5,
  animoHambrienta: -5,      // extra si hambre < 25
  animoAgotada: -5,         // extra si energia < 20
  animoDormida: 2,
  vinculo: -0.3,
};

const UMBRAL = {
  hambreBaja: 25,
  energiaBaja: 20,
  seDuermeSola: 8,
  seDespierta: 99,
};

const ACCIONES = {
  comer: {
    etiqueta: 'Comer',
    enfriado: 0,
    efecto: { hambre: +42, animo: +6, energia: +3, vinculo: +2 },
    despierta: true,
    frase: 'Luna se acerca al cuenco y come a bocados rápidos.',
  },
  jugar: {
    etiqueta: 'Jugar',
    enfriado: 0,
    efecto: { animo: +26, energia: -14, hambre: -9, vinculo: +5 },
    despierta: true,
    frase: 'Luna persigue la pelota por todo el salón.',
  },
  dormir: {
    etiqueta: 'Dormir',
    enfriado: 0,
    efecto: {},
    dormir: 'toggle',
    frase: 'Luna se acurruca en su cama.',
  },
  acicalar: {
    etiqueta: 'Acicalar',
    enfriado: 0,
    efecto: { animo: +13, energia: +1, vinculo: +4 },
    despierta: true,
    frase: 'Luna se lame la pata con mucha ceremonia.',
  },
  mirar: {
    etiqueta: 'Mirar',
    enfriado: 0,
    efecto: { animo: +12, energia: -3, hambre: -2, vinculo: +1 },
    despierta: true,
    frase: 'Luna se sienta bajo la ventana a vigilar los pájaros.',
  },
  rascar: {
    etiqueta: 'Rascar',
    enfriado: 0,
    efecto: { animo: +10, energia: -7, hambre: -3, vinculo: +2 },
    despierta: true,
    frase: 'Luna estira el lomo y afila las uñas en el rascador.',
  },
  cine: {
    etiqueta: 'Cine',
    enfriado: 0,          // easter egg: responde siempre, sin espera
    efecto: { animo: +7, hambre: -5, vinculo: +3 },   // sube poco y le da hambre
    despierta: true,
    frase: 'Luna entorna los ojos, da una calada y sentencia: «Es cine».',
  },
  acariciar: {
    etiqueta: 'Acariciar',
    enfriado: 0,
    efecto: { animo: +7, vinculo: +6 },
    despierta: false,
    frase: 'Luna ronronea bajo tu mano.',
  },
};

const clamp = (v, min = 0, max = 100) => Math.max(min, Math.min(max, v));

function estadoInicial(ahora = Date.now()) {
  return {
    hambre: 80,
    energia: 65,
    animo: 85,
    vinculo: 10,
    durmiendo: 0,
    ultimoTick: ahora,
    cooldowns: {},
  };
}

/**
 * Avanza el estado un minuto. Devuelve un evento si ocurre algo digno de contar.
 */
function paso(s, minutoTs) {
  const h = 1 / 60; // fracción de hora
  let evento = null;

  if (s.durmiendo) {
    s.hambre += RATE.hambreDormida * h;
    s.energia += RATE.energiaDormida * h;
    s.animo += RATE.animoDormida * h;
    if (s.energia >= UMBRAL.seDespierta) {
      s.durmiendo = 0;
      evento = { kind: 'despertar', text: 'Luna se despereza y baja de la cama.' };
    }
  } else {
    s.hambre += RATE.hambreDespierta * h;
    s.energia += RATE.energiaDespierta * h;
    let animo = RATE.animoBase;
    if (s.hambre < UMBRAL.hambreBaja) animo += RATE.animoHambrienta;
    if (s.energia < UMBRAL.energiaBaja) animo += RATE.animoAgotada;
    s.animo += animo * h;
    if (s.energia <= UMBRAL.seDuermeSola) {
      s.durmiendo = 1;
      evento = { kind: 'dormir', text: 'Luna no ha aguantado más y se ha quedado dormida.' };
    }
  }

  s.vinculo += RATE.vinculo * h;
  s.hambre = clamp(s.hambre);
  s.energia = clamp(s.energia);
  s.animo = clamp(s.animo);
  s.vinculo = clamp(s.vinculo);

  // Avisos puntuales: solo en el minuto exacto en que se cruza el umbral
  if (!evento && !s.durmiendo) {
    if (s.hambre < 15 && !s._avisoHambre) {
      s._avisoHambre = 1;
      evento = { kind: 'hambre', text: 'Luna maúlla junto al cuenco vacío.' };
    }
    if (s.hambre > 40) s._avisoHambre = 0;
    if (!evento && s.animo < 20 && !s._avisoAnimo) {
      s._avisoAnimo = 1;
      evento = { kind: 'animo', text: 'Luna se ha escondido detrás de la planta. Está de bajón.' };
    }
    if (s.animo > 45) s._avisoAnimo = 0;
  }

  if (evento) evento.ts = minutoTs;
  return evento;
}

/**
 * Pone el estado al día hasta `ahora`. Muta `s` y devuelve los eventos generados.
 */
function avanzar(s, ahora = Date.now()) {
  const eventos = [];
  let minutos = Math.floor((ahora - s.ultimoTick) / MINUTE);
  if (minutos <= 0) return eventos;

  if (minutos > MAX_CATCHUP_MIN) {
    s.ultimoTick = ahora - MAX_CATCHUP_MIN * MINUTE;
    minutos = MAX_CATCHUP_MIN;
    eventos.push({ ts: s.ultimoTick, kind: 'ausencia', text: 'Han pasado días. Luna te ha echado mucho de menos.' });
  }

  for (let i = 1; i <= minutos; i++) {
    const ev = paso(s, s.ultimoTick + i * MINUTE);
    if (ev) eventos.push(ev);
  }
  s.ultimoTick += minutos * MINUTE;
  return eventos;
}

/**
 * Aplica una acción del jugador sobre un estado ya puesto al día.
 * Devuelve { ok, mensaje, evento }.
 */
function aplicarAccion(s, nombre, ahora = Date.now()) {
  const acc = ACCIONES[nombre];
  if (!acc) return { ok: false, mensaje: 'Esa acción no existe.' };

  const ultimo = s.cooldowns[nombre] || 0;
  if (acc.enfriado && ahora - ultimo < acc.enfriado) {
    const restan = Math.ceil((acc.enfriado - (ahora - ultimo)) / 1000);
    return { ok: false, mensaje: `Ahora mismo no le apetece. Prueba en ${formatoEspera(restan)}.` };
  }

  if (acc.dormir === 'toggle') {
    s.durmiendo = s.durmiendo ? 0 : 1;
    s.cooldowns[nombre] = ahora;
    const text = s.durmiendo ? acc.frase : 'Luna abre un ojo y decide levantarse.';
    return { ok: true, mensaje: text, evento: { ts: ahora, kind: 'dormir', text } };
  }

  if (s.durmiendo && !acc.despierta) {
    // acariciar a una gata dormida: vale, pero rinde menos
    for (const [k, v] of Object.entries(acc.efecto)) s[k] = clamp(s[k] + v * 0.5);
    s.cooldowns[nombre] = ahora;
    const text = 'Luna ronronea sin llegar a despertarse.';
    return { ok: true, mensaje: text, evento: { ts: ahora, kind: nombre, text } };
  }

  if (acc.rechazo) {
    const motivo = acc.rechazo(s);
    if (motivo) return { ok: false, mensaje: motivo };
  }

  if (s.durmiendo && acc.despierta) s.durmiendo = 0;
  for (const [k, v] of Object.entries(acc.efecto)) s[k] = clamp(s[k] + v);
  s.cooldowns[nombre] = ahora;
  return { ok: true, mensaje: acc.frase, evento: { ts: ahora, kind: nombre, text: acc.frase } };
}

function formatoEspera(segundos) {
  if (segundos < 60) return `${segundos} s`;
  return `${Math.ceil(segundos / 60)} min`;
}

/** Qué le apetece hacer a Luna por su cuenta, según cómo se encuentre. */
function pesosConducta(s) {
  const p = {
    pasear: 10,
    sentarse: 12,
    ventana: 6,
    acicalarse: 7,
    rascador: 4,
    pelota: 5,
    cuenco: 2,
    siesta: 3,
  };
  if (s.energia < 30) { p.siesta += 30; p.sentarse += 10; p.pelota = 0; p.pasear = 3; }
  if (s.energia > 70) { p.pelota += 14; p.pasear += 8; p.rascador += 6; }
  if (s.hambre < 35) { p.cuenco += 22; p.pasear += 4; }
  if (s.animo < 30) { p.sentarse += 12; p.ventana += 6; p.pelota = Math.max(0, p.pelota - 4); }
  if (s.animo > 75) { p.pelota += 8; p.pasear += 5; }

  /* El beso solo le sale si esta bien de las tres cosas. Cuanto mejor se
     encuentra y mas vinculo tiene contigo, mas a menudo se acuerda. */
  if (s.hambre > 50 && s.energia > 50 && s.animo > 50) {
    p.beso = 4;
    if (s.animo > 80) p.beso += 3;
    if (s.vinculo > 50) p.beso += 3;
  }
  return p;
}

module.exports = {
  ACCIONES, UMBRAL, MINUTE,
  estadoInicial, avanzar, aplicarAccion, pesosConducta, clamp,
};
