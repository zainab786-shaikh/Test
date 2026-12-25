"use strict";

module.exports = {
  async up(queryInterface) {
    const schema = process.env.TENANT_1_ID || "tenanta";
    const quotedSchema = queryInterface.quoteIdentifier(schema);
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.sequelize.query(
        `ALTER TABLE ${quotedSchema}."worksheet_question" ADD COLUMN IF NOT EXISTS "paper_question_number" INTEGER NULL;`,
        { transaction }
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
