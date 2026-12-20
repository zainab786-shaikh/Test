"use strict";

module.exports = {
  async up(queryInterface) {
    const schema = process.env.TENANT_1_ID || "tenanta";
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.sequelize.query(
        `DROP TABLE IF EXISTS "${schema}"."teacher_division_subject";`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE "${schema}"."student" DROP COLUMN IF EXISTS "division_id";`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `DROP TABLE IF EXISTS "${schema}"."school_division";`,
        { transaction }
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
