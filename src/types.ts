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

export interface RawMotorTelemetry {
  left_pulse_us: number;
  right_pulse_us: number;
  target_left_pulse_us: number;
  target_right_pulse_us: number;
  left_speed: number;
  right_speed: number;
  target_left_speed: number;
  target_right_speed: number;
  ramping: boolean;
}

export interface MotorTelemetry {
  leftPulseUs: number;
  rightPulseUs: number;
  targetLeftPulseUs: number;
  targetRightPulseUs: number;
  leftSpeed: number;
  rightSpeed: number;
  targetLeftSpeed: number;
  targetRightSpeed: number;
  ramping: boolean;
}

export const DEFAULT_MOTOR_TELEMETRY: MotorTelemetry = {
  leftPulseUs: 1500,
  rightPulseUs: 1500,
  targetLeftPulseUs: 1500,
  targetRightPulseUs: 1500,
  leftSpeed: 0,
  rightSpeed: 0,
  targetLeftSpeed: 0,
  targetRightSpeed: 0,
  ramping: false,
};

export function formatMotorTelemetry(
  raw: Partial<RawMotorTelemetry> | null | undefined,
  fallback: MotorTelemetry = DEFAULT_MOTOR_TELEMETRY
): MotorTelemetry {
  if (!raw || typeof raw !== "object") {
    return { ...fallback };
  }
  const num = (v: unknown, fb: number) =>
    Number.isFinite(Number(v)) ? Number(v) : fb;

  return {
    leftPulseUs: num(raw.left_pulse_us, fallback.leftPulseUs),
    rightPulseUs: num(raw.right_pulse_us, fallback.rightPulseUs),
    targetLeftPulseUs: num(raw.target_left_pulse_us, fallback.targetLeftPulseUs),
    targetRightPulseUs: num(
      raw.target_right_pulse_us,
      fallback.targetRightPulseUs
    ),
    leftSpeed: num(raw.left_speed, fallback.leftSpeed),
    rightSpeed: num(raw.right_speed, fallback.rightSpeed),
    targetLeftSpeed: num(raw.target_left_speed, fallback.targetLeftSpeed),
    targetRightSpeed: num(raw.target_right_speed, fallback.targetRightSpeed),
    ramping: Boolean(raw.ramping),
  };
}

export interface RawCurrentStatus {
  movement_mode: MovementMode;
  running: boolean;
  movement_speed: number;
  bombIsOn?: boolean;
  target_coords?: { latitude: number; longitude: number };
  target_orientation?: number;
  motors?: RawMotorTelemetry;
}

export interface CurrentStatus {
  movementMode: MovementMode;
  running: boolean;
  bombIsOn: boolean;
  movementSpeed: number;
  targetCoords: Coords;
  targetOrientation: number;
  motors?: MotorTelemetry;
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

export interface TrajectoryRow {
  timestamp: string;
  lat: number | null;
  lng: number | null;
  alt_m: number | null;
  error_m: number | null;
  epx_m: number | null;
  epy_m: number | null;
  epv_m: number | null;
  hdop: number | null;
  pdop: number | null;
  sats_used: number | null;
  sats_visible: number | null;
  snr_avg_db: number | null;
  fix_mode: string;
  speed_ms: number | null;
  orientation_deg: number | null;
  delta_m: number | null;
  total_m: number | null;
  age_s: number | null;
  outlier: boolean;
}

export interface TrajectorySummary {
  started_at: string | null;
  ended_at: string | null;
  total_samples: number;
  samples_with_fix: number;
  samples_no_fix: number;
  fix_availability_pct: number;
  fix_modes: Record<string, number>;
  error_m_min: number | null;
  error_m_avg: number | null;
  error_m_max: number | null;
  error_m_p95: number | null;
  hdop_avg: number | null;
  sats_used_avg: number | null;
  snr_avg_db: number | null;
  total_distance_m: number;
  speed_avg_ms: number | null;
  speed_max_ms: number | null;
  outliers_count: number;
  signal_drops_count: number;
  max_signal_drop_s: number;
}

export interface TrajectoryLogData {
  exists: boolean;
  logging_active: boolean;
  filename: string;
  csv: string;
  rows: TrajectoryRow[];
  summary: TrajectorySummary | null;
}
