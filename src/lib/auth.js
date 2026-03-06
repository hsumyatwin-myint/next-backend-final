import corsHeaders from "@/lib/cors";
import jwt from "jsonwebtoken";
import { NextResponse } from "next/server";

export const USER_ROLES = {
  ADMIN: "ADMIN",
  USER: "USER",
};

export const JWT_SECRET = process.env.JWT_SECRET || "mydefaulyjwtsecret";

export function unauthorizedResponse(message = "Unauthorized") {
  return NextResponse.json(
    { message },
    {
      status: 401,
      headers: corsHeaders,
    }
  );
}

export function forbiddenResponse(message = "Forbidden") {
  return NextResponse.json(
    { message },
    {
      status: 403,
      headers: corsHeaders,
    }
  );
}

function readBearerToken(req) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader) {
    return null;
  }

  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer") {
    return null;
  }

  return parts[1];
}

export function extractToken(req) {
  const bearerToken = readBearerToken(req);
  if (bearerToken) {
    return bearerToken;
  }

  const cookieToken = req.cookies.get("token")?.value;
  return cookieToken || null;
}

export function verifyJwtToken(token) {
  if (!token) {
    return null;
  }

  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

export function getAuthUser(req) {
  const token = extractToken(req);
  return verifyJwtToken(token);
}

export async function requireAuth(req, allowedRoles = []) {
  const user = getAuthUser(req);

  if (!user) {
    return {
      ok: false,
      response: unauthorizedResponse("Missing or invalid authentication token"),
    };
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return {
      ok: false,
      response: forbiddenResponse("You do not have permission for this action"),
    };
  }

  return { ok: true, user };
}
