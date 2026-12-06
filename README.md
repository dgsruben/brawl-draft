# Brawl Draft

Asistente de draft de Ranked de Brawl Stars: mapa → bans → picks en orden, con recomendación justificada para cada brawler.

## Datos
- **Ranked Masters y Pro** (API oficial de Brawl Stars): solo partidas de esos rangos de los últimos 14 días.
- **Torneos** ([Liquipedia](https://liquipedia.net/brawlstars/), CC BY-SA 3.0): World Finals, Monthly Finals, Brawl Cup e invitacionales del último año (sin clasificatorios ni torneos de Matcherino), con picks, bans y resultado de cada mapa. Lo reciente pesa más.

La GitHub Action `Recoger datos` se ejecuta cada 30 minutos, recoge partidas y publica `snapshot.json` en la rama `data`. La app lo descarga cada 10 minutos.

## Configuración de la Action
Necesita el secreto `BS_TOKEN`: una clave de developer.brawlstars.com creada con la IP `45.79.218.79` (proxy de RoyaleAPI, porque los servidores de GitHub cambian de IP).

## Uso
Abre `BrawlDraft.exe`: es una app de escritorio con su propia ventana. Solo muestra los mapas que están ahora en Ranked.

## Desarrollo
- `npm install`, luego `npm run app` (app de escritorio) o `npm start` (navegador).
- `npm run dist` genera `release/BrawlDraft.exe` (portable). En Windows, compílalo desde una ruta corta para evitar errores de NSIS.
