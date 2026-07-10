import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { google } from "googleapis";
import { GoogleAuth } from "google-auth-library";
import * as fs from "fs";
import * as path from "path";
import { z } from "zod";

const PropertyIdSchema = z.string().regex(/^\d+$/, "Property ID must be numeric");
const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

interface ToolInput {
  propertyId?: string;
  startDate?: string;
  endDate?: string;
  dimension?: string;
  limit?: number;
}

// Initialize MCP Server with capabilities
const server = new Server(
  {
    name: "ga4-mcp-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  } as any
);

// Load service account credentials
function loadCredentials() {
  const credPath = process.env.GA4_CREDENTIALS_PATH || "./credentials.json";
  if (!fs.existsSync(credPath)) {
    throw new Error(
      `Credentials file not found at ${credPath}. Set GA4_CREDENTIALS_PATH environment variable.`
    );
  }
  return JSON.parse(fs.readFileSync(credPath, "utf-8"));
}

// Initialize Google Analytics Data API client
async function getAnalyticsClient() {
  const credentials = loadCredentials();
  const auth = new GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/analytics.readonly"],
  });
  return google.analyticsdata({ version: "v1beta", auth: auth as any });
}

// Tool implementations
async function getTrafficSummary(propertyId: string, startDate: string, endDate: string) {
  PropertyIdSchema.parse(propertyId);
  DateSchema.parse(startDate);
  DateSchema.parse(endDate);

  const analyticsData = await getAnalyticsClient();
  const response = await (analyticsData.properties.runReport as any)({
    property: `properties/${propertyId}`,
    requestBody: {
      dateRanges: [{ startDate, endDate }],
      metrics: [
        { name: "sessions" },
        { name: "users" },
        { name: "screenPageViews" },
        { name: "bounceRate" },
        { name: "averageSessionDuration" },
      ],
    },
  });

  const data = response.data;
  if (!data.rows || data.rows.length === 0) {
    return {
      summary: "No data available for the specified date range",
      data: null,
    };
  }

  const row = data.rows[0];
  return {
    summary: "Traffic Summary",
    data: {
      sessions: row.metricValues?.[0]?.value || "0",
      users: row.metricValues?.[1]?.value || "0",
      pageViews: row.metricValues?.[2]?.value || "0",
      bounceRate: row.metricValues?.[3]?.value || "0",
      avgSessionDuration: row.metricValues?.[4]?.value || "0",
    },
  };
}

async function getTopPages(propertyId: string, startDate: string, endDate: string, limit: number = 10) {
  PropertyIdSchema.parse(propertyId);
  DateSchema.parse(startDate);
  DateSchema.parse(endDate);

  const analyticsData = await getAnalyticsClient();
  const response = await (analyticsData.properties.runReport as any)({
    property: `properties/${propertyId}`,
    requestBody: {
      dateRanges: [{ startDate, endDate }],
      dimensions: [{ name: "pageTitle" }, { name: "pagePath" }],
      metrics: [
        { name: "screenPageViews" },
        { name: "engagedSessions" },
        { name: "averageEngagementTimeOnPage" },
      ],
      orderBys: [
        {
          metric: { metricName: "screenPageViews" },
          desc: true,
        },
      ],
      limit,
    },
  });

  const data = response.data;
  if (!data.rows || data.rows.length === 0) {
    return {
      summary: "No page data available",
      data: [],
    };
  }

  const pages = (data.rows || []).map((row: any) => ({
    title: row.dimensionValues?.[0]?.value || "Unknown",
    path: row.dimensionValues?.[1]?.value || "Unknown",
    pageViews: row.metricValues?.[0]?.value || "0",
    engagedSessions: row.metricValues?.[1]?.value || "0",
    avgEngagementTime: row.metricValues?.[2]?.value || "0",
  }));

  return {
    summary: `Top ${pages.length} Pages by Views`,
    data: pages,
  };
}

async function getTrafficSources(propertyId: string, startDate: string, endDate: string) {
  PropertyIdSchema.parse(propertyId);
  DateSchema.parse(startDate);
  DateSchema.parse(endDate);

  const analyticsData = await getAnalyticsClient();
  const response = await (analyticsData.properties.runReport as any)({
    property: `properties/${propertyId}`,
    requestBody: {
      dateRanges: [{ startDate, endDate }],
      dimensions: [{ name: "sessionSource" }],
      metrics: [
        { name: "sessions" },
        { name: "users" },
        { name: "bounceRate" },
      ],
      orderBys: [
        {
          metric: { metricName: "sessions" },
          desc: true,
        },
      ],
    },
  });

  const data = response.data;
  if (!data.rows || data.rows.length === 0) {
    return {
      summary: "No traffic source data available",
      data: [],
    };
  }

  const sources = (data.rows || []).map((row: any) => ({
    source: row.dimensionValues?.[0]?.value || "Unknown",
    sessions: row.metricValues?.[0]?.value || "0",
    users: row.metricValues?.[1]?.value || "0",
    bounceRate: row.metricValues?.[2]?.value || "0",
  }));

  return {
    summary: "Traffic Sources",
    data: sources,
  };
}

async function getUserEngagement(propertyId: string, startDate: string, endDate: string) {
  PropertyIdSchema.parse(propertyId);
  DateSchema.parse(startDate);
  DateSchema.parse(endDate);

  const analyticsData = await getAnalyticsClient();
  const response = await (analyticsData.properties.runReport as any)({
    property: `properties/${propertyId}`,
    requestBody: {
      dateRanges: [{ startDate, endDate }],
      metrics: [
        { name: "engagedSessions" },
        { name: "bounceRate" },
        { name: "averageSessionDuration" },
        { name: "screensPerSession" },
      ],
    },
  });

  const data = response.data;
  if (!data.rows || data.rows.length === 0) {
    return {
      summary: "No engagement data available",
      data: null,
    };
  }

  const row = data.rows[0];
  return {
    summary: "User Engagement Metrics",
    data: {
      engagedSessions: row.metricValues?.[0]?.value || "0",
      bounceRate: row.metricValues?.[1]?.value || "0",
      avgSessionDuration: row.metricValues?.[2]?.value || "0",
      screensPerSession: row.metricValues?.[3]?.value || "0",
    },
  };
}

// Define MCP tools
const tools: Tool[] = [
  {
    name: "get_traffic_summary",
    description:
      "Get overall traffic summary for a date range (sessions, users, page views, bounce rate, avg session duration)",
    inputSchema: {
      type: "object" as const,
      properties: {
        propertyId: {
          type: "string",
          description: "GA4 Property ID (e.g., 544866887)",
        },
        startDate: {
          type: "string",
          description: "Start date in YYYY-MM-DD format",
        },
        endDate: {
          type: "string",
          description: "End date in YYYY-MM-DD format",
        },
      },
      required: ["propertyId", "startDate", "endDate"],
    },
  },
  {
    name: "get_top_pages",
    description:
      "Get top pages by views for a date range",
    inputSchema: {
      type: "object" as const,
      properties: {
        propertyId: {
          type: "string",
          description: "GA4 Property ID",
        },
        startDate: {
          type: "string",
          description: "Start date in YYYY-MM-DD format",
        },
        endDate: {
          type: "string",
          description: "End date in YYYY-MM-DD format",
        },
        limit: {
          type: "number",
          description: "Number of top pages to return (default 10)",
        },
      },
      required: ["propertyId", "startDate", "endDate"],
    },
  },
  {
    name: "get_traffic_sources",
    description:
      "Get traffic breakdown by source (organic, direct, referral, etc.)",
    inputSchema: {
      type: "object" as const,
      properties: {
        propertyId: {
          type: "string",
          description: "GA4 Property ID",
        },
        startDate: {
          type: "string",
          description: "Start date in YYYY-MM-DD format",
        },
        endDate: {
          type: "string",
          description: "End date in YYYY-MM-DD format",
        },
      },
      required: ["propertyId", "startDate", "endDate"],
    },
  },
  {
    name: "get_user_engagement",
    description:
      "Get user engagement metrics (engaged sessions, bounce rate, avg session duration, screens per session)",
    inputSchema: {
      type: "object" as const,
      properties: {
        propertyId: {
          type: "string",
          description: "GA4 Property ID",
        },
        startDate: {
          type: "string",
          description: "Start date in YYYY-MM-DD format",
        },
        endDate: {
          type: "string",
          description: "End date in YYYY-MM-DD format",
        },
      },
      required: ["propertyId", "startDate", "endDate"],
    },
  },
];

// Start server
async function main() {
  // Register tools with server
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const input = args as ToolInput;

    try {
      const propertyId = input.propertyId || "544866887";
      let result;

      switch (name) {
        case "get_traffic_summary":
          result = await getTrafficSummary(
            propertyId,
            input.startDate || "2026-07-01",
            input.endDate || "2026-07-10"
          );
          break;
        case "get_top_pages":
          result = await getTopPages(
            propertyId,
            input.startDate || "2026-07-01",
            input.endDate || "2026-07-10",
            input.limit || 10
          );
          break;
        case "get_traffic_sources":
          result = await getTrafficSources(
            propertyId,
            input.startDate || "2026-07-01",
            input.endDate || "2026-07-10"
          );
          break;
        case "get_user_engagement":
          result = await getUserEngagement(
            propertyId,
            input.startDate || "2026-07-01",
            input.endDate || "2026-07-10"
          );
          break;
        default:
          return {
            content: [{ type: "text", text: `Unknown tool: ${name}` }],
            isError: true,
          };
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("GA4 MCP Server started");
}

main().catch(console.error);
