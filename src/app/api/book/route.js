import { requireAuth, USER_ROLES } from "@/lib/auth";
import corsHeaders from "@/lib/cors";
import { COLLECTIONS, getDb } from "@/lib/mongodb";
import { NextResponse } from "next/server";

function mapBook(book) {
  return {
    id: book._id.toString(),
    title: book.title,
    author: book.author,
    quantity: book.quantity,
    location: book.location,
    status: book.status,
    createdAt: book.createdAt,
    updatedAt: book.updatedAt,
    deletedAt: book.deletedAt || null,
  };
}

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
    const { searchParams } = new URL(req.url);
    const title = searchParams.get("title")?.trim() || "";
    const author = searchParams.get("author")?.trim() || "";
    const includeDeleted = searchParams.get("includeDeleted") === "true";
    const isAdmin = auth.user.role === USER_ROLES.ADMIN;

    const query = {};
    if (!isAdmin || !includeDeleted) {
      query.status = { $ne: "DELETED" };
    }
    if (title) {
      query.title = { $regex: title, $options: "i" };
    }
    if (author) {
      query.author = { $regex: author, $options: "i" };
    }

    const books = await db.collection(COLLECTIONS.BOOKS).find(query).sort({ createdAt: -1 }).toArray();

    return NextResponse.json(
      {
        books: books.map(mapBook),
      },
      {
        status: 200,
        headers: corsHeaders,
      }
    );
  } catch {
    return NextResponse.json(
      { message: "Internal server error" },
      {
        status: 500,
        headers: corsHeaders,
      }
    );
  }
}

export async function POST(req) {
  const auth = await requireAuth(req, [USER_ROLES.ADMIN]);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const payload = await req.json();
    const title = payload.title?.trim();
    const author = payload.author?.trim();
    const location = payload.location?.trim();
    const quantity = Number(payload.quantity);

    if (!title || !author || !location || Number.isNaN(quantity) || quantity < 0) {
      return NextResponse.json(
        { message: "Invalid book payload" },
        {
          status: 400,
          headers: corsHeaders,
        }
      );
    }

    const db = await getDb();
    const now = new Date();
    const insertResult = await db.collection(COLLECTIONS.BOOKS).insertOne({
      title,
      author,
      quantity,
      location,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    });

    const createdBook = await db.collection(COLLECTIONS.BOOKS).findOne({ _id: insertResult.insertedId });
    return NextResponse.json(
      {
        book: mapBook(createdBook),
      },
      {
        status: 201,
        headers: corsHeaders,
      }
    );
  } catch {
    return NextResponse.json(
      { message: "Internal server error" },
      {
        status: 500,
        headers: corsHeaders,
      }
    );
  }
}
