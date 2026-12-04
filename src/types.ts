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

export interface EnabledModules {
  motors: boolean;
  gps: boolean;
  camera: boolean;
  arduino: boolean;
  waterbomb: boolean;
}

export const DEFAULT_ENABLED_MODULES: EnabledModules = {
  motors: true,
  gps: true,
  camera: true,
  arduino: true,
  waterbomb: true,
};

export function normalizeEnabledModules(
  raw: unknown,
  fallback: EnabledModules = DEFAULT_ENABLED_MODULES
): EnabledModules {
  if (typeof raw !== "object" || raw === null) {
    return { ...fallback };
  }

  const candidate = raw as Partial<Record<keyof EnabledModules, unknown>>;
  return {
    motors:
      typeof candidate.motors === "boolean"
        ? candidate.motors
        : fallback.motors,
    gps: typeof candidate.gps === "boolean" ? candidate.gps : fallback.gps,
    camera:
      typeof candidate.camera === "boolean"
        ? candidate.camera
        : fallback.camera,
    arduino:
      typeof candidate.arduino === "boolean"
        ? candidate.arduino
        : fallback.arduino,
    waterbomb:
      typeof candidate.waterbomb === "boolean"
        ? candidate.waterbomb
        : fallback.waterbomb,
  };
}
