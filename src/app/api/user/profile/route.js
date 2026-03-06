// REFERENCE: This file is provided as a user registration example.
// Students must implement authentication and role-based logic as required in the exam.
import { requireAuth, unauthorizedResponse } from "@/lib/auth";
import corsHeaders from "@/lib/cors";
import { COLLECTIONS, getDb } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

export async function OPTIONS() {
  return new Response(null, {
    status: 200,
    headers: corsHeaders,
  });
}

export async function GET(req) {
  const auth = await requireAuth(req);
  if (!auth.ok) {
    return auth.response;
  }
  try {
    const db = await getDb();
    const id = auth.user.id;
    let profile = null;

    if (ObjectId.isValid(id)) {
      profile = await db.collection(COLLECTIONS.USERS).findOne({ _id: new ObjectId(id) });
    }

    if (!profile) {
      profile = await db.collection(COLLECTIONS.USERS).findOne({ email: auth.user.email });
    }

    if (!profile || profile.status !== "ACTIVE") {
      return unauthorizedResponse("User not found or inactive");
    }

    return NextResponse.json({
      id: profile._id.toString(),
      username: profile.username,
      email: profile.email,
      firstname: profile.firstname || "",
      lastname: profile.lastname || "",
      role: profile.role,
      status: profile.status,
    }, {
      headers: corsHeaders
    });
  }
  catch {
    return NextResponse.json({
      message: "Internal server error",
    }, {
      status: 500,
      headers: corsHeaders
    });
  }
}
