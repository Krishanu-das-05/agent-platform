/**
 * CSV Import Script for PostgreSQL
 * 
 * Usage: npx tsx server/db/import-csv.ts
 * 
 * Options (via environment variables):
 *   CLEAR_EXISTING=true  - Delete existing data before import (default: false)
 * 
 * This script imports data from CSV files into PostgreSQL.
 * Run this in your main project after pushing the code.
 * 
 * IMPORTANT: For a clean import into an empty database, use:
 *   CLEAR_EXISTING=true npx tsx server/db/import-csv.ts
 * 
 * Without CLEAR_EXISTING=true:
 * - Downtime records: Protected from duplicates by downtime_id unique constraint
 * - KPI records: Will check for existing records before insert to avoid duplicates
 */

import { getPool, initPool } from "./connection";
import fs from "fs/promises";
import path from "path";

// Configuration
const CLEAR_EXISTING = process.env.CLEAR_EXISTING === "true";
const BAND_NAME = "FW4SFFW4";
const STATION_RANGE_START = 320;
const STATION_RANGE_END = 339;
const NO_STATION = "NO_STATION";
const BATCH_SIZE = 500;

let skippedRows = 0;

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

function toCamelCase(str: string): string {
  if (!str) return "";
  const withSpaces = str
    .replace(/[_\-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  const words = withSpaces.split(/\s+/);
  return words.map((word, index) => {
    const lowerWord = word.toLowerCase();
    if (index === 0) return lowerWord;
    return lowerWord.charAt(0).toUpperCase() + lowerWord.slice(1);
  }).join("");
}

function extractStationNumber(str: string | null): number | null {
  if (!str || str === "null" || str === "undefined") return null;
  
  const directNum = parseInt(str, 10);
  if (!isNaN(directNum) && directNum >= 300 && directNum <= 400) {
    return directNum;
  }
  
  const match = str.match(/\b(3[0-9][0-9])\b/);
  if (match) {
    return parseInt(match[1]);
  }
  return null;
}

function isStationInScope(stationNum: number | null): boolean {
  if (stationNum === null) return false;
  return stationNum >= STATION_RANGE_START && stationNum <= STATION_RANGE_END;
}

function mapStationId(stationNum: number | null): string {
  if (stationNum === null) return NO_STATION;
  if (isStationInScope(stationNum)) {
    return stationNum.toString();
  }
  return NO_STATION;
}

interface KpiRecord {
  plant: string;
  department: string;
  shop: string;
  productionDay: string;
  area: string;
  kpiName: string;
  shift: number;
  actual: number;
  plan: number;
  delta: number;
  availability: number;
  utilization: number;
  availabilityTechnic: number;
  availabilityOrganization: number;
  availabilityUnknown: number;
  noProduction: number;
  productiveFreeTime: number;
  operationTime: number;
  businessOperationTime: number;
  unknown: number;
  smallFailures: number;
  technicalDown: number;
  orgFault: number;
  setupTime: number;
  startUp: number;
  manualSmallDowntimes: number;
  quality: number;
  runShort: number;
  runFull: number;
  logistics: number;
  tpmNotPlanned: number;
  cycleTimeVariation: number;
  cycleTimeLosses: number;
  lossesTechnic: number;
  lossesOrganization: number;
  lossesQualityMaterialSupply: number;
  lossesSmallFailures: number;
  lossesQhSmall: number;
  lossesRunShort: number;
  lossesRunFull: number;
  lossesUnknown: number;
  lossesOrientationValue: number;
  lossesTotal: number;
  lossesTotalExclRuns: number;
  oee: number | null;
  oeeTarget: number | null;
  timestamp: string;
  teamName: string | null;
}

interface DowntimeRecord {
  downtimeId: string;
  plant: string;
  shop: string;
  department: string;
  area: string;
  kpiName: string;
  productionDay: string;
  shiftNumber: number;
  downtimeStart: string;
  downtimeEnd: string;
  downtimeDuration: number;
  downtimeType: string;
  classification1: string | null;
  classification2: string | null;
  classification3: string | null;
  classification4: string | null;
  controlledDowntime: boolean;
  productionStation: string;
  messageText: string | null;
  downtimeDescription: string | null;
  gaeWaterfall: string | null;
  typeOfLosses: string | null;
}

function parseKpiCsv(content: string): KpiRecord[] {
  const lines = content.split("\n").filter(line => line.trim());
  if (lines.length < 2) return [];
  
  const headers = lines[0].split(",");
  const results: KpiRecord[] = [];
  
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    if (values.length < headers.length) continue;
    
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      const key = toCamelCase(header);
      record[key] = values[idx];
    });
    
    if (record.kpiName !== BAND_NAME) continue;
    
    try {
      const actual = parseFloat(record.actual) || 0;
      const plan = parseFloat(record.plan) || 0;
      results.push({
        plant: record.plant || "",
        department: record.department || "",
        shop: record.shop || "",
        productionDay: record.productionDay || "",
        area: record.area || "",
        kpiName: record.kpiName || "",
        shift: parseInt(record.shift) || 0,
        actual,
        plan,
        delta: actual - plan,
        availability: parseFloat(record.availability) || 0,
        utilization: parseFloat(record.utilization) || 0,
        availabilityTechnic: parseFloat(record.availabilityTechnic) || 0,
        availabilityOrganization: parseFloat(record.availabilityOrganization) || 0,
        availabilityUnknown: parseFloat(record.availabilityUnknown) || 0,
        noProduction: parseFloat(record.noProduction) || 0,
        productiveFreeTime: parseFloat(record.productiveFreeTime) || 0,
        operationTime: parseFloat(record.operationTime) || 0,
        businessOperationTime: parseFloat(record.businessOperationTime) || 0,
        unknown: parseFloat(record.unknown) || 0,
        smallFailures: parseFloat(record.smallFailures) || 0,
        technicalDown: parseFloat(record.technicalDown) || 0,
        orgFault: parseFloat(record.orgFault) || 0,
        setupTime: parseFloat(record.setupTime) || 0,
        startUp: parseFloat(record.startUp) || 0,
        manualSmallDowntimes: parseFloat(record.manualSmallDowntimes) || 0,
        quality: parseFloat(record.quality) || 0,
        runShort: parseFloat(record.runShort) || 0,
        runFull: parseFloat(record.runFull) || 0,
        logistics: parseFloat(record.logistics) || 0,
        tpmNotPlanned: parseFloat(record.tpmNotPlanned) || 0,
        cycleTimeVariation: parseFloat(record.cycleTimeVariation) || 0,
        cycleTimeLosses: parseFloat(record.cycleTimeLosses) || 0,
        lossesTechnic: parseFloat(record.lossesTechnic) || 0,
        lossesOrganization: parseFloat(record.lossesOrganization) || 0,
        lossesQualityMaterialSupply: parseFloat(record.lossesQualityMaterialSupply) || 0,
        lossesSmallFailures: parseFloat(record.lossesSmallFailures) || 0,
        lossesQhSmall: parseFloat(record.lossesQhSmall) || 0,
        lossesRunShort: parseFloat(record.lossesRunShort) || 0,
        lossesRunFull: parseFloat(record.lossesRunFull) || 0,
        lossesUnknown: parseFloat(record.lossesUnknown) || 0,
        lossesOrientationValue: parseFloat(record.lossesOrientationValue) || 0,
        lossesTotal: parseFloat(record.lossesTotal) || 0,
        lossesTotalExclRuns: parseFloat(record.lossesTotalExclRuns) || 0,
        oee: record.oee && record.oee !== "null" ? parseFloat(record.oee) : null,
        oeeTarget: record.oeeTarget && record.oeeTarget !== "null" ? parseFloat(record.oeeTarget) : null,
        timestamp: record.timestamp || "",
        teamName: record.teamName && record.teamName !== "null" ? record.teamName : null,
      });
    } catch (e) {
      skippedRows++;
      console.log(`   Skipped KPI row ${i}: parse error`);
      continue;
    }
  }
  
  return results;
}

function parseDowntimeCsv(content: string): DowntimeRecord[] {
  const lines = content.split("\n").filter(line => line.trim());
  if (lines.length < 2) return [];
  
  const headers = lines[0].split(",");
  const results: DowntimeRecord[] = [];
  
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    if (values.length < headers.length) continue;
    
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      const key = toCamelCase(header);
      record[key] = values[idx];
    });
    
    let rawStation = record.productionStation || null;
    if ((!rawStation || rawStation === "null") && record.technicalLocation) {
      const stationNum = extractStationNumber(record.technicalLocation);
      if (stationNum) {
        rawStation = stationNum.toString();
      }
    }
    
    const stationNum = extractStationNumber(rawStation);
    const productionStation = mapStationId(stationNum);
    
    try {
      results.push({
        downtimeId: record.downtimeId || crypto.randomUUID(),
        plant: record.plant || "",
        shop: record.shop || "",
        department: record.department || "",
        area: record.area || "",
        kpiName: record.kpiName || "",
        productionDay: record.productionDay || "",
        shiftNumber: parseInt(record.shiftNumber) || 0,
        downtimeStart: record.downtimeStartDatetime || "",
        downtimeEnd: record.downtimeEndDatetime || "",
        downtimeDuration: parseInt(record.downtimeDuration) || 0,
        downtimeType: record.downtimeType || "",
        classification1: record.classification1 || null,
        classification2: record.classification2 || null,
        classification3: record.classification3 || null,
        classification4: record.classification4 || null,
        controlledDowntime: record.controlledDowntime === "true",
        productionStation: productionStation,
        messageText: record.messageText || null,
        downtimeDescription: record.downtimeDescription || null,
        gaeWaterfall: record.gaeWaterfall || null,
        typeOfLosses: record.typeOfLosses || null,
      });
    } catch (e) {
      skippedRows++;
      console.log(`   Skipped downtime row ${i}: parse error`);
      continue;
    }
  }
  
  return results;
}

async function insertKpiData(records: KpiRecord[]): Promise<number> {
  let inserted = 0;
  let skipped = 0;
  
  // If not clearing, check for existing records to avoid duplicates
  const existingKeys = new Set<string>();
  if (!CLEAR_EXISTING) {
    console.log("   Checking for existing KPI records...");
    const existing = await getPool().query(
      "SELECT TO_CHAR(production_day, 'YYYY-MM-DD') as production_day, shift, kpi_name, plant, area FROM kpi_shift_indicators"
    );
    for (const row of existing.rows) {
      // Normalize key components
      const day = row.production_day || "";
      const shift = row.shift || 0;
      const kpi = (row.kpi_name || "").trim();
      const plant = (row.plant || "").trim();
      const area = (row.area || "").trim();
      existingKeys.add(`${day}|${shift}|${kpi}|${plant}|${area}`);
    }
    console.log(`   Found ${existingKeys.size} existing records`);
  }
  
  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    // Filter out duplicates in this batch
    let batch = records.slice(i, i + BATCH_SIZE);
    if (!CLEAR_EXISTING) {
      batch = batch.filter(r => {
        // Normalize key components to match DB format
        const day = (r.productionDay || "").trim();
        const shift = r.shift || 0;
        const kpi = (r.kpiName || "").trim();
        const plant = (r.plant || "").trim();
        const area = (r.area || "").trim();
        const key = `${day}|${shift}|${kpi}|${plant}|${area}`;
        if (existingKeys.has(key)) {
          skipped++;
          return false;
        }
        existingKeys.add(key); // Prevent duplicates within this import
        return true;
      });
    }
    
    if (batch.length === 0) continue;
    
    const values = batch.map((_, idx) => {
      const offset = idx * 48;
      const placeholders = Array.from({ length: 48 }, (_, j) => `$${offset + j + 1}`);
      return `(${placeholders.join(", ")})`;
    }).join(", ");
    
    const params: (string | number | boolean | Date | null)[] = [];
    batch.forEach(r => {
      params.push(
        r.plant, r.department, r.shop, r.area, r.kpiName,
        r.productionDay, r.shift, r.teamName,
        r.actual, r.plan, r.delta,
        r.availability, r.utilization, r.availabilityTechnic, r.availabilityOrganization, r.availabilityUnknown,
        r.noProduction, r.productiveFreeTime, r.operationTime, r.businessOperationTime,
        r.unknown, r.smallFailures, r.technicalDown, r.orgFault,
        r.setupTime, r.startUp, r.manualSmallDowntimes, r.quality,
        r.runShort, r.runFull, r.logistics, r.tpmNotPlanned,
        r.cycleTimeVariation, r.cycleTimeLosses,
        r.lossesTechnic, r.lossesOrganization, r.lossesQualityMaterialSupply, r.lossesSmallFailures,
        r.lossesQhSmall, r.lossesRunShort, r.lossesRunFull, r.lossesUnknown,
        r.lossesOrientationValue, r.lossesTotal, r.lossesTotalExclRuns,
        r.oee, r.oeeTarget,
        r.timestamp ? new Date(r.timestamp) : null
      );
    });
    
    const query = `
      INSERT INTO kpi_shift_indicators (
        plant, department, shop, area, kpi_name,
        production_day, shift, team_name,
        actual, plan, delta,
        availability, utilization, availability_technic, availability_organization, availability_unknown,
        no_production, productive_free_time, operation_time, business_operation_time,
        unknown, small_failures, technical_down, org_fault,
        setup_time, start_up, manual_small_downtimes, quality,
        run_short, run_full, logistics, tpm_not_planned,
        cycle_time_variation, cycle_time_losses,
        losses_technic, losses_organization, losses_quality_material_supply, losses_small_failures,
        losses_qh_small, losses_run_short, losses_run_full, losses_unknown,
        losses_orientation_value, losses_total, losses_total_excl_runs,
        oee, oee_target,
        timestamp
      ) VALUES ${values}
    `;
    
    await getPool().query(query, params);
    inserted += batch.length;
    console.log(`  Inserted ${inserted}/${records.length} KPI records`);
  }
  
  if (skipped > 0) {
    console.log(`  Skipped ${skipped} duplicate KPI records`);
  }
  
  return inserted;
}

async function insertDowntimeData(records: DowntimeRecord[]): Promise<number> {
  let inserted = 0;
  
  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    const batch = records.slice(i, i + BATCH_SIZE);
    
    const values = batch.map((_, idx) => {
      const offset = idx * 22;
      const placeholders = Array.from({ length: 22 }, (_, j) => `$${offset + j + 1}`);
      return `(${placeholders.join(", ")})`;
    }).join(", ");
    
    const params: (string | number | boolean | Date | null)[] = [];
    batch.forEach(r => {
      params.push(
        r.downtimeId, r.plant, r.shop, r.department, r.area, r.kpiName,
        r.productionDay, r.shiftNumber,
        r.downtimeStart ? new Date(r.downtimeStart) : null,
        r.downtimeEnd ? new Date(r.downtimeEnd) : null,
        r.downtimeDuration, r.downtimeType,
        r.classification1, r.classification2, r.classification3, r.classification4,
        r.controlledDowntime, r.productionStation,
        r.messageText, r.downtimeDescription, r.gaeWaterfall, r.typeOfLosses
      );
    });
    
    const query = `
      INSERT INTO downtime_events (
        downtime_id, plant, shop, department, area, kpi_name,
        production_day, shift_number,
        downtime_start, downtime_end,
        downtime_duration, downtime_type,
        classification_1, classification_2, classification_3, classification_4,
        controlled_downtime, production_station,
        message_text, downtime_description, gae_waterfall, type_of_losses
      ) VALUES ${values}
      ON CONFLICT (downtime_id) DO NOTHING
    `;
    
    await getPool().query(query, params);
    inserted += batch.length;
    console.log(`  Inserted ${inserted}/${records.length} downtime records`);
  }
  
  return inserted;
}

async function main() {
  console.log("=== CSV to PostgreSQL Import ===\n");
  console.log(`Mode: ${CLEAR_EXISTING ? "REPLACE (clearing existing data)" : "APPEND (keeping existing data)"}\n`);
  
  await initPool();
  
  try {
    await getPool().query("SELECT 1");
    console.log("Database connection: OK\n");
  } catch (err) {
    console.error("Failed to connect to database:", err);
    process.exit(1);
  }
  
  if (CLEAR_EXISTING) {
    console.log("Clearing existing data...");
    await getPool().query("DELETE FROM kpi_shift_indicators");
    await getPool().query("DELETE FROM downtime_events");
    console.log("Cleared existing data\n");
  } else {
    console.log("Keeping existing data (use CLEAR_EXISTING=true to replace)\n");
  }
  
  const kpiPath = path.join(process.cwd(), "attached_assets/kpi_shift_indicators_1768546342579.csv");
  const downtimePath = path.join(process.cwd(), "attached_assets/downtimes_1768802286834.csv");
  
  console.log("1. Importing KPI data...");
  const kpiContent = await fs.readFile(kpiPath, "utf-8");
  const kpiRecords = parseKpiCsv(kpiContent);
  console.log(`   Parsed ${kpiRecords.length} KPI records (filtered by ${BAND_NAME})`);
  const kpiInserted = await insertKpiData(kpiRecords);
  console.log(`   Done: ${kpiInserted} records inserted\n`);
  
  console.log("2. Importing Downtime data...");
  const downtimeContent = await fs.readFile(downtimePath, "utf-8");
  const downtimeRecords = parseDowntimeCsv(downtimeContent);
  console.log(`   Parsed ${downtimeRecords.length} downtime records`);
  const downtimeInserted = await insertDowntimeData(downtimeRecords);
  console.log(`   Done: ${downtimeInserted} records inserted\n`);
  
  console.log("3. Verifying row counts...");
  const kpiCount = await getPool().query("SELECT COUNT(*) FROM kpi_shift_indicators");
  const downtimeCount = await getPool().query("SELECT COUNT(*) FROM downtime_events");
  console.log(`   KPI records in DB: ${kpiCount.rows[0].count}`);
  console.log(`   Downtime records in DB: ${downtimeCount.rows[0].count}`);
  
  if (skippedRows > 0) {
    console.log(`\n   Warning: ${skippedRows} rows were skipped due to parse errors`);
  }
  
  await getPool().end();
  console.log("\n=== Import Complete ===");
  console.log("\nTo clear existing data and reimport, run:");
  console.log("  CLEAR_EXISTING=true npx tsx server/db/import-csv.ts");
}

main().catch(err => {
  console.error("Import failed:", err);
  process.exit(1);
});
