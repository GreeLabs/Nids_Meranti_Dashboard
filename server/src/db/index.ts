import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { env } from "../config/env";

// Supabase connection pooler
const client = postgres(env.DATABASE_URL, { prepare: false });
export const db = drizzle(client, { schema });
