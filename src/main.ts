import { Request, Response } from "express";
import { Socket } from "socket.io";
import {
  changeMode,
  changeSpeed,
  changeTarget,
  changeWaterBombMode,
  getCurrentStatus,
  getSensorData,
  getTrajectoryLog,
  isValidMoveCommand,
  moveRobot,
  RobotApiError,
  stopRobotSafely,
  VALID_MOVE_COMMANDS,
} from "./backend-client";
import { initServer } from "./bootstrap/server";
import { ROBOT_API_URL } from "./constants";
import { isValidJson } from "./helpers";
import {
  LocationData,
  RawLocationData,
  Coords,
  CurrentStatus,
  DEFAULT_ENABLED_MODULES,
  DEFAULT_MOTOR_TELEMETRY,
  EnabledModules,
  formatMotorTelemetry,
  MotorTelemetry,
  MovementMode,
  normalizeEnabledModules,
  RawMotorTelemetry,
  WaterBombMode,
} from "./types";

const {
  gpsSocket,
  cameraSocket,
  motorsSocket,
  app,
  io,
} = initServer();

console.log("Server is running");

let lastBotVideoFrame: string = "";
let lastSensorData: number[] = [];
let bombMode: WaterBombMode;
let hasGpsData = false;
let lastMotorTelemetry: MotorTelemetry = { ...DEFAULT_MOTOR_TELEMETRY };

let lastBotLocationData: LocationData = {
  coors: {
    latitude: 0,
    longitude: 0,
  },
  orientation: 0,
  speed: 0, // Esta es la velocidad "real" recibida desde el GPS
};

let lastBotCurrentStatus: CurrentStatus = {
  movementMode: MovementMode.CONTROL,
  running: false,
  movementSpeed: 0, // Esta es la velocidad "teorica" establecida para el bot
  bombIsOn: false,
  // Map Mode
  targetCoords: { latitude: 0, longitude: 0 },
  targetOrientation: 0,
};

const clientsPool = new Set<Socket>();
const clientModules = new Map<Socket, EnabledModules>();

function getClientModules(socket: Socket): EnabledModules {
  return clientModules.get(socket) ?? DEFAULT_ENABLED_MODULES;
}

function getActiveModulesSummary(): Record<keyof EnabledModules, number> {
  const summary: Record<keyof EnabledModules, number> = {
    motors: 0,
    gps: 0,
    camera: 0,
    arduino: 0,
    waterbomb: 0,
  };

  clientsPool.forEach((socket) => {
    const mods = getClientModules(socket);
    if (mods.motors) summary.motors += 1;
    if (mods.gps) summary.gps += 1;
    if (mods.camera) summary.camera += 1;
    if (mods.arduino) summary.arduino += 1;
    if (mods.waterbomb) summary.waterbomb += 1;
  });

  return summary;
}

function anyClientUsesMotors(): boolean {
  for (const socket of clientsPool) {
    if (getClientModules(socket).motors) {
      return true;
    }
  }
  return false;
}

// Waypoints Mode
const waypointsCoors: Coords[] = [];

function emitRobotError(socket: Socket, event: string, error: unknown): void {
  const err =
    error instanceof RobotApiError
      ? { code: error.code, statusCode: error.statusCode, message: error.message }
      : {
          code: "INTERNAL_ERROR",
          statusCode: 500,
          message: error instanceof Error ? error.message : String(error),
        };

  console.error(`[Socket:${event}] ${err.message}`);
  socket.emit("robot-error", { event, ...err });
}

function broadcastCurrentStatus(status: CurrentStatus): void {
  lastBotCurrentStatus = status;
  clientsPool.forEach((socket) => {
    const mods = getClientModules(socket);
    if (mods.motors || mods.waterbomb || mods.gps) {
      socket.emit("receive-current-status", lastBotCurrentStatus);
    }
  });
}

// ==========================================
// Endpoints HTTP REST (control de motores)
// ==========================================

app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    robotApiUrl: ROBOT_API_URL,
    connectedClients: clientsPool.size,
    activeModulesByClients: getActiveModulesSummary(),
    gpsConnected: gpsSocket.isConnected(),
    cameraConnected: cameraSocket.isConnected(),
    motorsConnected: motorsSocket.isConnected(),
    motorTelemetry: lastMotorTelemetry,
    currentLocation: hasGpsData ? lastBotLocationData : null,
    currentStatus: lastBotCurrentStatus,
  });
});

app.get("/trajectory-log", async (_req: Request, res: Response) => {
  try {
    const trajectory = await getTrajectoryLog();
    res.status(200).json({
      status: "success",
      ...trajectory,
    });
  } catch (error) {
    if (error instanceof RobotApiError) {
      res.status(error.statusCode).json({
        status: "error",
        code: error.code,
        message: error.message,
      });
      return;
    }

    res.status(500).json({
      status: "error",
      code: "INTERNAL_ERROR",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

app.get("/trajectory-log/download", async (_req: Request, res: Response) => {
  try {
    const trajectory = await getTrajectoryLog();
    if (!trajectory.exists) {
      res.status(404).json({
        status: "error",
        code: "TRAJECTORY_NOT_FOUND",
        message: `No se encontró el archivo ${trajectory.filename} en el robot`,
      });
      return;
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${trajectory.filename}"`
    );
    res.status(200).send(trajectory.csv);
  } catch (error) {
    if (error instanceof RobotApiError) {
      res.status(error.statusCode).json({
        status: "error",
        code: error.code,
        message: error.message,
      });
      return;
    }

    res.status(500).json({
      status: "error",
      code: "INTERNAL_ERROR",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

app.post("/control-robot", async (req: Request, res: Response) => {
  const action = req.body?.action;

  if (!isValidMoveCommand(action)) {
    res.status(400).json({
      status: "error",
      code: "INVALID_ACTION",
      message: `Acción inválida. Valores permitidos: ${VALID_MOVE_COMMANDS.join(", ")}`,
    });
    return;
  }

  try {
    const currentStatus = await moveRobot(action);
    broadcastCurrentStatus(currentStatus);

    res.status(200).json({
      status: "success",
      action,
      current_status: {
        movement_mode: currentStatus.movementMode,
        running: currentStatus.running,
        movement_speed: currentStatus.movementSpeed,
      },
    });
  } catch (error) {
    if (error instanceof RobotApiError) {
      res.status(error.statusCode).json({
        status: "error",
        code: error.code,
        message: error.message,
      });
      return;
    }

    res.status(500).json({
      status: "error",
      code: "INTERNAL_ERROR",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

// ==========================================
// Streaming de GPS (Robot -> Node -> Frontend)
// ==========================================

gpsSocket.onMessage((rawData) => {
  const txtJson = rawData.toString();
  if (!isValidJson(txtJson)) {
    console.error("Invalid JSON data on GPS socket");
    return;
  }

  const data = JSON.parse(txtJson) as Partial<RawLocationData>;
  const rawCoords = data?.coordinates?.coordinates;
  if (!Array.isArray(rawCoords) || rawCoords.length < 2) {
    console.warn("Payload GPS sin coordenadas válidas:", txtJson);
    return;
  }

  const longitude = Number(rawCoords[0]);
  const latitude = Number(rawCoords[1]);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    console.warn("Coordenadas GPS fuera de rango:", rawCoords);
    return;
  }

  const orientation = Number.isFinite(Number(data.orientation))
    ? Number(data.orientation)
    : lastBotLocationData.orientation;
  const speed = Number.isFinite(Number(data.speed))
    ? Number(data.speed)
    : lastBotLocationData.speed;

  const coords: Coords = {
    latitude,
    longitude,
  };

  lastBotLocationData = {
    coors: coords,
    orientation,
    speed,
  };
  hasGpsData = true;

  clientsPool.forEach((socket) => {
    if (getClientModules(socket).gps) {
      socket.emit("receive-gps-update", coords);
      socket.emit("receive-gps-speed", speed);
      socket.emit("receive-gps-orientation", orientation);
    }
  });
});

// ==========================================
// Streaming de cámara
// ==========================================

cameraSocket.onMessage((rawData) => {
  const base64Image = rawData.toString();
  lastBotVideoFrame = base64Image;

  clientsPool.forEach((socket) => {
    if (getClientModules(socket).camera) {
      socket.emit("receive-video-stream", base64Image);
    }
  });
});

// ==========================================
// Telemetría de motores (rampa suave)
// ==========================================

motorsSocket.onMessage((rawData) => {
  const txtJson = rawData.toString();
  if (!isValidJson(txtJson)) {
    return;
  }

  const parsed = JSON.parse(txtJson) as Partial<RawMotorTelemetry>;
  lastMotorTelemetry = formatMotorTelemetry(parsed, lastMotorTelemetry);

  clientsPool.forEach((socket) => {
    if (getClientModules(socket).motors) {
      socket.emit("receive-motor-telemetry", lastMotorTelemetry);
    }
  });
});

// ==========================================
// Conexiones Socket.IO (Frontend)
// ==========================================

io.on("connection", (socket) => {
  console.log(`Cliente conectado (${socket.id})`);
  clientsPool.add(socket);
  clientModules.set(socket, { ...DEFAULT_ENABLED_MODULES });

  // Enviar última ubicación GPS conocida inmediatamente si ya existe
  if (hasGpsData && getClientModules(socket).gps) {
    socket.emit("receive-gps-update", lastBotLocationData.coors);
    socket.emit("receive-gps-speed", lastBotLocationData.speed);
    socket.emit("receive-gps-orientation", lastBotLocationData.orientation);
  }

  if (getClientModules(socket).motors) {
    socket.emit("receive-motor-telemetry", lastMotorTelemetry);
  }

  // Enviar estado conocido inmediatamente y refrescar desde el robot si responde
  socket.emit("receive-current-status", lastBotCurrentStatus);
  getCurrentStatus()
    .then((status) => {
      lastBotCurrentStatus = status;
      const mods = getClientModules(socket);
      if (mods.motors || mods.waterbomb || mods.gps) {
        socket.emit("receive-current-status", lastBotCurrentStatus);
      }
    })
    .catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(
        `No se pudo obtener /current-status inicial (${message}); usando estado en memoria.`
      );
    });

  // Actualizar módulos activos para este cliente
  socket.on("set-active-modules", (rawModules: unknown) => {
    const previous = getClientModules(socket);
    const updated = normalizeEnabledModules(rawModules, previous);
    clientModules.set(socket, updated);
    console.log(
      `Módulos activos (${socket.id}): ${JSON.stringify(updated)}`
    );

    if (updated.gps && !previous.gps && hasGpsData) {
      socket.emit("receive-gps-update", lastBotLocationData.coors);
      socket.emit("receive-gps-speed", lastBotLocationData.speed);
      socket.emit("receive-gps-orientation", lastBotLocationData.orientation);
    }
    if (updated.motors && !previous.motors) {
      socket.emit("receive-motor-telemetry", lastMotorTelemetry);
    }
  });

  // Control continuo de motores: forward | backward | turn_left | turn_right | stop
  socket.on("move", async (command: unknown) => {
    if (!getClientModules(socket).motors) {
      console.log(`Evento "move" ignorado (${socket.id}): módulo motors desactivado.`);
      return;
    }

    if (!isValidMoveCommand(command)) {
      emitRobotError(
        socket,
        "move",
        new RobotApiError(
          `Acción inválida "${String(command)}". Valores permitidos: ${VALID_MOVE_COMMANDS.join(", ")}`,
          400,
          "INVALID_ACTION"
        )
      );
      return;
    }

    console.log(`Dirección recibida (${socket.id}): ${command}`);
    try {
      const updatedStatus = await moveRobot(command);
      broadcastCurrentStatus(updatedStatus);
    } catch (error) {
      emitRobotError(socket, "move", error);
    }
  });

  // Alias explícito para parada de emergencia o al soltar el control
  socket.on("stop", async () => {
    if (!getClientModules(socket).motors) {
      console.log(`Evento "stop" ignorado (${socket.id}): módulo motors desactivado.`);
      return;
    }

    console.log(`Parada recibida (${socket.id})`);
    try {
      const updatedStatus = await moveRobot("stop");
      broadcastCurrentStatus(updatedStatus);
    } catch (error) {
      emitRobotError(socket, "stop", error);
    }
  });

  socket.on("sensors", async () => {
    if (!getClientModules(socket).arduino) {
      console.log(`Evento "sensors" ignorado (${socket.id}): módulo arduino desactivado.`);
      return;
    }

    try {
      lastSensorData = await getSensorData();
      console.log("lastSensorData ", lastSensorData);
      socket.emit("receive-current-sensors", lastSensorData);
    } catch (error) {
      emitRobotError(socket, "sensors", error);
    }
  });

  // Esto cambia la velocidad teorica si llegase a implementarse en el frontend y el python
  socket.on("speed", async (speed: number) => {
    if (!getClientModules(socket).motors) {
      console.log(`Evento "speed" ignorado (${socket.id}): módulo motors desactivado.`);
      return;
    }

    console.log(`Velocidad recibida: ${speed}`);
    try {
      const updatedStatus = await changeSpeed(speed);
      broadcastCurrentStatus(updatedStatus);
    } catch (error) {
      emitRobotError(socket, "speed", error);
    }
  });

  // Cambiar el modo
  socket.on("change-mode", async (mode: MovementMode) => {
    if (!getClientModules(socket).motors) {
      console.log(`Evento "change-mode" ignorado (${socket.id}): módulo motors desactivado.`);
      return;
    }

    console.log(`Modo recibido: ${mode}`);
    try {
      const updatedStatus = await changeMode(mode);
      broadcastCurrentStatus(updatedStatus);
    } catch (error) {
      emitRobotError(socket, "change-mode", error);
    }
  });

  // Cambiar el modo de la bomba
  socket.on("change-water-bomb-mode", async (mode: WaterBombMode) => {
    if (!getClientModules(socket).waterbomb) {
      console.log(
        `Evento "change-water-bomb-mode" ignorado (${socket.id}): módulo waterbomb desactivado.`
      );
      return;
    }

    console.log(`Modo de bomba recibido: ${mode}`);
    try {
      const response = await changeWaterBombMode(mode);
      bombMode = response.mode;
      socket.emit("receive-water-bomb-status", bombMode);
    } catch (error) {
      emitRobotError(socket, "change-water-bomb-mode", error);
    }
  });

  // Cambiar el target
  socket.on(
    "change-target",
    async (_targetCoords: { position: { lat: number; lng: number } }) => {
      if (!getClientModules(socket).gps) {
        console.log(
          `Evento "change-target" ignorado (${socket.id}): módulo gps desactivado.`
        );
        return;
      }

      console.log(`Target recibido: ${JSON.stringify(_targetCoords)}`);
      const targetCoords = {
        latitude: _targetCoords.position.lat,
        longitude: _targetCoords.position.lng,
      };

      try {
        if (lastBotCurrentStatus.movementMode === MovementMode.MAP) {
          console.log(`Target recibido: ${JSON.stringify(targetCoords)}`);
          const updatedStatus = await changeTarget(targetCoords);
          broadcastCurrentStatus(updatedStatus);
        } else if (lastBotCurrentStatus.movementMode === MovementMode.PATH) {
          console.log(`Target recibido: ${JSON.stringify(targetCoords)}`);
          const updatedStatus = await changeTarget(targetCoords);
          waypointsCoors.push(targetCoords);
          broadcastCurrentStatus(updatedStatus);
        }
      } catch (error) {
        emitRobotError(socket, "change-target", error);
      }
    }
  );

  // Obtener el archivo trayectoria.csv + resumen estadístico desde el robot
  socket.on("get-trajectory-log", async () => {
    try {
      const trajectory = await getTrajectoryLog();
      socket.emit("receive-trajectory-log", trajectory);
    } catch (error) {
      emitRobotError(socket, "get-trajectory-log", error);
    }
  });

  // Parada de seguridad al perder la conexión del cliente (solo si tenía motores activos)
  socket.on("disconnect", async (reason) => {
    console.log(`Cliente desconectado (${socket.id}): ${reason}`);
    const hadMotorsEnabled = getClientModules(socket).motors;
    clientsPool.delete(socket);
    clientModules.delete(socket);

    if (!hadMotorsEnabled) {
      return;
    }

    const stoppedStatus = await stopRobotSafely(
      `cliente desconectado (${socket.id}: ${reason})`
    );
    if (stoppedStatus) {
      broadcastCurrentStatus(stoppedStatus);
    }
  });
});

// Parada de seguridad si se detiene el servidor Node
async function handleServerShutdown(signal: string): Promise<void> {
  console.log(`Señal ${signal} recibida. Cerrando conexiones...`);
  const shouldStopMotors = anyClientUsesMotors() || lastBotCurrentStatus.running;
  gpsSocket.close();
  cameraSocket.close();
  motorsSocket.close();
  if (shouldStopMotors) {
    await stopRobotSafely(`apagado del servidor (${signal})`);
  }
  process.exit(0);
}

process.on("SIGINT", () => {
  void handleServerShutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void handleServerShutdown("SIGTERM");
});
