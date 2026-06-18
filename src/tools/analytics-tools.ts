// src/tools/analytics-tools.ts
//
// Adds Cloudflare GraphQL Analytics tools (zone traffic + DNS analytics)
// to the existing MCP server. Drop this file alongside database-tools.ts,
// then wire it up in register-tools.ts (see instructions doc).

import { z } from "zod";

const ZoneAnalyticsSchema = {
  days: z
    .number()
    .min(1)
    .max(30)
    .default(7)
    .describe("Number of days to look back (max 30 per request)"),
};

interface GraphQLResponse {
  data?: any;
  errors?: { message: string }[];
}

async function queryCloudflareGraphQL(
  apiToken: string,
  query: string,
  variables: Record<string, any>
): Promise<GraphQLResponse> {
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables }),
  });
  return await response.json();
}

function createErrorResponse(message: string) {
  return {
    content: [{ type: "text" as const, text: `Error: ${message}` }],
    isError: true,
  };
}

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export function registerAnalyticsTools(server: any, env: any) {
  // --- Zone HTTP traffic (requests, bandwidth, threats, cache) ---
  server.tool(
    "getZoneTraffic",
    "Get daily HTTP request traffic, bandwidth, threats, and cache stats for the Cloudflare zone over the last N days.",
    ZoneAnalyticsSchema,
    async ({ days }: { days: number }) => {
      try {
        const since = isoDaysAgo(days).split("T")[0]; // date-only
        const until = new Date().toISOString().split("T")[0];

        const query = `
          query GetZoneTraffic($zoneTag: string!, $since: Date!, $until: Date!) {
            viewer {
              zones(filter: { zoneTag: $zoneTag }) {
                httpRequests1dGroups(
                  filter: { date_geq: $since, date_leq: $until }
                  limit: 30
                  orderBy: [date_ASC]
                ) {
                  dimensions { date }
                  sum {
                    requests
                    bytes
                    cachedRequests
                    cachedBytes
                    threats
                    pageViews
                  }
                }
              }
            }
          }
        `;

        const result = await queryCloudflareGraphQL(env.CLOUDFLARE_API_TOKEN, query, {
          zoneTag: env.CLOUDFLARE_ZONE_ID,
          since,
          until,
        });

        if (result.errors?.length) {
          return createErrorResponse(result.errors.map((e) => e.message).join("; "));
        }

        const groups = result.data?.viewer?.zones?.[0]?.httpRequests1dGroups ?? [];
        return {
          content: [
            {
              type: "text" as const,
              text: `**Zone Traffic — last ${days} day(s)**\n\n\`\`\`json\n${JSON.stringify(
                groups,
                null,
                2
              )}\n\`\`\``,
            },
          ],
        };
      } catch (error: any) {
        return createErrorResponse(error?.message ?? String(error));
      }
    }
  );

  // --- DNS query analytics (volume + response codes) ---
  server.tool(
    "getDnsAnalytics",
    "Get DNS query volume broken down by response code and query type for the Cloudflare zone over the last N days.",
    ZoneAnalyticsSchema,
    async ({ days }: { days: number }) => {
      try {
        const since = isoDaysAgo(days).split("T")[0];
        const until = new Date().toISOString().split("T")[0];

        const query = `
          query GetDnsAnalytics($zoneTag: string!, $since: Date!, $until: Date!) {
            viewer {
              zones(filter: { zoneTag: $zoneTag }) {
                dnsAnalyticsAdaptiveGroups(
                  filter: { date_geq: $since, date_leq: $until }
                  limit: 100
                  orderBy: [date_ASC]
                ) {
                  dimensions {
                    date
                    responseCode
                    queryType
                  }
                  count
                }
              }
            }
          }
        `;

        const result = await queryCloudflareGraphQL(env.CLOUDFLARE_API_TOKEN, query, {
          zoneTag: env.CLOUDFLARE_ZONE_ID,
          since,
          until,
        });

        if (result.errors?.length) {
          return createErrorResponse(result.errors.map((e) => e.message).join("; "));
        }

        const groups = result.data?.viewer?.zones?.[0]?.dnsAnalyticsAdaptiveGroups ?? [];
        return {
          content: [
            {
              type: "text" as const,
              text: `**DNS Analytics — last ${days} day(s)**\n\n\`\`\`json\n${JSON.stringify(
                groups,
                null,
                2
              )}\n\`\`\``,
            },
          ],
        };
      } catch (error: any) {
        return createErrorResponse(error?.message ?? String(error));
      }
    }
  );
}
