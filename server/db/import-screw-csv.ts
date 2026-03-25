/**
 * CSV Import Script for Screw Measurements
 * 
 * Usage: npx tsx server/db/import-screw-csv.ts
 * 
 * Options (via environment variables):
 *   CLEAR_EXISTING=true  - Delete existing screw data before import (default: false)
 * 
 * Loads ~2.9M screw measurement rows from 6 CSV files into PostgreSQL.
 * Parses pipe-separated stations (e.g., "324|325") into integer arrays.
 * Drops constant columns (plant, user_id, workstep_type, is_to_archive).
 * 
 * Duplicate protection: Uses measurement_id to skip already-imported rows.
 */

import { getPool, initPool } from "./connection";
import fs from "fs/promises";
import path from "path";

const CLEAR_EXISTING = process.env.CLEAR_EXISTING === "true";
const BATCH_SIZE = 1000;
const STATION_RANGE_START = 320;
const STATION_RANGE_END = 339;

let totalSkipped = 0;
let totalInserted = 0;
let totalParseErrors = 0;

const CSV_FILES = [
  "measurements___schrauber_mapping_(1)_1770888915988_1771224870597.csv",
  "measurements___schrauber_mapping_(2)_1770888975530_1771224891709.csv",
  "measurements___schrauber_mapping_(3)_1770889045325_1771224853041.csv",
  "measurements___schrauber_mapping_(4)_1770889065706_1771224697034.csv",
  "measurements___schrauber_mapping_(6)_1770892251691_1771224782804.csv",
  "measurements___schrauber_mapping_(7)_1770892280588_1771224866512.csv",
];

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  
  return result;
}

function parseStations(stationsStr: string): number[] {
  if (!stationsStr || stationsStr === "null" || stationsStr === "undefined") {
    return [];
  }
  
  const parts = stationsStr.split("|");
  const validStations: number[] = [];
  
  for (const part of parts) {
    const num = parseInt(part.trim(), 10);
    if (!isNaN(num) && num >= STATION_RANGE_START && num <= STATION_RANGE_END) {
      validStations.push(num);
    }
  }
  
  return validStations;
}

function formatPgArray(arr: number[]): string {
  return `{${arr.join(",")}}`;
}

interface ScrewRecord {
  measurementId: number;
  measurementDate: string;
  plcDatetime: string | null;
  idType: string | null;
  idValue: number | null;
  checkpoint: string;
  conclusion: string;
  conclusionDetail: string | null;
  faultCode: string | null;
  codeSystem: string | null;
  pmi: string | null;
  vehicleLocation: string | null;
  qIdentDescr: string | null;
  dueLocDescr: string | null;
  shift: string | null;
  week: string | null;
  shiftFlag: string | null;
  shiftSeqFlag: string | null;
  stations: number[];
}

function parseRecordFromLine(headers: string[], values: string[]): ScrewRecord | null {
  const record: Record<string, string> = {};
  headers.forEach((header, idx) => {
    record[header.trim()] = values[idx] || "";
  });
  
  try {
    const measurementId = parseInt(record.measurement_id, 10);
    if (isNaN(measurementId)) return null;
    
    const measurementDate = record.measurement_date;
    if (!measurementDate || measurementDate === "null") return null;
    
    const checkpoint = record.checkpoint;
    const conclusion = record.conclusion;
    if (!checkpoint || !conclusion) return null;
    
    const stations = parseStations(record.stations);
    
    const idVal = parseInt(record.id_value, 10);
    
    return {
      measurementId,
      measurementDate,
      plcDatetime: record.plc_datetime && record.plc_datetime !== "null" ? record.plc_datetime : null,
      idType: record.id_type && record.id_type !== "null" ? record.id_type : null,
      idValue: !isNaN(idVal) ? idVal : null,
      checkpoint,
      conclusion,
      conclusionDetail: record.conclusion_detail && record.conclusion_detail !== "null" ? record.conclusion_detail : null,
      faultCode: record.fault_code && record.fault_code !== "null" && record.fault_code !== "GUT" ? record.fault_code : null,
      codeSystem: record.code_system && record.code_system !== "null" ? record.code_system : null,
      pmi: record.pmi && record.pmi !== "null" ? record.pmi : null,
      vehicleLocation: record.vehicle_location && record.vehicle_location !== "null" ? record.vehicle_location : null,
      qIdentDescr: record.q_ident_descr && record.q_ident_descr !== "null" ? record.q_ident_descr : null,
      dueLocDescr: record.due_loc_descr && record.due_loc_descr !== "null" ? record.due_loc_descr : null,
      shift: record.shift && record.shift !== "null" ? record.shift : null,
      week: record.week && record.week !== "null" ? record.week : null,
      shiftFlag: record.shift_flag && record.shift_flag !== "null" ? record.shift_flag : null,
      shiftSeqFlag: record.shift_seq_flag && record.shift_seq_flag !== "null" ? record.shift_seq_flag : null,
      stations,
    };
  } catch {
    return null;
  }
}

async function insertBatch(records: ScrewRecord[]): Promise<number> {
  if (records.length === 0) return 0;
  
  const COLS = 19;
  const values = records.map((_, idx) => {
    const offset = idx * COLS;
    const placeholders = Array.from({ length: COLS }, (_, j) => `$${offset + j + 1}`);
    return `(${placeholders.join(", ")})`;
  }).join(", ");
  
  const params: (string | number | boolean | Date | null | number[])[] = [];
  records.forEach(r => {
    params.push(
      r.measurementId,
      r.measurementDate ? new Date(r.measurementDate) : null,
      r.plcDatetime ? new Date(r.plcDatetime) : null,
      r.idType,
      r.idValue,
      r.checkpoint,
      r.conclusion,
      r.conclusionDetail,
      r.faultCode,
      r.codeSystem,
      r.pmi,
      r.vehicleLocation,
      r.qIdentDescr,
      r.dueLocDescr,
      r.shift,
      r.week,
      r.shiftFlag,
      r.shiftSeqFlag,
      formatPgArray(r.stations),
    );
  });
  
  const query = `
    INSERT INTO screw_measurements (
      measurement_id,
      measurement_date, plc_datetime,
      id_type, id_value,
      checkpoint, conclusion, conclusion_detail, fault_code,
      code_system, pmi, vehicle_location,
      q_ident_descr, due_loc_descr,
      shift, week, shift_flag, shift_seq_flag,
      stations
    ) VALUES ${values}
    ON CONFLICT DO NOTHING
  `;
  
  const result = await getPool().query(query, params);
  return result.rowCount ?? records.length;
}

async function processFile(filePath: string, existingIds: Set<number>): Promise<{ inserted: number; skipped: number; errors: number }> {
  const content = await fs.readFile(filePath, "utf-8");
  const lines = content.split("\n");
  
  if (lines.length < 2) return { inserted: 0, skipped: 0, errors: 0 };
  
  const headers = lines[0].split(",");
  let inserted = 0;
  let skipped = 0;
  let errors = 0;
  let batch: ScrewRecord[] = [];
  
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    
    const values = parseCsvLine(line);
    if (values.length < headers.length - 2) continue;
    
    const record = parseRecordFromLine(headers, values);
    if (!record) {
      errors++;
      continue;
    }
    
    if (!CLEAR_EXISTING && existingIds.has(record.measurementId)) {
      skipped++;
      continue;
    }
    
    existingIds.add(record.measurementId);
    batch.push(record);
    
    if (batch.length >= BATCH_SIZE) {
      const count = await insertBatch(batch);
      inserted += count;
      batch = [];
      
      if ((inserted + skipped) % 50000 < BATCH_SIZE) {
        console.log(`     Progress: ${inserted} inserted, ${skipped} skipped, ${errors} errors`);
      }
    }
  }
  
  if (batch.length > 0) {
    const count = await insertBatch(batch);
    inserted += count;
  }
  
  return { inserted, skipped, errors };
}

async function createTable(): Promise<void> {
  await getPool().query(`
    CREATE TABLE IF NOT EXISTS screw_measurements (
      id SERIAL PRIMARY KEY,
      measurement_id BIGINT NOT NULL,
      measurement_date TIMESTAMPTZ NOT NULL,
      plc_datetime TIMESTAMPTZ,
      id_type TEXT,
      id_value INTEGER,
      checkpoint TEXT NOT NULL,
      conclusion TEXT NOT NULL,
      conclusion_detail TEXT,
      fault_code TEXT,
      code_system TEXT,
      pmi TEXT,
      vehicle_location TEXT,
      q_ident_descr TEXT,
      due_loc_descr TEXT,
      shift TEXT,
      week TEXT,
      shift_flag TEXT,
      shift_seq_flag TEXT,
      stations INTEGER[] NOT NULL DEFAULT '{}'
    )
  `);
}

async function createIndexes(): Promise<void> {
  console.log("   Creating indexes...");
  
  const indexes = [
    { name: "idx_screw_measurement_id", sql: "CREATE INDEX IF NOT EXISTS idx_screw_measurement_id ON screw_measurements (measurement_id)" },
    { name: "idx_screw_measurement_date", sql: "CREATE INDEX IF NOT EXISTS idx_screw_measurement_date ON screw_measurements (measurement_date)" },
    { name: "idx_screw_conclusion", sql: "CREATE INDEX IF NOT EXISTS idx_screw_conclusion ON screw_measurements (conclusion)" },
    { name: "idx_screw_checkpoint", sql: "CREATE INDEX IF NOT EXISTS idx_screw_checkpoint ON screw_measurements (checkpoint)" },
    { name: "idx_screw_fault_code", sql: "CREATE INDEX IF NOT EXISTS idx_screw_fault_code ON screw_measurements (fault_code)" },
    { name: "idx_screw_date_conclusion", sql: "CREATE INDEX IF NOT EXISTS idx_screw_date_conclusion ON screw_measurements (measurement_date, conclusion)" },
    { name: "idx_screw_shift", sql: "CREATE INDEX IF NOT EXISTS idx_screw_shift ON screw_measurements (shift)" },
    { name: "idx_screw_stations_gin", sql: "CREATE INDEX IF NOT EXISTS idx_screw_stations_gin ON screw_measurements USING GIN (stations)" },
    { name: "idx_screw_code_system", sql: "CREATE INDEX IF NOT EXISTS idx_screw_code_system ON screw_measurements (code_system)" },
  ];
  
  for (const idx of indexes) {
    console.log(`     ${idx.name}...`);
    await getPool().query(idx.sql);
  }
  console.log("   All indexes created.");
}

async function main() {
  console.log("=== Screw Measurements CSV Import ===\n");
  console.log(`Mode: ${CLEAR_EXISTING ? "REPLACE (clearing existing data)" : "APPEND (keeping existing data)"}\n`);
  
  await initPool();
  
  try {
    await getPool().query("SELECT 1");
    console.log("Database connection: OK\n");
  } catch (err) {
    console.error("Failed to connect to database:", err);
    process.exit(1);
  }
  
  await createTable();
  console.log("Table screw_measurements: ready\n");
  
  if (CLEAR_EXISTING) {
    console.log("Clearing existing screw data...");
    await getPool().query("DELETE FROM screw_measurements");
    console.log("Cleared existing screw data\n");
  }
  
  const existingIds = new Set<number>();
  if (!CLEAR_EXISTING) {
    console.log("Loading existing measurement IDs for duplicate check...");
    const existing = await getPool().query("SELECT measurement_id FROM screw_measurements");
    for (const row of existing.rows) {
      existingIds.add(Number(row.measurement_id));
    }
    console.log(`Found ${existingIds.size} existing records\n`);
  }
  
  for (let i = 0; i < CSV_FILES.length; i++) {
    const fileName = CSV_FILES[i];
    const filePath = path.join(process.cwd(), "attached_assets", fileName);
    
    console.log(`${i + 1}/${CSV_FILES.length}. Importing ${fileName}...`);
    
    try {
      await fs.access(filePath);
    } catch {
      console.log(`   SKIPPED: File not found\n`);
      continue;
    }
    
    const { inserted, skipped, errors } = await processFile(filePath, existingIds);
    totalInserted += inserted;
    totalSkipped += skipped;
    totalParseErrors += errors;
    
    console.log(`   Done: ${inserted} inserted, ${skipped} skipped, ${errors} parse errors\n`);
  }
  
  console.log("Creating indexes...");
  await createIndexes();
  
  console.log("\nVerifying row count...");
  const countResult = await getPool().query("SELECT COUNT(*) as count FROM screw_measurements");
  const nioResult = await getPool().query("SELECT COUNT(*) as count FROM screw_measurements WHERE conclusion = 'NIO'");
  const dateRange = await getPool().query("SELECT MIN(measurement_date)::text as min_date, MAX(measurement_date)::text as max_date FROM screw_measurements");
  
  console.log(`\n=== Import Summary ===`);
  console.log(`Total rows in DB: ${countResult.rows[0].count}`);
  console.log(`NIO (defect) rows: ${nioResult.rows[0].count}`);
  console.log(`Date range: ${dateRange.rows[0].min_date} to ${dateRange.rows[0].max_date}`);
  console.log(`Inserted this run: ${totalInserted}`);
  console.log(`Skipped (duplicates): ${totalSkipped}`);
  console.log(`Parse errors: ${totalParseErrors}`);
  
  await getPool().end();
  console.log("\n=== Import Complete ===");
}

main().catch(err => {
  console.error("Import failed:", err);
  process.exit(1);
});
