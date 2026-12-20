import crypto from "crypto";
import { Sequelize, Transaction } from "sequelize";

/**
 * Generates a cryptographically random 6-digit numeric login ID (100000 - 999999)
 * guaranteed unique across all Students and Teachers in the tenant schema.
 * Backed by a DB-level UNIQUE constraint on user_profile.unique_login_id.
 */
export async function generateUniqueLoginId(
  sequelize: Sequelize,
  schema: string,
  transaction?: Transaction,
  maxAttempts = 30
): Promise<string> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidate = crypto.randomInt(100000, 1000000).toString();

    const [rows] = await sequelize.query(
      `
      SELECT 1 FROM "${schema}"."user_profile" WHERE "unique_login_id" = :id
      UNION ALL
      SELECT 1 FROM "${schema}"."student" WHERE "unique_login_id" = :id
      UNION ALL
      SELECT 1 FROM "${schema}"."teacher" WHERE "unique_login_id" = :id
      LIMIT 1
      `,
      {
        replacements: { id: candidate },
        transaction,
      }
    );

    if ((rows as unknown[]).length === 0) {
      return candidate;
    }
  }

  throw new Error("Unable to generate a unique 6-digit ID after multiple attempts");
}
