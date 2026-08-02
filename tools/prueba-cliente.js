/**
 * Ejecuta public/game.js en Node con un DOM de mentira.
 * Sirve para cazar errores de lógica y, sobre todo, para comprobar que el
 * recorte de fotogramas nunca se sale de la hoja de sprites.
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const TAM = {
  'assets/ball.png': [105, 100],
  'assets/luna_aseo.png': [2880, 257],
  'assets/luna_beso.png': [3036, 239],
  'assets/luna_comiendo.png': [2992, 268],
  'assets/luna_depie.png': [299, 226],
  'assets/luna_durmiendo.png': [2892, 166],
  'assets/luna_espalda.png': [1908, 284],
  'assets/luna_espaldas.png': [158, 243],
  'assets/luna_frente.png': [1872, 296],
  'assets/luna_fumando.png': [1566, 339],
  'assets/luna_lado.png': [3648, 298],
  'assets/luna_rascando.png': [4488, 382],
  'assets/luna_sentada.png': [2060, 249],
  'assets/room.png': [1536, 1024],
  'assets/ventana_noche.png': [410, 410],
};

const problemas = [];
const opcionalesQueFaltan = new Set();
const dibujos = [];

function elemento(id) {
  const el = {
    id, hidden: true, textContent: '', innerHTML: '', dataset: {},
    style: {}, content: null, children: [],
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, setAttribute() {}, appendChild() {},
    querySelector: () => elemento('hijo'),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1536, height: 1024 }),
  };
  if (id === 'lienzo') el.getContext = () => ctx;
  if (id === 'plantillaBoton') {
    el.content = { cloneNode: () => ({ querySelector: () => elemento('boton') }) };
  }
  return el;
}

const ctx = new Proxy({}, {
  get(_, prop) {
    if (prop === 'drawImage') {
      return (im, ...a) => {
        if (a.length === 8) {
          const [sx, sy, sw, sh] = a;
          if (sx < 0 || sy < 0 || sx + sw > im.width + 0.01 || sy + sh > im.height + 0.01) {
            problemas.push(`recorte fuera de la hoja ${im.src}: sx=${sx} sw=${sw} ancho=${im.width}`);
          }
          dibujos.push({ src: im.src, sx, sw });
        }
      };
    }
    if (prop === 'measureText') return () => ({ width: 10 });
    if (typeof prop === 'string' && /^(clearRect|save|restore|beginPath|ellipse|fill|stroke|translate|scale|fillRect|strokeRect|fillText|strokeText|rotate|closePath|arc|arcTo|moveTo|lineTo|quadraticCurveTo|bezierCurveTo|roundRect|setTransform|clip)$/.test(prop)) {
      return () => {};
    }
    return undefined;
  },
  set() { return true; },
});

let ahora = 0;
const temporizadores = [];
const intervalos = [];
const relojes = [];
let idReloj = 0;

const sandbox = {
  console,
  Math, JSON, Date, Object, Array, String, Number, Boolean, Error, Promise, isNaN,
  document: {
    getElementById: elemento,
    createElement: elemento,
    addEventListener() {},
    hidden: false,
  },
  performance: { now: () => ahora },
  requestAnimationFrame(fn) { temporizadores.push(fn); },
  setInterval(fn, ms) { intervalos.push({ fn, ms, proximo: ms }); return intervalos.length; },
  setTimeout(fn, ms) { const id = ++idReloj; relojes.push({ id, fn, cuando: ahora + (ms||0) }); return id; },
  clearTimeout(id) { const i = relojes.findIndex(r => r.id === id); if (i >= 0) relojes.splice(i, 1); },
  matchMedia: () => ({ matches: false }),
  fetch: async (url, op) => ({
    ok: true,
    json: async () => {
      if (url.startsWith('/api/estado')) {
        return { estado: estadoFalso(), nuevos: [] };
      }
      if (url.startsWith('/api/accion')) {
        return { ok: true, mensaje: 'ok', estado: estadoFalso() };
      }
      return { eventos: [] };
    },
  }),
  Image: class {
    constructor() { this.width = 0; this.height = 0; }
    set src(v) {
      this._src = v;
      const t = TAM[v];
      if (!t) {                       // como un 404 del servidor
        opcionalesQueFaltan.add(v);
        setImmediate(() => this.onerror && this.onerror(new Error('404 ' + v)));
        return;
      }
      [this.width, this.height] = t;
      setImmediate(() => this.onload && this.onload());
    }
    get src() { return this._src; }
  },
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;

let dormida = false;
function estadoFalso() {
  return {
    nombre: 'LUNA', hambre: 60, energia: dormida ? 30 : 70, animo: 75, vinculo: 40,
    durmiendo: dormida, cooldowns: {},
    pesos: { pasear: 10, sentarse: 12, ventana: 6, acicalarse: 7, rascador: 4, pelota: 8, cuenco: 4, siesta: 3 },
  };
}

const codigo = fs.readFileSync(path.join(RAIZ, 'public', 'game.js'), 'utf8');
vm.createContext(sandbox);
vm.runInContext(codigo, sandbox, { filename: 'game.js' });

// Dejar que se resuelvan las cargas de imagen y la primera sincronización
(async () => {
  for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r));

  const SEGUNDOS = 600;
  const PASO = 1000 / 60;
  let cuadros = 0;
  const poses = new Set();
  const recortes = new Set();
  let xMin = 1e9, xMax = -1e9, msAndando = 0, marchaCuadros = 0, ultimaFase = -1;
  let llegadas = 0, viajando = false; const conductas = new Set();
  let msSilla = 0, yMin = 1e9, yMax = -1e9; const saltos = new Set();

  while (ahora < SEGUNDOS * 1000 && temporizadores.length) {
    const fn = temporizadores.shift();
    ahora += PASO;
    try { fn(ahora); } catch (e) { problemas.push('excepción en el bucle: ' + e.message); break; }
    cuadros++;
    if (cuadros === Math.floor(SEGUNDOS * 30)) dormida = true;   // forzar siesta a mitad
    for (let i = relojes.length - 1; i >= 0; i--) {
      if (ahora >= relojes[i].cuando) {
        const r = relojes.splice(i, 1)[0];
        try { r.fn(); } catch (e) { problemas.push('timeout: ' + e.message); }
      }
    }
    for (const iv of intervalos) {
      if (ahora >= iv.proximo) { iv.proximo += iv.ms; try { iv.fn(); } catch (e) { problemas.push('intervalo: ' + e.message); } }
    }
    for (const d of dibujos.splice(0)) {
      if (d.src.includes('luna_')) { poses.add(d.src.split('/').pop()); recortes.add(d.sx); }
    }
    const v = vm.runInContext('({ x: luna.x, y: luna.y, andando: luna.andando, fase: luna.fase, destino: !!luna.destino, conducta: conducta.nombre, enSilla: luna.enSilla, salto: !!luna.salto })', sandbox);
    if (v.enSilla) msSilla += PASO;
    if (v.salto) saltos.add(Math.round(ahora/400));
    yMin = Math.min(yMin, v.y); yMax = Math.max(yMax, v.y);
    if (viajando && !v.destino) { llegadas++; }
    viajando = v.destino;
    conductas.add(v.conducta);
    xMin = Math.min(xMin, v.x); xMax = Math.max(xMax, v.x);
    if (v.andando) {
      msAndando += PASO;
      if (Math.floor(v.fase) !== ultimaFase) { marchaCuadros++; ultimaFase = Math.floor(v.fase); }
    }
    await new Promise((r) => setImmediate(r));
  }

  const est = vm.runInContext('({ x: luna.x, y: luna.y, pose: luna.pose, fase: luna.fase })', sandbox);
  console.log('recorrido en x:', xMin.toFixed(0), '->', xMax.toFixed(0), ' final:', est.x.toFixed(0), est.pose);
  console.log('cadencia: %s fotogramas de marcha en %s s de caminata (%.1f/s)',
    marchaCuadros, (msAndando / 1000).toFixed(0), marchaCuadros / (msAndando / 1000 || 1));
  console.log(`fotogramas simulados: ${cuadros} (${(ahora / 1000).toFixed(0)} s de reloj virtual)`);
  console.log('tiempo en el taburete: %ss | tramos de salto: %d | y de %d a %d', (msSilla/1000).toFixed(0), saltos.size, Math.round(yMin), Math.round(yMax));
  console.log('destinos alcanzados:', llegadas, '| conductas vistas:', [...conductas].join(', '));
  console.log('poses usadas:', [...poses].join(', '));
  console.log('desplazamientos de recorte vistos:', [...recortes].sort((a, b) => a - b).join(', '));
  if (opcionalesQueFaltan.size) console.log('opcionales ausentes (esperado):', [...opcionalesQueFaltan].join(', '));
  console.log(problemas.length ? 'PROBLEMAS:\n  ' + [...new Set(problemas)].join('\n  ') : 'sin problemas');
})();
