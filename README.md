# OutDrafted

Asistente de draft de Brawl Stars: mapa → bans → picks en orden 1-2-2-1, con recomendación justificada para cada brawler. En español o inglés (botón ESP / ENG; en español los mapas salen traducidos).

## Pestañas
- **Hub**: base de datos competitiva (torneos y scrims). Por brawler: partidas, WR, bans, en qué modos y mapas se juega, qué equipos lo usan y con quién. Por mapa: prioridad de los pros (picks y bans) y compos más jugadas. Por equipo: sus brawlers, mapas y series. Filtros por periodo y por fuente.
- **Fichas** (dentro del Hub): todos los brawlers del juego con vida, velocidad, ataque, súper, rasgos, gadgets, habilidades estelares, hipercarga y buffies, con sus números. Datos de Liquipedia, que se actualizan una vez al día; las descripciones están en inglés.
- **Partidas**: todas las series recogidas, con cada mapa, picks, bans y marcador. Se puede buscar por equipo, mapa, brawler o torneo.
- **Draft**: mapa → bans → picks con la recomendación de cada paso. Torneos y scrims son la referencia; el Ranked Masters III+ solo respalda (cuenta al 15 %).

## Datos
- **Scrims** (API oficial de Brawl Stars): el directorio `server/teams.json` tiene los equipos pro y los tags públicos de sus jugadores. Cada 30 minutos se miran sus registros de partidas y se guardan las partidas amistosas de modos competitivos en las que un lado tiene 2 o 3 jugadores del mismo equipo. Cada scrim se cuenta una vez aunque salga en el registro de varios jugadores. Pesan más si los dos lados son equipos conocidos, y lo antiguo pesa menos (la mitad cada 21 días).
- **Torneos** ([Liquipedia](https://liquipedia.net/brawlstars/), CC BY-SA 3.0): World Finals, Monthly Finals, Brawl Cup e invitacionales del último año, con picks, bans y resultado de cada mapa. De clasificatorios y Matcherino solo semifinales y finales.
- **Ranked Masters III+ y Pro** (API oficial): partidas de los últimos 14 días en las que los 6 jugadores están en Masters III o más. Masters I y II solo se usan, con poco peso, para entrenar el modelo.

## Modelo
- La fuerza de cada brawler en el mapa sale de las estadísticas (torneo 3, scrim 2, Ranked 1, con suavizado bayesiano: pocas partidas nunca ganan a muchas) y de su presencia y WR en torneos. Un ban cuenta la mitad que un pick.
- Un modelo entrenado (máquina de factorización) aporta solo counters y sinergias. Su fuerza propia por brawler venía casi toda del Ranked y empeoraba en el examen con partidas competitivas, así que no se usa.
- Examen con las partidas competitivas más nuevas, nunca vistas: con este cambio, de los brawlers que eligen los pros en torneo, el 41 % estaban en el top 10 de la app (antes el 34 %).
- El resto del draft se simula: el rival responde según lo que más se juega en el mapa y lo que mejor le viene contra vuestra compo.

La GitHub Action `Recoger datos` se ejecuta cada 30 minutos, recoge partidas y publica `snapshot.json` en la rama `data`. La app lo descarga cada 10 minutos.

## Configuración de la Action
Necesita el secreto `BS_TOKEN`: una clave de developer.brawlstars.com creada con la IP `45.79.218.79` (proxy de RoyaleAPI, porque los servidores de GitHub cambian de IP).

## Uso
Abre `OutDrafted.exe`: es una app de escritorio con su propia ventana.

## Desarrollo
- `npm install`, luego `npm run app` (app de escritorio) o `npm start` (navegador).
- `npm run dist` genera `release/OutDrafted.exe` (portable). En Windows, compílalo desde una ruta corta para evitar errores de NSIS.
