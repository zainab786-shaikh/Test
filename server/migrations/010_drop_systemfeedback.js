"use strict";

module.exports = {
  async up(queryInterface) {
    const schema = process.env.TENANT_1_ID || "tenanta";
    const quotedSchema = queryInterface.quoteIdentifier(schema);
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.sequelize.query(
        'DROP TABLE IF EXISTS public."systemfeedback";',
        { transaction }
      );
      await queryInterface.sequelize.query(
        `DROP TABLE IF EXISTS ${quotedSchema}."systemfeedback";`,
        { transaction }
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
