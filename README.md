# Web de MultitecUA

Proyecto colaborativo para el desarollo de una web informativa por los miembros de la asociación MultitecUA de la Universidad de Alicante.

## Version
##########
release-v2
##########



## Build docker
```
docker build -t multiweb .
```

## Run docker
```
docker run -d -p 80:80 -t multiweb
```

## Deploy
Caundo se hace push con un cambio a la rama principal, se despliega en GCloud

## Cómo está hecha
Sin framework ni empaquetador. Se edita a mano y se genera con `python3 i18n/build.py`, que escribe `src/` y `src/en/` (nunca se editan a mano).

| Qué | Dónde |
|---|---|
| Textos, en español e inglés | `i18n/strings.json` |
| Páginas | `i18n/templates/*.html` |
| Cabecera, pie y dibujos SVG (`art_*`) | `i18n/partials/` |
| Eventos | `i18n/events.json`, que pinta `i18n/events.py` |
| Colores, tipografía y piezas comunes, en claro y oscuro | `assets/css/style.css` |
| Escenas de la portada | `assets/css/home.css` y `assets/js/home.js` (el paracaídas) |
| Motor de scroll, solo en la portada | `assets/js/elevate.js` y `assets/css/elevate.css` |
| Botón de modo claro u oscuro | `assets/js/theme.js` |

Si cambia algo en `assets/`, sube el número de `/assets/vN/` en plantillas, partials y `build.py`, y ejecuta `tests/update-assets-lock.sh`. Antes de subir: `bash tests/verify.sh`. Los archivos de terceros están en `CREDITS.md`.
