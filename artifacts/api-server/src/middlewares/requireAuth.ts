import { type Request, type Response, type NextFunction } from "express";
import { getAuth } from "@clerk/express";
import { clerkClient } from "@clerk/express";
import { db, usersTable, invitesTable } from "@workspace/db";
import { eq, count } from "drizzle-orm";
import { registrarAcesso } from "../lib/access-log";

export type AppUserRole = "gestor" | "executor" | "observador" | "gestor_obras" | "projetista_gestor";

export interface AppUser {
  id: number;
  clerkUserId: string;
  email: string;
  role: AppUserRole;
  createdAt: Date;
}

declare global {
  namespace Express {
    interface Request {
      appUser?: AppUser;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const auth = getAuth(req);
  if (!auth?.userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  let [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.clerkUserId, auth.userId));

  if (!user) {
    let email = "";
    try {
      const clerkUser = await clerkClient.users.getUser(auth.userId);
      email = clerkUser.emailAddresses[0]?.emailAddress ?? "";
    } catch {
      // non-critical, proceed with empty email
    }

    const [{ value: userCount }] = await db
      .select({ value: count() })
      .from(usersTable);

    let role: AppUserRole = userCount === 0 ? "gestor" : "observador";

    if (email) {
      const [pending] = await db
        .select()
        .from(invitesTable)
        .where(eq(invitesTable.email, email.toLowerCase()));
      if (pending) {
        role = pending.intendedRole as AppUserRole;
        await db.delete(invitesTable).where(eq(invitesTable.id, pending.id));
      }
    }

    [user] = await db
      .insert(usersTable)
      .values({ clerkUserId: auth.userId, email, role })
      .returning();
  }

  req.appUser = user as AppUser;

  // Registra a passagem desta sessão pelo sistema. É de propósito que venha
  // depois de o usuário estar resolvido e antes do next(): o log precisa do id
  // e não pode ser disparado solto, porque em serverless a instância congela
  // assim que a resposta sai. O próprio registrarAcesso cuida de não ir ao
  // banco em toda requisição.
  await registrarAcesso({
    userId: user.id,
    email: user.email,
    sessionId: auth.sessionId ?? "",
    userAgent: req.headers["user-agent"],
    // Ausente = aba de antes de 11/12/2026, que não manda este cabeçalho.
    // Essa ausência é informação: significa código antigo rodando.
    appVersion: typeof req.headers["x-app-version"] === "string" ? req.headers["x-app-version"] : undefined,
  });

  next();
}

export function requireGestor(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.appUser || req.appUser.role !== "gestor") {
    res.status(403).json({ error: "Proibido: papel de gestor necessário" });
    return;
  }
  next();
}

export function requireExecutorOrGestor(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const okRoles: AppUserRole[] = ["gestor", "executor", "gestor_obras", "projetista_gestor"];
  if (!req.appUser || !okRoles.includes(req.appUser.role)) {
    res.status(403).json({ error: "Proibido: papel operacional (gestor, gestor de obras ou executor) necessário" });
    return;
  }
  next();
}
