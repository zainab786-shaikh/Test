"use strict";

module.exports = {
  async up(queryInterface) {
    const schema = process.env.TENANT_1_ID || "tenanta";
    const quotedSchema = queryInterface.quoteIdentifier(schema);
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.sequelize.query(
        `ALTER TABLE ${quotedSchema}."worksheet" ALTER COLUMN "teacher_id" DROP NOT NULL;`,
        { transaction }
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
