import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { routes } from "./routes";
import "@fontsource-variable/archivo/wdth.css";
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
