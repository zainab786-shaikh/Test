import { Sequelize, Model, DataTypes } from "sequelize";

export class DTOWorksheet extends Model {
  Id?: number;
  teacher_id!: number | null;
  lesson_id!: number;
  title!: string;
  generated_at?: Date;
  student_count!: number;
}

export class DTOWorksheetQuestion extends Model {
  Id?: number;
  worksheet_id!: number;
  student_number!: number;
  declare paper_question_number?: number | null;
  lessonsection_id!: number;
  question_type!: string;
  question_index!: number;
}

export class DTOWorksheetPaper extends Model {
  declare Id?: number;
  declare worksheet_id: number;
  declare student_number: number;
  declare paper_code: string;
  declare answer_key: object;
  declare generated_at?: Date;
}

export const initDTOWorksheetModels = (
  schemaName: string,
  sequelize: Sequelize
) => {
  DTOWorksheet.init(
    {
      Id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        autoIncrement: true,
        primaryKey: true,
      },
      teacher_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: {
          model: {
            schema: schemaName,
            tableName: "teacher",
          },
          key: "Id",
        },
      },
      lesson_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: {
            schema: schemaName,
            tableName: "lesson",
          },
          key: "Id",
        },
      },
      title: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      generated_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
      student_count: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
    },
    {
      sequelize,
      schema: schemaName,
      tableName: "worksheet",
      timestamps: false,
    }
  );

  DTOWorksheetQuestion.init(
    {
      Id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        autoIncrement: true,
        primaryKey: true,
      },
      worksheet_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: {
            schema: schemaName,
            tableName: "worksheet",
          },
          key: "Id",
        },
        onDelete: "CASCADE",
      },
      student_number: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      paper_question_number: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      lessonsection_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: {
            schema: schemaName,
            tableName: "lessonsection",
          },
          key: "Id",
        },
      },
      question_type: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      question_index: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
    },
    {
      sequelize,
      schema: schemaName,
      tableName: "worksheet_question",
      timestamps: false,
    }
  );

  DTOWorksheetPaper.init(
    {
      Id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        autoIncrement: true,
        primaryKey: true,
      },
      worksheet_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: {
            schema: schemaName,
            tableName: "worksheet",
          },
          key: "Id",
        },
        onDelete: "CASCADE",
      },
      student_number: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      paper_code: {
        type: DataTypes.STRING(40),
        allowNull: false,
        unique: true,
      },
      answer_key: {
        type: DataTypes.JSONB,
        allowNull: false,
      },
      generated_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      sequelize,
      schema: schemaName,
      tableName: "worksheet_paper",
      timestamps: false,
      indexes: [
        {
          unique: true,
          fields: ["worksheet_id", "student_number"],
        },
      ],
    }
  );
};
