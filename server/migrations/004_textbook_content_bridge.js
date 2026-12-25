"use strict";

module.exports = {
  async up(queryInterface) {
    const schema = process.env.TENANT_1_ID || "tenanta";
    const quotedSchema = queryInterface.quoteIdentifier(schema);
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.sequelize.query(
        `ALTER TABLE ${quotedSchema}."lesson" ADD COLUMN IF NOT EXISTS "textbook_id" TEXT;`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS "lesson_subject_textbook_id_unique" ON ${quotedSchema}."lesson" ("subject", "textbook_id") WHERE "textbook_id" IS NOT NULL;`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE ${quotedSchema}."lessonsection" ADD COLUMN IF NOT EXISTS "textbook_id" TEXT;`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS "lessonsection_subject_textbook_id_unique" ON ${quotedSchema}."lessonsection" ("subject", "textbook_id") WHERE "textbook_id" IS NOT NULL;`,
        { transaction }
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
