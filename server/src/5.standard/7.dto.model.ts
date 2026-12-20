import { Sequelize, Model, DataTypes } from "sequelize";
import { IStandard } from "./0.model";

export class DTOStandard extends Model {
  Id?: number;
  name!: string;
  standardType?: "school_standard" | "college_semester" | null;
}

export const initDTOStandardModel = (
  schemaName: string,
  sequelize: Sequelize
) => {
  DTOStandard.init(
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
      standardType: {
        type: DataTypes.STRING(30),
        allowNull: true,
        field: "standard_type",
        validate: { isIn: [["school_standard", "college_semester"]] },
      },
    },
    {
      sequelize,
      schema: schemaName,
      tableName: "standard",
      timestamps: false,
    }
  );
};
