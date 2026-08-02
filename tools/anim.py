"""
Convierte el sprite único de Luna en un ciclo de animación.

Técnica de marioneta recortada: las patas y la cola se separan del cuerpo, se
giran alrededor de un pivote que queda DENTRO del cuerpo y se recomponen encima.
El cuerpo nunca se deforma.

Dos detalles que costaron sangre:

1. El arranque de las patas (hasta RELLENO) se deja fijo formando parte del
   cuerpo. Tapa cualquier costura que abra el giro.
2. Las dos patas delanteras NO se pueden separar con un corte vertical: en el
   dibujo la blanca pasa por delante de la gris y comparten columnas. Se animan
   como un bloque único, con menos amplitud. Las traseras sí tienen hueco limpio
   (columnas 90-106 y 153-168) y alternan de verdad, que es lo que se ve.
"""
from PIL import Image
import math

SRC = 'public/assets/luna_walk.png'
OUT = 'public/assets/'
base_img = Image.open(SRC).convert('RGBA')
W, H = base_img.size

RELLENO = 184        # de aquí para arriba el sprite es cuerpo fijo
SOLAPE = 10          # filas que la pata se lleva del vientre
PIVOTE_Y = 160
ALZADA = 4           # píxeles de vuelo de la pata trasera

# (x0, x1, fase, amplitud, alza) — x1 exclusivo, cortes en columnas vacías
GRUPOS = [
    (30, 98, 0.0, 9.0, ALZADA),
    (98, 160, math.pi, 9.0, ALZADA),
    (160, 275, math.pi, 5.0, 0),
]

COLA = dict(x1=100, y_capa=88, y_borrado=72, pivote=(62, 78))
AMP_COLA = 5.0


def capa(x0, x1, y0, y1):
    c = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    c.paste(base_img.crop((x0, y0, x1, y1)), (x0, y0))
    return c


def girar(c, grados, pivote, subir=0):
    r = c.rotate(grados, resample=Image.NEAREST, center=pivote)
    if subir:
        d = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d.paste(r, (0, -subir))
        return d
    return r


cuerpo = base_img.copy()
cuerpo.paste(Image.new('RGBA', (W, H - RELLENO), (0, 0, 0, 0)), (0, RELLENO))
cuerpo_sin_cola = cuerpo.copy()
cuerpo_sin_cola.paste(Image.new('RGBA', (COLA['x1'], COLA['y_borrado']), (0, 0, 0, 0)), (0, 0))

capa_cola = capa(0, COLA['x1'], 0, COLA['y_capa'])
capas = [capa(x0, x1, RELLENO - SOLAPE, H) for x0, x1, _, _, _ in GRUPOS]
pivotes = [((x0 + x1) / 2, PIVOTE_Y) for x0, x1, _, _, _ in GRUPOS]


def fotograma(t, andando=True):
    f = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    w = 2 * math.pi * t
    ang_cola = AMP_COLA * math.sin(w + math.pi / 3) * (1.0 if andando else 0.75)
    f.alpha_composite(girar(capa_cola, ang_cola, COLA['pivote']))
    f.alpha_composite(cuerpo_sin_cola)
    for i, (_, _, fase, amp, alzada) in enumerate(GRUPOS):
        if andando:
            ang = amp * math.cos(w + fase)
            alza = round(alzada * max(0.0, math.sin(w + fase)))
        else:
            ang, alza = 0.0, 0
        f.alpha_composite(girar(capas[i], ang, pivotes[i], alza))
    return f


def hoja(nombre, n, andando):
    h = Image.new('RGBA', (W * n, H), (0, 0, 0, 0))
    for i in range(n):
        h.alpha_composite(fotograma(i / n, andando), (i * W, 0))
    h.save(OUT + nombre)
    print(nombre, h.size, f'({n} fotogramas)')


if __name__ == '__main__':
    hoja('luna_andar.png', 4, True)
    hoja('luna_quieta.png', 4, False)
