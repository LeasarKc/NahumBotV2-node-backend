export const VALID_MOVE_COMMANDS = [
  "forward",
  "backward",
  "turn_left",
  "turn_right",
  "stop",
] as const;

export type MoveCommand = (typeof VALID_MOVE_COMMANDS)[number];

export function isValidMoveCommand(value: unknown): value is MoveCommand {
  return (
    typeof value === "string" &&
    (VALID_MOVE_COMMANDS as readonly string[]).includes(value)
  );
}

export interface Coords {
  latitude: number;
  longitude: number;
}

export interface LocationData {
  coors: Coords;
  orientation: number;
  speed: number;
}

export interface RawLocationData {
  coordinates: {
    coordinates: [number, number];
  };
  orientation: number;
  speed: number;
}

export enum MovementMode {
  CONTROL = "control",
  DOG = "dog",
  MAP = "map",
  PATH = "path", // not implemented
}

export enum WaterBombMode {
  NONE = "none",
  EMPTY = "empty",
  FILL = "fill",
}

export interface RawCurrentStatus {
  movement_mode: MovementMode;
  running: boolean;
  movement_speed: number;
  bombIsOn?: boolean;
  target_coords?: { latitude: number; longitude: number };
  target_orientation?: number;
}

export interface CurrentStatus {
  movementMode: MovementMode;
  running: boolean;
  bombIsOn: boolean;
  movementSpeed: number;
  targetCoords: Coords;
  targetOrientation: number;
}
