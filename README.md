# OutDrafted

Asistente de draft de Brawl Stars: mapa → bans → picks en orden 1-2-2-1, con recomendación justificada para cada brawler. En español o inglés (botón ESP / ENG; en español los mapas salen traducidos).

## Modos
- **Competitivo**: la referencia máxima. Partidas de torneo y scrims de los equipos pro; el Ranked Masters III+ solo respalda (cuenta al 15 %).
- **Ranked**: lo mismo que Competitivo más las partidas de Ranked Masters III o más, enteras.

## Datos
- **Scrims** (API oficial de Brawl Stars): el directorio `server/teams.json` tiene los equipos pro y los tags públicos de sus jugadores. Cada 30 minutos se miran sus registros de partidas y se guardan las partidas amistosas de modos competitivos en las que un lado tiene 2 o 3 jugadores del mismo equipo. Cada scrim se cuenta una vez aunque salga en el registro de varios jugadores. Pesan más si los dos lados son equipos conocidos, y lo antiguo pesa menos (la mitad cada 21 días).
- **Torneos** ([Liquipedia](https://liquipedia.net/brawlstars/), CC BY-SA 3.0): World Finals, Monthly Finals, Brawl Cup e invitacionales del último año, con picks, bans y resultado de cada mapa. De clasificatorios y Matcherino solo semifinales y finales.
- **Ranked Masters III+ y Pro** (API oficial): partidas de los últimos 14 días en las que los 6 jugadores están en Masters III o más. Masters I y II solo se usan, con poco peso, para entrenar el modelo.

## Modelo
- Estadísticas por mapa con pesos (torneo 3, scrim 2, Ranked 1) y suavizado bayesiano: pocas partidas nunca ganan a muchas.
- Modelo entrenado (máquina de factorización, como los predictores de draft de Dota 2) para counters y sinergias, examinado con las partidas más nuevas.
- **Monte Carlo** del resto del draft: el rival elige según un posterior bayesiano (lo que más se juega en el mapa × lo que mejor le viene contra vuestra compo). Cada opción se juzga por la media de los drafts simulados.
- **Barómetros**: a quién cubre vuestra compo, el hueco que deja libre y lo que suele hacer el último pick del rival.

La GitHub Action `Recoger datos` se ejecuta cada 30 minutos, recoge partidas y publica `snapshot.json` en la rama `data`. La app lo descarga cada 10 minutos.

## Configuración de la Action
Necesita el secreto `BS_TOKEN`: una clave de developer.brawlstars.com creada con la IP `45.79.218.79` (proxy de RoyaleAPI, porque los servidores de GitHub cambian de IP).

## Uso
Abre `OutDrafted.exe`: es una app de escritorio con su propia ventana.

## Desarrollo
- `npm install`, luego `npm run app` (app de escritorio) o `npm start` (navegador).
- `npm run dist` genera `release/OutDrafted.exe` (portable). En Windows, compílalo desde una ruta corta para evitar errores de NSIS.
