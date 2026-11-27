# Click Farmer — lobby

Página de presentación de Click Farmer (Zen Games): descarga del juego, encuesta de la beta, cultivos, motivación y créditos.
HTML, CSS y JS sin dependencias ni paso de compilación. Se publica tal cual con GitHub Pages.

## Editar
- **Enlace de descarga:** la constante `DOWNLOAD_URL` al inicio de `main.js` (enlace compartido de Google Drive). Si está vacía, el botón muestra un aviso.
- **Tamaño y versión del .exe:** el párrafo `.meta` en `index.html`.
- **Encuesta:** https://forms.gle/DzTmAs11phVT74qx5 (dos enlaces en `index.html`).
- **Arte:** `assets/` trae copias del juego (fuente Pixelify Sans con el "5" corregido, texturas de madera, tierra, sprites de cultivos, ícono y capturas). Los datos de los cultivos en `main.js` copian `Balance.CROPS`.

## Ver en local
Abre `index.html` en el navegador, o sirve la carpeta: `python -m http.server`.

## Publicar
Settings → Pages → Deploy from a branch → `main` / raíz.

Fuente: Pixelify Sans, SIL OFL 1.1 (`assets/fonts/OFL.txt`).
