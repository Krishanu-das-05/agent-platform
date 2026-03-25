export interface StationLayout {
  id: string;
  number: number;
  name: string;
  zone: string;
  zoneColor: string;
}

interface ZoneInfo {
  name: string;
  color: string;
  bgColor: string;
  stations: number[];
}

export const FW4_ZONES: ZoneInfo[] = [
  {
    name: "Fondsitze",
    color: "hsl(210, 100%, 42%)",
    bgColor: "hsl(210, 100%, 95%)",
    stations: [320, 321, 322, 323],
  },
  {
    name: "Fahrersitze", 
    color: "hsl(210, 100%, 42%)",
    bgColor: "hsl(210, 100%, 92%)",
    stations: [324, 325, 326, 327],
  },
  {
    name: "Lenkrad/Kofferraum",
    color: "hsl(200, 80%, 40%)",
    bgColor: "hsl(200, 80%, 95%)",
    stations: [328, 329, 330],
  },
  {
    name: "Rohbau",
    color: "hsl(45, 100%, 40%)",
    bgColor: "hsl(45, 100%, 85%)",
    stations: [331],
  },
  {
    name: "Aufzug",
    color: "hsl(0, 70%, 50%)",
    bgColor: "hsl(0, 70%, 90%)",
    stations: [332],
  },
  {
    name: "Türen",
    color: "hsl(210, 70%, 45%)",
    bgColor: "hsl(210, 70%, 93%)",
    stations: [333, 334, 335, 336],
  },
  {
    name: "Räder",
    color: "hsl(280, 60%, 45%)",
    bgColor: "hsl(280, 60%, 93%)",
    stations: [337, 338, 339],
  },
];

export const FW4_STATIONS: StationLayout[] = [
  { id: "320", number: 320, name: "Ausleger", zone: "Fondsitze", zoneColor: "hsl(210, 100%, 42%)" },
  { id: "321", number: 321, name: "Fondsitze 1", zone: "Fondsitze", zoneColor: "hsl(210, 100%, 42%)" },
  { id: "322", number: 322, name: "Fondsitze 2", zone: "Fondsitze", zoneColor: "hsl(210, 100%, 42%)" },
  { id: "323", number: 323, name: "Fondsitze 3", zone: "Fondsitze", zoneColor: "hsl(210, 100%, 42%)" },
  { id: "324", number: 324, name: "Fahrersitze 1", zone: "Fahrersitze", zoneColor: "hsl(210, 100%, 42%)" },
  { id: "325", number: 325, name: "Fahrersitze 2", zone: "Fahrersitze", zoneColor: "hsl(210, 100%, 42%)" },
  { id: "326", number: 326, name: "Fahrersitze 3", zone: "Fahrersitze", zoneColor: "hsl(210, 100%, 42%)" },
  { id: "327", number: 327, name: "eLife PC", zone: "Fahrersitze", zoneColor: "hsl(210, 100%, 42%)" },
  { id: "328", number: 328, name: "Lenkrad", zone: "Lenkrad/Kofferraum", zoneColor: "hsl(200, 80%, 40%)" },
  { id: "329", number: 329, name: "Kofferraum", zone: "Lenkrad/Kofferraum", zoneColor: "hsl(200, 80%, 40%)" },
  { id: "330", number: 330, name: "Driftbereich", zone: "Lenkrad/Kofferraum", zoneColor: "hsl(200, 80%, 40%)" },
  { id: "331", number: 331, name: "Rohbau", zone: "Rohbau", zoneColor: "hsl(45, 100%, 40%)" },
  { id: "332", number: 332, name: "Aufzug", zone: "Aufzug", zoneColor: "hsl(0, 70%, 50%)" },
  { id: "333", number: 333, name: "Fondtüre 1", zone: "Türen", zoneColor: "hsl(210, 70%, 45%)" },
  { id: "334", number: 334, name: "Fondtüre 2", zone: "Türen", zoneColor: "hsl(210, 70%, 45%)" },
  { id: "335", number: 335, name: "Fahrertüre 1", zone: "Türen", zoneColor: "hsl(210, 70%, 45%)" },
  { id: "336", number: 336, name: "Fahrertüre 2", zone: "Türen", zoneColor: "hsl(210, 70%, 45%)" },
  { id: "337", number: 337, name: "Verschrauben", zone: "Räder", zoneColor: "hsl(280, 60%, 45%)" },
  { id: "338", number: 338, name: "Räder 1", zone: "Räder", zoneColor: "hsl(280, 60%, 45%)" },
  { id: "339", number: 339, name: "Räder 2", zone: "Räder", zoneColor: "hsl(280, 60%, 45%)" },
];

export function getZoneForStation(stationNumber: number): ZoneInfo | undefined {
  return FW4_ZONES.find(zone => zone.stations.includes(stationNumber));
}

