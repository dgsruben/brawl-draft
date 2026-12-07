# OutDrafted

Asistente de draft de Brawl Stars: mapa → bans → picks en orden 1-2-2-1, con recomendación justificada para cada brawler. En español o inglés (botón ESP / ENG; en español los mapas salen traducidos).

## Secciones
Panel de análisis competitivo para equipos: todo sale de torneos y scrims de equipos pro (nada del Ranked). Filtros globales arriba: periodo (7 días, 30, 90, 1 año, todo) y fuente (oficial, terceros o scrims). Los mapas, con su nombre oficial en inglés.
- **Dashboard**: cifras del periodo, clasificación (equipos con 15+ partidas), brawlers más elegidos y baneados, mapas, equipos más activos y últimas series.
- **Teams**: todos los equipos con logo, región, series, partidas y WR. Ficha de cada equipo: plantilla del directorio, mapas (con los que elige en el veto), brawlers, bans (los suyos, los que les hacen y los globales), composiciones, rivales y partidas.
- **Head to Head**: dos equipos frente a frente: balance, brawlers de cada uno, mapas y series.
- **Brawlers**: picks, pick rate, WR, bans, ban rate y bans globales. Ficha de cada brawler por modo y mapa; equipos, compañeros y enfrentamientos en todos los mapas, en un modo o en un mapa concreto.
- **Maps** y **modos**: cada mapa y cada modo se analiza solo con sus partidas, porque un counter o una pareja de Heist no vale lo mismo en Gem Grab o Knockout. De cada uno: prioridad de brawlers (presencia = picks + bans) con la diferencia frente al global, counters (brawler contra brawler), sinergias (parejas), equipos (récord, cuántas veces lo eligen en el veto, sus picks y bans ahí), composiciones, WR del first pick y series.
- **Ban intel** y **Compositions**: tablas de bans y de composiciones, filtrables por modo o mapa.
- **Matches**: todas las series. Cada partida con mapa, quién lo eligió en el veto, first pick, picks, bans y resultado; en scrims, los nombres de los jugadores y cuántos jugadores del directorio había en cada lado (verificación por tag oficial).
- **Draft assistant**: el asistente de draft (mapa → bans → picks).

Unidad de medida: una partida es un draft. En torneo, cada mapa de una serie cuenta como una partida aunque dentro se juegue al mejor de 3.

## Datos
- **Scrims** (API oficial de Brawl Stars): el directorio `server/teams.json` tiene los equipos pro y los tags públicos de sus jugadores. Cada 10 minutos se miran sus registros de partidas (y los de los rivales que se repiten en sus scrims) y se guardan las partidas amistosas de modos competitivos en las que un lado tiene 2 o 3 jugadores del mismo equipo. Cada scrim se cuenta una vez aunque salga en el registro de varios jugadores. Pesan más si los dos lados son equipos conocidos, y lo antiguo pesa menos (la mitad cada 21 días).
- **Torneos** ([Liquipedia](https://liquipedia.net/brawlstars/), CC BY-SA 3.0): todas las páginas con drafts del último año, oficiales (BSC, World Finals, Challengers) y de terceros, y además todas las páginas en las que juega algún equipo del directorio (sus mapas sin draft escrito cuentan para el récord del equipo y del mapa, no para los brawlers). De cada partido: picks, bans, bans globales, veto de mapas, first pick, MVP, VOD y resultado. También los logos, el nombre oficial y la región de cada equipo (los logos se guardan con los datos). Las estadísticas del asistente de draft usan solo los torneos oficiales.
- **Fichas técnicas** de los brawlers (Liquipedia): se recogen y se guardan para una futura app casual; la parte competitiva no las usa.
- **Ranked Masters III+ y Pro** (API oficial): partidas de los últimos 14 días en las que los 6 jugadores están en Masters III o más. Masters I y II solo se usan, con poco peso, para entrenar el modelo.

## Modelo
- La fuerza de cada brawler en el mapa sale de las estadísticas (torneo 3, scrim 2, Ranked 1, con suavizado bayesiano: pocas partidas nunca ganan a muchas) y de su presencia y WR en torneos. Un ban cuenta la mitad que un pick.
- Un modelo entrenado (máquina de factorización) aporta solo counters y sinergias. Su fuerza propia por brawler venía casi toda del Ranked y empeoraba en el examen con partidas competitivas, así que no se usa.
- Examen con las partidas competitivas más nuevas, nunca vistas: con este cambio, de los brawlers que eligen los pros en torneo, el 41 % estaban en el top 10 de la app (antes el 34 %).
- El resto del draft se simula: el rival responde según lo que más se juega en el mapa y lo que mejor le viene contra vuestra compo.

La GitHub Action `Recoger datos` se ejecuta cada 30 minutos (completa) y cada 10 minutos entre medias (solo los jugadores de los equipos), recoge partidas y publica `snapshot.json` en la rama `data`. La app lo descarga cada 10 minutos.

## Configuración de la Action
Necesita el secreto `BS_TOKEN`: una clave de developer.brawlstars.com creada con la IP `45.79.218.79` (proxy de RoyaleAPI, porque los servidores de GitHub cambian de IP).

## Uso
Abre `OutDrafted.exe`: es una app de escritorio con su propia ventana.

## Desarrollo
- `npm install`, luego `npm run app` (app de escritorio) o `npm start` (navegador).
- `npm run dist` genera `release/OutDrafted.exe` (portable). En Windows, compílalo desde una ruta corta para evitar errores de NSIS.
