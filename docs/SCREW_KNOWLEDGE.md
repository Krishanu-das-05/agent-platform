# Screw Measurement Domain Knowledge

## Source
Staufen AG engineering analysis of FW4 Station 323 NIO screwing (Drehlagerverschraubungen).
Station layout from FW4_Stationaufteilung Excel mapping.

## Station Layout & Operations

### Zone Map (Stations 320–339)

| Station | Zone | Operation | Checkpoints |
|---------|------|-----------|-------------|
| 320 | Entry | Line entry / buffer | — |
| 321 | GV 1 Fond | Seatbelt buckle rear seat | 00101560, 00101561 |
| 322 | GV 1 Fond | Drehlager (pivot bearing) LI+RE on body; seatbelt buckle | 00101558, 00101559, 00101560, 00101561 |
| 323 | GV 1 Fond | Drehlager assembly (6x screw joints per car) | 00101558, 00101559 |
| 324 | GV 2 Seats | Safety plate, front seat LI+RE, seatbelt, F-seat cross/console | 00101562, 00101563, 00101561, 00101564, 00101565, 00102098, 00102099 |
| 325 | GV 2 Seats | Front seat LI+RE, F-seat cross/console | 00101564, 00101565, 00102098, 00102099 |
| 326 | GV 2 Fond | Rear seat assembly | — |
| 327 | eLife PC | Electronic/life process control | — |
| 328 | Steering | Steering wheel on column (RL + LL) | 00101568 |
| 329 | Battery | Battery sensor, ground W10, minus pole | 00101569, 00101955 |
| 330–332 | Buffer | Buffer / transition zones | — |
| 333 | Plus PC | Process control | — |
| 334 | GV 3 | Assembly group 3 | — |
| 335 | Buffer | Buffer zone | — |
| 336–337 | Doors | Door hinge separation (front doors LI+RE) | 00101570, 00101572, 00101573 |
| 338 | Wheels | Static wheel screws R+L (20 bolts per car) | 00101388, 00101389 |
| 339 | Exit | Line exit | — |

### Checkpoint Descriptions

| Checkpoint | German Name | English | Station(s) | Model |
|-----------|-------------|---------|------------|-------|
| 00101558 | DREHLAGER MITTE LI AN KAROSSER | Pivot bearing center-left on body | 322, 323 | 254 (GLC) + 214 (E-Class) |
| 00101559 | DREHLAGER MITTE RE AN KAROSSER | Pivot bearing center-right on body | 322, 323 | 254 + 214 |
| 00101560 | GURTSCHLOSS FO-SITZ LI | Seatbelt buckle front-seat left | 321, 322 | 254 + 214 |
| 00101561 | GURTSCHLOSS FO-SITZ MI RE | Seatbelt buckle front-seat mid-right | 321, 322, 324 | 254 + 214 |
| 00101562 | SI.BLECH ENDBE. LI | Safety plate end-fitting left | 324 | 254 + 214 |
| 00101563 | SI.BLECH ENDBE. RE | Safety plate end-fitting right | 324 | 254 + 214 |
| 00101564 | F-SITZ LINKS VORNE + HINTEN | Front seat left front+rear mounting | 324, 325 | 214 + 254 |
| 00101565 | F-SITZ RECHTS VORNE + HINTEN | Front seat right front+rear mounting | 324, 325 | 254 + 214 |
| 00101568 | LENKRAD AN MANTELROHR RL | Steering wheel to column RL | 328 | 214 + 254 |
| 00101569 | Batteriesensor an Batterie Min | Battery sensor to battery minus | 329 | 214 |
| 00101570 | TUERSCHAR VOTÜR RE | Door hinge front-door right | 336, 337 | 254 + 214 |
| 00101572 | TUERSCHAR VOTÜR LI | Door hinge front-door left | 336, 337 | 254 + 214 |
| 00101573 | TUERSCHAR VOTÜR RE | Door hinge front-door right (2nd) | 336, 337 | 254 + 214 |
| 00101388 | STAT RADSCHR L | Static wheel screw left | 338 | 254 + 214 |
| 00101389 | STAT RADSCHR R | Static wheel screw right | 338 | 254 + 214 |
| 00101955 | MINUSPOL | Battery minus pole | 329 | 214 |
| 00102098 | F-SITZ QUER/KON LI | Front seat cross/console left | 324, 325 | 214 + 254 |
| 00102099 | F-SITZ QUER/KON RE | Front seat cross/console right | 324, 325 | 214 + 254 |

### Model Codes
- **SC_214** = Mercedes E-Class (W214)
- **SC_254** = Mercedes GLC (X254)

---

## Fault Code Reference

### Code Prefix Semantics
- **A** = Abort codes (process aborted during screwing — controller halted the operation)
- **P** = Process codes (process parameter violation — result out of specification)
- **N** = NOK condition codes (specific failure conditions detected by controller hardware/software)
- **Q** = Quality evaluation codes (quality assessment failures from evaluation system)
- **I** = Instrument/sensor codes (hardware sensor or calibration failures)
- **O** = Operator codes (operator-initiated interruptions)
- **GUT / 0** = Pass result (screwing completed successfully)
- **Legacy text codes** (BLOC, MD>, WI<, etc.) = Older controller format equivalents of standard codes

### Top Fault Codes by Frequency (Staufen Analysis)

| Code | Category | German | English | Root Cause | Human/Machine | Frequency Rank |
|------|----------|--------|---------|------------|--------------|----------------|
| P90 | Process | Gruppen NIO | Group NIO — multi-spindle group overall fail | Catch-all for multi-spindle group failures not classified into specific A/N codes | Machine/Process | #1 (7,863 NIO) |
| A06 | Abort | Winkelüberwachung Stufe 2 – Abbruch | Angle monitoring Stage 2 – abort | Worker slips off screw head during final tightening (kick-back); torque drops to 0 Nm | Human | #2 (5,391 NIO) |
| P07 | Process | Mindestwinkel nicht erreicht | Minimum angle not reached | Screw misalignment or foreign body blocks rotation; min required angle not achieved | Machine/Process | #3 (2,445 NIO) |
| A01 | Abort | Einschraubmoment überschritten | Run-down torque exceeded | Screw cross-threads in bore; torque rises linearly from small angle due to misalignment | Human + Process | #4 (2,342 NIO) |
| A02 | Abort | Einschraubmoment unterschritten / Drehmomentwechsel | Run-down torque undershot / torque oscillation | Controller overcorrects due to stick-slip effect; torque oscillates (haft/gleit friction cycle) | Machine (controller) | #5 (2,162 NIO) |
| N31 | NOK | Drehmomentwert außerhalb Toleranz | Torque value outside tolerance | Final torque not within specified window; can indicate undertrained worker or parameter mismatch | Human/Machine | #6 (1,842 NIO) |
| A04 | Abort | Abbruch Stufe 1 | Stage 1 abort | Screw fails to engage thread in initial stage | Human + Process | #7 (1,211 NIO) |
| N30 | NOK | Winkelwert außerhalb Toleranz | Angle value outside tolerance | Final angle not within specified window | Machine/Process | #8 (671 NIO) |
| P03 | Process | Drehmomentgradient zu hoch | Torque gradient too high | Sudden torque spike — foreign body (weld spatter, paint) in thread bore | Upstream process | #9 (409 NIO) |
| A03 | Abort | Abbruch Stufe 2 – Allgemein | Stage 2 abort – general | General failure in final tightening stage | Various | #10 (151 NIO) |
| A05 | Abort | Abbruch – Schrauber abgerutscht | Abort – screwdriver slipped | Tool slipped off screw head | Human | #11 (134 NIO) |
| P09 | Process | Zeitüberwachung überschritten | Time monitoring exceeded | Screwing took too long (timeout) | Human/Machine | #12 (111 NIO) |
| P08 | Process | Drehmomentgradient zu niedrig | Torque gradient too low | Insufficient torque buildup; screw not engaging properly | Process | #13 (108 NIO) |

### Complete A-Codes (Abort)

| Code | German | English | Root Cause |
|------|--------|---------|------------|
| A01 | max. zul. Einschraubmoment überschritten | Max run-down torque exceeded | Cross-threading; misalignment; weld spatter in bore |
| A02 | max. zul. Einschraubmoment unterschritten | Run-down torque undershot | Stick-slip controller overcorrection; torque oscillation |
| A03 | min. erf. Einschraubtiefe / Einschraubwinkel nicht erreicht | Min required screw depth / run-down angle not reached | Thread engagement failure; blockage |
| A04 | Enddrehmoment hoch | Final torque too high | Excessive resistance in final tightening stage |
| A05 | Enddrehmoment niedrig | Final torque too low | Tool slipped off; insufficient engagement |
| A06 | max. zul. Winkel überschritten | Max angle exceeded | Worker kick-back; recoil at end of tightening |
| A20 | max. zul. Motorstrom überschritten | Max motor current exceeded | Motor overload; mechanical blockage |
| A22 | Abweichung vom Redundanzmoment | Redundancy torque deviation | Torque sensor redundancy check failed |
| A23 | Abweichung vom Redundanzwinkel | Redundancy angle deviation | Angle sensor redundancy check failed |
| A32 | Gebermoment überschritten | Transducer torque exceeded | Torque transducer reading over limit |
| A35 | Fehler in der Nacharbeit | Rework error | Error during rework/retightening operation |

### Complete N-Codes (NOK Conditions)

| Code | German | English | Root Cause |
|------|--------|---------|------------|
| N10 | Abbruch Verschraubung am Leistungsteil | Screwing abort at power unit | Power unit triggered abort |
| N11 | keine oder fehlerhafte Sensorikdaten digital | Missing or faulty digital sensor data | Sensor communication failure |
| N13 | LT-Temperaturüberwachung | Power unit temperature monitoring | Overheating of power electronics |
| N14 | LT-Blockierüberwachung Motor blockiert | Motor blocked monitoring | Motor stall detected |
| N15 | Endschritt max. Zeitgrenzwert überschritten | Final step max time limit exceeded | Final tightening stage timeout |
| N16 | Endschritt min. Zeitgrenze unterschritten | Final step min time undershot | Final step completed too quickly |
| N21 | min. zul. Motorstrom unterschritten | Min motor current undershot | Motor current below threshold; no load |
| N30 | Eindrehen überschreitet max. Zeitlimit | Run-down exceeds max time limit | Run-down phase timeout. Staufen analysis: also indicates angle outside tolerance (#8, 671 NIO) |
| N31 | Startabbruch | Start abort | Official: start conditions not met. Staufen analysis: in practice indicates torque outside tolerance (#6, 1842 NIO). SHIFT-DEPENDENT |
| N32 | Voranzug min. Zeitgrenze unterschritten | Pre-tightening min time undershot | Pre-tightening completed too fast |
| N33 | Überlauf Winkelzählung | Angle counter overflow | Angle encoder counter overflow |
| N34 | Gruppenstart nicht möglich | Group start not possible | Multi-spindle group start blocked |
| N36 | Spindelbypass aktiv | Spindle bypass active | Spindle in bypass mode; result not valid |
| N37 | Einschraubzeit niedrig | Run-down time too short | Run-down phase completed too quickly |
| N39 | Einschraubwinkel hoch | Run-down angle too high | Excessive rotation during run-down |
| N41 | Spannungseinbruch an der SST | Voltage drop at controller | Power supply voltage dip |
| N45 | Schalterüberwachung — kein Programm hinterlegt | Switch monitoring — no program assigned | Carriage in screw zone but no program selected |
| N47 | Fehler der Momentenkalibrierung | Torque calibration error | Torque sensor calibration failed |
| N4A | fehlerhafter RAM-Baustein | Faulty RAM module | Controller memory hardware error |
| N4B | fehlerhaftes EPROM | Faulty EPROM | Controller firmware memory error |
| N4C | Fehler im Messbereich der Sensorik 1 | Sensor 1 measurement range error | Torque sensor 1 out of range |
| N4D | Fehler im Messbereich der Sensorik 2 | Sensor 2 measurement range error | Torque sensor 2 out of range |
| N4E | Leistungsteil nicht bereit | Power unit not ready | Official: not initialized. Staufen analysis: also correlates with torque oscillation/stick-slip detection |
| N4H | Leistungsteilfehler Netzversorgung | Power unit mains supply error | Power supply failure |
| N50 | Werkzeugbewegung überschritten / Programmanwahl unklar | Tool movement exceeded / program selection unclear | Tool moved beyond range or wrong program |
| N51 | Werkzeugbewegung überschritten / Fahrzeugfreigabe ohne Schrauberstart | Tool movement exceeded / vehicle released without starting | Vehicle moved on before screwing started |
| N52 | Gruppenfreigabe ohne Schraubung | Group released without screwing | Multi-spindle group cleared without completing |
| N53 | Schraubende-Taste betätigt | End-screw button pressed | Operator pressed end button prematurely |

### Complete P-Codes (Process)

| Code | German | English | Root Cause |
|------|--------|---------|------------|
| P03 | auf Block geschraubt | Screwed to block / hard stop | Screw bottomed out against solid surface |
| P07 | min. zul. Winkel nicht erreicht | Min angle not reached | Blockage or misalignment prevents rotation |
| P08 | max. zul. Lösemoment OT2/3 überschritten | Max loosening torque stage 2/3 exceeded | Loosening torque too high during verification |
| P09 | min. zul. Lösemoment UT1/2 unterschritten | Min loosening torque stage 1/2 undershot | Loosening torque too low; joint not holding |
| P12 | Programmdaten fehlerhaft | Program data faulty | Invalid tightening program parameters |
| P40 | Motorspannungsfehler | Motor voltage error | Motor voltage out of specification |
| P43 | allgemeiner Systemfehler | General system error | Unspecified system-level failure |
| P46 | Fehler des Momentnullpunktes | Torque zero-point error | Torque sensor zero offset drift |
| P48 | Kalibrierfehler zu groß | Calibration error too large | Torque calibration deviation exceeds tolerance |
| P4F | Leistungsteilfehler Überlast | Power unit overload error | Power unit thermal or current overload |
| P4G | Leistungsteilfehler Strom | Power unit current error | Power unit current sensing failure |
| P4J | fehlerhafte Sendung | Faulty transmission | Communication data transmission error |
| P4Z | allgemeiner Kommunikationsfehler | General communication error | Controller communication bus failure |
| P71 | Antriebsfehler | Drive error | Motor drive system failure |
| P72 | Momentkompensationsintervall nicht erreicht | Torque compensation interval not reached | Torque compensation cycle incomplete |
| P73 | Nicht kategorisierter Mehrschritt-Fehler | Uncategorized multi-step error | Multi-step tightening failed at unspecified step |
| P80 | Eindrehenpulse überschritten / unterschritten | Run-down pulses exceeded / undershot | Encoder pulse count out of range |
| P81 | TurboTight Zeitgrenze überschritten | TurboTight time limit exceeded | TurboTight algorithm timeout |
| P82 | Effektives Lösen / kein Weiterzugsmoment / Überdrehzahl | Effective loosening / no further torque / overspeed | Joint loosened or spindle overspeed detected |
| P89 | Entklemmen (SoRel) | Unclamping (SoRel) | Socket release mechanism activated |
| P90 | Gruppen NIO | Group NIO (fail) | Multi-spindle group overall fail |
| P91 | Zeitüberschreitung Datenübertragung | Data transmission timeout | Communication timeout with controller |
| P93 | Q-Telegramm ohne B-Telegramm | Quality telegram without begin telegram | Data sequence error: result without start signal |
| P94 | Produktionsnummer 00000000 | Production number 00000000 | Missing or invalid vehicle ID |
| P95 | B-Telegramm ohne Q-Telegramm | Begin telegram without quality telegram | Data sequence error: start without result |
| P96 | Kein B-Q-F Telegramm | No begin-quality-finish telegram | Complete telegram sequence missing |
| P97 | Kein B-F-Q Telegramm zwischen E-Telegramm | No B-F-Q telegram between E-telegrams | Telegram sequencing error |
| P98 | kein Fehlercode hinterlegt | No error code assigned | Error occurred but no code was logged |
| P99 | sonstiger Fehler (oft Folgefehler) | Other error (often consequential) | Unclassified; frequently a follow-on from prior failure |
| PKE | kein Schraubereignis | No screw event | Expected screwing did not occur |

### Q-Codes (Quality Evaluation)

| Code | German | English | Root Cause |
|------|--------|---------|------------|
| Q01 | Auf Block geschraubt | Screwed to block | Hard stop; bolt bottomed out |
| Q02 | Sicherheitsmoment überschritten | Safety torque exceeded | Torque exceeded safety limit |
| Q03 | Oberes Bewertemoment überschritten | Upper evaluation torque exceeded | Torque above upper assessment window |
| Q04 | Unteres Bewertemoment unterschritten | Lower evaluation torque undershot | Torque below lower assessment window |
| Q05 | Zu wenig Grafikwerte für Auswertebereich | Too few graph values for evaluation range | Insufficient data points for curve analysis |
| Q06 | Drehmoment zu groß | Torque too high | Final torque exceeds max specification |
| Q07 | Drehmoment zu klein | Torque too low | Final torque below min specification |
| Q08 | Winkel zu groß | Angle too high | Final angle exceeds max specification |
| Q09 | Winkel zu klein | Angle too low | Final angle below min specification |
| Q11 | Moment bei M1 überschritten | Torque at M1 exceeded | Torque at monitoring point M1 too high |
| Q12 | Moment bei M1 unterschritten | Torque at M1 undershot | Torque at monitoring point M1 too low |
| Q13 | Moment bei M2 unterschritten | Torque at M2 undershot | Torque at monitoring point M2 too low |
| Q14 | Moment bei M2 überschritten | Torque at M2 exceeded | Torque at monitoring point M2 too high |
| Q20 | Abbruch durch Überschreiten der Überwachungszeit | Abort due to monitoring time exceeded | Quality evaluation timeout |

### I-Codes (Instrument/Sensor)

| Code | German | English | Root Cause |
|------|--------|---------|------------|
| I06 | Offsetfehler Drehmomentgeber 1 | Offset error torque transducer 1 | Torque sensor zero offset failure |
| I07 | Kalibrierfehler Drehmomentgeber 1 | Calibration error torque transducer 1 | Torque sensor calibration out of spec |
| I10 | Strom-/MD-Redundanz | Current/torque redundancy | Redundancy check between current and torque failed |
| I13 | Fehler im Leistungsteil | Power unit error | Power electronics hardware failure |
| I15 | Winkelgeber 1 defekt | Angle encoder 1 defective | Angle measurement hardware failure |
| I17 | Speicherfehler auf Messkarte | Memory error on measurement card | Measurement board memory corruption |
| I23 | Sonstiger Abbruch | Other abort | Instrument abort — unclassified |
| I28 | Spannungen fehlerhaft | Voltages faulty | Supply voltage out of specification |

### O-Codes (Operator)

| Code | German | English | Root Cause |
|------|--------|---------|------------|
| O02 | Abbruch durch Wegnahme des Startsignals | Abort by removal of start signal | Operator released trigger before completion |
| O08 | Zwangs-NIO | Forced NIO | Operator or system forced a fail result |

### Special / Status Codes

| Code | German | English | Notes |
|------|--------|---------|-------|
| GUT | Verschraubung in Ordnung | Screwing OK (pass) | Successful result |
| 0 | Verschraubung in Ordnung | Screwing OK (pass) | Alternative pass code |
| 1111 | Keine Schraubfallfreigabe | No screwing case release | System did not authorize screwing |
| NIO | NIO | Not in order (fail) | Generic fail without specific code |
| IO | IO | In order (pass) | Generic pass code |
| UDF / UDEF | Undefiniert | Undefined parameters | Unclassified / undefined |
| ABL | Ablauffehler | Sequence error | Process sequence failure |
| NOT | Abbruch durch Not-Aus | Abort by emergency stop | E-stop pressed |
| ZNIO | Zwangs-NIO | Forced NIO | Manually forced fail |

### Legacy Text Code Aliases

These are older controller format codes that map to the standard code system above:

| Legacy Code | Standard Equivalent | German | English |
|-------------|-------------------|--------|---------|
| BLOC | P03 / Q01 | Auf Block geschraubt | Screwed to block |
| MD> | Q06 | Drehmoment zu groß | Torque too high |
| MD< | Q07 | Drehmoment zu klein | Torque too low |
| WI> | Q08 | Winkel zu groß | Angle too high |
| WI< | Q09 | Winkel zu klein | Angle too low |
| MDSI | Q02 | Sicherheitsmoment überschritten | Safety torque exceeded |
| MBO> | Q03 | Oberes Bewertemoment überschritten | Upper evaluation torque exceeded |
| MBU< | Q04 | Unteres Bewertemoment unterschritten | Lower evaluation torque undershot |
| AW< | Q05 | Zu wenig Grafikwerte | Too few graph values |
| M1> | Q11 | Moment bei M1 überschritten | Torque at M1 exceeded |
| M1< | Q12 | Moment bei M1 unterschritten | Torque at M1 undershot |
| M2< | Q13 | Moment bei M2 unterschritten | Torque at M2 undershot |
| M2> | Q14 | Moment bei M2 überschritten | Torque at M2 exceeded |
| TMAX | Q20 | Überwachungszeit überschritten | Monitoring time exceeded |
| OFF1 | I06 | Offsetfehler Drehmomentgeber 1 | Offset error transducer 1 |
| KAL1 | I07 | Kalibrierfehler Drehmomentgeber 1 | Calibration error transducer 1 |
| IRED | I10 | Strom-/MD-Redundanz | Current/torque redundancy |
| FLT | I13 | Fehler im Leistungsteil | Power unit error |
| WG1D | I15 | Winkelgeber 1 defekt | Angle encoder 1 defective |
| RAM | I17 | Speicherfehler auf Messkarte | Memory error on measurement card |
| Spg? | I28 | Spannungen fehlerhaft | Voltages faulty |
| SA | O02 | Abbruch Startsignal | Abort by start signal removal |
| AN1F | — | Aufnehmer 1 nicht angeschlossen | Transducer 1 not connected |
| DPR? | — | Fehler DPR auf TM | DPR error on measurement card |
| FHW | — | Hardwarefehler auf Messkarte | Hardware error on measurement card |
| GEB? | — | Geberfehler MD/WI | Transducer error torque/angle |
| WIRE | A23 | Redundanzfehler Winkel | Angle redundancy error |

### Rare / Undefined Codes

These codes appear in data but have no official description. Treat as unclassified:

`AQ4`, `AQ6`, `I26`, `I31`, `I43`, `I51`, `I53`, `NQ5`, `O01`, `O04`, `O09`, `SQ7`, `NIO_`, `6`

---

## Identified Failure Patterns (from Staufen Analysis)

### Pattern 1: Worker Kick-Back (10% of NIO)
- **Codes**: A06, A05, A02
- **Description**: Worker is surprised by recoil (Rückstoß) at end of Stage 2 tightening and loses contact with screw head. Torque drops to 0 Nm immediately.
- **Classification**: Human error
- **Fix**: Reduce rotation speed from 16 rpm to 8 rpm → eliminates 100% of this failure pattern
- **Shift dependency**: Higher in shifts with newly trained workers

### Pattern 2: Stick-Slip Controller Overcorrection (19% of NIO)
- **Codes**: A02, N4E
- **Description**: Surface friction difference between static (Haftreibung) and sliding (Gleitreibung) friction causes rapid stick-slip motion. The screw controller overcorrects torque downward, causing oscillating torque pattern. Leads to undershooting minimum torque.
- **Classification**: Machine (controller parameter)
- **Fix**: Reduce transition torque from 17 Nm to 10 Nm → 16% reduction measured via HHss factor
- **Measurable via**: HHss factor (Hammer-Hernandez stick-slip factor) — ratio of ideal linear path to actual zigzag path. Target = 1.0

### Pattern 3: Mechanical Misalignment (51% of NIO — DOMINANT)
- **Codes**: A01, P07
- **Description**: Screw is inserted at an angle, cross-threads into bore. Torque rises linearly from small angle. Two sub-variants:
  - Gradual misalignment (36%): moderate torque peaks, exceeds max run-down torque
  - Severe misalignment (15%): steep torque rise, both exceeds max torque AND fails to reach min angle
- **Classification**: Human + Process
- **Possible causes**: (1) Worker inserts screw crooked, (2) Misalignment between bore/screw/cover, (3) Small weld spatter in thread
- **Fix**: Standardized work — 4x 180° hand turns before power tool → 18% reduction
- **Shift dependency**: Strongly shift-dependent — measurable via codes N31, N4E per shift

### Pattern 4: Trigger Release (7.5% of NIO)
- **Codes**: Various (process interruption)
- **Description**: Worker releases trigger mid-process or doesn't maintain pressure
- **Classification**: Human error
- **Fix**: Training and process confirmation

### Pattern 5: Foreign Body / Paint in Thread (12.5% of NIO)
- **Codes**: P07, A01, P03
- **Description**: Weld spatter (Schweißperlen) or paint residue (Lackpartikel) in bore thread creates sudden resistance. Two sub-variants:
  - Foreign body: sudden steep torque rise at specific angle → min angle not reached
  - Paint: repeated steep rise/fall pattern as screw hits paint particles
- **Classification**: Upstream process (body shop / paint shop)
- **Fix**: Upstream quality control — adjust position tolerances, focus on weld spatter prevention and paint buildup avoidance

---

## Diagnostic Heuristics (for AI reasoning)

### Machine vs Human Classification Rules
1. **Shift-dependent errors** (NIO rate varies significantly between shifts) → Likely HUMAN/PROCESS
   - Check: GROUP BY shift, compare NIO rates across shifts on same day
   - If one shift has 2x+ the NIO rate of another → training gap or process adherence issue
2. **Constant across all shifts** → Likely MACHINE or UPSTREAM
   - Check: NIO rate stable across shifts → equipment parameter or incoming part quality
3. **Station-specific** (one station much worse than others) → MACHINE (tool parameters) or STATION-SPECIFIC PROCESS
4. **Checkpoint-specific** (one screw position worse than others) → GEOMETRY/ACCESS issue
5. **Model-dependent** (254/GLC worse than 214/E-Class) → PART GEOMETRY difference
   - Known: GLC (254) has ~4-5x higher NIO rate than E-Class (214) at Station 323
6. **Date-correlated onset** (errors start/spike on a specific date) → TOOLING CHANGE, PARAMETER CHANGE, or NEW WORKER BATCH
7. **Periodic pattern** (weekly, shift-cycle) → MAINTENANCE CYCLE or SHIFT ROTATION
8. **Random pattern** (no time correlation) → INHERENT PROCESS VARIABILITY

### Key Metrics for Root Cause Analysis
- **NIO rate by shift**: Reveals human/training factors
- **NIO rate by checkpoint**: Reveals position-specific geometry issues
- **NIO rate by code_system** (SC_214 vs SC_254): Reveals model-dependent issues
- **NIO rate by fault_code**: Reveals which failure pattern dominates
- **First occurrence date**: Reveals when a problem started
- **Event frequency variance**: Low variance = periodic (machine/maintenance), high variance = random (human/process)
