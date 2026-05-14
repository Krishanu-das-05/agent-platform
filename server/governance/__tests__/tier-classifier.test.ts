import { describe, it, expect, beforeAll } from "vitest";
import { classifyTool, getTierLabel, setTierMap } from "../tier-classifier";
import { TIER_MAP } from "../../domain/factorymind/tier-map";

beforeAll(() => {
  setTierMap(TIER_MAP);
});

describe("classifyTool", () => {
  describe("static tier map", () => {
    it("classifies SQL tools as tier 0", () => {
      expect(classifyTool("execute_kpi_sql").tier).toBe(0);
      expect(classifyTool("execute_downtime_sql").tier).toBe(0);
      expect(classifyTool("execute_mrs_sql").tier).toBe(0);
      expect(classifyTool("execute_general_sql").tier).toBe(0);
    });

    it("classifies lookup tools as tier 0", () => {
      expect(classifyTool("lookup_fault_code").tier).toBe(0);
    });

    it("classifies delegation as tier 0", () => {
      expect(classifyTool("delegate").tier).toBe(0);
      expect(classifyTool("delegate_parallel").tier).toBe(0);
    });

    it("classifies advisory tools as tier 1", () => {
      expect(classifyTool("save_user_skill").tier).toBe(1);
      expect(classifyTool("propose_insight").tier).toBe(1);
      expect(classifyTool("generate_report").tier).toBe(1);
      expect(classifyTool("create_case_file").tier).toBe(1);
    });

    it("classifies actuation tools as tier 2", () => {
      expect(classifyTool("activate_workflow").tier).toBe(2);
      expect(classifyTool("send_notification").tier).toBe(2);
      expect(classifyTool("update_threshold").tier).toBe(2);
    });
  });

  describe("dynamic SQL classification", () => {
    it("classifies SELECT queries as tier 0", () => {
      const result = classifyTool("custom_sql", { query: "SELECT * FROM kpi_shift_indicators" });
      expect(result.tier).toBe(0);
    });

    it("classifies WITH (CTE) queries as tier 0", () => {
      const result = classifyTool("custom_sql", { query: "WITH cte AS (SELECT 1) SELECT * FROM cte" });
      expect(result.tier).toBe(0);
    });

    it("classifies INSERT as tier 2", () => {
      const result = classifyTool("custom_sql", { query: "INSERT INTO logs VALUES (1)" });
      expect(result.tier).toBe(2);
    });

    it("classifies UPDATE as tier 2", () => {
      const result = classifyTool("custom_sql", { query: "UPDATE config SET value = 1" });
      expect(result.tier).toBe(2);
    });

    it("classifies DROP as tier 2", () => {
      const result = classifyTool("custom_sql", { query: "DROP TABLE users" });
      expect(result.tier).toBe(2);
    });
  });

  describe("heuristic patterns for unknown tools", () => {
    it("classifies tools with lookup/get/fetch as tier 0", () => {
      expect(classifyTool("get_station_info").tier).toBe(0);
      expect(classifyTool("fetch_metrics").tier).toBe(0);
      expect(classifyTool("lookup_employee").tier).toBe(0);
      expect(classifyTool("list_stations").tier).toBe(0);
    });

    it("classifies tools with create/propose/save as tier 1", () => {
      expect(classifyTool("create_report").tier).toBe(1);
      expect(classifyTool("propose_change").tier).toBe(1);
      expect(classifyTool("save_draft").tier).toBe(1);
      expect(classifyTool("generate_summary").tier).toBe(1);
    });

    it("classifies tools with send/activate/update/delete as tier 2", () => {
      expect(classifyTool("send_email").tier).toBe(2);
      expect(classifyTool("activate_alarm").tier).toBe(2);
      expect(classifyTool("update_config").tier).toBe(2);
      expect(classifyTool("delete_record").tier).toBe(2);
    });

    it("defaults unknown tools to tier 1", () => {
      const result = classifyTool("mysterious_tool");
      expect(result.tier).toBe(1);
      expect(result.reason).toContain("Unknown tool");
    });
  });
});

describe("getTierLabel", () => {
  it("returns correct labels", () => {
    expect(getTierLabel(0)).toBe("READ");
    expect(getTierLabel(1)).toBe("ADVISE");
    expect(getTierLabel(2)).toBe("ACT");
  });
});
