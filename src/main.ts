import { Request, Response } from "express";
import { Socket } from "socket.io";
import {
  changeMode,
  changeSpeed,
  changeTarget,
  changeWaterBombMode,
  getCurrentStatus,
  getSensorData,
  isValidMoveCommand,
  moveRobot,
  RobotApiError,
  stopRobotSafely,
  VALID_MOVE_COMMANDS,
} from "./backend-client";
import { initServer } from "./bootstrap/server";
import { ROBOT_API_URL } from "./constants";
import {
  LocationData,
  Coords,
  CurrentStatus,
  MovementMode,
  WaterBombMode,
} from "./types";

const {
  // gpsSocket,
  cameraSocket,
  app,
  io,
} = initServer();

console.log("Server is running");

let lastBotVideoFrame: string = "";
let lastSensorData: number[] = [];
let bombMode: WaterBombMode;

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
  io.emit("receive-current-status", lastBotCurrentStatus);
}

// ==========================================
// Endpoints HTTP REST (control de motores)
// ==========================================

app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    robotApiUrl: ROBOT_API_URL,
    connectedClients: clientsPool.size,
    currentStatus: lastBotCurrentStatus,
  });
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
// Streaming de cámara
// ==========================================

cameraSocket.onmessage = (event) => {
  const base64Image = event.data.toString();
  lastBotVideoFrame = base64Image;

  clientsPool.forEach((socket) => {
    socket.emit("receive-video-stream", base64Image);
  });
};

// ==========================================
// Conexiones Socket.IO (Frontend)
// ==========================================

io.on("connection", (socket) => {
  console.log(`Cliente conectado (${socket.id})`);
  clientsPool.add(socket);

  // Enviar estado conocido inmediatamente y refrescar desde el robot si responde
  socket.emit("receive-current-status", lastBotCurrentStatus);
  getCurrentStatus()
    .then((status) => {
      lastBotCurrentStatus = status;
      socket.emit("receive-current-status", lastBotCurrentStatus);
    })
    .catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(
        `No se pudo obtener /current-status inicial (${message}); usando estado en memoria.`
      );
    });

  // Control continuo de motores: forward | backward | turn_left | turn_right | stop
  socket.on("move", async (command: unknown) => {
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
    console.log(`Parada recibida (${socket.id})`);
    try {
      const updatedStatus = await moveRobot("stop");
      broadcastCurrentStatus(updatedStatus);
    } catch (error) {
      emitRobotError(socket, "stop", error);
    }
  });

  socket.on("sensors", async () => {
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
    console.log(`Modo de bomba recibido: ${mode}`);
    try {
      const response = await changeWaterBombMode(mode);
      bombMode = response.mode;
      socket.emit("receive-water-bomb-status", lastBotCurrentStatus);
    } catch (error) {
      emitRobotError(socket, "change-water-bomb-mode", error);
    }
  });

  // Cambiar el target
  socket.on(
    "change-target",
    async (_targetCoords: { position: { lat: number; lng: number } }) => {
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

  // Parada de seguridad al perder la conexión del cliente
  socket.on("disconnect", async (reason) => {
    console.log(`Cliente desconectado (${socket.id}): ${reason}`);
    clientsPool.delete(socket);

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
  console.log(`Señal ${signal} recibida. Deteniendo motores antes de salir...`);
  await stopRobotSafely(`apagado del servidor (${signal})`);
  process.exit(0);
}

process.on("SIGINT", () => {
  void handleServerShutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void handleServerShutdown("SIGTERM");
});
