# Estrella ⭐

Marcador web para una partida de **8 rondas**, pensado para usarse fácil desde el teléfono con botones grandes.

## Cómo funciona

- Agrega los nombres de los jugadores (2 a 12); quedan guardados en el teléfono.
- En cada ronda eliges la cantidad (1, 5, 10, 20, 50, 100 o una personalizada) y con los botones grandes **+** / **−** sumas o restas puntos a cada jugador.
- La tabla muestra los puntos por ronda y el total; quien va ganando lleva una estrella.
- Botón para deshacer el último cambio, reiniciar puntos sin perder los nombres y ver el ganador al terminar.
- Nombres, puntos y ronda actual se guardan en `localStorage`: si cierras la página, la partida sigue donde iba.

## Archivos

- `index.html` — estructura
- `styles.css` — estilos
- `app.js` — lógica del marcador

## Publicación

Sitio estático, sin build. En Netlify: importar este repositorio, comando de build vacío y directorio de publicación raíz (`.`).
