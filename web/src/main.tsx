import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { routes } from "./routes";
import { warmUp } from "./theme";
import "@fontsource-variable/mona-sans/wdth.css";
import "./styles.css";

const router = createBrowserRouter(routes);

// "Back" can bring a page straight from the browser's memory, even after signing out. Asking the
// API again sends a signed-out person to the sign-in page instead of showing old data.
window.addEventListener("pageshow", (event) => {
  if (event.persisted) router.revalidate();
});

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);

import("./yard/stage"); // almost every page needs it: fetch it while the API is still answering
const whenIdle = window.requestIdleCallback ?? setTimeout; // Safari does not have the first one
setTimeout(() => whenIdle(warmUp), 4_000); // after the yard, which is on the page itself
