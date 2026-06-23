import { auth } from "../config/auth";
import { db } from "../db";
import { userProfiles } from "../db/schema";
import { user } from "../db/schema/auth";
import { eq } from "drizzle-orm";

async function fixAdmin() {
  const email = "admin@nids.local";
  const password = "AdminPassword123!";
  const name = "Admin Meranti";

  console.log(`Cleaning up old admin user (${email})...`);

  try {
    const existingUsers = await db.select().from(user).where(eq(user.email, email));
    
    if (existingUsers.length > 0) {
      const adminId = existingUsers[0].id;
      console.log(`Found existing user with ID: ${adminId}. Renaming old email to avoid conflict...`);
      
      // Just rename the email so the new one can take the slot
      await db.update(user).set({ email: `old_${Date.now()}@nids.local` }).where(eq(user.id, adminId));
      
      console.log("Renamed old admin.");
    }
      
      console.log("Cleanup complete.");

    console.log("Creating new admin user...");
    const newUser = await auth.api.signUpEmail({
      body: {
        email,
        password,
        name,
      }
    });

    console.log("User created successfully in auth system:", newUser.user.id);

    // Insert user profile with 'admin' role
    await db.insert(userProfiles).values({
      userId: newUser.user.id,
      role: "admin",
      department: "Security",
    });

    console.log("Admin profile created successfully!");
    console.log("--------------------------------------------------");
    console.log("Email:", email);
    console.log("Password:", password);
    console.log("--------------------------------------------------");
    process.exit(0);

  } catch (error: any) {
    console.error("Failed to fix admin user:", error);
    process.exit(1);
  }
}

fixAdmin();
