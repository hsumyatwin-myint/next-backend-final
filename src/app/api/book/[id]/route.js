import { requireAuth, USER_ROLES } from "@/lib/auth";
import corsHeaders from "@/lib/cors";
import { COLLECTIONS, getDb } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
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

function readBookFilter(params) {
  const id = `${params?.id || ""}`.trim();
  if (!id) {
    return null;
  }

  if (ObjectId.isValid(id)) {
    return {
      $or: [{ _id: new ObjectId(id) }, { _id: id }],
    };
  }

  return { _id: id };
}

export async function OPTIONS() {
  return new Response(null, {
    status: 200,
    headers: corsHeaders,
  });
}

export async function GET(req, { params }) {
  const auth = await requireAuth(req);
  if (!auth.ok) {
    return auth.response;
  }

  const bookFilter = readBookFilter(params);
  if (!bookFilter) {
    return NextResponse.json(
      { message: "Invalid book id" },
      {
        status: 400,
        headers: corsHeaders,
      }
    );
  }

  try {
    const db = await getDb();
    const book = await db.collection(COLLECTIONS.BOOKS).findOne(bookFilter);

    if (!book || (book.status === "DELETED" && auth.user.role !== USER_ROLES.ADMIN)) {
      return NextResponse.json(
        { message: "Book not found" },
        {
          status: 404,
          headers: corsHeaders,
        }
      );
    }

    return NextResponse.json(
      { book: mapBook(book) },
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

export async function PATCH(req, { params }) {
  const auth = await requireAuth(req, [USER_ROLES.ADMIN]);
  if (!auth.ok) {
    return auth.response;
  }

  const bookFilter = readBookFilter(params);
  if (!bookFilter) {
    return NextResponse.json(
      { message: "Invalid book id" },
      {
        status: 400,
        headers: corsHeaders,
      }
    );
  }

  try {
    const payload = await req.json();
    const updatePayload = {};

    if (typeof payload.title === "string") {
      updatePayload.title = payload.title.trim();
    }
    if (typeof payload.author === "string") {
      updatePayload.author = payload.author.trim();
    }
    if (typeof payload.location === "string") {
      updatePayload.location = payload.location.trim();
    }
    if (payload.quantity !== undefined) {
      const quantity = Number(payload.quantity);
      if (Number.isNaN(quantity) || quantity < 0) {
        return NextResponse.json(
          { message: "Invalid quantity" },
          {
            status: 400,
            headers: corsHeaders,
          }
        );
      }
      updatePayload.quantity = quantity;
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json(
        { message: "No valid fields provided for update" },
        {
          status: 400,
          headers: corsHeaders,
        }
      );
    }

    updatePayload.updatedAt = new Date();
    const db = await getDb();
    const result = await db
      .collection(COLLECTIONS.BOOKS)
      .findOneAndUpdate(
        bookFilter,
        {
          $set: updatePayload,
        },
        { returnDocument: "after" }
      );

    if (!result) {
      return NextResponse.json(
        { message: "Book not found" },
        {
          status: 404,
          headers: corsHeaders,
        }
      );
    }

    return NextResponse.json(
      { book: mapBook(result) },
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

export async function DELETE(req, { params }) {
  const auth = await requireAuth(req, [USER_ROLES.ADMIN]);
  if (!auth.ok) {
    return auth.response;
  }

  const bookFilter = readBookFilter(params);
  if (!bookFilter) {
    return NextResponse.json(
      { message: "Invalid book id" },
      {
        status: 400,
        headers: corsHeaders,
      }
    );
  }

  try {
    const db = await getDb();
    const result = await db
      .collection(COLLECTIONS.BOOKS)
      .findOneAndUpdate(
        bookFilter,
        {
          $set: {
            status: "DELETED",
            deletedAt: new Date(),
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" }
      );

    if (!result) {
      return NextResponse.json(
        { message: "Book not found" },
        {
          status: 404,
          headers: corsHeaders,
        }
      );
    }

    return NextResponse.json(
      {
        message: "Book deleted",
        book: mapBook(result),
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
