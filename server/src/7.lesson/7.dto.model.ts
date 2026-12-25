import { Sequelize, Model, DataTypes } from "sequelize";
import { ILesson } from "./0.model";

export class DTOLesson extends Model {
  declare Id?: number;
  declare name: string;
  declare subject?: number;
  declare textbook_id?: string | null;
}

export const initDTOLessonModel = (
  schemaName: string,
  sequelize: Sequelize
) => {
  DTOLesson.init(
    {
      Id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        autoIncrement: true,
        primaryKey: true,
      },
      name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      subject: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: {
            schema: schemaName,
            tableName: "subject",
          },
          key: "Id",
        },
      },
      textbook_id: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
    },
    {
      sequelize,
      schema: schemaName,
      tableName: "lesson",
      timestamps: false,
    }
  );
};
