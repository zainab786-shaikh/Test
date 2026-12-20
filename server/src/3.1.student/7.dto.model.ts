import { Sequelize, Model, DataTypes } from "sequelize";

export class DTOStudent extends Model {
  Id?: number;
  name!: string;
  adhaar?: string | null;
  school?: number;
  standard?: number;
  user_id?: number | null;
  unique_login_id?: string | null;
  first_name?: string | null;
  middle_name?: string | null;
  last_name?: string | null;
  roll_number?: string | null;
  phone_number?: string | null;
  aadhaar_encrypted?: string | null;
  aadhaar_hmac?: string | null;
  account_status?: "active" | "inactive";
  created_at?: Date;
  updated_at?: Date;
}

export const initDTOStudentModel = (
  schemaName: string,
  sequelize: Sequelize
) => {
  DTOStudent.init(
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
      adhaar: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      school: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: {
            schema: schemaName,
            tableName: "school",
          },
          key: "Id",
        },
      },
      standard: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
          model: {
            schema: schemaName,
            tableName: "standard",
          },
          key: "Id",
        },
      },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        unique: true,
      },
      unique_login_id: {
        type: DataTypes.CHAR(6),
        allowNull: true,
        unique: true,
      },
      first_name: {
        type: DataTypes.STRING(100),
        allowNull: true,
      },
      middle_name: {
        type: DataTypes.STRING(100),
        allowNull: true,
      },
      last_name: {
        type: DataTypes.STRING(100),
        allowNull: true,
      },
      roll_number: {
        type: DataTypes.STRING(50),
        allowNull: true,
      },
      phone_number: {
        type: DataTypes.STRING(20),
        allowNull: true,
      },
      aadhaar_encrypted: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      aadhaar_hmac: {
        type: DataTypes.CHAR(64),
        allowNull: true,
      },
      account_status: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: "active",
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      sequelize,
      schema: schemaName,
      tableName: "student",
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
    }
  );
};
