import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { Sequelize } from "sequelize";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

async function runMigrations() {
  const schema = process.env.TENANT_1_ID || "tenanta";
  const dbUri = process.env.TENANT_1_DB_URI;
  const username = process.env.TENANT_1_DB_USERNAME;
  const password = process.env.TENANT_1_DB_PASSWORD;
  const dialect = (process.env.TENANT_1_DB_DIALECT || "postgres") as any;

  if (!dbUri || !username) {
    throw new Error("Missing TENANT_1_DB_URI or TENANT_1_DB_USERNAME in .env");
  }

  const sequelize = new Sequelize(dbUri, {
    username,
    password,
    dialect,
    logging: false,
  });

  try {
    await sequelize.authenticate();
    const queryInterface = sequelize.getQueryInterface();

    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS "${schema}"."sequelize_migrations" (
        "name" VARCHAR(255) PRIMARY KEY,
        "applied_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const [appliedRows] = await sequelize.query(
      `SELECT "name" FROM "${schema}"."sequelize_migrations"`
    );
    const applied = new Set(
      (appliedRows as Array<{ name: string }>).map((r) => r.name)
    );

    const migrationsDir = path.resolve(__dirname, "../../migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".js"))
      .sort();

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`Skipping already applied migration: ${file}`);
        continue;
      }

      console.log(`Applying migration: ${file}`);
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const migration = require(path.join(migrationsDir, file));
      await migration.up(queryInterface, Sequelize);
      await sequelize.query(
        `INSERT INTO "${schema}"."sequelize_migrations" ("name") VALUES (:name) ON CONFLICT ("name") DO NOTHING`,
        { replacements: { name: file } }
      );
      console.log(`Applied migration: ${file}`);
    }

    console.log("All migrations are up to date.");
  } finally {
    await sequelize.close();
  }
}

runMigrations().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});
