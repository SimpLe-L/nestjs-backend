import { Inject } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
} from "@nestjs/websockets";
import { and, eq } from "drizzle-orm";
import type { Server, Socket } from "socket.io";
import { DATABASE, type Database } from "../database/database.module.js";
import { backgroundTasks } from "../database/schema.js";
import { RealtimeEventsService } from "./realtime-events.service.js";

interface SocketUser {
  sub: string;
  organizationId: string;
}

@WebSocketGateway({ namespace: "/realtime", cors: { origin: false } })
export class TasksGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() private server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly realtime: RealtimeEventsService,
    @Inject(DATABASE) private readonly database: Database,
  ) {
    this.realtime.events$.subscribe((event) => {
      this.server
        ?.to(`org:${event.organizationId}`)
        .to(`background-task:${event.aggregateId}`)
        .emit(event.topic, event);
    });
  }

  handleConnection(socket: Socket): void {
    try {
      const user = this.jwt.verify<SocketUser>(this.readToken(socket));
      socket.data.user = user;
      void socket.join(`org:${user.organizationId}`);
    } catch {
      socket.disconnect(true);
    }
  }

  handleDisconnect(): void {
    // Socket.IO releases rooms automatically.
  }

  @SubscribeMessage("background-task.subscribe")
  async subscribeTask(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: { taskId?: string },
  ): Promise<{ room: string }> {
    const user = socket.data.user as SocketUser | undefined;
    if (!user || !body?.taskId) throw new Error("taskId is required");
    const [task] = await this.database
      .select({ id: backgroundTasks.id })
      .from(backgroundTasks)
      .where(
        and(
          eq(backgroundTasks.id, body.taskId),
          eq(backgroundTasks.organizationId, user.organizationId),
        ),
      );
    if (!task) throw new Error("Background task not found");
    const room = `background-task:${body.taskId}`;
    await socket.join(room);
    return { room };
  }

  private readToken(socket: Socket): string {
    const authToken = socket.handshake.auth?.token;
    if (typeof authToken === "string")
      return authToken.replace(/^Bearer\s+/i, "");
    const header = socket.handshake.headers.authorization;
    if (typeof header === "string") return header.replace(/^Bearer\s+/i, "");
    throw new Error("Missing WebSocket token");
  }
}
