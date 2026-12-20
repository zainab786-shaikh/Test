import { Sequelize, Model, DataTypes } from "sequelize";
import { ISchool } from "./0.model";

export class DTOSchool extends Model {
  Id?: number;
  name!: string;
  address!: string;
  institutionType?: "school" | "college" | null;
}

export const initDTOSchoolModel = (
  schemaName: string,
  sequelize: Sequelize
) => {
  DTOSchool.init(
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
      address: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      institutionType: {
        type: DataTypes.STRING(20),
        allowNull: true,
        field: "institution_type",
        validate: { isIn: [["school", "college"]] },
      },
    },
    {
      sequelize,
      schema: schemaName,
      tableName: "school",
      timestamps: false,
    }
  );
};
