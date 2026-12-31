# Livre — Centro de Control

Dashboard de la central de **Viaja Livre**: desde acá se ven y manejan los viajes, los
choferes, los vehículos y los pasajeros, y se habla con Livi, la asistente de IA.

- Producción: https://livre-chatbot-production.up.railway.app
- Stack: HTML + JavaScript sin frameworks · servidor Node mínimo (`server.js`) · Railway
- Habla solo con Livre Cloud (`livre-cloud`)
- Desarrollado por Estudio HASH

## Qué tiene

- **Control operacional:** viajes en curso, buscando chofer, programados, alertas.
- **Crear y programar viajes** para pasajeros que llaman a la central.
- **Mapa en vivo** con la ubicación de los choferes.
- **Viajes:** historial, filtros, detalle con línea de tiempo.
- **Choferes, vehículos y pasajeros:** listados y fichas.
- **Mensajes:** chat con el pasajero y con el chofer de cada viaje.
- **Livi:** chat de texto y llamada de voz (ElevenLabs por WebRTC) que puede consultar datos y crear viajes.
- **Tarifas y comisiones.**
- Tema claro/oscuro, tour guiado de bienvenida, sonidos de aviso.

## Archivos

| Archivo | Para qué |
|---|---|
| `index.html` | Pantalla única de la app |
| `js/app.js` | Toda la lógica: login, vistas, mapa, Livi, viajes |
| `js/tour.js`, `js/intro.js` | Tour guiado y presentación |
| `js/livre-sound.js` | Sonidos de aviso |
| `css/` | Estilos (`style.css`, `ui-refresh.css`, `livre-tokens.css`, ...) |
| `sw.js` | Service worker (caché de la app) |
| `server.js` | Servidor estático de producción |
| `sounds/`, `images/` | Recursos |

## Correr en local

```bash
npm start            # o: python3 -m http.server 8080
```

## Tests

```bash
npm test
```

## Al cambiar archivos

Subir la versión de caché: el `?v=` en `index.html` y `CACHE_NAME` en `sw.js`.
Si no, los navegadores pueden seguir mostrando la versión vieja.

## Publicar

Rama desde `main` → pull request → merge. Railway publica solo al mergear a `main`.

## Reglas del producto

- Dice "CENTRO DE CONTROL" (sin "en vivo").
- Pasajeros y choferes se muestran solo con el primer nombre.
- Sin sonidos de Skype.

## Diseño

El diseño vigente está en `css/livre-ui.css`, que se carga último (tema claro y oscuro con las variables `--u-*`). Los cambios visuales van ahí. Los íconos son `<i class="ic ic-…">`, definidos en ese archivo; no usar emojis. El auto del mapa y el de la lista de vehículos salen de `js/livre-scene.js`.
