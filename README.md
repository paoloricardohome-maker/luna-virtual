# Luna

Una gata virtual que vive en su salón, se mueve sola y recuerda cómo la tratas.
Gráficos recortados del mockup original: la habitación, Luna, la pelota y los seis iconos
son recortes reales de tu imagen, no dibujos nuevos.

```
luna/
├── server.js            API HTTP + servidor de estáticos
├── src/
│   ├── sim.js           motor de simulación (barras, acciones, conducta)
│   └── db.js            persistencia en SQLite
├── public/
│   ├── index.html
│   ├── style.css        paleta tomada del mockup
│   ├── game.js          render en canvas + IA de comportamiento
│   └── assets/          room.png, luna_*.png, icon_*.png, ball.png
├── tools/
│   ├── anim.py          genera las hojas de animación desde el sprite original
│   └── prueba-cliente.js ejecuta game.js sin navegador, para comprobar la lógica
└── deploy/
    ├── install.sh       instalador para LXC Debian 12
    ├── luna.service     unidad systemd
    └── Caddyfile        proxy inverso opcional
```

---

## 1. Crear el contenedor en Proxmox

Desde la shell del nodo:

```bash
pveam update
pveam download local debian-12-standard_12.7-1_amd64.tar.zst

pct create 110 local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst \
  --hostname luna \
  --cores 2 --memory 1024 --swap 512 \
  --rootfs local-lvm:8 \
  --net0 name=eth0,bridge=vmbr0,ip=192.168.1.60/24,gw=192.168.1.1 \
  --unprivileged 1 --features nesting=0 \
  --onboot 1 --start 1
```

Ajusta el ID, el almacenamiento y la IP a lo que tengas libre.
Consumo real en marcha: unos 90–130 MB de RAM y 0 % de CPU en reposo.

## 2. Instalar

```bash
# desde tu PC
scp -r luna root@192.168.1.60:/root/

# dentro del contenedor
cd /root/luna
bash deploy/install.sh
```

El script instala Node 20, crea el usuario `luna`, copia la aplicación a `/opt/luna`,
deja la base de datos en `/var/lib/luna/luna.db` y arranca el servicio con systemd.
Al final pregunta si quieres Caddy delante en el puerto 80.

```bash
systemctl status luna
journalctl -u luna -f
```

## 3. Actualizar

```bash
scp -r luna root@192.168.1.60:/root/
ssh root@192.168.1.60 'cd /root/luna && bash deploy/install.sh'
```

`install.sh` es idempotente y no toca `/var/lib/luna`, así que Luna no pierde la memoria.

---

## Cómo funciona la simulación

Las cuatro variables van de 0 a 100 y **más alto siempre es mejor**:

| Variable  | 100                | 0                    | Ritmo despierta | Ritmo dormida |
|-----------|--------------------|----------------------|-----------------|---------------|
| `hambre`  | saciada            | famélica             | −7 / h          | −3 / h        |
| `energia` | descansada         | agotada              | −6,5 / h        | +22 / h       |
| `animo`   | feliz              | de bajón             | −5 / h (peor con hambre o sueño) | +1,5 / h |
| `vinculo` | te adora           | te ha olvidado       | −0,35 / h       | igual         |

`vinculo` es el corazón del panel: sube cuando interactúas y baja muy despacio si la
abandonas. No afecta a nada mecánico todavía; es el sitio natural para colgar desbloqueos.

**No hay bucle de simulación.** Se guarda `ultimo_tick` y, cuando alguien pide el estado,
`sim.avanzar()` recorre los minutos transcurridos en pasos de un minuto (máximo 3 días)
y genera los eventos del diario por el camino. Ponerse al día tras 3 días tarda ~6 ms.
Por eso el contenedor está a cero mientras nadie mira.

Si la energía baja de 8 se duerme sola; al llegar a 99 se despierta. Todo eso queda
registrado en la tabla `eventos`, que es lo que lees en el botón **DIARIO**.

## Comportamiento autónomo

El servidor decide *qué le apetece* (`sim.pesosConducta`) según cómo se encuentre, y el
cliente ejecuta esa intención en la escena: caminar, sentarse, acicalarse, ir al cuenco,
mirar por la ventana, rascar el poste, perseguir la pelota o dormir en la cama.
Con poca energía sube muchísimo el peso de la siesta; con hambre baja se va al cuenco y
maúlla; con mucha energía persigue la pelota.

Los seis botones no son un menú aparte: disparan exactamente las mismas conductas.

Dos interacciones que no están en la botonera:

- **Clic sobre Luna** → la acaricias (`+ánimo`, `+vínculo`, corazones).
- **Clic sobre la pelota** → la lanzas, y si está despierta va a por ella.

## Animación

Desde la segunda hoja de sprites, el ciclo de marcha es **dibujado a mano**: cuatro
direcciones (`luna_der`, `luna_izq`, `luna_frente`, `luna_espalda`) de 7 fotogramas cada
una. No se voltean por código; cada sentido tiene su propio dibujo, y `hojaMarcha()` en
`game.js` elige según hacia dónde se mueve.

La escala se fijó midiendo la altura del lomo sobre el suelo contra el sprite original:
factor 1,706, que deja el fotograma en 333×220 frente a los 325×219 de partida. El ancho
de fotograma es entero a propósito: con decimales, `drawImage` muestrea entre píxeles y
el pixel art sale borroso.

La zancada real de este ciclo son 47 px (la pata recorre de 42 a 52 px según la pata),
así que `PASO_PX = 6.7` con 7 fotogramas la deja clavada al suelo a 108 px/s.

### El rig antiguo

Lo que sigue solo se usa ya para `luna_quieta.png`, la pose en reposo con meneo de cola.

Del mockup salía una sola pose de Luna, así que el ciclo de marcha está construido
articulándola como una marioneta recortada (`tools/anim.py`). Las patas y la cola se
separan del cuerpo, se giran alrededor de un pivote que cae **dentro** del cuerpo —así
el desplazamiento en la unión es de un píxel y no se ve costura— y se recomponen encima.
El cuerpo nunca se deforma.

Dos cosas que el dibujo original impone:

- El arranque de las patas (hasta la fila 184) se queda fijo formando parte del cuerpo.
  Es lo que tapa cualquier hueco que abra el giro.
- **Las dos patas delanteras no se pueden separar con un corte vertical**: en el dibujo
  la blanca pasa por delante de la gris y comparten columnas en todas las filas. Se
  animan como un bloque único con menos amplitud (5° frente a 9°). Las traseras sí tienen
  hueco limpio —columnas 90-106 y 153-168— y alternan de verdad, que es lo que se ve.

Resultado: `luna_andar.png` y `luna_quieta.png`, dos hojas de cuatro fotogramas en
horizontal. En marcha la fase avanza con la **distancia recorrida** (un fotograma cada
28 px), no con el reloj, así que el paso siempre casa con la velocidad. Parada solo se
mueve la cola, un fotograma cada 1,15 s.

Para retocar el ciclo:

```bash
python3 tools/anim.py      # necesita Pillow
```

Los parámetros están arriba del script: `RELLENO`, `SOLAPE`, `PIVOTE_Y`, `ALZADA`,
`GRUPOS` y `AMP_COLA`. Si subes las amplitudes por encima de unos 9° las patas empiezan
a desgarrarse; el script no avisa, así que compruébalo mirando los fotogramas.

## Poses y ciclos

| Sprite | Fotogramas | Se usa en |
|---|---|---|
| `luna_der/izq` | 7 | caminar de perfil (ciclo elegido en `CICLO_LATERAL`) |
| `luna_frente/espalda` | 7 | caminar hacia el frente o el fondo |
| `luna_quieta` | 6 | parada, meneando la cola |
| `luna_aseo` | 12 | acicalarse |
| `luna_rascando` | 6 | rascar (incluye el poste, ver abajo) |
| `luna_fumando` | 6 | easter egg del cuadro del pez |
| `luna_sentada`, `luna_comiendo`, `luna_espaldas`, `luna_dormir` | 1 | sentarse, comer, asomarse, dormir |

Hay **tres ciclos laterales** dibujados y no son intercambiables sin más: a igual
altura, el `a` mide 324 px de largo y los otros 227 y 240, o sea que dibujan una gata
más compacta. Solo `a` tiene además andar de frente y de espaldas, por eso es el de
serie. Para probar otro, cambia `CICLO_LATERAL` en `game.js`; `/animacion.html` los
compara en vivo sobre marcas de suelo.

`luna_rascando` es especial: el poste viene dentro del dibujo, así que el sprite se
ancla por el centro de la tapa del poste (`anclaX`) y no por su centro geométrico, para
caer justo encima del poste pintado en la habitación. Lleva su propia sombra
(`sinSombra: true`).

## Easter egg

Un clic en el cuadro del pez de la pared (x 1184-1344, y 213-352) y Luna se pone a
fumar y suelta «Es cine». Sin enfriamiento y con prioridad sobre cualquier otra cosa:
se comprueba antes que el clic sobre la gata o la pelota, e interrumpe hasta el sueño.

## Comprobación sin navegador

`tools/prueba-cliente.js` monta un DOM falso y ejecuta `public/game.js` en Node durante
diez minutos de reloj virtual. Verifica que no salta ninguna excepción, que el recorte de
fotogramas nunca se sale de la hoja y que Luna usa las cuatro poses y recorre el salón.

```bash
node tools/prueba-cliente.js
```

## API

| Método | Ruta             | Qué hace |
|--------|------------------|----------|
| GET    | `/api/estado`    | Estado al día + eventos nuevos |
| POST   | `/api/accion`    | `{"accion":"comer"}` · devuelve 409 si está en enfriamiento |
| GET    | `/api/diario`    | Últimos eventos (`?limite=25`) |
| POST   | `/api/reiniciar` | Vuelve a empezar |
| GET    | `/api/salud`     | Para el monitor de Proxmox |

## Copia de seguridad

Todo el recuerdo de Luna cabe en un fichero:

```bash
sqlite3 /var/lib/luna/luna.db ".backup '/root/luna-$(date +%F).db'"
```

O directamente un snapshot del LXC desde Proxmox.

## Ajustar el equilibrio

Todo el balanceo está en las constantes `RATE`, `UMBRAL` y `ACCIONES` de `src/sim.js`.
Si te parece que Luna pasa demasiada hambre, sube `RATE.hambreDespierta` de −7 a −4:
tardará 25 horas en vaciarse en vez de 14. Recuerda replicar el cambio en `RITMO`
dentro de `public/game.js`, que es solo la copia que suaviza las barras entre
sincronizaciones (cada 30 s).
