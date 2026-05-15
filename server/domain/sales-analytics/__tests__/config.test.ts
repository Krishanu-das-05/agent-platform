import { describe, it, expect } from "vitest";
import { salesAnalyticsConfig } from "../index";
import { executeStatic } from "../../../platform/connectors/static.connector";
import type { StaticConfig, ConnectorQuery } from "../../../platform/connectors/types";

describe("Sales Analytics Domain", () => {
  it("has all required DomainConfig fields", () => {
    expect(salesAnalyticsConfig.name).toBe("sales-analytics");
    expect(salesAnalyticsConfig.connectors).toHaveLength(1);
    expect(salesAnalyticsConfig.connectors[0].id).toBe("sales_db");
    expect(salesAnalyticsConfig.connectors[0].type).toBe("static");

    expect(salesAnalyticsConfig.toolDefinitions).toHaveLength(3);
    expect(salesAnalyticsConfig.toolDefinitions.map(t => t.name)).toEqual(
      expect.arrayContaining(["query_revenue", "query_pipeline", "query_team"])
    );

    expect(Object.keys(salesAnalyticsConfig.specialistConfigs)).toHaveLength(2);
    expect(salesAnalyticsConfig.specialistConfigs).toHaveProperty("revenue_analyst");
    expect(salesAnalyticsConfig.specialistConfigs).toHaveProperty("pipeline_analyst");

    expect(salesAnalyticsConfig.validPersonas).toHaveLength(3);
    expect(salesAnalyticsConfig.validPersonas).toContain("sales_director");
    expect(salesAnalyticsConfig.validPersonas).toContain("account_executive");
    expect(salesAnalyticsConfig.validPersonas).toContain("sales_ops");

    expect(salesAnalyticsConfig.verticalName).toBe("Sales Analytics");
    expect(salesAnalyticsConfig.entityLabel).toBe("Account");
  });

  it("static connector returns correct rows for revenue_monthly", async () => {
    const config = salesAnalyticsConfig.connectors[0].config as StaticConfig;

    const query: ConnectorQuery = {
      connectorId: "sales_db",
      query: "revenue_monthly",
    };

    const result = await executeStatic(config, query);
    expect(result.rows).toHaveLength(9);
    expect(result.rowCount).toBe(9);
    expect(result.connectorType).toBe("static");

    const firstRow = result.rows[0] as Record<string, unknown>;
    expect(firstRow).toHaveProperty("month");
    expect(firstRow).toHaveProperty("revenue");
    expect(firstRow).toHaveProperty("target");
    expect(firstRow).toHaveProperty("region");
  });
});
