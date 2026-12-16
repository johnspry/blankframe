// Starts every mock app on its own origin (spec §18).
import { startEcho, ECHO_PORT } from "./echo";
import { startTrip, TRIP_PORT } from "./trip";
import { startNotes, NOTES_PORT } from "./notes";
import { startDeck, DECK_AGENT_PORT, DECK_UI_PORT } from "./deck";
import { startCalendar, CALENDAR_PORT } from "./calendar";

async function main() {
  await Promise.all([
    startEcho(),
    startTrip(),
    startNotes(),
    startDeck(),
    startCalendar(),
  ]);
  console.log(
    [
      `Echo         http://localhost:${ECHO_PORT}`,
      `Trip planner http://localhost:${TRIP_PORT}`,
      `Notes        http://localhost:${NOTES_PORT}`,
      `Night Deck   http://localhost:${DECK_AGENT_PORT} (UI :${DECK_UI_PORT})`,
      `Calendar     http://localhost:${CALENDAR_PORT}`,
    ].join("\n"),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
