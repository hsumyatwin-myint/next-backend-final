// REFERENCE: This file is provided as a user login example.
// Students must implement authentication and role-based logic as required in the exam.
import { JWT_SECRET } from "@/lib/auth";
import corsHeaders from "@/lib/cors";
import { ensureIndexes } from "@/lib/ensureIndexes";
import { COLLECTIONS, getDb } from "@/lib/mongodb";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { NextResponse } from "next/server";

export async function OPTIONS() {
  return new Response(null, {
    status: 200,
    headers: corsHeaders,
  });
}

export async function POST(req) {
  let email;
  let password;

  try {
    const data = await req.json();
    email = data?.email;
    password = data?.password;
  } catch {
    return NextResponse.json(
      {
        message: "Invalid JSON payload",
      },
      {
        status: 400,
        headers: corsHeaders,
      }
    );
  }

  if (!email || !password) {
    return NextResponse.json({
      message: "Missing email or password"
    }, {
      status: 400,
      headers: corsHeaders
    });
  }

  try {
    await ensureIndexes();

    const db = await getDb();
    const user = await db.collection(COLLECTIONS.USERS).findOne({ email });
    if (!user) {
      return NextResponse.json({
        message: "Invalid email or password"
      }, {
        status: 401,
        headers: corsHeaders
      });
    }
    if (user.status !== "ACTIVE") {
      return NextResponse.json({
        message: "User account is not active",
      }, {
        status: 401,
        headers: corsHeaders,
      });
    }
    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
      return NextResponse.json({
        message: "Invalid email or password"
      }, {
        status: 401,
        headers: corsHeaders
      });
    }
    // Generate JWT
    const token = jwt.sign({
      id: user._id.toString(),
      email: user.email,
      username: user.username,
      role: user.role,
    }, JWT_SECRET, { expiresIn: "7d" });

    // Set JWT as HTTP-only cookie
    const response = NextResponse.json({
      message: "Login successful",
      user: {
        id: user._id.toString(),
        email: user.email,
        username: user.username,
        firstname: user.firstname || "",
        lastname: user.lastname || "",
        role: user.role,
      },
      token,
    }, {
      status: 200,
      headers: corsHeaders
    });
    response.cookies.set("token", token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 days
      secure: process.env.NODE_ENV === "production"
    });
    return response;
  } catch (exception) {
    return NextResponse.json({
      message: "Internal server error",
      ...(process.env.NODE_ENV !== "production"
        ? { detail: exception?.message || String(exception) }
        : {}),
    }, {
      status: 500,
      headers: corsHeaders
    });
  }
}
