import { requireAuth, USER_ROLES } from "@/lib/auth";
import corsHeaders from "@/lib/cors";
import { COLLECTIONS, getDb } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

const BORROW_STATUS = {
  INIT: "INIT",
  CLOSE_NO_AVAILABLE_BOOK: "CLOSE-NO-AVAILABLE-BOOK",
  ACCEPTED: "ACCEPTED",
  CANCEL_ADMIN: "CANCEL-ADMIN",
  CANCEL_USER: "CANCEL-USER",
};

const VALID_STATUS = new Set(Object.values(BORROW_STATUS));

function objectIdOrNull(id) {
  if (!id || !ObjectId.isValid(id)) {
    return null;
  }
  return new ObjectId(id);
}

function canTransition(current, next, actorRole) {
  if (actorRole === USER_ROLES.USER) {
    return (
      next === BORROW_STATUS.CANCEL_USER &&
      (current === BORROW_STATUS.INIT || current === BORROW_STATUS.ACCEPTED)
    );
  }

  if (actorRole === USER_ROLES.ADMIN) {
    if (current === BORROW_STATUS.INIT) {
      return (
        next === BORROW_STATUS.ACCEPTED ||
        next === BORROW_STATUS.CLOSE_NO_AVAILABLE_BOOK ||
        next === BORROW_STATUS.CANCEL_ADMIN
      );
    }

    if (current === BORROW_STATUS.ACCEPTED) {
      return next === BORROW_STATUS.CANCEL_ADMIN;
    }
  }

  return false;
}

function mapBorrowRequest(record) {
  return {
    id: record._id.toString(),
    userId: record.userId?.toString() || null,
    bookId: record.bookId?.toString() || null,
    status: record.status,
    targetDate: record.targetDate,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt || null,
    userEmail: record.user?.email || null,
    userRole: record.user?.role || null,
    bookTitle: record.book?.title || null,
    bookAuthor: record.book?.author || null,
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
    const requestedStatus = searchParams.get("status");

    const query = {};
    if (requestedStatus && VALID_STATUS.has(requestedStatus)) {
      query.status = requestedStatus;
    }

    if (auth.user.role !== USER_ROLES.ADMIN) {
      const userId = objectIdOrNull(auth.user.id);
      if (!userId) {
        return NextResponse.json(
          { message: "Invalid user id in token" },
          {
            status: 401,
            headers: corsHeaders,
          }
        );
      }
      query.userId = userId;
    }

    const requests = await db
      .collection(COLLECTIONS.BORROWS)
      .aggregate([
        { $match: query },
        { $sort: { createdAt: -1 } },
        {
          $lookup: {
            from: COLLECTIONS.USERS,
            localField: "userId",
            foreignField: "_id",
            as: "user",
          },
        },
        {
          $lookup: {
            from: COLLECTIONS.BOOKS,
            localField: "bookId",
            foreignField: "_id",
            as: "book",
          },
        },
        {
          $set: {
            user: { $arrayElemAt: ["$user", 0] },
            book: { $arrayElemAt: ["$book", 0] },
          },
        },
      ])
      .toArray();

    return NextResponse.json(
      {
        requests: requests.map(mapBorrowRequest),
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
  const auth = await requireAuth(req, [USER_ROLES.USER]);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const payload = await req.json();
    const bookId = objectIdOrNull(payload.bookId);
    const targetDate = payload.targetDate ? new Date(payload.targetDate) : null;
    const userId = objectIdOrNull(auth.user.id);

    if (!userId || !bookId || !targetDate || Number.isNaN(targetDate.getTime())) {
      return NextResponse.json(
        { message: "Invalid borrowing payload" },
        {
          status: 400,
          headers: corsHeaders,
        }
      );
    }

    const db = await getDb();
    const book = await db.collection(COLLECTIONS.BOOKS).findOne({
      _id: bookId,
      status: { $ne: "DELETED" },
    });
    if (!book) {
      return NextResponse.json(
        { message: "Book not found" },
        {
          status: 400,
          headers: corsHeaders,
        }
      );
    }

    const now = new Date();

    const insertResult = await db.collection(COLLECTIONS.BORROWS).insertOne({
      userId,
      bookId,
      createdAt: now,
      targetDate,
      status: BORROW_STATUS.INIT,
      updatedAt: now,
    });

    const created = await db.collection(COLLECTIONS.BORROWS).findOne({ _id: insertResult.insertedId });

    return NextResponse.json(
      {
        request: mapBorrowRequest(created),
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

export async function PATCH(req) {
  const auth = await requireAuth(req);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const payload = await req.json();
    const requestId = objectIdOrNull(payload.id);
    const nextStatus = payload.status;

    if (!requestId || !VALID_STATUS.has(nextStatus)) {
      return NextResponse.json(
        { message: "Invalid update payload" },
        {
          status: 400,
          headers: corsHeaders,
        }
      );
    }

    const db = await getDb();
    const requestDoc = await db.collection(COLLECTIONS.BORROWS).findOne({ _id: requestId });
    if (!requestDoc) {
      return NextResponse.json(
        { message: "Borrow request not found" },
        {
          status: 404,
          headers: corsHeaders,
        }
      );
    }

    const actorRole = auth.user.role;
    if (actorRole === USER_ROLES.USER) {
      if (requestDoc.userId.toString() !== auth.user.id) {
        return NextResponse.json(
          { message: "Forbidden" },
          {
            status: 403,
            headers: corsHeaders,
          }
        );
      }
    }

    if (!canTransition(requestDoc.status, nextStatus, actorRole)) {
      return NextResponse.json(
        { message: "Status transition is not allowed" },
        {
          status: 400,
          headers: corsHeaders,
        }
      );
    }

    if (nextStatus === BORROW_STATUS.ACCEPTED) {
      const bookUpdate = await db.collection(COLLECTIONS.BOOKS).findOneAndUpdate(
        {
          _id: requestDoc.bookId,
          status: { $ne: "DELETED" },
          quantity: { $gt: 0 },
        },
        {
          $inc: { quantity: -1 },
          $set: { updatedAt: new Date() },
        },
        { returnDocument: "after" }
      );

      if (!bookUpdate) {
        return NextResponse.json(
          { message: "No available book to accept this request" },
          {
            status: 400,
            headers: corsHeaders,
          }
        );
      }
    }

    if (
      requestDoc.status === BORROW_STATUS.ACCEPTED &&
      (nextStatus === BORROW_STATUS.CANCEL_ADMIN || nextStatus === BORROW_STATUS.CANCEL_USER)
    ) {
      await db.collection(COLLECTIONS.BOOKS).updateOne(
        { _id: requestDoc.bookId, status: { $ne: "DELETED" } },
        {
          $inc: { quantity: 1 },
          $set: { updatedAt: new Date() },
        }
      );
    }

    const updated = await db.collection(COLLECTIONS.BORROWS).findOneAndUpdate(
      { _id: requestId },
      {
        $set: {
          status: nextStatus,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" }
    );

    return NextResponse.json(
      {
        request: mapBorrowRequest(updated),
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
