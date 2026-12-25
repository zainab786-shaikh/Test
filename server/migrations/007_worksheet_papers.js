"use strict";

module.exports = {
  async up(queryInterface) {
    const schema = process.env.TENANT_1_ID || "tenanta";
    const quotedSchema = queryInterface.quoteIdentifier(schema);
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.sequelize.query(
        `CREATE TABLE IF NOT EXISTS ${quotedSchema}."worksheet_paper" (
          "Id" SERIAL PRIMARY KEY,
          "worksheet_id" INTEGER NOT NULL REFERENCES ${quotedSchema}."worksheet" ("Id") ON DELETE CASCADE,
          "student_number" INTEGER NOT NULL,
          "paper_code" VARCHAR(40) NOT NULL UNIQUE,
          "answer_key" JSONB NOT NULL,
          "generated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT "uq_worksheet_paper_student" UNIQUE ("worksheet_id", "student_number")
        );`,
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
    const quotedSchema = queryInterface.quoteIdentifier(schema);
    await queryInterface.sequelize.query(
      `DROP TABLE IF EXISTS ${quotedSchema}."worksheet_paper";`
    );
  },
};
