import { createContext, useContext } from "react";

export type Status = { words: string; kind: "good" | "bad"; page: string };

/** Puts a sentence in the status line at the bottom of the page (see App.tsx). */
export type Say = (words: string, kind?: Status["kind"], page?: string) => void;

export const SayContext = createContext<Say>(() => {});
export const useSay = () => useContext(SayContext);
