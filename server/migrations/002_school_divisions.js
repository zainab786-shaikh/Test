"use strict";

module.exports = {
  async up(queryInterface) {
    const schema = process.env.TENANT_1_ID || "tenanta";
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.sequelize.query(
        `ALTER TABLE "${schema}"."school" ADD COLUMN IF NOT EXISTS "institution_type" VARCHAR(20);`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE "${schema}"."standard" ADD COLUMN IF NOT EXISTS "standard_type" VARCHAR(30);`,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `
        CREATE TABLE IF NOT EXISTS "${schema}"."school_division" (
          "Id" SERIAL PRIMARY KEY,
          "schoolstandard_id" INTEGER NOT NULL
            REFERENCES "${schema}"."schoolstandard"("Id") ON DELETE CASCADE,
          "name" VARCHAR(100) NOT NULL,
          CONSTRAINT "uq_school_division_standard_name" UNIQUE ("schoolstandard_id", "name")
        );
        `,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `
        ALTER TABLE "${schema}"."student"
          ADD COLUMN IF NOT EXISTS "division_id" INTEGER
            REFERENCES "${schema}"."school_division"("Id") ON DELETE SET NULL;
        `,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `
        CREATE TABLE IF NOT EXISTS "${schema}"."teacher_division_subject" (
          "Id" SERIAL PRIMARY KEY,
          "teacher_id" INTEGER NOT NULL
            REFERENCES "${schema}"."teacher"("Id") ON DELETE CASCADE,
          "division_id" INTEGER NOT NULL
            REFERENCES "${schema}"."school_division"("Id") ON DELETE CASCADE,
          "subject_id" INTEGER NOT NULL
            REFERENCES "${schema}"."subject"("Id") ON DELETE CASCADE,
          CONSTRAINT "uq_teacher_division_subject" UNIQUE ("teacher_id", "division_id", "subject_id")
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
      await queryInterface.sequelize.query(
        `ALTER TABLE "${schema}"."school" DROP COLUMN IF EXISTS "institution_type";`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE "${schema}"."standard" DROP COLUMN IF EXISTS "standard_type";`,
        { transaction }
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
