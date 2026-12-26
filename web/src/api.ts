/** Everything the pages ask of the Dockyard API. */

import createClient from "openapi-fetch";
import type { components, operations, paths } from "./api-types";

type Schemas = components["schemas"];
export type Role = Schemas["Role"];
export type Me = Schemas["MeOut"];
export type Team = Schemas["TeamOut"];
export type TeamDetail = Schemas["TeamDetailOut"];
export type Member = Schemas["MemberOut"];
export type Person = Schemas["PersonOut"];
export type Change = Schemas["ChangeOut"];
export type Action = Schemas["Action"];
export type Overview = Schemas["OverviewOut"];
export type TeamSummary = Schemas["TeamSummaryOut"];
export type Week = Schemas["WeekOut"];
export type Services = Schemas["ServicesOut"];

/** The API refused, or did not answer at all (status 0). */
export class ApiProblem extends Error {
  status: number;

  constructor(status: number) {
    super(status === 0 ? "the API did not answer" : `the API answered ${status}`);
    this.status = status;
  }
}

// api-types.d.ts is generated from the API's own description. A wrong address or a misspelled
// field below is therefore an error while building, not a surprise in somebody's browser.
const client = createClient<paths>();

async function ask<T>(call: Promise<{ data?: T; response: Response }>): Promise<T> {
  const { data, response } = await call.catch(() => {
    throw new ApiProblem(0);
  });
  if (!response.ok) throw new ApiProblem(response.status);
  return data as T;
}

export const getMe = () => ask(client.GET("/api/me"));

export const getServices = () => ask(client.GET("/api/services"));

/** A day starts at midnight where the reader is, so the API has to know how far that is from UTC. */
export const getOverview = () =>
  ask(
    client.GET("/api/overview", {
      params: { query: { utc_offset: -new Date().getTimezoneOffset() } },
    }),
  );

type Wanted = NonNullable<operations["changes_api_changes_get"]["parameters"]["query"]>;

/** What happened in the teams I may see, the newest first. */
export const getChanges = (query: Wanted) => ask(client.GET("/api/changes", { params: { query } }));

export const getTeams = () => ask(client.GET("/api/teams"));

export const getTeam = (slug: string) =>
  ask(client.GET("/api/teams/{slug}", { params: { path: { slug } } }));

export const createTeam = (body: Schemas["TeamIn"]) => ask(client.POST("/api/teams", { body }));

/** Adds the person, or changes their role if they are already in the team. */
export const setMember = (slug: string, body: Schemas["MemberIn"]) =>
  ask(client.PUT("/api/teams/{slug}/members", { params: { path: { slug } }, body }));

export const removeMember = (slug: string, user_id: string) =>
  ask(
    client.DELETE("/api/teams/{slug}/members/{user_id}", { params: { path: { slug, user_id } } }),
  );

export const signOut = () => ask(client.POST("/auth/logout"));
