# Jooble

A simple meeting poll built with Spring Boot. Requires Java 21+ and Maven 3.9+.

Run:

```powershell
mvn spring-boot:run
```

Or build and run the JAR:

```powershell
mvn package -DskipTests
java -jar target/jooble-1.0.0.jar
```

Open http://localhost:8080. Click dates in the two monthly calendars to add day columns, then drag to select times from 08:00 to 20:00 in 30-minute steps. All times use **Europe/Zurich**. Share the poll link; participants enter their name in the table and click **Yes / No / Maybe**. Stacked glass charts show vote counts for each option. The interface uses a soft, hand-drawn style. Links start with four lowercase letters and grow when all combinations are used. Existing links remain valid.

Polls live in memory, protected by a lock. Changes are saved every minute and on graceful shutdown (**Ctrl+C**) to separate `./data/<poll-id>.json` files, then loaded on restart. Only changed polls are written, using atomic file replacement. Legacy `polls.json` is ignored; no migration is performed. Forced termination can lose unsaved changes. One process per data directory. Conflicting responses for the same name return HTTP 409 and refresh the saved response. Anyone with the link can edit a response by entering its name.

Optional settings: `--server.port=8090 --jooble.data-dir=C:/jooble-data`. No database, Windows service or tests.


`/admin` lists all polls, creation times in Zurich, and participant counts (newest first). Older polls without a timestamp show Unknown. This page has no authentication.
