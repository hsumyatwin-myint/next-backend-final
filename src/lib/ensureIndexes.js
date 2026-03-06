// REFERENCE: This file is provided as an example for creating indexes.
// Students must add a similar index for the Book collection as required in the exam.
import { USER_ROLES } from "@/lib/auth";
import { COLLECTIONS, getDb } from "@/lib/mongodb";
import bcrypt from "bcrypt";

async function safeCreateIndex(collection, keys, options = {}) {
  try {
    await collection.createIndex(keys, options);
  } catch (error) {
    const message = `${error?.message || ""}`;
    const ignorable =
      error?.code === 11000 ||
      error?.codeName === "IndexOptionsConflict" ||
      message.includes("already exists") ||
      message.includes("duplicate key");

    if (!ignorable) {
      throw error;
    }
  }
}

export async function ensureIndexes() {
  const db = await getDb();
  const userCollection = db.collection(COLLECTIONS.USERS);
  const bookCollection = db.collection(COLLECTIONS.BOOKS);
  const borrowCollection = db.collection(COLLECTIONS.BORROWS);

  await safeCreateIndex(userCollection, { username: 1 }, { sparse: true });
  await safeCreateIndex(userCollection, { email: 1 }, { unique: true });
  await safeCreateIndex(userCollection, { role: 1 });
  await safeCreateIndex(userCollection, { status: 1 });

  await safeCreateIndex(bookCollection, { title: 1 });
  await safeCreateIndex(bookCollection, { author: 1 });
  await safeCreateIndex(bookCollection, { status: 1 });

  await safeCreateIndex(borrowCollection, { userId: 1 });
  await safeCreateIndex(borrowCollection, { status: 1 });
  await safeCreateIndex(borrowCollection, { createdAt: -1 });

  const now = new Date();
  const adminPasswordHash = await bcrypt.hash("admin123", 10);
  const userPasswordHash = await bcrypt.hash("user123", 10);

  await userCollection.updateOne(
    { email: "admin@test.com" },
    {
      $set: {
        firstname: "Admin",
        lastname: "User",
        password: adminPasswordHash,
        role: USER_ROLES.ADMIN,
        status: "ACTIVE",
      },
      $setOnInsert: {
        username: "admin",
        email: "admin@test.com",
        createdAt: now,
      },
    },
    { upsert: true }
  );

  await userCollection.updateOne(
    { email: "user@test.com" },
    {
      $set: {
        firstname: "Normal",
        lastname: "User",
        password: userPasswordHash,
        role: USER_ROLES.USER,
        status: "ACTIVE",
      },
      $setOnInsert: {
        username: "user",
        email: "user@test.com",
        createdAt: now,
      },
    },
    { upsert: true }
  );

  return { ok: true };
}
