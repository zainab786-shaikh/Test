"use strict";

module.exports = {
  async up(queryInterface) {
    const schema = process.env.TENANT_1_ID || "tenanta";
    const quotedSchema = queryInterface.quoteIdentifier(schema);
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.sequelize.query(
        `CREATE TABLE IF NOT EXISTS ${quotedSchema}."assignments" (
          "assignment_id" SERIAL PRIMARY KEY,
          "assignment_name" VARCHAR(255) NOT NULL,
          "assignment_content" JSONB NOT NULL
            CHECK (jsonb_typeof("assignment_content") = 'array'),
          "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
      `DROP TABLE IF EXISTS ${quotedSchema}."assignments";`
    );
  },
};
