# Database Migration Notes

## Migration Status

**Important**: PostgreSQL is **required** for KPI and Downtime data. There is no CSV fallback.

### Migrated to PostgreSQL ✓ (Required)

| Data | Table | Rows | Date |
|------|-------|------|------|
| KPI Shift Indicators | `kpi_shift_indicators` | 3,121 | Jan 2026 |
| Downtime Events | `downtime_events` | 11,392 | Jan 2026 |

### Still in CSV (Pending Migration)

| Data | CSV File | Notes |
|------|----------|-------|
| Q-Stops | `westeurope_...qstops...csv` | Quality stop events |
| PLC Messages | `westeurope_...plc_messages...csv` | Machine messages |

---

## Migration Script

The one-time import script `import-csv.ts` was used to populate PostgreSQL:

```bash
npx tsx server/db/import-csv.ts
```

**Script location**: Archived at `docs/archive/import-csv.ts`

**What it did**:
1. Parsed CSV files with same logic as MemStorage
2. Inserted data in batches of 500 rows
3. Verified row counts matched source files

---

## Connection Configuration

The `DATABASE_URL` environment variable works with:
- **Development**: Replit PostgreSQL
- **Production**: Azure PostgreSQL (with SSL)

Connection pool configured in `server/db/connection.ts` with SSL support.

---

## Schema Definitions

Located in `server/db/schema.ts` using Drizzle ORM.

Key considerations:
- `production_station` is TEXT (not INT) to handle null/empty/invalid values
- `downtime_duration` is stored in SECONDS (original source format)
- Timestamps stored with timezone awareness

---

## Hybrid Storage Pattern

`PostgresStorage` extends functionality:
- Overrides methods that query PostgreSQL (KPI, Downtime)
- Delegates to `MemStorage` for CSV-only data (Q-Stops, PLC)

This allows incremental migration without breaking existing features.
