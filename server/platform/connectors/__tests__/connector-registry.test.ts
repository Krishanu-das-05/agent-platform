import { describe, it, expect, vi } from "vitest";
import { ConnectorRegistry } from "../index";
import { ConnectorError } from "../errors";
import { executePostgres } from "../postgres.connector";
import { executeStatic } from "../static.connector";
import type { PostgresConfig, StaticConfig, ConnectorQuery } from "../types";

describe("ConnectorRegistry", () => {
  it("postgres: blocks query referencing disallowed table", async () => {
    const config: PostgresConfig = {
      type: 'postgres',
      queryFn: vi.fn(),
      allowedTables: ['kpi_shift_indicators'],
      maxRows: 100,
    };

    const query: ConnectorQuery = {
      connectorId: 'test_db',
      query: 'SELECT * FROM secret_table',
    };

    await expect(executePostgres(config, query)).rejects.toThrow(ConnectorError);
    await expect(executePostgres(config, query)).rejects.toThrow('Table access denied: secret_table');
  });

  it("postgres: SELECT on allowed table succeeds with correct rowCount", async () => {
    const mockRows = [
      { id: 1, value: 'a' },
      { id: 2, value: 'b' },
      { id: 3, value: 'c' },
    ];

    const config: PostgresConfig = {
      type: 'postgres',
      queryFn: vi.fn().mockResolvedValue(mockRows),
      allowedTables: ['kpi_shift_indicators'],
      maxRows: 100,
    };

    const query: ConnectorQuery = {
      connectorId: 'test_db',
      query: 'SELECT * FROM kpi_shift_indicators WHERE station_id = 1',
    };

    const result = await executePostgres(config, query);
    expect(result.rows).toEqual(mockRows);
    expect(result.rowCount).toBe(3);
    expect(result.truncated).toBe(false);
    expect(result.connectorType).toBe('postgres');
    expect(config.queryFn).toHaveBeenCalledWith(query.query, undefined);
  });

  it("static: returns correct rows for known table, empty for unknown", async () => {
    const config: StaticConfig = {
      type: 'static',
      data: {
        stations: [
          { id: 1, name: 'Station A' },
          { id: 2, name: 'Station B' },
        ],
      },
    };

    const knownQuery: ConnectorQuery = {
      connectorId: 'test_static',
      query: 'stations',
    };

    const unknownQuery: ConnectorQuery = {
      connectorId: 'test_static',
      query: 'nonexistent',
    };

    const knownResult = await executeStatic(config, knownQuery);
    expect(knownResult.rows).toHaveLength(2);
    expect(knownResult.rowCount).toBe(2);
    expect(knownResult.connectorType).toBe('static');

    const unknownResult = await executeStatic(config, unknownQuery);
    expect(unknownResult.rows).toHaveLength(0);
    expect(unknownResult.rowCount).toBe(0);
  });

  it("execute: throws useful error when connectorId not found", async () => {
    const registry = new ConnectorRegistry();

    registry.register({
      id: 'existing_db',
      type: 'static',
      name: 'Test',
      description: 'Test connector',
      config: { type: 'static', data: {} },
    });

    await expect(
      registry.execute({ connectorId: 'nonexistent_db', query: 'test' })
    ).rejects.toThrow(ConnectorError);

    await expect(
      registry.execute({ connectorId: 'nonexistent_db', query: 'test' })
    ).rejects.toThrow('Connector "nonexistent_db" not found. Available: existing_db');
  });
});
