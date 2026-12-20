import { Sequelize, Model, DataTypes } from "sequelize";
import { roleList } from "../0.logindetail/0.model";

export class DTOUserProfile extends Model {
  id!: number;
  keycloak_user_id?: string | null;
  unique_login_id!: string;
  first_name!: string;
  middle_name?: string | null;
  last_name!: string;
  full_name!: string;
  phone_number!: string;
  email?: string | null;
  role!: string;
  account_status!: "active" | "inactive";
  must_change_password!: boolean;
  recovery_failed_attempts!: number;
  recovery_locked_until?: Date | null;
  created_at?: Date;
  updated_at?: Date;
}

export const initDTOUserProfileModel = (
  schemaName: string,
  sequelize: Sequelize
) => {
  DTOUserProfile.init(
    {
      id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      keycloak_user_id: {
        type: DataTypes.STRING(64),
        allowNull: true,
        unique: true,
      },
      unique_login_id: {
        type: DataTypes.CHAR(6),
        allowNull: false,
        unique: true,
      },
      first_name: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      middle_name: {
        type: DataTypes.STRING(100),
        allowNull: true,
      },
      last_name: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      full_name: {
        type: DataTypes.STRING(300),
        allowNull: false,
      },
      phone_number: {
        type: DataTypes.STRING(20),
        allowNull: false,
      },
      email: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      role: {
        type: DataTypes.ENUM(...roleList),
        allowNull: false,
      },
      account_status: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: "active",
      },
      must_change_password: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      recovery_failed_attempts: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      recovery_locked_until: {
        type: DataTypes.DATE,
        allowNull: true,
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
      tableName: "user_profile",
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
    }
  );
};
