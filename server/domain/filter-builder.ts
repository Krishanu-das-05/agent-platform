import type { DowntimeFilters } from "../storage";
import type { SqlParam } from "../db/connection";
import { PLANNED_STOP_TYPE, CLASSIFICATION_2_ABNEHMER, CLASSIFICATION_2_ZUBRINGER, STATION_RANGE_START, STATION_RANGE_END } from "./constants";

export class DowntimeFilterBuilder {
  private clauses: string[] = [];
  private params: SqlParam[] = [];
  private paramIndex: number;

  constructor(startParamIndex: number) {
    this.paramIndex = startParamIndex;
  }

  applyStandardFilters(filters: DowntimeFilters): this {
    this.applyPlannedFilter(filters);
    this.applyAbnehmerZubringerFilter(filters);
    this.applyShiftFilter(filters);
    this.applyDowntimeTypeFilter(filters);
    return this;
  }

  applyPlannedFilter(filters: DowntimeFilters): this {
    if (!filters.includePlanned) {
      this.clauses.push(`downtime_type != $${this.paramIndex}`);
      this.params.push(PLANNED_STOP_TYPE);
      this.paramIndex++;
    }
    return this;
  }

  applyAbnehmerZubringerFilter(filters: DowntimeFilters): this {
    if (filters.includeAbnehmer === false) {
      this.clauses.push(`(classification_2 IS NULL OR classification_2 != $${this.paramIndex})`);
      this.params.push(CLASSIFICATION_2_ABNEHMER);
      this.paramIndex++;
    }
    if (filters.includeZubringer === false) {
      this.clauses.push(`(classification_2 IS NULL OR classification_2 != $${this.paramIndex})`);
      this.params.push(CLASSIFICATION_2_ZUBRINGER);
      this.paramIndex++;
    }
    return this;
  }

  applyShiftFilter(filters: DowntimeFilters): this {
    if (filters.shifts && filters.shifts.length > 0) {
      this.clauses.push(`shift_number = ANY($${this.paramIndex})`);
      this.params.push(filters.shifts);
      this.paramIndex++;
    }
    return this;
  }

  applyDowntimeTypeFilter(filters: DowntimeFilters): this {
    if (filters.downtimeTypes && filters.downtimeTypes.length > 0) {
      this.clauses.push(`downtime_type = ANY($${this.paramIndex})`);
      this.params.push(filters.downtimeTypes);
      this.paramIndex++;
    }
    return this;
  }

  applyClassificationFilters(filters: DowntimeFilters): this {
    if (filters.classification2 && filters.classification2.length > 0) {
      this.clauses.push(`classification_2 = ANY($${this.paramIndex})`);
      this.params.push(filters.classification2);
      this.paramIndex++;
    }
    if (filters.classification3 && filters.classification3.length > 0) {
      this.clauses.push(`classification_3 = ANY($${this.paramIndex})`);
      this.params.push(filters.classification3);
      this.paramIndex++;
    }
    if (filters.classification4 && filters.classification4.length > 0) {
      this.clauses.push(`classification_4 = ANY($${this.paramIndex})`);
      this.params.push(filters.classification4);
      this.paramIndex++;
    }
    return this;
  }

  applyStationSqlFilter(filters: DowntimeFilters): this {
    if (filters.stations && filters.stations.length > 0) {
      if (filters.stations.includes("NO_STATION")) {
        this.clauses.push(`(
          production_station IS NULL 
          OR production_station = '' 
          OR NOT (
            production_station ~ '^[0-9]+$' 
            AND production_station::int >= ${STATION_RANGE_START} 
            AND production_station::int <= ${STATION_RANGE_END}
          )
        )`);
      } else {
        this.clauses.push(`production_station = ANY($${this.paramIndex})`);
        this.params.push(filters.stations);
        this.paramIndex++;
      }
    }
    return this;
  }

  addCustomClause(clause: string, ...values: SqlParam[]): this {
    let resolvedClause = clause;
    for (const value of values) {
      resolvedClause = resolvedClause.replace('$?', `$${this.paramIndex}`);
      this.params.push(value);
      this.paramIndex++;
    }
    this.clauses.push(resolvedClause);
    return this;
  }

  toSql(): string {
    if (this.clauses.length === 0) return "";
    return " AND " + this.clauses.join(" AND ");
  }

  getParams(): SqlParam[] {
    return this.params;
  }

  getNextParamIndex(): number {
    return this.paramIndex;
  }
}
