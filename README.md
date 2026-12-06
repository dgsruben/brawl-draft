# Brawl Draft

Asistente de draft de Ranked de Brawl Stars: mapa → bans → picks en orden, con recomendación justificada para cada brawler.

## Datos
- **Ranked Masters y Pro** (API oficial de Brawl Stars): solo partidas de esos rangos de los últimos 14 días.
- **Torneos** ([Liquipedia](https://liquipedia.net/brawlstars/), CC BY-SA 3.0): World Finals, Monthly Finals, LCQ y Brawl Cup del último año, con picks, bans y resultado de cada mapa. Lo reciente pesa más.

La GitHub Action `Recoger datos` se ejecuta cada 30 minutos, recoge partidas y publica `snapshot.json` en la rama `data`. La app lo descarga cada 10 minutos.

## Configuración de la Action
Necesita el secreto `BS_TOKEN`: una clave de developer.brawlstars.com creada con la IP `45.79.218.79` (proxy de RoyaleAPI, porque los servidores de GitHub cambian de IP).

## Uso
Abre `BrawlDraft.exe` y se abre el navegador en http://localhost:5178.

## Desarrollo
- `npm install`, luego `npm start` (build + servidor).
- `node build-exe.mjs C:\ruta\destino` genera el .exe.
