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

export interface RawPropulsionStatus {
  pulse_left_us: number;
  pulse_right_us: number;
  armed: boolean;
  estop: boolean;
  use_sim: boolean;
  watchdog_triggered: boolean;
  backend: string;
}

export interface PropulsionStatus {
  pulseLeftUs: number;
  pulseRightUs: number;
  armed: boolean;
  estop: boolean;
  useSim: boolean;
  watchdogTriggered: boolean;
  backend: string;
}

export interface VisionDetectionItem {
  label: string;
  confidence: number;
  cx_norm: number;
  cy_norm: number;
  distance_m: number;
  bearing_rad: number;
}

export interface RawVisionStatus {
  overlay_enabled: boolean;
  has_debug_image: boolean;
  backend: string;
  inference_ms: number;
  detections: VisionDetectionItem[];
}

export interface VisionStatus {
  overlayEnabled: boolean;
  hasDebugImage: boolean;
  backend: string;
  inferenceMs: number;
  detections: VisionDetectionItem[];
}

export interface RawCollectorStatus {
  state: string;
  gate_open: boolean;
  active: boolean;
  use_sim: boolean;
  capture_confirmed: boolean;
  total_collected: number;
}

export interface CollectorStatus {
  state: string;
  gateOpen: boolean;
  active: boolean;
  useSim: boolean;
  captureConfirmed: boolean;
  totalCollected: number;
}

export interface RawCurrentStatus {
  movement_mode: MovementMode;
  running: boolean;
  movement_speed: number;
  current_action?: string;
  bombIsOn?: boolean;
  target_coords?: { latitude: number; longitude: number };
  target_orientation?: number;
  propulsion?: RawPropulsionStatus;
  vision?: RawVisionStatus;
  collector?: RawCollectorStatus;
  has_camera?: boolean;
  has_gps?: boolean;
  has_imu?: boolean;
  has_lidar?: boolean;
}

export interface CurrentStatus {
  movementMode: MovementMode;
  running: boolean;
  bombIsOn: boolean;
  movementSpeed: number;
  currentAction?: string;
  targetCoords: Coords;
  targetOrientation: number;
  propulsion?: PropulsionStatus;
  vision?: VisionStatus;
  collector?: CollectorStatus;
  hasCamera?: boolean;
  hasGps?: boolean;
  hasImu?: boolean;
  hasLidar?: boolean;
}

export interface LidarScanData {
  frame_id: string;
  range_min: number;
  range_max: number;
  points: [number, number][];
  min_distance_m: number | null;
  valid_count: number;
  total_count: number;
}

export interface EnabledModules {
  motors: boolean;
  gps: boolean;
  camera: boolean;
  lidar: boolean;
  arduino: boolean;
  waterbomb: boolean;
}

export const DEFAULT_ENABLED_MODULES: EnabledModules = {
  motors: true,
  gps: true,
  camera: true,
  lidar: true,
  arduino: false,
  waterbomb: false,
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
    lidar:
      typeof candidate.lidar === "boolean"
        ? candidate.lidar
        : fallback.lidar,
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
