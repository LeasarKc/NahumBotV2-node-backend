import axios from "axios";
import { ROBOT_API_URL, ROBOT_REQUEST_TIMEOUT_MS } from "./constants";
import {
  CurrentStatus,
  isValidMoveCommand,
  MoveCommand,
  MovementMode,
  RawCurrentStatus,
  TrajectoryLogData,
  VALID_MOVE_COMMANDS,
  WaterBombMode,
} from "./types";

export { isValidMoveCommand, VALID_MOVE_COMMANDS };
export type { MoveCommand };

export class RobotApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 502, code = "ROBOT_API_ERROR") {
    super(message);
    this.name = "RobotApiError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const backendClient = axios.create({
  baseURL: ROBOT_API_URL,
  timeout: ROBOT_REQUEST_TIMEOUT_MS,
  headers: {
    "Content-Type": "application/json",
  },
});

function handleAxiosError(error: unknown, fallbackMessage: string): never {
  if (error instanceof RobotApiError) {
    throw error;
  }

  if (axios.isAxiosError(error)) {
    if (error.code === "ECONNABORTED") {
      throw new RobotApiError(
        `Timeout (${ROBOT_REQUEST_TIMEOUT_MS}ms) al comunicar con la Raspberry Pi (${ROBOT_API_URL})`,
        504,
        "ROBOT_TIMEOUT"
      );
    }

    if (error.response) {
      const detail =
        typeof error.response.data === "object" && error.response.data !== null
          ? JSON.stringify(error.response.data)
          : String(error.response.data || error.response.statusText);
      throw new RobotApiError(
        `La Raspberry Pi respondió con HTTP ${error.response.status}: ${detail}`,
        error.response.status >= 400 && error.response.status < 500
          ? error.response.status
          : 502,
        "ROBOT_HTTP_ERROR"
      );
    }

    throw new RobotApiError(
      `No se pudo conectar con la Raspberry Pi (${ROBOT_API_URL}): ${error.message}`,
      503,
      "ROBOT_UNREACHABLE"
    );
  }

  const message = error instanceof Error ? error.message : String(error);
  throw new RobotApiError(`${fallbackMessage}: ${message}`, 500, "UNKNOWN_ERROR");
}

export async function moveRobot(
  command: unknown,
  speed?: unknown
): Promise<CurrentStatus> {
  if (!isValidMoveCommand(command)) {
    throw new RobotApiError(
      `Acción inválida "${String(command)}". Valores permitidos: ${VALID_MOVE_COMMANDS.join(", ")}`,
      400,
      "INVALID_ACTION"
    );
  }

  let normalizedSpeed: number | undefined;
  if (speed !== undefined && speed !== null) {
    const parsed = Number(speed);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      throw new RobotApiError(
        `Velocidad inválida "${String(speed)}". Debe ser un número entre 0 y 100.`,
        400,
        "INVALID_SPEED"
      );
    }
    normalizedSpeed = Math.round(parsed);
  }

  try {
    const response = await backendClient.post<MovementResponse>(
      "/control-robot",
      {
        action: command,
        ...(normalizedSpeed !== undefined ? { speed: normalizedSpeed } : {}),
      }
    );

    if (response.data?.status !== "success" || !response.data.current_status) {
      throw new RobotApiError(
        "Respuesta inesperada de la Raspberry Pi al enviar comando de movimiento",
        502,
        "INVALID_ROBOT_RESPONSE"
      );
    }

    return formatCurrentStatus(response.data.current_status);
  } catch (error) {
    handleAxiosError(error, "Error enviando comando de movimiento al robot");
  }
}

export async function stopRobot(): Promise<CurrentStatus> {
  return moveRobot("stop");
}

export async function stopRobotSafely(reason: string): Promise<CurrentStatus | null> {
  try {
    console.log(`[Safety Stop] Enviando "stop" al robot (${reason})`);
    return await stopRobot();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[Safety Stop] Error al detener el robot (${reason}): ${message}`);
    return null;
  }
}

export async function getSensorData(): Promise<number[]> {
  try {
    const response = await backendClient.get<SensorsResponse>("/sensors");
    if (response.data?.status !== "success") {
      throw new RobotApiError("Error obteniendo datos de sensores", 502);
    }
    return response.data.data;
  } catch (error) {
    handleAxiosError(error, "Error obteniendo datos de sensores");
  }
}

export async function changeSpeed(
  movement_speed: number
): Promise<CurrentStatus> {
  try {
    const response = await backendClient.put<MovementResponse>("/change-speed", {
      movement_speed,
    });

    if (response.data?.status !== "success") {
      throw new RobotApiError("Error cambiando velocidad", 502);
    }

    return formatCurrentStatus(response.data.current_status);
  } catch (error) {
    handleAxiosError(error, "Error cambiando velocidad");
  }
}

export async function changeMode(
  movement_mode: MovementMode
): Promise<CurrentStatus> {
  try {
    const response = await backendClient.put<ChangeModeResponse>("/change-mode", {
      movement_mode,
    });

    if (response.data?.status !== "success") {
      throw new RobotApiError("Error cambiando modo", 502);
    }

    return formatCurrentStatus(response.data.current_status);
  } catch (error) {
    handleAxiosError(error, "Error cambiando modo");
  }
}

export async function changeWaterBombMode(
  water_bomb_mode: WaterBombMode
): Promise<{ mode: WaterBombMode }> {
  try {
    const response = await backendClient.put<ChangeWaterBombModeResponse>(
      "/change-water-bomb-mode",
      {
        mode: water_bomb_mode,
      }
    );

    if (response.data?.status !== "success") {
      throw new RobotApiError("Error cambiando modo de bomba de agua", 502);
    }

    return { mode: water_bomb_mode };
  } catch (error) {
    handleAxiosError(error, "Error cambiando modo de bomba de agua");
  }
}

export async function changeTarget(targetCoords: {
  latitude: number;
  longitude: number;
}): Promise<CurrentStatus> {
  try {
    const response = await backendClient.put<ChangeTargetResponse>(
      "/change-target",
      {
        data: JSON.stringify({
          latitude: targetCoords.latitude,
          longitude: targetCoords.longitude,
        }),
      }
    );

    if (response.data?.status !== "success") {
      throw new RobotApiError("Error cambiando coordenadas destino", 502);
    }

    return formatCurrentStatus(response.data.current_status);
  } catch (error) {
    handleAxiosError(error, "Error cambiando coordenadas destino");
  }
}

export async function getCurrentStatus(): Promise<CurrentStatus> {
  try {
    const response = await backendClient.get<CurrentStatusResponse>(
      "/current-status"
    );

    if (response.data?.status !== "success" || !response.data.current_status) {
      throw new RobotApiError("Error obteniendo estado actual del robot", 502);
    }

    return formatCurrentStatus(response.data.current_status);
  } catch (error) {
    handleAxiosError(error, "Error obteniendo estado actual del robot");
  }
}

export async function getTrajectoryLog(): Promise<TrajectoryLogData> {
  try {
    const response = await backendClient.get<TrajectoryLogResponse>(
      "/trajectory-log",
      {
        timeout: Math.max(ROBOT_REQUEST_TIMEOUT_MS, 5000),
      }
    );

    if (response.data?.status !== "success") {
      throw new RobotApiError(
        "Error obteniendo el archivo de trayectoria del robot",
        502
      );
    }

    return {
      exists: Boolean(response.data.exists),
      logging_active: Boolean(response.data.logging_active),
      filename: response.data.filename || "trayectoria.csv",
      csv: typeof response.data.csv === "string" ? response.data.csv : "",
      rows: Array.isArray(response.data.rows) ? response.data.rows : [],
      summary: response.data.summary ?? null,
    };
  } catch (error) {
    handleAxiosError(
      error,
      "Error obteniendo el archivo de trayectoria del robot"
    );
  }
}

export async function triggerEstop(): Promise<{
  status: string;
  message: string;
  currentStatus: CurrentStatus;
}> {
  try {
    const response = await backendClient.post<SafetyActionResponse>("/estop");
    if (!response.data?.current_status) {
      throw new RobotApiError("Respuesta inválida al activar E-STOP", 502);
    }
    return {
      status: response.data.status || "success",
      message: response.data.message || "E-STOP activado",
      currentStatus: formatCurrentStatus(response.data.current_status),
    };
  } catch (error) {
    handleAxiosError(error, "Error activando E-STOP en el robot");
  }
}

export async function setPropulsionArm(arm: boolean): Promise<{
  status: string;
  message: string;
  currentStatus: CurrentStatus;
}> {
  try {
    const response = await backendClient.post<SafetyActionResponse>(
      "/arm",
      { arm: Boolean(arm) },
      { timeout: Math.max(ROBOT_REQUEST_TIMEOUT_MS, 5000) }
    );
    if (!response.data?.current_status) {
      throw new RobotApiError("Respuesta inválida al cambiar estado de armado", 502);
    }
    return {
      status: response.data.status || "success",
      message:
        response.data.message || (arm ? "ESCs armados" : "ESCs desarmados"),
      currentStatus: formatCurrentStatus(response.data.current_status),
    };
  } catch (error) {
    handleAxiosError(error, "Error cambiando estado de armado en el robot");
  }
}

export async function setVisionOverlay(enabled: boolean): Promise<{
  status: string;
  overlayEnabled: boolean;
  currentStatus: CurrentStatus;
}> {
  try {
    const response = await backendClient.put<SafetyActionResponse & { overlay_enabled?: boolean }>(
      "/vision/overlay",
      { enabled: Boolean(enabled) }
    );
    return {
      status: response.data?.status || "success",
      overlayEnabled: Boolean(response.data?.overlay_enabled ?? enabled),
      currentStatus: formatCurrentStatus(response.data.current_status),
    };
  } catch (error) {
    handleAxiosError(error, "Error cambiando overlay de visión IA");
  }
}

export async function setVisualServoing(enabled: boolean): Promise<{
  status: string;
  message: string;
  currentStatus: CurrentStatus;
}> {
  try {
    const response = await backendClient.put<SafetyActionResponse>(
      "/vision/servoing",
      { enabled: Boolean(enabled) }
    );
    return {
      status: response.data?.status || "success",
      message: response.data?.message || "Control visual actualizado",
      currentStatus: formatCurrentStatus(response.data.current_status),
    };
  } catch (error) {
    handleAxiosError(error, "Error cambiando control visual");
  }
}

export async function setCollectorGate(open: boolean): Promise<{
  status: string;
  message: string;
  currentStatus: CurrentStatus;
}> {
  try {
    const response = await backendClient.post<SafetyActionResponse>(
      "/collector/gate",
      { open: Boolean(open) }
    );
    return {
      status: response.data?.status || "success",
      message: response.data?.message || (open ? "Compuerta abierta" : "Compuerta cerrada"),
      currentStatus: formatCurrentStatus(response.data.current_status),
    };
  } catch (error) {
    handleAxiosError(error, "Error accionando compuerta de recolección");
  }
}

export async function triggerCollectorAction(openDurationS = 2.5): Promise<{
  status: string;
  message: string;
  currentStatus: CurrentStatus;
}> {
  try {
    const response = await backendClient.post<SafetyActionResponse>(
      "/collector/collect",
      { open_duration_s: Number(openDurationS) || 2.5 }
    );
    return {
      status: response.data?.status || "success",
      message: response.data?.message || "Recolección iniciada",
      currentStatus: formatCurrentStatus(response.data.current_status),
    };
  } catch (error) {
    handleAxiosError(error, "Error iniciando acción de recolección");
  }
}

export function formatCurrentStatus(
  rawCurrentStatus: RawCurrentStatus
): CurrentStatus {
  const rawProp = rawCurrentStatus.propulsion;
  const rawVis = rawCurrentStatus.vision;
  const rawCol = rawCurrentStatus.collector;
  return {
    movementMode: rawCurrentStatus.movement_mode ?? MovementMode.CONTROL,
    running: Boolean(rawCurrentStatus.running),
    bombIsOn: rawCurrentStatus.bombIsOn ?? false,
    movementSpeed: rawCurrentStatus.movement_speed ?? 0,
    currentAction: rawCurrentStatus.current_action,
    targetCoords: {
      latitude: rawCurrentStatus.target_coords?.latitude ?? 0,
      longitude: rawCurrentStatus.target_coords?.longitude ?? 0,
    },
    targetOrientation: rawCurrentStatus.target_orientation ?? 0,
    ...(rawProp
      ? {
          propulsion: {
            pulseLeftUs: Number(rawProp.pulse_left_us ?? 1500),
            pulseRightUs: Number(rawProp.pulse_right_us ?? 1500),
            armed: Boolean(rawProp.armed),
            estop: Boolean(rawProp.estop),
            useSim: Boolean(rawProp.use_sim),
            watchdogTriggered: Boolean(rawProp.watchdog_triggered),
            backend: String(rawProp.backend ?? "unknown"),
          },
        }
      : {}),
    ...(rawVis
      ? {
          vision: {
            overlayEnabled: Boolean(rawVis.overlay_enabled),
            hasDebugImage: Boolean(rawVis.has_debug_image),
            backend: String(rawVis.backend ?? "none"),
            inferenceMs: Number(rawVis.inference_ms ?? 0),
            detections: Array.isArray(rawVis.detections) ? rawVis.detections : [],
          },
        }
      : {}),
    ...(rawCol
      ? {
          collector: {
            state: String(rawCol.state ?? "CLOSED"),
            gateOpen: Boolean(rawCol.gate_open),
            active: Boolean(rawCol.active),
            useSim: Boolean(rawCol.use_sim),
            captureConfirmed: Boolean(rawCol.capture_confirmed),
            totalCollected: Number(rawCol.total_collected ?? 0),
          },
        }
      : {}),
    ...(rawCurrentStatus.has_camera !== undefined
      ? { hasCamera: Boolean(rawCurrentStatus.has_camera) }
      : {}),
    ...(rawCurrentStatus.has_gps !== undefined
      ? { hasGps: Boolean(rawCurrentStatus.has_gps) }
      : {}),
    ...(rawCurrentStatus.has_imu !== undefined
      ? { hasImu: Boolean(rawCurrentStatus.has_imu) }
      : {}),
    ...(rawCurrentStatus.has_lidar !== undefined
      ? { hasLidar: Boolean(rawCurrentStatus.has_lidar) }
      : {}),
  };
}

export interface SafetyActionResponse {
  status: string;
  message?: string;
  current_status: RawCurrentStatus;
}

export interface MovementResponse {
  status: string;
  action?: MoveCommand;
  command?: string;
  current_status: RawCurrentStatus;
}

export interface SensorsResponse {
  status: string;
  data: number[];
}

export interface ChangeTargetResponse {
  status: string;
  target_coords: { latitude: number; longitude: number };
  current_status: RawCurrentStatus;
}

export interface CurrentStatusResponse {
  status: string;
  current_status: RawCurrentStatus;
}

export interface SpeedResponse {
  movement_speed: number;
  status: string;
  current_status: RawCurrentStatus;
}

export interface ChangeModeResponse {
  status: string;
  mode: MovementMode;
  current_status: RawCurrentStatus;
}

export interface ChangeWaterBombModeResponse {
  status: string;
  mode: WaterBombMode;
}

export interface TrajectoryLogResponse extends TrajectoryLogData {
  status: string;
}
