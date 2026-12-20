"use strict";

/**
 * Additive PostgreSQL migration for LearnZy Keycloak Student/Teacher auth.
 * Preserves ALL existing tables, rows, roles, and Admin login records.
 *
 * Schema: tenanta (or TENANT_1_ID env var)
 * - Creates user_profile table (reusing existing enum_logindetail_role ENUM)
 * - Extends student table (NO global unique constraint on roll_number)
 * - Extends teacher table
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const schema = process.env.TENANT_1_ID || "tenanta";
    const transaction = await queryInterface.sequelize.transaction();

    try {
      // 1. Ensure existing role enum type exists (reused from logindetail)
      const [enumCheck] = await queryInterface.sequelize.query(
        `
        SELECT 1
        FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = :schema AND t.typname = 'enum_logindetail_role'
        `,
        { replacements: { schema }, transaction }
      );

      if (enumCheck.length === 0) {
        await queryInterface.sequelize.query(
          `CREATE TYPE "${schema}"."enum_logindetail_role" AS ENUM ('admin', 'principal', 'teacher', 'student', 'parent')`,
          { transaction }
        );
      }

      // 2. Create common user_profile table (for Keycloak-managed Students & Teachers)
      await queryInterface.sequelize.query(
        `
        CREATE TABLE IF NOT EXISTS "${schema}"."user_profile" (
          "id" SERIAL PRIMARY KEY,
          "keycloak_user_id" VARCHAR(64) UNIQUE,
          "unique_login_id" CHAR(6) NOT NULL UNIQUE,
          "first_name" VARCHAR(100) NOT NULL,
          "middle_name" VARCHAR(100),
          "last_name" VARCHAR(100) NOT NULL,
          "full_name" VARCHAR(300) NOT NULL,
          "phone_number" VARCHAR(20) NOT NULL,
          "email" VARCHAR(255),
          "role" "${schema}"."enum_logindetail_role" NOT NULL,
          "account_status" VARCHAR(20) NOT NULL DEFAULT 'active',
          "must_change_password" BOOLEAN NOT NULL DEFAULT true,
          "recovery_failed_attempts" INTEGER NOT NULL DEFAULT 0,
          "recovery_locked_until" TIMESTAMPTZ,
          "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT "chk_user_profile_unique_login_id_digits" CHECK ("unique_login_id" ~ '^[0-9]{6}$'),
          CONSTRAINT "chk_user_profile_account_status" CHECK ("account_status" IN ('active', 'inactive'))
        );
        `,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS "idx_user_profile_role_status" ON "${schema}"."user_profile" ("role", "account_status");`,
        { transaction }
      );

      // 3. Extend student table additively (no unique constraint on roll_number)
      await queryInterface.sequelize.query(
        `
        ALTER TABLE "${schema}"."student"
          ALTER COLUMN "adhaar" DROP NOT NULL,
          ADD COLUMN IF NOT EXISTS "user_id" INTEGER UNIQUE REFERENCES "${schema}"."user_profile"("id") ON DELETE SET NULL,
          ADD COLUMN IF NOT EXISTS "unique_login_id" CHAR(6) UNIQUE,
          ADD COLUMN IF NOT EXISTS "first_name" VARCHAR(100),
          ADD COLUMN IF NOT EXISTS "middle_name" VARCHAR(100),
          ADD COLUMN IF NOT EXISTS "last_name" VARCHAR(100),
          ADD COLUMN IF NOT EXISTS "roll_number" VARCHAR(50),
          ADD COLUMN IF NOT EXISTS "phone_number" VARCHAR(20),
          ADD COLUMN IF NOT EXISTS "aadhaar_encrypted" TEXT,
          ADD COLUMN IF NOT EXISTS "aadhaar_hmac" CHAR(64),
          ADD COLUMN IF NOT EXISTS "account_status" VARCHAR(20) NOT NULL DEFAULT 'active',
          ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW();
        `,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS "idx_student_aadhaar_hmac" ON "${schema}"."student" ("aadhaar_hmac");`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS "idx_student_roll_number" ON "${schema}"."student" ("roll_number");`,
        { transaction }
      );

      // 4. Extend teacher table additively
      await queryInterface.sequelize.query(
        `
        ALTER TABLE "${schema}"."teacher"
          ALTER COLUMN "adhaar" DROP NOT NULL,
          ADD COLUMN IF NOT EXISTS "user_id" INTEGER UNIQUE REFERENCES "${schema}"."user_profile"("id") ON DELETE SET NULL,
          ADD COLUMN IF NOT EXISTS "unique_login_id" CHAR(6) UNIQUE,
          ADD COLUMN IF NOT EXISTS "first_name" VARCHAR(100),
          ADD COLUMN IF NOT EXISTS "middle_name" VARCHAR(100),
          ADD COLUMN IF NOT EXISTS "last_name" VARCHAR(100),
          ADD COLUMN IF NOT EXISTS "email" VARCHAR(255),
          ADD COLUMN IF NOT EXISTS "phone_number" VARCHAR(20),
          ADD COLUMN IF NOT EXISTS "aadhaar_encrypted" TEXT,
          ADD COLUMN IF NOT EXISTS "aadhaar_hmac" CHAR(64),
          ADD COLUMN IF NOT EXISTS "account_status" VARCHAR(20) NOT NULL DEFAULT 'active',
          ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW();
        `,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `CREATE INDEX IF NOT EXISTS "idx_teacher_aadhaar_hmac" ON "${schema}"."teacher" ("aadhaar_hmac");`,
        { transaction }
      );

      // 5. Migration tracking table
      await queryInterface.sequelize.query(
        `
        CREATE TABLE IF NOT EXISTS "${schema}"."sequelize_migrations" (
          "name" VARCHAR(255) PRIMARY KEY,
          "applied_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        `,
        { transaction }
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const schema = process.env.TENANT_1_ID || "tenanta";
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.sequelize.query(
        `
        ALTER TABLE "${schema}"."teacher"
          DROP COLUMN IF EXISTS "user_id",
          DROP COLUMN IF EXISTS "unique_login_id",
          DROP COLUMN IF EXISTS "first_name",
          DROP COLUMN IF EXISTS "middle_name",
          DROP COLUMN IF EXISTS "last_name",
          DROP COLUMN IF EXISTS "email",
          DROP COLUMN IF EXISTS "phone_number",
          DROP COLUMN IF EXISTS "aadhaar_encrypted",
          DROP COLUMN IF EXISTS "aadhaar_hmac",
          DROP COLUMN IF EXISTS "account_status",
          DROP COLUMN IF EXISTS "created_at",
          DROP COLUMN IF EXISTS "updated_at";
        `,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `
        ALTER TABLE "${schema}"."student"
          DROP COLUMN IF EXISTS "user_id",
          DROP COLUMN IF EXISTS "unique_login_id",
          DROP COLUMN IF EXISTS "first_name",
          DROP COLUMN IF EXISTS "middle_name",
          DROP COLUMN IF EXISTS "last_name",
          DROP COLUMN IF EXISTS "roll_number",
          DROP COLUMN IF EXISTS "phone_number",
          DROP COLUMN IF EXISTS "aadhaar_encrypted",
          DROP COLUMN IF EXISTS "aadhaar_hmac",
          DROP COLUMN IF EXISTS "account_status",
          DROP COLUMN IF EXISTS "created_at",
          DROP COLUMN IF EXISTS "updated_at";
        `,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `DROP TABLE IF EXISTS "${schema}"."user_profile";`,
        { transaction }
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
