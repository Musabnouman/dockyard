// Runs before the first paint, so the page never flashes in the wrong colours. It is a file of its
// own because Dockyard's content rules forbid scripts inside the page. See src/theme.ts.
try {
  if (localStorage.getItem("dockyard:theme") === "day") document.documentElement.className = "day";
} catch {
  // The browser stores nothing for this address: then it stays night.
}
